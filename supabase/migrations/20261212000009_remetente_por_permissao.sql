-- ---------------------------------------------------------------------
-- Remetente passa a exigir permissão atribuída, não apenas ser "admin"
--
-- Todo membro de equipe recebe user_type = 'admin' para operar o painel.
-- As funções de remetente só verificavam isso — ou seja, qualquer pessoa
-- da equipe criava e via remetentes de toda a plataforma sem o super
-- admin ter atribuído nada.
--
-- Agora cada ação pede a sua permissão. O super admin continua podendo
-- tudo (effective_permissions devolve '*' para ele).
-- ---------------------------------------------------------------------

-- Criar remetente deixa de ser implícito na função de equipe
CREATE OR REPLACE FUNCTION public.admin_create_sender(
  p_user_id uuid,
  p_sender_name text,
  p_phone_number text DEFAULT NULL,
  p_status text DEFAULT 'approved',
  p_review_notes text DEFAULT NULL
)
RETURNS public.user_senders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.user_senders;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF NOT public.has_permission('senders.create') THEN
    RAISE EXCEPTION 'Sem permissao para criar remetentes. Peca "Criar remetentes" a administracao.';
  END IF;

  IF COALESCE(btrim(p_sender_name), '') = '' THEN
    RAISE EXCEPTION 'De um nome ao remetente';
  END IF;

  INSERT INTO public.user_senders (
    user_id, sender_name, phone_number, status, justification,
    is_default, is_system_default, reviewed_by, reviewed_at
  )
  VALUES (
    p_user_id, btrim(p_sender_name), NULLIF(btrim(p_phone_number), ''),
    COALESCE(p_status, 'approved'), NULLIF(btrim(p_review_notes), ''),
    false, false, v_caller,
    CASE WHEN COALESCE(p_status, 'approved') = 'approved' THEN now() ELSE NULL END
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_create_sender(uuid, text, text, text, text) TO authenticated;

-- Remetente próprio: exige a mesma permissão de criar
CREATE OR REPLACE FUNCTION public.admin_create_own_sender(
  p_sender_name text,
  p_phone_number text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.user_senders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.user_senders;
BEGIN
  IF v_caller IS NULL OR NOT public.has_permission('senders.create') THEN
    RAISE EXCEPTION 'Sem permissao para criar remetentes.';
  END IF;

  IF COALESCE(btrim(p_sender_name), '') = '' THEN
    RAISE EXCEPTION 'De um nome ao remetente';
  END IF;

  INSERT INTO public.user_senders (
    user_id, sender_name, phone_number, status, justification, review_notes,
    is_default, is_system_default, reviewed_by, reviewed_at
  )
  VALUES (
    v_caller, btrim(p_sender_name), NULLIF(btrim(p_phone_number), ''),
    'approved', NULLIF(btrim(p_notes), ''), 'Remetente proprio',
    false, false, v_caller, now()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_create_own_sender(text, text, text) TO authenticated;

-- Ver a lista de todos os remetentes também é permissão.
-- Mantém exatamente as colunas que o painel já consome.
CREATE OR REPLACE FUNCTION public.admin_list_senders()
RETURNS TABLE (
  id uuid, user_id uuid, sender_name text, phone_number text, status text,
  justification text, review_notes text, reviewed_at timestamptz,
  is_default boolean, is_system_default boolean, created_at timestamptz,
  owner_name text, owner_company text, owner_type public.user_type
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT s.id, s.user_id, s.sender_name, s.phone_number, s.status,
         s.justification, s.review_notes, s.reviewed_at,
         s.is_default, s.is_system_default, s.created_at,
         p.full_name, p.company_name, p.user_type
  FROM public.user_senders s
  LEFT JOIN public.profiles p ON p.user_id = s.user_id
  WHERE public.has_permission('senders.view')
  ORDER BY
    CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
    s.created_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_senders() TO authenticated;

-- Aprovar continua a pedir a sua própria permissão
CREATE OR REPLACE FUNCTION public.admin_review_sender(
  p_sender_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL,
  p_phone_number text DEFAULT NULL
)
RETURNS public.user_senders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.user_senders;
BEGIN
  IF v_caller IS NULL OR NOT public.has_permission('senders.review') THEN
    RAISE EXCEPTION 'Sem permissao para aprovar remetentes.';
  END IF;

  IF p_status NOT IN ('pending', 'approved', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Estado invalido: %', p_status;
  END IF;

  UPDATE public.user_senders
  SET status = p_status,
      review_notes = COALESCE(NULLIF(btrim(p_review_notes), ''), review_notes),
      phone_number = COALESCE(NULLIF(btrim(p_phone_number), ''), phone_number),
      reviewed_by = v_caller,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_sender_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Remetente nao encontrado';
  END IF;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_review_sender(uuid, text, text, text) TO authenticated;

-- ---------------------------------------------------------------------
-- A nova permissão entra nos conjuntos padrão de quem já aprovava
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.default_permissions(p_role text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CASE p_role
    WHEN 'comercial' THEN ARRAY[
      'tenants.view', 'tenants.create', 'plans.view',
      'licenses.view', 'licenses.review', 'credits.grant'
    ]
    WHEN 'gestor' THEN ARRAY[
      'tenants.view', 'tenants.create', 'tenants.toggle',
      'senders.view', 'senders.create', 'senders.review', 'plans.view',
      'licenses.view', 'licenses.review', 'credits.grant',
      'support.view', 'support.reply', 'messages.view'
    ]
    WHEN 'suporte' THEN ARRAY[
      'tenants.view', 'support.view', 'support.reply',
      'messages.view', 'senders.view'
    ]
    WHEN 'operacoes' THEN ARRAY[
      'tenants.view', 'senders.view', 'senders.create', 'senders.review',
      'keywords.manage', 'messages.view', 'support.view'
    ]
    ELSE ARRAY[]::text[]
  END;
$fn$;
