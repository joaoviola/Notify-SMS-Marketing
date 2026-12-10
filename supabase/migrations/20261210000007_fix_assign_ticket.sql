-- support_tickets não tem updated_at: a coluna de atividade é last_reply_at.
-- A versão anterior de assign_support_ticket falhava em tempo de execução.

CREATE OR REPLACE FUNCTION public.assign_support_ticket(
  p_ticket_id uuid,
  p_assignee_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_super boolean;
  v_destino_e_equipe boolean;
  v_nome text;
BEGIN
  IF v_caller IS NULL OR NOT public.has_permission('support.reply') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  v_super := public.check_user_role(v_caller, 'super_admin');

  IF p_assignee_id IS NULL THEN
    IF NOT v_super THEN
      RAISE EXCEPTION 'Apenas a administracao devolve um caso para a fila';
    END IF;
    UPDATE public.support_tickets
    SET assigned_to = NULL
    WHERE id = p_ticket_id;
    RETURN;
  END IF;

  -- Pegar para si é livre; passar para outra pessoa é do super admin
  IF p_assignee_id <> v_caller AND NOT v_super THEN
    RAISE EXCEPTION 'Apenas a administracao transfere um caso para outra pessoa';
  END IF;

  SELECT full_name,
         (staff_role IS NOT NULL OR user_type IN ('admin', 'super_admin'))
    INTO v_nome, v_destino_e_equipe
  FROM public.profiles WHERE user_id = p_assignee_id;

  IF NOT COALESCE(v_destino_e_equipe, false) THEN
    RAISE EXCEPTION 'So e possivel atribuir a alguem da equipe';
  END IF;

  UPDATE public.support_tickets
  SET assigned_to = p_assignee_id,
      status = CASE WHEN status = 'aberto' THEN 'em_andamento' ELSE status END,
      last_reply_at = now()
  WHERE id = p_ticket_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chamado nao encontrado';
  END IF;

  -- Deixa rastro na conversa, para o cliente e para a equipe
  INSERT INTO public.support_messages (ticket_id, author_id, body, is_staff)
  VALUES (
    p_ticket_id, v_caller,
    CASE WHEN p_assignee_id = v_caller
      THEN COALESCE(v_nome, 'A equipe') || ' assumiu o atendimento.'
      ELSE 'Atendimento transferido para ' || COALESCE(v_nome, 'outra pessoa da equipe') || '.'
    END,
    true
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.assign_support_ticket(uuid, uuid) TO authenticated;
