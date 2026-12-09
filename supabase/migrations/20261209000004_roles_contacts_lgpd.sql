-- =====================================================================
-- 1. Super admin cria e atribui remetentes; remetente padrao do sistema
-- 2. Apagar um grupo apaga os contatos que so pertenciam a ele
-- 3. Pedidos de exclusao de dados (LGPD)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Remetentes
-- ---------------------------------------------------------------------

ALTER TABLE public.user_senders
  ADD COLUMN IF NOT EXISTS is_system_default boolean NOT NULL DEFAULT false;

-- So pode existir um remetente padrao do sistema
CREATE UNIQUE INDEX IF NOT EXISTS user_senders_system_default_idx
  ON public.user_senders (is_system_default)
  WHERE is_system_default;

-- Super admin cria um remetente ja aprovado e atribui a um tenant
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
  v_is_super boolean;
  v_is_admin boolean;
  v_name text := btrim(COALESCE(p_sender_name, ''));
  v_row public.user_senders;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  v_is_super := public.check_user_role(v_caller, 'super_admin');
  v_is_admin := public.check_user_role(v_caller, 'admin');

  IF NOT v_is_super AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Nome do remetente obrigatorio';
  END IF;

  IF p_status NOT IN ('approved', 'pending', 'rejected', 'suspended') THEN
    RAISE EXCEPTION 'Status invalido: %', p_status;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'Usuario de destino nao encontrado';
  END IF;

  -- Admin comum so atribui aos tenants que criou (ou a si proprio)
  IF NOT v_is_super AND p_user_id <> v_caller AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_id = p_user_id AND created_by = v_caller
  ) THEN
    RAISE EXCEPTION 'Permissao negada para este tenant';
  END IF;

  INSERT INTO public.user_senders (
    user_id, sender_name, phone_number, status, review_notes, reviewed_by, reviewed_at
  )
  VALUES (
    p_user_id, v_name, NULLIF(btrim(p_phone_number), ''), p_status,
    NULLIF(btrim(p_review_notes), ''), v_caller, now()
  )
  ON CONFLICT (user_id, sender_name) DO UPDATE SET
    phone_number = COALESCE(NULLIF(btrim(p_phone_number), ''), user_senders.phone_number),
    status = p_status,
    review_notes = NULLIF(btrim(p_review_notes), ''),
    reviewed_by = v_caller,
    reviewed_at = now(),
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_create_sender(uuid, text, text, text, text) TO authenticated;

-- Marca (ou desmarca) o remetente padrao do sistema, disponivel a todos os tenants
CREATE OR REPLACE FUNCTION public.admin_set_system_default_sender(
  p_sender_id uuid,
  p_enabled boolean DEFAULT true
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin define o remetente padrao do sistema';
  END IF;

  IF p_enabled THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_senders WHERE id = p_sender_id AND status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Apenas um remetente aprovado pode ser padrao do sistema';
    END IF;

    UPDATE public.user_senders
    SET is_system_default = false, updated_at = now()
    WHERE is_system_default = true AND id <> p_sender_id;
  END IF;

  UPDATE public.user_senders
  SET is_system_default = p_enabled, updated_at = now()
  WHERE id = p_sender_id;

  RETURN FOUND;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_set_system_default_sender(uuid, boolean) TO authenticated;

-- Remetentes que o tenant pode usar num envio:
-- os seus aprovados + o padrao do sistema, se houver.
CREATE OR REPLACE FUNCTION public.get_usable_senders()
RETURNS TABLE (
  id uuid,
  sender_name text,
  phone_number text,
  is_default boolean,
  is_system_default boolean,
  owned boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT s.id, s.sender_name, s.phone_number, s.is_default, s.is_system_default,
         (s.user_id = auth.uid()) AS owned
  FROM public.user_senders s
  WHERE s.status = 'approved'
    AND (s.user_id = auth.uid() OR s.is_system_default = true)
  ORDER BY (s.user_id = auth.uid()) DESC, s.is_default DESC, s.sender_name;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_usable_senders() TO authenticated;

-- Resolve o remetente efetivo no envio (usado pelo service_role nas Edge Functions)
CREATE OR REPLACE FUNCTION public.resolve_sender(p_user_id uuid, p_sender_name text)
RETURNS public.user_senders
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT *
  FROM public.user_senders
  WHERE sender_name = p_sender_name
    AND (user_id = p_user_id OR is_system_default = true)
  ORDER BY (user_id = p_user_id) DESC
  LIMIT 1;
$fn$;

REVOKE ALL ON FUNCTION public.resolve_sender(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_sender(uuid, text) TO service_role;

-- admin_list_senders passa a expor o padrao do sistema
DROP FUNCTION IF EXISTS public.admin_list_senders();
CREATE OR REPLACE FUNCTION public.admin_list_senders()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  sender_name text,
  phone_number text,
  status text,
  justification text,
  review_notes text,
  reviewed_at timestamptz,
  is_default boolean,
  is_system_default boolean,
  created_at timestamptz,
  owner_name text,
  owner_company text,
  owner_type public.user_type
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    s.id, s.user_id, s.sender_name, s.phone_number, s.status, s.justification,
    s.review_notes, s.reviewed_at, s.is_default, s.is_system_default, s.created_at,
    p.full_name, p.company_name, p.user_type
  FROM public.user_senders s
  JOIN public.profiles p ON p.user_id = s.user_id
  WHERE public.check_user_role(auth.uid(), 'super_admin')
     OR (public.check_user_role(auth.uid(), 'admin') AND p.created_by = auth.uid())
  ORDER BY
    CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
    s.created_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_senders() TO authenticated;

-- ---------------------------------------------------------------------
-- 2. Apagar grupo apaga os contatos que so viviam nele
-- ---------------------------------------------------------------------

-- Roda BEFORE DELETE: nesse momento as associacoes ainda existem.
-- Contatos que tambem estao noutro grupo sao preservados.
CREATE OR REPLACE FUNCTION public.cleanup_group_contacts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  DELETE FROM public.contacts c
  WHERE c.user_id = OLD.user_id
    AND c.id IN (
      SELECT contact_id FROM public.contact_group_members WHERE group_id = OLD.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.contact_group_members m
      WHERE m.contact_id = c.id AND m.group_id <> OLD.id
    );
  RETURN OLD;
END;
$fn$;

DROP TRIGGER IF EXISTS cleanup_group_contacts_trigger ON public.contact_groups;
CREATE TRIGGER cleanup_group_contacts_trigger
  BEFORE DELETE ON public.contact_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_group_contacts();

-- Exclusao em massa com confirmacao de posse
CREATE OR REPLACE FUNCTION public.delete_contacts_bulk(p_contact_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_deleted integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF p_contact_ids IS NULL OR array_length(p_contact_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  DELETE FROM public.contacts
  WHERE id = ANY(p_contact_ids)
    AND user_id = v_user_id;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.delete_contacts_bulk(uuid[]) TO authenticated;

-- ---------------------------------------------------------------------
-- 3. LGPD: pedidos de exclusao de dados
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.data_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  completed_at timestamptz,
  -- Resumo do que foi apagado, mantido como prova de execucao do pedido
  deletion_report jsonb,
  CONSTRAINT data_deletion_requests_status_check
    CHECK (status IN ('pending', 'approved', 'rejected', 'completed'))
);

-- Um pedido aberto por usuario de cada vez
CREATE UNIQUE INDEX IF NOT EXISTS data_deletion_requests_open_idx
  ON public.data_deletion_requests (user_id)
  WHERE status IN ('pending', 'approved');

ALTER TABLE public.data_deletion_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deletion_requests_select" ON public.data_deletion_requests;
CREATE POLICY "deletion_requests_select" ON public.data_deletion_requests
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

-- Inventario dos dados pessoais guardados de um usuario
CREATE OR REPLACE FUNCTION public.get_personal_data_summary(p_user_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_target uuid := COALESCE(p_user_id, auth.uid());
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF v_target <> v_caller AND NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  RETURN jsonb_build_object(
    'user_id', v_target,
    'contatos', (SELECT count(*) FROM public.contacts WHERE user_id = v_target),
    'grupos', (SELECT count(*) FROM public.contact_groups WHERE user_id = v_target),
    'mensagens', (SELECT count(*) FROM public.sms_messages WHERE user_id = v_target),
    'notificacoes', (SELECT count(*) FROM public.notifications WHERE user_id = v_target),
    'remetentes', (SELECT count(*) FROM public.user_senders WHERE user_id = v_target),
    'webhooks', (SELECT count(*) FROM public.webhook_templates WHERE user_id = v_target),
    'movimentos_credito', (SELECT count(*) FROM public.credit_logs WHERE user_id = v_target),
    'bloqueios_registados', (SELECT count(*) FROM public.blocked_message_logs WHERE user_id = v_target)
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_personal_data_summary(uuid) TO authenticated;

-- Usuario pede a exclusao total dos seus dados
CREATE OR REPLACE FUNCTION public.request_data_deletion(p_reason text DEFAULT NULL)
RETURNS public.data_deletion_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_row public.data_deletion_requests;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.data_deletion_requests
    WHERE user_id = v_user_id AND status IN ('pending', 'approved')
  ) THEN
    RAISE EXCEPTION 'Ja existe um pedido de exclusao em andamento';
  END IF;

  INSERT INTO public.data_deletion_requests (user_id, reason)
  VALUES (v_user_id, NULLIF(btrim(p_reason), ''))
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.request_data_deletion(text) TO authenticated;

-- Usuario pode desistir enquanto estiver pendente
CREATE OR REPLACE FUNCTION public.cancel_data_deletion()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  DELETE FROM public.data_deletion_requests
  WHERE user_id = v_user_id AND status = 'pending';

  RETURN FOUND;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.cancel_data_deletion() TO authenticated;

-- Lista para o painel do super admin
CREATE OR REPLACE FUNCTION public.admin_list_deletion_requests()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  status text,
  reason text,
  requested_at timestamptz,
  reviewed_at timestamptz,
  review_notes text,
  completed_at timestamptz,
  deletion_report jsonb,
  owner_name text,
  owner_company text,
  owner_email text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    r.id, r.user_id, r.status, r.reason, r.requested_at, r.reviewed_at,
    r.review_notes, r.completed_at, r.deletion_report,
    p.full_name, p.company_name, u.email::text
  FROM public.data_deletion_requests r
  JOIN public.profiles p ON p.user_id = r.user_id
  JOIN auth.users u ON u.id = r.user_id
  WHERE public.check_user_role(auth.uid(), 'super_admin')
  ORDER BY
    CASE r.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
    r.requested_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_deletion_requests() TO authenticated;

-- Super admin aprova, rejeita ou executa o pedido.
-- Executar apaga os dados pessoais do tenant e guarda o relatorio do que saiu.
CREATE OR REPLACE FUNCTION public.admin_review_deletion_request(
  p_request_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL
)
RETURNS public.data_deletion_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.data_deletion_requests;
  v_target uuid;
  v_report jsonb;
BEGIN
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin trata pedidos de exclusao';
  END IF;

  IF p_status NOT IN ('approved', 'rejected', 'completed') THEN
    RAISE EXCEPTION 'Status invalido: %', p_status;
  END IF;

  SELECT user_id INTO v_target FROM public.data_deletion_requests WHERE id = p_request_id;
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'Pedido nao encontrado';
  END IF;

  IF p_status = 'completed' THEN
    -- Fotografia do que existia, para comprovar o atendimento do pedido
    v_report := public.get_personal_data_summary(v_target);

    DELETE FROM public.contacts WHERE user_id = v_target;
    DELETE FROM public.contact_groups WHERE user_id = v_target;
    DELETE FROM public.sms_messages WHERE user_id = v_target;
    DELETE FROM public.notifications WHERE user_id = v_target;
    DELETE FROM public.webhook_templates WHERE user_id = v_target;
    DELETE FROM public.blocked_message_logs WHERE user_id = v_target;
    DELETE FROM public.user_senders WHERE user_id = v_target;
    DELETE FROM public.provider_credentials WHERE user_id = v_target;

    -- Historico financeiro e anonimizado em vez de apagado: o saldo movimentado
    -- precisa continuar auditavel, mas sem descricao que identifique alguem.
    UPDATE public.credit_logs
    SET change_reason = 'Registo anonimizado por pedido LGPD'
    WHERE user_id = v_target;

    -- O perfil perde os dados pessoais e a conta fica desativada
    UPDATE public.profiles
    SET full_name = 'Conta removida',
        company_name = NULL,
        phone = NULL,
        ombala_token = NULL,
        is_active = false,
        updated_at = now()
    WHERE user_id = v_target;

    UPDATE public.data_deletion_requests
    SET status = 'completed',
        reviewed_by = v_caller,
        reviewed_at = COALESCE(reviewed_at, now()),
        review_notes = COALESCE(NULLIF(btrim(p_review_notes), ''), review_notes),
        completed_at = now(),
        deletion_report = v_report
    WHERE id = p_request_id
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.data_deletion_requests
    SET status = p_status,
        reviewed_by = v_caller,
        reviewed_at = now(),
        review_notes = NULLIF(btrim(p_review_notes), '')
    WHERE id = p_request_id
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_review_deletion_request(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. Ficha completa de um usuario para o painel administrativo
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_user_detail(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_profile public.profiles;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Usuario nao encontrado';
  END IF;

  IF p_user_id <> v_caller
     AND NOT public.check_user_role(v_caller, 'super_admin')
     AND NOT (public.check_user_role(v_caller, 'admin') AND v_profile.created_by = v_caller) THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'user_id', v_profile.user_id,
      'full_name', v_profile.full_name,
      'company_name', v_profile.company_name,
      'phone', v_profile.phone,
      'user_type', v_profile.user_type,
      'is_active', v_profile.is_active,
      'created_at', v_profile.created_at,
      'email', (SELECT email::text FROM auth.users WHERE id = p_user_id)
    ),
    'credits', jsonb_build_object(
      'balance', (SELECT COALESCE(balance, 0) FROM public.tenant_credits WHERE user_id = p_user_id),
      'spent_30d', (
        SELECT COALESCE(sum(abs(change_amount)), 0) FROM public.credit_logs
        WHERE user_id = p_user_id AND change_amount < 0 AND created_at > now() - interval '30 days'
      )
    ),
    'messages', jsonb_build_object(
      'total', (SELECT count(*) FROM public.sms_messages WHERE user_id = p_user_id),
      'delivered', (SELECT count(*) FROM public.sms_messages WHERE user_id = p_user_id AND status = 'delivered'),
      'failed', (SELECT count(*) FROM public.sms_messages WHERE user_id = p_user_id AND status IN ('failed','undelivered')),
      'scheduled', (SELECT count(*) FROM public.sms_messages WHERE user_id = p_user_id AND status = 'scheduled'),
      'blocked', (SELECT count(*) FROM public.blocked_message_logs WHERE user_id = p_user_id),
      'last_sent_at', (SELECT max(sent_at) FROM public.sms_messages WHERE user_id = p_user_id)
    ),
    'senders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id, 'sender_name', s.sender_name, 'phone_number', s.phone_number,
        'status', s.status, 'is_default', s.is_default,
        'is_system_default', s.is_system_default, 'created_at', s.created_at
      ) ORDER BY s.created_at DESC)
      FROM public.user_senders s WHERE s.user_id = p_user_id
    ), '[]'::jsonb),
    'contacts', jsonb_build_object(
      'total', (SELECT count(*) FROM public.contacts WHERE user_id = p_user_id),
      'groups', (SELECT count(*) FROM public.contact_groups WHERE user_id = p_user_id)
    ),
    'webhooks', jsonb_build_object(
      'total', (SELECT count(*) FROM public.webhook_templates WHERE user_id = p_user_id),
      'active', (SELECT count(*) FROM public.webhook_templates WHERE user_id = p_user_id AND is_active)
    ),
    'recent_messages', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'recipient', m.recipients[1], 'sender_name', m.sender_name,
        'status', m.status, 'message_text', left(m.message_text, 80), 'created_at', m.created_at
      ) ORDER BY m.created_at DESC)
      FROM (
        SELECT * FROM public.sms_messages
        WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 10
      ) m
    ), '[]'::jsonb),
    'deletion_request', (
      SELECT jsonb_build_object('id', r.id, 'status', r.status, 'requested_at', r.requested_at)
      FROM public.data_deletion_requests r
      WHERE r.user_id = p_user_id
      ORDER BY r.requested_at DESC LIMIT 1
    )
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_get_user_detail(uuid) TO authenticated;
