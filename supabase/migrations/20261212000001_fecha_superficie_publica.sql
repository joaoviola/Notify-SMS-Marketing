-- ---------------------------------------------------------------------
-- Fecha a superfície pública: nega por padrão, devolve o mínimo
--
-- Achado numa auditoria com a chave anon — que é pública, vai no bundle
-- do navegador e qualquer pessoa lê:
--
--   CRÍTICO  resolve_provider_credentials devolvia o auth_token do
--            provedor em texto claro a quem não tinha login. Com ele o
--            atacante envia SMS na conta da plataforma, no mundo todo.
--   CRÍTICO  refund_credits criava crédito do nada, sem autenticação.
--   CRÍTICO  debit_credits drenava o saldo de qualquer inquilino.
--
-- A causa é o padrão do Supabase: GRANT EXECUTE ON ALL FUNCTIONS TO
-- anon, authenticated. Para funções SECURITY DEFINER isso é perigoso,
-- porque elas ignoram o RLS — a única defesa é a checagem interna, e
-- essas três não tinham nenhuma.
--
-- Aqui o padrão passa a ser negar. Cada função recebe de volta apenas o
-- papel que precisa dela, e as três acima ganham também uma checagem
-- interna, para não dependerem só do GRANT.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. Nega execução a anon e authenticated em tudo que é público
-- ---------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS assinatura
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.assinatura);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. Sem login: só o que a página pública precisa de verdade
--
--    o formulário do funil, a marca na tela de login e a checagem de
--    existir super admin, que decide entre login e primeiro acesso.
-- ---------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.get_public_funnel(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_brand_settings() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_super_admin() TO anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Com login: o que o painel chama
-- ---------------------------------------------------------------------
DO $$
DECLARE
  nome text;
  nomes text[] := ARRAY[
    'admin_adjust_credits', 'admin_configure_user_profile', 'admin_create_sender',
    'admin_get_user_detail', 'admin_list_deletion_requests', 'admin_list_license_requests',
    'admin_list_senders', 'admin_list_staff', 'admin_list_staff_candidates',
    'admin_list_tenants', 'admin_review_deletion_request', 'admin_review_license_request',
    'admin_review_sender', 'admin_set_staff_role', 'admin_set_system_default_sender',
    'assign_support_ticket', 'cancel_data_deletion', 'cancel_funnel_runs',
    'check_message_keywords', 'check_user_role', 'create_api_key', 'create_funnel',
    'delete_contacts_bulk', 'effective_permissions', 'get_credit_balance',
    'get_funnel_delivery_stats', 'get_funnel_stats', 'get_funnel_variables',
    'get_last_webhook_payload', 'get_my_plan', 'get_personal_data_summary',
    'get_provider_credentials', 'get_usable_senders', 'get_webhook_variables',
    'has_permission', 'has_usable_provider', 'list_support_tickets',
    'list_ticket_messages', 'open_support_ticket', 'record_funnel_payload',
    'record_webhook_payload', 'reply_support_ticket', 'request_data_deletion',
    'request_license', 'request_sender', 'rotate_funnel_webhook_token',
    'save_provider_credentials', 'set_default_sender'
  ];
  r record;
BEGIN
  FOREACH nome IN ARRAY nomes LOOP
    FOR r IN
      SELECT p.oid::regprocedure AS assinatura
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = nome
    LOOP
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.assinatura);
    END LOOP;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 4. Só as Edge Functions (service_role) — nunca o navegador
--
--    O service_role já ignora GRANTs, então aqui basta não devolver
--    nada a anon nem a authenticated. Fica explícito para quem ler.
-- ---------------------------------------------------------------------
--   resolve_provider_credentials  credenciais do provedor
--   debit_credits / refund_credits  movimenta saldo
--   resolve_api_key  valida chave da API pública
--   resolve_funnel_by_token  resolve o webhook do funil
--   resolve_sender  escolhe o remetente no envio
--   count_recent_submissions  limite anti-abuso do formulário
--   log_blocked_message  registo de bloqueio por palavra
--   claim_funnel_run  reserva de execução
--   trim_webhook_payloads / process_webhook_event
--   increment_webhook_success / increment_webhook_error

-- ---------------------------------------------------------------------
-- 5. Cinto e suspensório: checagem interna nas três críticas
--
--    O GRANT é a primeira defesa. Se um dia alguém rodar um
--    GRANT ALL de novo — e o padrão do Supabase faz isso em migrações
--    geradas — estas checagens ainda seguram.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.resolve_provider_credentials(p_user_id uuid)
RETURNS public.provider_credentials
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row public.provider_credentials;
BEGIN
  -- Só o service_role das Edge Functions. Nunca o navegador.
  IF current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  SELECT * INTO v_row FROM public.provider_credentials
  WHERE user_id = p_user_id AND is_active ORDER BY updated_at DESC LIMIT 1;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row FROM public.provider_credentials
    WHERE user_id IS NULL AND is_active ORDER BY updated_at DESC LIMIT 1;
  END IF;

  RETURN v_row;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.debit_credits(
  p_user_id uuid,
  p_amount numeric,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_saldo numeric;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Valor invalido';
  END IF;

  INSERT INTO public.tenant_credits (user_id, balance)
  VALUES (p_user_id, 0) ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_saldo FROM public.tenant_credits
  WHERE user_id = p_user_id FOR UPDATE;

  IF COALESCE(v_saldo, 0) < p_amount THEN
    RETURN jsonb_build_object(
      'success', false, 'error', 'Creditos insuficientes',
      'balance', COALESCE(v_saldo, 0), 'required', p_amount
    );
  END IF;

  UPDATE public.tenant_credits
  SET balance = balance - p_amount, updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.credit_logs (user_id, change_amount, change_reason, new_balance)
  VALUES (p_user_id, -p_amount, COALESCE(p_reason, 'Envio'), COALESCE(v_saldo, 0) - p_amount);

  RETURN jsonb_build_object('success', true, 'balance', COALESCE(v_saldo, 0) - p_amount);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.refund_credits(
  p_user_id uuid,
  p_amount numeric,
  p_reason text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_saldo numeric;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role'
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Valor invalido';
  END IF;

  INSERT INTO public.tenant_credits (user_id, balance)
  VALUES (p_user_id, 0) ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.tenant_credits
  SET balance = balance + p_amount, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_saldo;

  INSERT INTO public.credit_logs (user_id, change_amount, change_reason, new_balance)
  VALUES (p_user_id, p_amount, COALESCE(p_reason, 'Estorno'), v_saldo);

  RETURN v_saldo;
END;
$fn$;

-- ---------------------------------------------------------------------
-- 6. TRUNCATE não respeita RLS. Ninguém de fora precisa dele.
-- ---------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM anon, authenticated', r.relname);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 7. Sem login não se escreve em tabela nenhuma.
--
--    O RLS já barra, mas uma policy esquecida num deploy futuro vira
--    buraco. Sem o GRANT, nem chega à policy.
-- ---------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON TABLE public.%I FROM anon', r.relname);
  END LOOP;
END $$;

-- Credenciais do provedor: fora do alcance de qualquer papel do browser
REVOKE ALL ON TABLE public.provider_credentials FROM anon, authenticated;
