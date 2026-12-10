-- =====================================================================
-- RLS e operações de planos, licenças, suporte e chaves de API.
-- =====================================================================

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.license_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- Planos: todos veem os públicos ativos; só quem tem permissão escreve
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "plans_select" ON public.plans;
CREATE POLICY "plans_select" ON public.plans
  FOR SELECT TO authenticated
  USING (
    (is_active AND is_public)
    OR public.has_permission('plans.view')
  );

DROP POLICY IF EXISTS "plans_write" ON public.plans;
CREATE POLICY "plans_write" ON public.plans
  FOR ALL TO authenticated
  USING (public.check_user_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.check_user_role(auth.uid(), 'super_admin'));

-- ---------------------------------------------------------------------
-- Assinaturas: o tenant vê a sua; a equipe vê todas
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "subscriptions_select" ON public.tenant_subscriptions;
CREATE POLICY "subscriptions_select" ON public.tenant_subscriptions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_permission('tenants.view'));

-- ---------------------------------------------------------------------
-- Pedidos de licença
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "license_requests_select" ON public.license_requests;
CREATE POLICY "license_requests_select" ON public.license_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_permission('licenses.view'));

DROP POLICY IF EXISTS "license_requests_insert" ON public.license_requests;
CREATE POLICY "license_requests_insert" ON public.license_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- O tenant só pode cancelar o próprio pedido pendente
DROP POLICY IF EXISTS "license_requests_cancel" ON public.license_requests;
CREATE POLICY "license_requests_cancel" ON public.license_requests
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND status = 'pending');

-- ---------------------------------------------------------------------
-- Suporte
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "tickets_select" ON public.support_tickets;
CREATE POLICY "tickets_select" ON public.support_tickets
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.has_permission('support.view'));

DROP POLICY IF EXISTS "tickets_insert" ON public.support_tickets;
CREATE POLICY "tickets_insert" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "tickets_update" ON public.support_tickets;
CREATE POLICY "tickets_update" ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.has_permission('support.reply'))
  WITH CHECK (auth.uid() = user_id OR public.has_permission('support.reply'));

DROP POLICY IF EXISTS "support_messages_select" ON public.support_messages;
CREATE POLICY "support_messages_select" ON public.support_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_messages.ticket_id
        AND (t.user_id = auth.uid() OR public.has_permission('support.view'))
    )
  );

DROP POLICY IF EXISTS "support_messages_insert" ON public.support_messages;
CREATE POLICY "support_messages_insert" ON public.support_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    AND EXISTS (
      SELECT 1 FROM public.support_tickets t
      WHERE t.id = support_messages.ticket_id
        AND (t.user_id = auth.uid() OR public.has_permission('support.reply'))
    )
  );

-- ---------------------------------------------------------------------
-- Chaves de API: só o dono. O hash nunca é exposto por SELECT direto.
-- ---------------------------------------------------------------------
DROP POLICY IF EXISTS "api_keys_select" ON public.api_keys;
CREATE POLICY "api_keys_select" ON public.api_keys
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "api_keys_update" ON public.api_keys;
CREATE POLICY "api_keys_update" ON public.api_keys
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "api_keys_delete" ON public.api_keys;
CREATE POLICY "api_keys_delete" ON public.api_keys
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------
-- Pedido de licença / crédito
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_license(
  p_plan_id uuid DEFAULT NULL,
  p_requested_credits integer DEFAULT NULL,
  p_contact_phone text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS public.license_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_row public.license_requests;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF p_plan_id IS NULL AND COALESCE(p_requested_credits, 0) <= 0 THEN
    RAISE EXCEPTION 'Escolha um plano ou informe a quantidade de creditos';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.license_requests
    WHERE user_id = v_user_id AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'Ja existe um pedido em analise';
  END IF;

  INSERT INTO public.license_requests (
    user_id, plan_id, requested_credits, contact_phone, note
  )
  VALUES (
    v_user_id, p_plan_id, p_requested_credits,
    NULLIF(btrim(p_contact_phone), ''), NULLIF(btrim(p_note), '')
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.request_license(uuid, integer, text, text) TO authenticated;

-- Lista para o painel administrativo, com dados do solicitante
CREATE OR REPLACE FUNCTION public.admin_list_license_requests()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  plan_id uuid,
  plan_name text,
  requested_credits integer,
  contact_phone text,
  note text,
  status text,
  review_notes text,
  granted_credits integer,
  reviewed_at timestamptz,
  created_at timestamptz,
  owner_name text,
  owner_company text,
  owner_email text,
  owner_balance numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    r.id, r.user_id, r.plan_id, p.name, r.requested_credits, r.contact_phone,
    r.note, r.status, r.review_notes, r.granted_credits, r.reviewed_at, r.created_at,
    pr.full_name, pr.company_name, u.email::text,
    COALESCE(c.balance, 0)
  FROM public.license_requests r
  LEFT JOIN public.plans p ON p.id = r.plan_id
  JOIN public.profiles pr ON pr.user_id = r.user_id
  JOIN auth.users u ON u.id = r.user_id
  LEFT JOIN public.tenant_credits c ON c.user_id = r.user_id
  WHERE public.has_permission('licenses.view')
  ORDER BY
    CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,
    r.created_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_license_requests() TO authenticated;

-- Aprovar credita e ativa a assinatura; rejeitar apenas registra
CREATE OR REPLACE FUNCTION public.admin_review_license_request(
  p_request_id uuid,
  p_status text,
  p_granted_credits integer DEFAULT NULL,
  p_review_notes text DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS public.license_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.license_requests;
  v_plan public.plans;
  v_credits integer;
  v_balance numeric;
BEGIN
  IF NOT public.has_permission('licenses.review') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  IF p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Status invalido: %', p_status;
  END IF;

  SELECT * INTO v_row FROM public.license_requests WHERE id = p_request_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Pedido nao encontrado';
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'Este pedido ja foi tratado';
  END IF;

  IF p_status = 'approved' THEN
    SELECT * INTO v_plan FROM public.plans WHERE id = v_row.plan_id;

    -- Créditos: o informado na aprovação, senão os do plano, senão o pedido
    v_credits := COALESCE(
      NULLIF(p_granted_credits, 0),
      NULLIF(v_plan.included_credits, 0),
      v_row.requested_credits,
      0
    );

    IF v_credits > 0 THEN
      INSERT INTO public.tenant_credits (user_id, balance, updated_at)
      VALUES (v_row.user_id, v_credits, now())
      ON CONFLICT (user_id) DO UPDATE
        SET balance = tenant_credits.balance + v_credits, updated_at = now()
      RETURNING balance INTO v_balance;

      INSERT INTO public.credit_logs (user_id, balance, change_amount, change_reason)
      VALUES (
        v_row.user_id, v_balance, v_credits,
        COALESCE('Licenca aprovada: ' || v_plan.name, 'Creditos aprovados')
      );
    END IF;

    -- Troca a assinatura ativa pela nova
    IF v_row.plan_id IS NOT NULL THEN
      UPDATE public.tenant_subscriptions
      SET status = 'cancelled'
      WHERE user_id = v_row.user_id AND status = 'active';

      INSERT INTO public.tenant_subscriptions (
        user_id, plan_id, status, expires_at, granted_by
      )
      VALUES (v_row.user_id, v_row.plan_id, 'active', p_expires_at, v_caller);
    END IF;
  END IF;

  UPDATE public.license_requests
  SET status = p_status,
      reviewed_by = v_caller,
      reviewed_at = now(),
      review_notes = NULLIF(btrim(p_review_notes), ''),
      granted_credits = CASE WHEN p_status = 'approved' THEN v_credits ELSE NULL END
  WHERE id = p_request_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_review_license_request(uuid, text, integer, text, timestamptz)
  TO authenticated;

-- Plano e limites efetivos do tenant, para o frontend saber o que liberar
CREATE OR REPLACE FUNCTION public.get_my_plan()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_sub public.tenant_subscriptions;
  v_plan public.plans;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  SELECT * INTO v_sub
  FROM public.tenant_subscriptions
  WHERE user_id = v_user_id AND status = 'active'
  ORDER BY started_at DESC LIMIT 1;

  IF v_sub.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.plans WHERE id = v_sub.plan_id;
  END IF;

  RETURN jsonb_build_object(
    'has_plan', v_plan.id IS NOT NULL,
    'plan_name', v_plan.name,
    'plan_slug', v_plan.slug,
    'features', COALESCE(to_jsonb(v_plan.features), '[]'::jsonb),
    'limits', COALESCE(v_plan.limits, '{}'::jsonb),
    'expires_at', v_sub.expires_at,
    'balance', (SELECT COALESCE(balance, 0) FROM public.tenant_credits WHERE user_id = v_user_id),
    'usage', jsonb_build_object(
      'forms', (SELECT count(*) FROM public.funnels WHERE user_id = v_user_id),
      'contacts', (SELECT count(*) FROM public.contacts WHERE user_id = v_user_id),
      'senders', (SELECT count(*) FROM public.user_senders WHERE user_id = v_user_id),
      'webhooks', (SELECT count(*) FROM public.webhook_templates WHERE user_id = v_user_id),
      'api_keys', (SELECT count(*) FROM public.api_keys WHERE user_id = v_user_id AND is_active)
    )
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_my_plan() TO authenticated;

-- ---------------------------------------------------------------------
-- Suporte: abrir chamado e responder
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.open_support_ticket(
  p_subject text,
  p_body text,
  p_category text DEFAULT 'duvida',
  p_priority text DEFAULT 'normal'
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_ticket public.support_tickets;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;
  IF COALESCE(btrim(p_subject), '') = '' OR COALESCE(btrim(p_body), '') = '' THEN
    RAISE EXCEPTION 'Assunto e mensagem sao obrigatorios';
  END IF;

  INSERT INTO public.support_tickets (user_id, subject, category, priority)
  VALUES (v_user_id, btrim(p_subject), p_category, p_priority)
  RETURNING * INTO v_ticket;

  INSERT INTO public.support_messages (ticket_id, author_id, body, is_staff)
  VALUES (v_ticket.id, v_user_id, btrim(p_body), false);

  RETURN v_ticket;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.open_support_ticket(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.reply_support_ticket(
  p_ticket_id uuid,
  p_body text,
  p_new_status text DEFAULT NULL
)
RETURNS public.support_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_ticket public.support_tickets;
  v_is_staff boolean;
  v_message public.support_messages;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;
  IF COALESCE(btrim(p_body), '') = '' THEN
    RAISE EXCEPTION 'A mensagem nao pode ficar vazia';
  END IF;

  SELECT * INTO v_ticket FROM public.support_tickets WHERE id = p_ticket_id;
  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Chamado nao encontrado';
  END IF;

  v_is_staff := public.has_permission('support.reply');

  IF v_ticket.user_id <> v_user_id AND NOT v_is_staff THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  INSERT INTO public.support_messages (ticket_id, author_id, body, is_staff)
  VALUES (p_ticket_id, v_user_id, btrim(p_body), v_is_staff AND v_ticket.user_id <> v_user_id)
  RETURNING * INTO v_message;

  UPDATE public.support_tickets
  SET last_reply_at = now(),
      status = COALESCE(
        p_new_status,
        -- Resposta da equipe espera o cliente; resposta do cliente reabre
        CASE WHEN v_is_staff AND v_ticket.user_id <> v_user_id
             THEN 'aguardando_cliente' ELSE 'aberto' END
      ),
      assigned_to = CASE
        WHEN v_is_staff AND v_ticket.user_id <> v_user_id THEN COALESCE(assigned_to, v_user_id)
        ELSE assigned_to
      END,
      closed_at = CASE WHEN p_new_status IN ('resolvido', 'fechado') THEN now() ELSE NULL END
  WHERE id = p_ticket_id;

  RETURN v_message;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.reply_support_ticket(uuid, text, text) TO authenticated;

-- Lista de chamados com dados do solicitante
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
  is_mine boolean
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
    t.user_id = auth.uid()
  FROM public.support_tickets t
  JOIN public.profiles p ON p.user_id = t.user_id
  JOIN auth.users u ON u.id = t.user_id
  WHERE t.user_id = auth.uid() OR public.has_permission('support.view')
  ORDER BY
    CASE t.status WHEN 'aberto' THEN 0 WHEN 'em_andamento' THEN 1
                  WHEN 'aguardando_cliente' THEN 2 ELSE 3 END,
    t.last_reply_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.list_support_tickets() TO authenticated;

-- ---------------------------------------------------------------------
-- Chaves de API
-- ---------------------------------------------------------------------

-- Cria a chave e devolve o valor em claro uma única vez
CREATE OR REPLACE FUNCTION public.create_api_key(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_key text;
  v_prefix text;
  v_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;
  IF COALESCE(btrim(p_name), '') = '' THEN
    RAISE EXCEPTION 'De um nome a chave';
  END IF;

  IF (SELECT count(*) FROM public.api_keys WHERE user_id = v_user_id AND is_active) >= 10 THEN
    RAISE EXCEPTION 'Limite de 10 chaves ativas atingido';
  END IF;

  v_key := 'nsk_' || encode(gen_random_bytes(24), 'hex');
  v_prefix := left(v_key, 12);

  INSERT INTO public.api_keys (user_id, name, key_hash, key_prefix)
  VALUES (v_user_id, btrim(p_name), encode(digest(v_key, 'sha256'), 'hex'), v_prefix)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'name', btrim(p_name), 'key', v_key, 'prefix', v_prefix);
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.create_api_key(text) TO authenticated;

-- Resolve o dono de uma chave. Exclusivo do service_role (API pública).
CREATE OR REPLACE FUNCTION public.resolve_api_key(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_row public.api_keys;
BEGIN
  SELECT * INTO v_row
  FROM public.api_keys
  WHERE key_hash = encode(digest(p_key, 'sha256'), 'hex')
    AND is_active = true;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.api_keys
  SET last_used_at = now(), request_count = request_count + 1
  WHERE id = v_row.id;

  RETURN jsonb_build_object('key_id', v_row.id, 'user_id', v_row.user_id, 'name', v_row.name);
END;
$fn$;

REVOKE ALL ON FUNCTION public.resolve_api_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_api_key(text) TO service_role;

-- ---------------------------------------------------------------------
-- Planos iniciais
-- ---------------------------------------------------------------------
INSERT INTO public.plans (name, slug, description, price, included_credits, limits, features, sort_order)
VALUES
  ('Inicial', 'inicial', 'Para quem está começando a enviar campanhas.',
   5000, 500,
   '{"max_forms": 1, "max_contacts": 1000, "max_senders": 1, "max_webhooks": 1, "max_api_keys": 1}'::jsonb,
   ARRAY['messages', 'contacts', 'scheduling'], 1),
  ('Profissional', 'profissional', 'Automações, webhooks e integração por API.',
   15000, 2000,
   '{"max_forms": 5, "max_contacts": 10000, "max_senders": 3, "max_webhooks": 5, "max_api_keys": 3}'::jsonb,
   ARRAY['messages', 'contacts', 'scheduling', 'funnels', 'webhooks', 'api'], 2),
  ('Empresarial', 'empresarial', 'Volume alto, sem limites práticos.',
   45000, 10000,
   '{"max_forms": 50, "max_contacts": 100000, "max_senders": 10, "max_webhooks": 25, "max_api_keys": 10}'::jsonb,
   ARRAY['messages', 'contacts', 'scheduling', 'funnels', 'webhooks', 'api', 'priority_support'], 3)
ON CONFLICT (slug) DO NOTHING;
