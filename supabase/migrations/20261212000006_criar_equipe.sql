-- ---------------------------------------------------------------------
-- Criar membro de equipe, e remetente pessoal do super admin
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. Promove uma conta recém-criada a membro de equipe
--
-- O fluxo antigo só sabia "dar acesso" a uma conta que já existisse — a
-- pessoa tinha de ser cadastrada como cliente primeiro, e depois
-- promovida. Agora a criação é um gesto só: a conta nasce já como
-- equipe, com função e permissões.
--
-- A conta em si é criada pelo signUp no cliente (como em Criar Usuário),
-- porque só ali temos como definir a senha. Esta função faz o resto num
-- passo atômico.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_setup_staff_member(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_staff_role text,
  p_permissions text[] DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.profiles;
BEGIN
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin cria equipe';
  END IF;

  IF p_staff_role NOT IN ('comercial', 'gestor', 'suporte', 'operacoes') THEN
    RAISE EXCEPTION 'Funcao invalida: %', p_staff_role;
  END IF;

  UPDATE public.profiles
  SET full_name   = COALESCE(NULLIF(btrim(p_full_name), ''), full_name),
      phone       = NULLIF(btrim(p_phone), ''),
      staff_role  = p_staff_role,
      permissions = COALESCE(p_permissions, '{}'),
      user_type   = 'admin'::public.user_type,
      created_by  = v_caller,
      is_active   = true,
      updated_at  = now()
  WHERE user_id = p_user_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Conta nao encontrada';
  END IF;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_setup_staff_member(uuid, text, text, text, text[]) TO authenticated;

-- ---------------------------------------------------------------------
-- 2. Remetente pessoal: do super admin, para uso dele
--
-- admin_create_sender atribui a um inquilino ou marca como padrão do
-- sistema. Faltava o caso do meio: o super admin querer um remetente só
-- para os envios dele, sem virar padrão de ninguém.
-- ---------------------------------------------------------------------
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
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin cria remetente proprio';
  END IF;

  IF COALESCE(btrim(p_sender_name), '') = '' THEN
    RAISE EXCEPTION 'De um nome ao remetente';
  END IF;

  -- Nasce aprovado: quem cria é quem aprova, não há a quem pedir
  INSERT INTO public.user_senders (
    user_id, sender_name, phone_number, status, notes,
    is_default, is_system_default, reviewed_by, reviewed_at
  )
  VALUES (
    v_caller, btrim(p_sender_name), NULLIF(btrim(p_phone_number), ''),
    'approved', NULLIF(btrim(p_notes), ''),
    false, false, v_caller, now()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_create_own_sender(text, text, text) TO authenticated;
