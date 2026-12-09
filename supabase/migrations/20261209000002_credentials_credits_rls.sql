-- =====================================================================
-- Credenciais Twilio, creditos por tenant e politicas RLS das novas tabelas
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Credenciais Twilio: gravacao e leitura mascarada
-- ---------------------------------------------------------------------

-- p_scope: 'self' (credencial do tenant) ou 'global' (fallback do sistema, so super admin)
CREATE OR REPLACE FUNCTION public.save_provider_credentials(
  p_account_sid text,
  p_auth_token text DEFAULT NULL,
  p_messaging_service_sid text DEFAULT NULL,
  p_default_from text DEFAULT NULL,
  p_scope text DEFAULT 'self',
  p_is_active boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_target uuid;
  v_existing public.provider_credentials;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF p_scope = 'global' THEN
    IF NOT public.check_user_role(v_caller, 'super_admin') THEN
      RAISE EXCEPTION 'Apenas o super admin configura a credencial global';
    END IF;
    v_target := NULL;
  ELSE
    v_target := v_caller;
  END IF;

  IF v_target IS NULL THEN
    SELECT * INTO v_existing
    FROM public.provider_credentials
    WHERE user_id IS NULL AND provider = 'twilio';
  ELSE
    SELECT * INTO v_existing
    FROM public.provider_credentials
    WHERE user_id = v_target;
  END IF;

  IF v_existing.id IS NULL THEN
    IF COALESCE(btrim(p_auth_token), '') = '' THEN
      RAISE EXCEPTION 'Auth Token obrigatorio na primeira configuracao';
    END IF;

    INSERT INTO public.provider_credentials (
      user_id, provider, account_sid, auth_token,
      messaging_service_sid, default_from, is_active, updated_by
    )
    VALUES (
      v_target, 'twilio', btrim(p_account_sid), btrim(p_auth_token),
      NULLIF(btrim(p_messaging_service_sid), ''), NULLIF(btrim(p_default_from), ''),
      COALESCE(p_is_active, true), v_caller
    )
    RETURNING * INTO v_existing;
  ELSE
    UPDATE public.provider_credentials
    SET account_sid = COALESCE(NULLIF(btrim(p_account_sid), ''), account_sid),
        -- token em branco mantem o valor atual
        auth_token = COALESCE(NULLIF(btrim(p_auth_token), ''), auth_token),
        messaging_service_sid = CASE
          WHEN p_messaging_service_sid IS NULL THEN messaging_service_sid
          ELSE NULLIF(btrim(p_messaging_service_sid), '')
        END,
        default_from = CASE
          WHEN p_default_from IS NULL THEN default_from
          ELSE NULLIF(btrim(p_default_from), '')
        END,
        is_active = COALESCE(p_is_active, is_active),
        updated_by = v_caller,
        updated_at = now()
    WHERE id = v_existing.id
    RETURNING * INTO v_existing;
  END IF;

  RETURN jsonb_build_object(
    'configured', true,
    'scope', CASE WHEN v_existing.user_id IS NULL THEN 'global' ELSE 'self' END,
    'account_sid', v_existing.account_sid,
    'messaging_service_sid', v_existing.messaging_service_sid,
    'default_from', v_existing.default_from,
    'is_active', v_existing.is_active,
    'has_token', v_existing.auth_token IS NOT NULL AND v_existing.auth_token <> '',
    'updated_at', v_existing.updated_at
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.save_provider_credentials(text, text, text, text, text, boolean)
  TO authenticated;

-- Retorna a configuracao sem nunca expor o token
CREATE OR REPLACE FUNCTION public.get_provider_credentials(p_scope text DEFAULT 'self')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.provider_credentials;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF p_scope = 'global' THEN
    IF NOT public.check_user_role(v_caller, 'super_admin') THEN
      RAISE EXCEPTION 'Permissao negada';
    END IF;
    SELECT * INTO v_row
    FROM public.provider_credentials
    WHERE user_id IS NULL AND provider = 'twilio';
  ELSE
    SELECT * INTO v_row
    FROM public.provider_credentials
    WHERE user_id = v_caller;
  END IF;

  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('configured', false, 'scope', p_scope);
  END IF;

  RETURN jsonb_build_object(
    'configured', true,
    'scope', CASE WHEN v_row.user_id IS NULL THEN 'global' ELSE 'self' END,
    'account_sid', v_row.account_sid,
    'messaging_service_sid', v_row.messaging_service_sid,
    'default_from', v_row.default_from,
    'is_active', v_row.is_active,
    'has_token', v_row.auth_token IS NOT NULL AND v_row.auth_token <> '',
    'updated_at', v_row.updated_at
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_provider_credentials(text) TO authenticated;

-- Indica se o tenant tem algum caminho de envio disponivel (propria ou global)
CREATE OR REPLACE FUNCTION public.has_usable_provider()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.provider_credentials
    WHERE is_active = true
      AND account_sid IS NOT NULL AND account_sid <> ''
      AND auth_token IS NOT NULL AND auth_token <> ''
      AND (user_id = auth.uid() OR user_id IS NULL)
  );
$fn$;

GRANT EXECUTE ON FUNCTION public.has_usable_provider() TO authenticated;

-- Resolve a credencial efetiva do tenant. Exclusivo do service_role (Edge Functions).
CREATE OR REPLACE FUNCTION public.resolve_provider_credentials(p_user_id uuid)
RETURNS public.provider_credentials
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT *
  FROM public.provider_credentials
  WHERE is_active = true
    AND (user_id = p_user_id OR user_id IS NULL)
    AND account_sid IS NOT NULL AND account_sid <> ''
    AND auth_token IS NOT NULL AND auth_token <> ''
  ORDER BY (user_id IS NULL)
  LIMIT 1;
$fn$;

REVOKE ALL ON FUNCTION public.resolve_provider_credentials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_provider_credentials(uuid) TO service_role;

-- ---------------------------------------------------------------------
-- 2. Creditos
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_credit_balance(p_user_id uuid DEFAULT NULL)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_target uuid := COALESCE(p_user_id, auth.uid());
  v_balance numeric;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF v_target <> v_caller AND NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  SELECT balance INTO v_balance FROM public.tenant_credits WHERE user_id = v_target;
  RETURN COALESCE(v_balance, 0);
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_credit_balance(uuid) TO authenticated;

-- Super admin credita ou debita manualmente
CREATE OR REPLACE FUNCTION public.admin_adjust_credits(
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
  v_caller uuid := auth.uid();
  v_balance numeric;
BEGIN
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin ajusta creditos';
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'Informe um valor diferente de zero';
  END IF;

  INSERT INTO public.tenant_credits (user_id, balance, updated_at)
  VALUES (p_user_id, p_amount, now())
  ON CONFLICT (user_id) DO UPDATE
    SET balance = tenant_credits.balance + p_amount,
        updated_at = now()
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_logs (user_id, balance, change_amount, change_reason)
  VALUES (p_user_id, v_balance, p_amount, COALESCE(NULLIF(btrim(p_reason), ''), 'Ajuste manual do super admin'));

  RETURN v_balance;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_adjust_credits(uuid, numeric, text) TO authenticated;

-- Debito transacional usado no envio. Exclusivo do service_role.
CREATE OR REPLACE FUNCTION public.debit_credits(
  p_user_id uuid,
  p_amount numeric,
  p_reason text DEFAULT 'Envio de SMS'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_balance numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.tenant_credits WHERE user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'balance', COALESCE(v_balance, 0));
  END IF;

  INSERT INTO public.tenant_credits (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.tenant_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Creditos insuficientes',
      'balance', v_balance,
      'required', p_amount
    );
  END IF;

  UPDATE public.tenant_credits
  SET balance = balance - p_amount, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_logs (user_id, balance, change_amount, change_reason)
  VALUES (p_user_id, v_balance, -p_amount, p_reason);

  RETURN jsonb_build_object('success', true, 'balance', v_balance);
END;
$fn$;

REVOKE ALL ON FUNCTION public.debit_credits(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.debit_credits(uuid, numeric, text) TO service_role;

-- Estorna creditos quando o envio falha no provedor
CREATE OR REPLACE FUNCTION public.refund_credits(
  p_user_id uuid,
  p_amount numeric,
  p_reason text DEFAULT 'Estorno de envio falhado'
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_balance numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    SELECT COALESCE(balance, 0) INTO v_balance FROM public.tenant_credits WHERE user_id = p_user_id;
    RETURN COALESCE(v_balance, 0);
  END IF;

  INSERT INTO public.tenant_credits (user_id, balance, updated_at)
  VALUES (p_user_id, p_amount, now())
  ON CONFLICT (user_id) DO UPDATE
    SET balance = tenant_credits.balance + p_amount,
        updated_at = now()
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_logs (user_id, balance, change_amount, change_reason)
  VALUES (p_user_id, v_balance, p_amount, p_reason);

  RETURN v_balance;
END;
$fn$;

REVOKE ALL ON FUNCTION public.refund_credits(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_credits(uuid, numeric, text) TO service_role;

-- ---------------------------------------------------------------------
-- 3. Visao administrativa de tenants (super admin)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_tenants()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  company_name text,
  phone text,
  user_type public.user_type,
  is_active boolean,
  created_at timestamptz,
  credit_balance numeric,
  approved_senders integer,
  pending_senders integer,
  messages_sent integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    p.user_id,
    p.full_name,
    p.company_name,
    p.phone,
    p.user_type,
    p.is_active,
    p.created_at,
    COALESCE(c.balance, 0) AS credit_balance,
    (SELECT count(*)::int FROM public.user_senders s
      WHERE s.user_id = p.user_id AND s.status = 'approved') AS approved_senders,
    (SELECT count(*)::int FROM public.user_senders s
      WHERE s.user_id = p.user_id AND s.status = 'pending') AS pending_senders,
    (SELECT count(*)::int FROM public.sms_messages m
      WHERE m.user_id = p.user_id AND m.status IN ('sent', 'delivered')) AS messages_sent
  FROM public.profiles p
  LEFT JOIN public.tenant_credits c ON c.user_id = p.user_id
  WHERE public.check_user_role(auth.uid(), 'super_admin')
     OR (public.check_user_role(auth.uid(), 'admin') AND (p.created_by = auth.uid() OR p.user_id = auth.uid()))
     OR p.user_id = auth.uid()
  ORDER BY p.created_at DESC;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_tenants() TO authenticated;

-- ---------------------------------------------------------------------
-- 4. RLS das novas tabelas
-- ---------------------------------------------------------------------

ALTER TABLE public.provider_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_credits ENABLE ROW LEVEL SECURITY;

-- provider_credentials: nenhuma policy. Acesso apenas pelos RPCs definer
-- e pelo service_role nas Edge Functions. O auth_token nunca chega ao browser.

-- blocked_keywords: somente o super admin le e escreve a lista.
-- Usuarios comuns validam mensagens pela RPC check_message_keywords.
DROP POLICY IF EXISTS "blocked_keywords_super_admin_all" ON public.blocked_keywords;
CREATE POLICY "blocked_keywords_super_admin_all" ON public.blocked_keywords
  FOR ALL TO authenticated
  USING (public.check_user_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.check_user_role(auth.uid(), 'super_admin'));

-- blocked_message_logs: o tenant ve as proprias tentativas, o super admin ve todas
DROP POLICY IF EXISTS "blocked_message_logs_select" ON public.blocked_message_logs;
CREATE POLICY "blocked_message_logs_select" ON public.blocked_message_logs
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = blocked_message_logs.user_id
        AND p.created_by = auth.uid()
    )
  );

-- tenant_credits: leitura propria (ou do super admin). Escrita apenas via RPC.
DROP POLICY IF EXISTS "tenant_credits_select" ON public.tenant_credits;
CREATE POLICY "tenant_credits_select" ON public.tenant_credits
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

-- user_senders: o tenant le os seus; admins leem os dos tenants que gerem
DROP POLICY IF EXISTS "user_senders_tenant_policy" ON public.user_senders;

DROP POLICY IF EXISTS "user_senders_select" ON public.user_senders;
CREATE POLICY "user_senders_select" ON public.user_senders
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = user_senders.user_id
        AND p.created_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "user_senders_insert" ON public.user_senders;
CREATE POLICY "user_senders_insert" ON public.user_senders
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

DROP POLICY IF EXISTS "user_senders_update" ON public.user_senders;
CREATE POLICY "user_senders_update" ON public.user_senders
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = user_senders.user_id
        AND p.created_by = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = user_senders.user_id
        AND p.created_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "user_senders_delete" ON public.user_senders;
CREATE POLICY "user_senders_delete" ON public.user_senders
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

-- credit_logs: tenant le os proprios, escrita so pelas RPCs de credito
DROP POLICY IF EXISTS "credit_logs_tenant_policy" ON public.credit_logs;
CREATE POLICY "credit_logs_select" ON public.credit_logs
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

-- ---------------------------------------------------------------------
-- 5. Lista inicial de palavras bloqueadas (pt-BR)
-- ---------------------------------------------------------------------
INSERT INTO public.blocked_keywords (keyword, match_type, severity, category, notes)
VALUES
  ('golpe',            'word',     'block', 'fraude',    'Termo associado a fraude'),
  ('fraude',           'word',     'block', 'fraude',    'Termo associado a fraude'),
  ('lavagem de dinheiro', 'contains', 'block', 'fraude', 'Atividade ilegal'),
  ('clonar cartao',    'contains', 'block', 'fraude',    'Atividade ilegal'),
  ('cartao clonado',   'contains', 'block', 'fraude',    'Atividade ilegal'),
  ('senha do banco',   'contains', 'block', 'phishing',  'Tentativa de phishing'),
  ('digite sua senha', 'contains', 'block', 'phishing',  'Tentativa de phishing'),
  ('confirme seus dados bancarios', 'contains', 'block', 'phishing', 'Tentativa de phishing'),
  ('codigo de seguranca do cartao', 'contains', 'block', 'phishing', 'Tentativa de phishing'),
  ('cvv',              'word',     'warn',  'phishing',  'Pode indicar phishing'),
  ('pix urgente',      'contains', 'block', 'phishing',  'Padrao de golpe por PIX'),
  ('ganhou um premio', 'contains', 'block', 'spam',      'Padrao de spam'),
  ('voce foi sorteado','contains', 'block', 'spam',      'Padrao de spam'),
  ('dinheiro facil',   'contains', 'block', 'spam',      'Padrao de spam'),
  ('renda extra garantida', 'contains', 'block', 'spam', 'Padrao de spam'),
  ('emprestimo sem consulta', 'contains', 'block', 'spam', 'Padrao de spam'),
  ('clique aqui agora','contains', 'warn',  'spam',      'Chamada tipica de spam'),
  ('aposta',           'word',     'warn',  'restrito',  'Conteudo restrito'),
  ('cassino',          'word',     'block', 'restrito',  'Conteudo restrito'),
  ('bet365',           'contains', 'block', 'restrito',  'Conteudo restrito'),
  ('viagra',           'word',     'block', 'restrito',  'Conteudo restrito'),
  ('cocaina',          'word',     'block', 'ilegal',    'Substancia ilicita'),
  ('maconha',          'word',     'block', 'ilegal',    'Substancia ilicita'),
  ('arma de fogo',     'contains', 'block', 'ilegal',    'Conteudo proibido'),
  ('porra',            'word',     'block', 'ofensivo',  'Linguagem ofensiva'),
  ('merda',            'word',     'block', 'ofensivo',  'Linguagem ofensiva'),
  ('idiota',           'word',     'block', 'ofensivo',  'Linguagem ofensiva'),
  ('imbecil',          'word',     'block', 'ofensivo',  'Linguagem ofensiva'),
  ('otario',           'word',     'block', 'ofensivo',  'Linguagem ofensiva'),
  ('vagabundo',        'word',     'block', 'ofensivo',  'Linguagem ofensiva')
ON CONFLICT DO NOTHING;
