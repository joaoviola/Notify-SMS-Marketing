-- ---------------------------------------------------------------------
-- Suporte: conversa com autor visível e transferência de caso
--
-- O cliente lia as respostas sem saber quem falou com ele, porque as
-- mensagens vinham direto da tabela e só traziam o author_id. E não havia
-- como o super admin passar um caso para outra pessoa da equipe.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. Mensagens com o nome de quem escreveu
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_ticket_messages(p_ticket_id uuid)
RETURNS TABLE (
  id uuid,
  ticket_id uuid,
  author_id uuid,
  author_name text,
  author_role text,
  is_staff boolean,
  body text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    m.id,
    m.ticket_id,
    m.author_id,
    COALESCE(p.full_name, 'Equipe') AS author_name,
    CASE
      WHEN p.user_type = 'super_admin' THEN 'Administração'
      WHEN p.staff_role IS NOT NULL THEN initcap(p.staff_role)
      ELSE 'Cliente'
    END AS author_role,
    m.is_staff,
    m.body,
    m.created_at
  FROM public.support_messages m
  JOIN public.support_tickets t ON t.id = m.ticket_id
  LEFT JOIN public.profiles p ON p.user_id = m.author_id
  WHERE m.ticket_id = p_ticket_id
    -- O dono do chamado lê o seu; a equipe lê os que pode ver
    AND (t.user_id = auth.uid() OR public.has_permission('support.view'))
  ORDER BY m.created_at;
$fn$;

GRANT EXECUTE ON FUNCTION public.list_ticket_messages(uuid) TO authenticated;

-- ---------------------------------------------------------------------
-- 2. A lista de chamados diz quem está com o caso
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.list_support_tickets();

CREATE OR REPLACE FUNCTION public.list_support_tickets()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  subject text,
  category text,
  priority text,
  status text,
  last_reply_at timestamptz,
  created_at timestamptz,
  owner_name text,
  owner_company text,
  owner_email text,
  message_count integer,
  is_mine boolean,
  assigned_to uuid,
  assigned_name text,
  assigned_to_me boolean,
  last_message text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    t.id, t.user_id, t.subject, t.category, t.priority, t.status,
    t.last_reply_at, t.created_at,
    p.full_name, p.company_name, u.email::text,
    (SELECT count(*)::int FROM public.support_messages m WHERE m.ticket_id = t.id),
    t.user_id = auth.uid(),
    t.assigned_to,
    a.full_name,
    t.assigned_to = auth.uid(),
    (SELECT m.body FROM public.support_messages m
      WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1)
  FROM public.support_tickets t
  JOIN public.profiles p ON p.user_id = t.user_id
  JOIN auth.users u ON u.id = t.user_id
  LEFT JOIN public.profiles a ON a.user_id = t.assigned_to
  WHERE t.user_id = auth.uid() OR public.has_permission('support.view')
  ORDER BY
    CASE t.status WHEN 'aberto' THEN 0 WHEN 'em_andamento' THEN 1
                  WHEN 'aguardando_cliente' THEN 2 ELSE 3 END,
    t.last_reply_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.list_support_tickets() TO authenticated;

-- ---------------------------------------------------------------------
-- 3. Transferir o caso para outra pessoa da equipe
--
-- Quem atende pode pegar um caso para si. Passar para outra pessoa é
-- do super admin, para ninguém empurrar trabalho adiante sozinho.
-- ---------------------------------------------------------------------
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
    SET assigned_to = NULL, updated_at = now()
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
      updated_at = now()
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
