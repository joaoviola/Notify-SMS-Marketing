-- ---------------------------------------------------------------------
-- Rasto da equipe, para o super admin
--
-- Quem entrou e quando, o que enviou e com que remetente, que remetentes
-- criou, que créditos moveu, que chamados respondeu. Tudo numa linha do
-- tempo só, porque auditar em cinco telas diferentes ninguém faz.
--
-- Só o super admin lê. A equipe não vê o rasto dos colegas nem o seu.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_staff_activity(
  p_user_id uuid DEFAULT NULL,
  p_days integer DEFAULT 30,
  p_limit integer DEFAULT 300
)
RETURNS TABLE (
  quando timestamptz,
  ator_id uuid,
  ator text,
  funcao text,
  acao text,
  detalhe text,
  remetente text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_desde timestamptz := now() - make_interval(days => GREATEST(COALESCE(p_days, 30), 1));
BEGIN
  IF NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin consulta o rasto da equipe';
  END IF;

  RETURN QUERY
  WITH equipe AS (
    SELECT pr.user_id, pr.full_name,
           CASE WHEN pr.user_type = 'super_admin' THEN 'Administração'
                ELSE COALESCE(initcap(pr.staff_role), 'Equipe') END AS funcao
    FROM public.profiles pr
    WHERE (pr.staff_role IS NOT NULL OR pr.user_type IN ('admin', 'super_admin'))
      AND (p_user_id IS NULL OR pr.user_id = p_user_id)
  ),
  eventos AS (
    -- Entrada no sistema
    SELECT a.created_at AS quando,
           (a.payload->>'actor_id')::uuid AS ator_id,
           'Entrou no sistema'::text AS acao,
           COALESCE(a.payload->>'actor_username', '')::text AS detalhe,
           NULL::text AS remetente
    FROM auth.audit_log_entries a
    WHERE a.created_at > v_desde
      AND a.payload->>'action' = 'login'
      AND (a.payload->>'actor_id') ~ '^[0-9a-f-]{36}$'

    UNION ALL
    -- Mensagens enviadas
    SELECT m.created_at, m.user_id,
           'Enviou mensagem',
           left(m.message_text, 90) || ' (' || m.status || ')',
           COALESCE(m.sender_name, '—')
    FROM public.sms_messages m
    WHERE m.created_at > v_desde

    UNION ALL
    -- Remetentes criados
    SELECT s.created_at, COALESCE(s.reviewed_by, s.user_id),
           'Criou remetente',
           s.sender_name || ' · ' || s.status
             || CASE WHEN s.is_system_default THEN ' · padrão do sistema' ELSE '' END,
           s.sender_name
    FROM public.user_senders s
    WHERE s.created_at > v_desde

    UNION ALL
    -- Movimentos de crédito
    SELECT c.created_at, c.user_id,
           CASE WHEN c.change_amount >= 0 THEN 'Recebeu crédito' ELSE 'Gastou crédito' END,
           abs(c.change_amount)::text || ' · ' || COALESCE(c.change_reason, 'sem motivo'),
           NULL
    FROM public.credit_logs c
    WHERE c.created_at > v_desde

    UNION ALL
    -- Respostas no suporte
    SELECT sm.created_at, sm.author_id,
           'Respondeu no suporte',
           left(sm.body, 90),
           NULL
    FROM public.support_messages sm
    WHERE sm.created_at > v_desde AND sm.is_staff
  )
  SELECT e.quando, e.ator_id, COALESCE(q.full_name, 'Desconhecido'), q.funcao,
         e.acao, e.detalhe, e.remetente
  FROM eventos e
  JOIN equipe q ON q.user_id = e.ator_id
  ORDER BY e.quando DESC
  LIMIT GREATEST(COALESCE(p_limit, 300), 1);
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_staff_activity(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_staff_activity(uuid, integer, integer) TO authenticated;
