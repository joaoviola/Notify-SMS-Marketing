-- ---------------------------------------------------------------------
-- Grupo automático para tudo que entra, e teste de "já é meu contato"
-- ---------------------------------------------------------------------

-- Garante o grupo do funil e devolve o id. Idempotente: chamada de novo
-- não cria duplicado. Serve o formulário e o webhook do funil por igual —
-- quem entra por qualquer porta cai no mesmo grupo.
CREATE OR REPLACE FUNCTION public.ensure_funnel_group(p_funnel_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_funnel public.funnels;
  v_group_id uuid;
BEGIN
  SELECT * INTO v_funnel FROM public.funnels WHERE id = p_funnel_id;
  IF v_funnel.id IS NULL THEN RETURN NULL; END IF;

  IF v_funnel.contact_group_id IS NOT NULL THEN
    RETURN v_funnel.contact_group_id;
  END IF;

  -- Já existe um grupo com o nome do funil neste inquilino?
  SELECT id INTO v_group_id FROM public.contact_groups
  WHERE user_id = v_funnel.user_id AND name = v_funnel.name LIMIT 1;

  IF v_group_id IS NULL THEN
    INSERT INTO public.contact_groups (user_id, name, description)
    VALUES (
      v_funnel.user_id, v_funnel.name,
      'Criado automaticamente pela automação "' || v_funnel.name || '".'
    )
    RETURNING id INTO v_group_id;
  END IF;

  UPDATE public.funnels SET contact_group_id = v_group_id WHERE id = p_funnel_id;
  RETURN v_group_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.ensure_funnel_group(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- Este número já é contato meu?
--
-- Alimenta o teste "já é meu contato" do bloco de condição: o fluxo
-- pode mandar mensagem só a quem é novo e saltar quem já está na base,
-- em vez de gastar crédito a falar com quem já conhece.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.contact_exists_for_user(
  p_user_id uuid,
  p_phone text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.contacts c
    WHERE c.user_id = p_user_id
      AND length(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g')) >= 8
      AND regexp_replace(c.phone, '\D', '', 'g')
          LIKE '%' || regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g')
  );
$fn$;

REVOKE ALL ON FUNCTION public.contact_exists_for_user(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- Criar grupo a partir de uma seleção de contatos
--
-- Evita o trabalho manual de criar o grupo e arrastar um a um.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_group_from_contacts(
  p_name text,
  p_contact_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user uuid := auth.uid();
  v_group_id uuid;
  v_adicionados integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;
  IF COALESCE(btrim(p_name), '') = '' THEN
    RAISE EXCEPTION 'De um nome ao grupo';
  END IF;
  IF p_contact_ids IS NULL OR array_length(p_contact_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Selecione ao menos um contato';
  END IF;

  -- Reaproveita grupo com o mesmo nome em vez de criar duplicado
  SELECT id INTO v_group_id FROM public.contact_groups
  WHERE user_id = v_user AND name = btrim(p_name) LIMIT 1;

  IF v_group_id IS NULL THEN
    INSERT INTO public.contact_groups (user_id, name)
    VALUES (v_user, btrim(p_name))
    RETURNING id INTO v_group_id;
  END IF;

  -- Só contatos que são mesmo deste inquilino
  WITH inseridos AS (
    INSERT INTO public.contact_group_members (contact_id, group_id)
    SELECT c.id, v_group_id FROM public.contacts c
    WHERE c.id = ANY(p_contact_ids) AND c.user_id = v_user
    ON CONFLICT (contact_id, group_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::int INTO v_adicionados FROM inseridos;

  RETURN jsonb_build_object(
    'group_id', v_group_id,
    'name', btrim(p_name),
    'added', v_adicionados
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.create_group_from_contacts(text, uuid[]) TO authenticated;
