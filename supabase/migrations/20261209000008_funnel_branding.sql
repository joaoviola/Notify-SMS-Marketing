-- =====================================================================
-- Formulário do funil: identidade da marca, etapas, pixels de rastreamento,
-- proteção contra preenchimento abusivo e webhook próprio por funil.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Novos campos do funil
-- ---------------------------------------------------------------------
ALTER TABLE public.funnels
  -- Identidade visual
  ADD COLUMN IF NOT EXISTS form_logo_url text,
  ADD COLUMN IF NOT EXISTS form_banner_url text,
  ADD COLUMN IF NOT EXISTS form_layout text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS form_theme jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Etapas: [{ id, title, description, fields: [chaves] }]
  ADD COLUMN IF NOT EXISTS form_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Rastreamento para campanhas: meta, ga4, gtm, tiktok
  ADD COLUMN IF NOT EXISTS tracking jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Anti-abuso
  ADD COLUMN IF NOT EXISTS max_submissions_per_session integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS submission_window_minutes integer NOT NULL DEFAULT 60,
  -- Token do webhook próprio do funil
  ADD COLUMN IF NOT EXISTS webhook_token text,
  -- Direção do canvas: TB (vertical) ou LR (horizontal)
  ADD COLUMN IF NOT EXISTS canvas_direction text NOT NULL DEFAULT 'TB';

DO $$ BEGIN
  ALTER TABLE public.funnels ADD CONSTRAINT funnels_layout_check
    CHECK (form_layout IN ('classic', 'split', 'cover'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.funnels ADD CONSTRAINT funnels_direction_check
    CHECK (canvas_direction IN ('TB', 'LR'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Cada funil recebe um token para o seu endpoint de webhook
UPDATE public.funnels
SET webhook_token = encode(gen_random_bytes(16), 'hex')
WHERE webhook_token IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS funnels_webhook_token_idx
  ON public.funnels (webhook_token);

CREATE OR REPLACE FUNCTION public.set_funnel_webhook_token()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.webhook_token IS NULL THEN
    NEW.webhook_token := encode(gen_random_bytes(16), 'hex');
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS set_funnel_webhook_token_trigger ON public.funnels;
CREATE TRIGGER set_funnel_webhook_token_trigger
  BEFORE INSERT ON public.funnels
  FOR EACH ROW
  EXECUTE FUNCTION public.set_funnel_webhook_token();

-- ---------------------------------------------------------------------
-- 2. Rastreio das submissões, para limitar abuso
-- ---------------------------------------------------------------------
ALTER TABLE public.funnel_submissions
  ADD COLUMN IF NOT EXISTS session_id text,
  ADD COLUMN IF NOT EXISTS ip_hash text,
  ADD COLUMN IF NOT EXISTS user_agent text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'form';

CREATE INDEX IF NOT EXISTS funnel_submissions_session_idx
  ON public.funnel_submissions (funnel_id, session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS funnel_submissions_ip_idx
  ON public.funnel_submissions (funnel_id, ip_hash, created_at DESC);

-- Conta submissões recentes de uma sessão/IP. Usado pelo funnel-submit.
CREATE OR REPLACE FUNCTION public.count_recent_submissions(
  p_funnel_id uuid,
  p_session_id text,
  p_ip_hash text,
  p_window_minutes integer
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT count(*)::int
  FROM public.funnel_submissions
  WHERE funnel_id = p_funnel_id
    AND created_at > now() - make_interval(mins => GREATEST(p_window_minutes, 1))
    AND (
      (p_session_id IS NOT NULL AND session_id = p_session_id)
      OR (p_ip_hash IS NOT NULL AND ip_hash = p_ip_hash)
    );
$fn$;

REVOKE ALL ON FUNCTION public.count_recent_submissions(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.count_recent_submissions(uuid, text, text, integer) TO service_role;

-- ---------------------------------------------------------------------
-- 3. Payloads de webhook também para funis
-- ---------------------------------------------------------------------
ALTER TABLE public.webhook_payloads
  ADD COLUMN IF NOT EXISTS funnel_id uuid REFERENCES public.funnels(id) ON DELETE CASCADE;

-- O payload pertence a um template OU a um funil
ALTER TABLE public.webhook_payloads
  ALTER COLUMN webhook_template_id DROP NOT NULL;

DO $$ BEGIN
  ALTER TABLE public.webhook_payloads ADD CONSTRAINT webhook_payloads_owner_check
    CHECK (webhook_template_id IS NOT NULL OR funnel_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS webhook_payloads_funnel_idx
  ON public.webhook_payloads (funnel_id, received_at DESC);

-- O trigger de poda só se aplica a payloads de template
CREATE OR REPLACE FUNCTION public.trim_webhook_payloads()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NEW.webhook_template_id IS NOT NULL THEN
    DELETE FROM public.webhook_payloads
    WHERE webhook_template_id = NEW.webhook_template_id
      AND id NOT IN (
        SELECT id FROM public.webhook_payloads
        WHERE webhook_template_id = NEW.webhook_template_id
        ORDER BY received_at DESC LIMIT 20
      );
  ELSIF NEW.funnel_id IS NOT NULL THEN
    DELETE FROM public.webhook_payloads
    WHERE funnel_id = NEW.funnel_id
      AND id NOT IN (
        SELECT id FROM public.webhook_payloads
        WHERE funnel_id = NEW.funnel_id
        ORDER BY received_at DESC LIMIT 20
      );
  END IF;
  RETURN NULL;
END;
$fn$;

-- Registra payload recebido no webhook de um funil
CREATE OR REPLACE FUNCTION public.record_funnel_payload(
  p_funnel_id uuid,
  p_payload jsonb,
  p_source text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
  v_id uuid;
BEGIN
  SELECT user_id INTO v_owner FROM public.funnels WHERE id = p_funnel_id;
  IF v_owner IS NULL THEN RETURN NULL; END IF;

  INSERT INTO public.webhook_payloads (funnel_id, user_id, payload, source)
  VALUES (p_funnel_id, v_owner, p_payload, p_source)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.record_funnel_payload(uuid, jsonb, text)
  TO service_role, authenticated;

-- Variáveis descobertas nos payloads que chegaram ao funil
CREATE OR REPLACE FUNCTION public.get_funnel_variables(p_funnel_id uuid)
RETURNS TABLE (
  variable text,
  sample_value text,
  value_type text,
  occurrences integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner FROM public.funnels WHERE id = p_funnel_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Funil nao encontrado';
  END IF;

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> v_owner
     AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  RETURN QUERY
  SELECT
    f.path,
    (array_agg(f.value ORDER BY p.received_at DESC))[1],
    (array_agg(f.value_type ORDER BY p.received_at DESC))[1],
    count(*)::int
  FROM public.webhook_payloads p
  CROSS JOIN LATERAL public.flatten_jsonb(p.payload) f
  WHERE p.funnel_id = p_funnel_id
  GROUP BY f.path
  ORDER BY count(*) DESC, f.path;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_funnel_variables(uuid) TO authenticated;

-- Resolve o funil a partir do token do webhook (service_role)
CREATE OR REPLACE FUNCTION public.resolve_funnel_by_token(p_token text)
RETURNS public.funnels
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT * FROM public.funnels WHERE webhook_token = p_token LIMIT 1;
$fn$;

REVOKE ALL ON FUNCTION public.resolve_funnel_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_funnel_by_token(text) TO service_role;

-- ---------------------------------------------------------------------
-- 4. Formulário público passa a devolver a identidade visual completa
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_funnel(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row public.funnels;
  v_brand jsonb;
BEGIN
  SELECT * INTO v_row FROM public.funnels WHERE slug = p_slug;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Identidade sempre devolvida: mesmo fechado, a página mantém a cara da marca
  v_brand := jsonb_build_object(
    'slug', v_row.slug,
    'form_title', COALESCE(v_row.form_title, v_row.name),
    'form_brand', v_row.form_brand,
    'form_logo_url', v_row.form_logo_url,
    'form_banner_url', v_row.form_banner_url,
    'form_layout', v_row.form_layout,
    'form_theme', v_row.form_theme,
    'form_primary_color', v_row.form_primary_color
  );

  IF v_row.status <> 'active' THEN
    RETURN v_brand || jsonb_build_object(
      'state', CASE v_row.status
        WHEN 'draft' THEN 'draft' WHEN 'paused' THEN 'paused' ELSE 'archived' END,
      'closed', true
    );
  END IF;

  IF v_row.starts_at IS NOT NULL AND now() < v_row.starts_at THEN
    RETURN v_brand || jsonb_build_object(
      'state', 'not_started', 'closed', true, 'starts_at', v_row.starts_at
    );
  END IF;

  IF v_row.ends_at IS NOT NULL AND now() > v_row.ends_at THEN
    RETURN v_brand || jsonb_build_object('state', 'ended', 'closed', true);
  END IF;

  RETURN v_brand || jsonb_build_object(
    'state', 'open',
    'closed', false,
    'form_description', v_row.form_description,
    'form_success_message', v_row.form_success_message,
    'form_fields', v_row.form_fields,
    'form_steps', v_row.form_steps,
    'tracking', v_row.tracking
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_public_funnel(text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Bucket público para logo e banner dos formulários
-- ---------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'funnel-assets', 'funnel-assets', true, 2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

-- Qualquer pessoa lê (o formulário é público); só o dono escreve na sua pasta
DROP POLICY IF EXISTS "funnel_assets_public_read" ON storage.objects;
CREATE POLICY "funnel_assets_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'funnel-assets');

DROP POLICY IF EXISTS "funnel_assets_owner_write" ON storage.objects;
CREATE POLICY "funnel_assets_owner_write" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'funnel-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "funnel_assets_owner_update" ON storage.objects;
CREATE POLICY "funnel_assets_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'funnel-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "funnel_assets_owner_delete" ON storage.objects;
CREATE POLICY "funnel_assets_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'funnel-assets'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
