-- A equipe pode iniciar a conversa em nome de um cliente
CREATE OR REPLACE FUNCTION public.open_support_ticket(
  p_subject text,
  p_body text,
  p_category text DEFAULT 'duvida',
  p_priority text DEFAULT 'normal',
  p_target_user_id uuid DEFAULT NULL
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_author uuid := auth.uid();
  v_dono uuid;
  v_equipe boolean;
  v_ticket public.support_tickets;
BEGIN
  IF v_author IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;
  IF COALESCE(btrim(p_subject), '') = '' OR COALESCE(btrim(p_body), '') = '' THEN
    RAISE EXCEPTION 'Assunto e mensagem sao obrigatorios';
  END IF;

  v_equipe := public.has_permission('support.reply');

  -- Só quem atende pode abrir em nome de outra pessoa
  IF p_target_user_id IS NOT NULL AND p_target_user_id <> v_author THEN
    IF NOT v_equipe THEN
      RAISE EXCEPTION 'Permissao negada';
    END IF;
    v_dono := p_target_user_id;
  ELSE
    v_dono := v_author;
  END IF;

  INSERT INTO public.support_tickets (user_id, subject, category, priority, assigned_to, status)
  VALUES (
    v_dono, btrim(p_subject), p_category, p_priority,
    CASE WHEN v_dono <> v_author THEN v_author ELSE NULL END,
    CASE WHEN v_dono <> v_author THEN 'aguardando_cliente' ELSE 'aberto' END
  )
  RETURNING * INTO v_ticket;

  INSERT INTO public.support_messages (ticket_id, author_id, body, is_staff)
  VALUES (v_ticket.id, v_author, btrim(p_body), v_dono <> v_author);

  RETURN v_ticket;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.open_support_ticket(text, text, text, text, uuid) TO authenticated;
