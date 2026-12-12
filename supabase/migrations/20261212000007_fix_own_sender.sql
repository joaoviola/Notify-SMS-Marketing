-- user_senders não tem "notes": a coluna de texto livre é "justification",
-- e "review_notes" é da análise. A versão anterior falhava em execução.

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
    user_id, sender_name, phone_number, status, justification, review_notes,
    is_default, is_system_default, reviewed_by, reviewed_at
  )
  VALUES (
    v_caller, btrim(p_sender_name), NULLIF(btrim(p_phone_number), ''),
    'approved', NULLIF(btrim(p_notes), ''), 'Remetente proprio da administracao',
    false, false, v_caller, now()
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_create_own_sender(text, text, text) TO authenticated;
