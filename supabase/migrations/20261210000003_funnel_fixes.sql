-- =====================================================================
-- Correções do funil
--
-- 1. Criar funil falhava com "function gen_random_bytes does not exist":
--    o trigger do token não declarava search_path, e o pgcrypto vive no
--    schema extensions.
-- 2. O slug do formulário usava só o nome: dois clientes com "sorteio"
--    colidiam e o link era adivinhável. Agora leva um sufixo aleatório.
-- 3. Bloco de entrada passa a ter origem (formulário, webhook ou ambos).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Trigger do token
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_funnel_webhook_token()
RETURNS trigger
LANGUAGE plpgsql
-- Sem isto o gen_random_bytes do pgcrypto não é encontrado
SET search_path = public, extensions
AS $fn$
BEGIN
  IF NEW.webhook_token IS NULL THEN
    NEW.webhook_token := encode(gen_random_bytes(16), 'hex');
  END IF;
  RETURN NEW;
END;
$fn$;

-- ---------------------------------------------------------------------
-- 2. Origem da entrada do funil
-- ---------------------------------------------------------------------
ALTER TABLE public.funnels
  ADD COLUMN IF NOT EXISTS entry_source text NOT NULL DEFAULT 'both';

DO $$ BEGIN
  ALTER TABLE public.funnels ADD CONSTRAINT funnels_entry_source_check
    CHECK (entry_source IN ('form', 'webhook', 'both'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------
-- 3. Criação do funil com slug único e imprevisível
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_funnel(
  p_name text,
  p_description text DEFAULT NULL
)
RETURNS public.funnels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(COALESCE(p_name, ''));
  v_base text;
  v_slug text;
  v_group_id uuid;
  v_row public.funnels;
  v_tentativas integer := 0;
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
  v_base := left(v_base, 40);

  -- Sufixo aleatório: dois clientes podem chamar o funil de "sorteio" sem
  -- colidir, e o endereço não é adivinhável por quem não recebeu o link.
  LOOP
    v_slug := v_base || '-' || encode(gen_random_bytes(4), 'hex');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.funnels WHERE slug = v_slug);

    v_tentativas := v_tentativas + 1;
    IF v_tentativas > 10 THEN
      RAISE EXCEPTION 'Nao foi possivel gerar um endereco unico';
    END IF;
  END LOOP;

  -- Todo contato captado cai neste grupo, seja do formulário ou do webhook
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
    form_fields, canvas, entry_source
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
          'position', jsonb_build_object('x', 280, 'y', 60),
          'data', jsonb_build_object('entrySource', 'both')
        )
      ),
      'edges', '[]'::jsonb
    ),
    'both'
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.create_funnel(text, text) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. Formulário público respeita a origem configurada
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

  -- Funil que só recebe por webhook não publica formulário
  IF v_row.entry_source = 'webhook' THEN
    RETURN v_brand || jsonb_build_object('state', 'webhook_only', 'closed', true);
  END IF;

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
-- 5. Cada um vê apenas os seus funis
--
-- O super admin via os funis de todos misturados na própria lista, o que
-- dava a impressão de serem dele. A visão administrativa de um cliente
-- continua disponível pela ficha do usuário.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "funnels_tenant" ON public.funnels;
CREATE POLICY "funnels_tenant" ON public.funnels
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Regenera o token de webhook, caso o cliente suspeite de vazamento
CREATE OR REPLACE FUNCTION public.rotate_funnel_webhook_token(p_funnel_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_owner uuid;
  v_token text;
BEGIN
  SELECT user_id INTO v_owner FROM public.funnels WHERE id = p_funnel_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Funil nao encontrado';
  END IF;
  IF v_owner <> auth.uid() THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  v_token := encode(gen_random_bytes(16), 'hex');

  UPDATE public.funnels
  SET webhook_token = v_token, updated_at = now()
  WHERE id = p_funnel_id;

  RETURN v_token;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.rotate_funnel_webhook_token(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- 6. Cliente não apaga os próprios remetentes
--
-- O histórico de pedidos recusados é sinalização da conta e deve ficar
-- como relatório. Só a administração remove.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "user_senders_delete" ON public.user_senders;
CREATE POLICY "user_senders_delete" ON public.user_senders
  FOR DELETE TO authenticated
  USING (
    public.check_user_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = user_senders.user_id
        AND p.created_by = auth.uid()
    )
  );
