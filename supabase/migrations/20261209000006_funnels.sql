-- =====================================================================
-- Funis de automacao multietapa
--
-- Um funil tem:
--   * um formulario publico (link + QR) que capta contatos
--   * um canvas de blocos ligados (mensagem, espera, condicao)
--   * um motor server-side que executa mesmo com o usuario offline
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Funis
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.funnels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'draft',

  -- Formulario publico
  slug text NOT NULL UNIQUE,
  form_title text,
  form_brand text,
  form_description text,
  form_success_message text,
  form_primary_color text DEFAULT '#2563eb',
  form_fields jsonb NOT NULL DEFAULT '[]'::jsonb,

  -- Grupo criado automaticamente com o nome do funil
  contact_group_id uuid REFERENCES public.contact_groups(id) ON DELETE SET NULL,

  -- Canvas: { nodes: [...], edges: [...] }
  canvas jsonb NOT NULL DEFAULT '{"nodes":[],"edges":[]}'::jsonb,

  -- Regras globais de execucao
  sender_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  send_window_start time,
  send_window_end time,
  active_weekdays integer[] DEFAULT ARRAY[0,1,2,3,4,5,6],

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT funnels_status_check CHECK (status IN ('draft', 'active', 'paused', 'archived')),
  CONSTRAINT funnels_slug_format CHECK (slug ~ '^[a-z0-9-]{3,60}$')
);

CREATE INDEX IF NOT EXISTS funnels_user_idx ON public.funnels (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS funnels_slug_idx ON public.funnels (slug) WHERE status = 'active';

DROP TRIGGER IF EXISTS set_updated_at ON public.funnels;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.funnels
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------
-- 2. Submissoes do formulario
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.funnel_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funnel_id uuid NOT NULL REFERENCES public.funnels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS funnel_submissions_funnel_idx
  ON public.funnel_submissions (funnel_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 3. Execucoes: um percurso do funil para um contato
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.funnel_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funnel_id uuid NOT NULL REFERENCES public.funnels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  submission_id uuid REFERENCES public.funnel_submissions(id) ON DELETE SET NULL,
  phone text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  current_node_id text,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT funnel_runs_status_check
    CHECK (status IN ('running', 'completed', 'failed', 'cancelled'))
);

-- Indice que o motor usa para achar o que executar agora
CREATE INDEX IF NOT EXISTS funnel_runs_due_idx
  ON public.funnel_runs (next_run_at)
  WHERE status = 'running';

CREATE INDEX IF NOT EXISTS funnel_runs_funnel_idx ON public.funnel_runs (funnel_id, status);

-- Evita duas execucoes simultaneas do mesmo funil para o mesmo numero
CREATE UNIQUE INDEX IF NOT EXISTS funnel_runs_active_unique_idx
  ON public.funnel_runs (funnel_id, phone)
  WHERE status = 'running';

-- ---------------------------------------------------------------------
-- 4. Log por passo, para auditoria e estatistica
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.funnel_run_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.funnel_runs(id) ON DELETE CASCADE,
  funnel_id uuid NOT NULL REFERENCES public.funnels(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  node_type text NOT NULL,
  status text NOT NULL,
  detail text,
  sms_message_id uuid REFERENCES public.sms_messages(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS funnel_run_steps_run_idx ON public.funnel_run_steps (run_id, created_at);
CREATE INDEX IF NOT EXISTS funnel_run_steps_funnel_idx ON public.funnel_run_steps (funnel_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 5. RLS
-- ---------------------------------------------------------------------
ALTER TABLE public.funnels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funnel_run_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "funnels_tenant" ON public.funnels;
CREATE POLICY "funnels_tenant" ON public.funnels
  FOR ALL TO authenticated
  USING (auth.uid() = user_id OR public.check_user_role(auth.uid(), 'super_admin'))
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "funnel_submissions_tenant" ON public.funnel_submissions;
CREATE POLICY "funnel_submissions_tenant" ON public.funnel_submissions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.check_user_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "funnel_runs_tenant" ON public.funnel_runs;
CREATE POLICY "funnel_runs_tenant" ON public.funnel_runs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.check_user_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "funnel_runs_cancel" ON public.funnel_runs;
CREATE POLICY "funnel_runs_cancel" ON public.funnel_runs
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "funnel_run_steps_tenant" ON public.funnel_run_steps;
CREATE POLICY "funnel_run_steps_tenant" ON public.funnel_run_steps
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.funnels f
      WHERE f.id = funnel_run_steps.funnel_id
        AND (f.user_id = auth.uid() OR public.check_user_role(auth.uid(), 'super_admin'))
    )
  );

-- ---------------------------------------------------------------------
-- 6. Criacao do funil com grupo automatico e slug unico
-- ---------------------------------------------------------------------

-- Transforma um nome em slug: "Promo de Natal!" -> "promo-de-natal"
CREATE OR REPLACE FUNCTION public.slugify(p_text text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $fn$
  SELECT trim(both '-' from
    regexp_replace(
      regexp_replace(lower(unaccent(COALESCE(p_text, ''))), '[^a-z0-9]+', '-', 'g'),
      '-{2,}', '-', 'g'
    )
  );
$fn$;

CREATE OR REPLACE FUNCTION public.create_funnel(
  p_name text,
  p_description text DEFAULT NULL
)
RETURNS public.funnels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(COALESCE(p_name, ''));
  v_base text;
  v_slug text;
  v_suffix integer := 0;
  v_group_id uuid;
  v_row public.funnels;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Informe o nome do funil';
  END IF;

  v_base := public.slugify(v_name);
  IF length(v_base) < 3 THEN
    v_base := 'funil-' || v_base;
  END IF;
  v_base := left(v_base, 50);
  v_slug := v_base;

  -- Garante slug unico no sistema inteiro: ele vira URL publica
  WHILE EXISTS (SELECT 1 FROM public.funnels WHERE slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base || '-' || v_suffix::text;
  END LOOP;

  -- Todo contato que vier do formulario cai neste grupo
  SELECT id INTO v_group_id
  FROM public.contact_groups
  WHERE user_id = v_user_id AND name = v_name
  LIMIT 1;

  IF v_group_id IS NULL THEN
    INSERT INTO public.contact_groups (user_id, name, description)
    VALUES (v_user_id, v_name, format('Contatos captados pelo funil "%s"', v_name))
    RETURNING id INTO v_group_id;
  END IF;

  INSERT INTO public.funnels (
    user_id, name, description, slug, contact_group_id,
    form_title, form_brand, form_description, form_success_message,
    form_fields, canvas
  )
  VALUES (
    v_user_id, v_name, NULLIF(btrim(p_description), ''), v_slug, v_group_id,
    v_name, NULL, NULL, 'Pronto! Em instantes você recebe uma mensagem.',
    '[{"key":"nome","label":"Nome","type":"text","required":true},
      {"key":"telefone","label":"Telefone","type":"tel","required":true}]'::jsonb,
    jsonb_build_object(
      'nodes', jsonb_build_array(
        jsonb_build_object(
          'id', 'start',
          'type', 'startNode',
          'position', jsonb_build_object('x', 240, 'y', 40),
          'data', jsonb_build_object('label', 'Entrada do formulário')
        )
      ),
      'edges', '[]'::jsonb
    )
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.create_funnel(text, text) TO authenticated;

-- ---------------------------------------------------------------------
-- 7. Formulario publico: leitura sem autenticacao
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
BEGIN
  SELECT * INTO v_row
  FROM public.funnels
  WHERE slug = p_slug AND status = 'active';

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Fora da janela de datas o formulario deixa de aceitar inscricoes
  IF (v_row.starts_at IS NOT NULL AND now() < v_row.starts_at)
     OR (v_row.ends_at IS NOT NULL AND now() > v_row.ends_at) THEN
    RETURN jsonb_build_object(
      'slug', v_row.slug,
      'closed', true,
      'form_title', v_row.form_title,
      'form_brand', v_row.form_brand,
      'form_primary_color', v_row.form_primary_color
    );
  END IF;

  RETURN jsonb_build_object(
    'slug', v_row.slug,
    'closed', false,
    'form_title', COALESCE(v_row.form_title, v_row.name),
    'form_brand', v_row.form_brand,
    'form_description', v_row.form_description,
    'form_success_message', v_row.form_success_message,
    'form_primary_color', v_row.form_primary_color,
    'form_fields', v_row.form_fields
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_public_funnel(text) TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Estatisticas do funil
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_funnel_stats(p_funnel_id uuid)
RETURNS jsonb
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

  IF auth.uid() <> v_owner AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  RETURN jsonb_build_object(
    'submissions', (SELECT count(*) FROM public.funnel_submissions WHERE funnel_id = p_funnel_id),
    'submissions_today', (
      SELECT count(*) FROM public.funnel_submissions
      WHERE funnel_id = p_funnel_id AND created_at >= date_trunc('day', now())
    ),
    'runs_running', (SELECT count(*) FROM public.funnel_runs WHERE funnel_id = p_funnel_id AND status = 'running'),
    'runs_completed', (SELECT count(*) FROM public.funnel_runs WHERE funnel_id = p_funnel_id AND status = 'completed'),
    'runs_failed', (SELECT count(*) FROM public.funnel_runs WHERE funnel_id = p_funnel_id AND status = 'failed'),
    'messages_sent', (
      SELECT count(*) FROM public.funnel_run_steps
      WHERE funnel_id = p_funnel_id AND node_type = 'messageNode' AND status = 'sent'
    ),
    'messages_failed', (
      SELECT count(*) FROM public.funnel_run_steps
      WHERE funnel_id = p_funnel_id AND node_type = 'messageNode' AND status = 'failed'
    ),
    'last_submission_at', (
      SELECT max(created_at) FROM public.funnel_submissions WHERE funnel_id = p_funnel_id
    ),
    'daily', COALESCE((
      SELECT jsonb_agg(row_to_json(d) ORDER BY d.dia)
      FROM (
        SELECT date_trunc('day', created_at)::date AS dia, count(*)::int AS total
        FROM public.funnel_submissions
        WHERE funnel_id = p_funnel_id AND created_at > now() - interval '14 days'
        GROUP BY 1
      ) d
    ), '[]'::jsonb)
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_funnel_stats(uuid) TO authenticated;

-- Cancela execucoes em andamento (usado ao pausar ou arquivar)
CREATE OR REPLACE FUNCTION public.cancel_funnel_runs(p_funnel_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
  v_count integer;
BEGIN
  SELECT user_id INTO v_owner FROM public.funnels WHERE id = p_funnel_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Funil nao encontrado';
  END IF;

  IF auth.uid() <> v_owner AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  UPDATE public.funnel_runs
  SET status = 'cancelled', completed_at = now()
  WHERE funnel_id = p_funnel_id AND status = 'running';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.cancel_funnel_runs(uuid) TO authenticated;
