-- =====================================================================
-- Twilio como provedor principal + bloqueio por palavras-chave (super admin)
-- + gestao e controle de remetentes aprovados por usuario
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "unaccent";

-- ---------------------------------------------------------------------
-- 0. Ajustes em tabelas existentes
-- ---------------------------------------------------------------------

ALTER TABLE public.sms_messages
  ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'twilio',
  ADD COLUMN IF NOT EXISTS provider_message_id text,
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS segments integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS cost numeric,
  ADD COLUMN IF NOT EXISTS notification_id uuid REFERENCES public.notifications(id) ON DELETE SET NULL;

ALTER TABLE public.sms_messages ALTER COLUMN status SET DEFAULT 'queued';

CREATE INDEX IF NOT EXISTS sms_messages_user_created_idx
  ON public.sms_messages (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sms_messages_scheduled_idx
  ON public.sms_messages (is_scheduled, scheduled_at)
  WHERE is_scheduled = true;
CREATE INDEX IF NOT EXISTS sms_messages_provider_msg_idx
  ON public.sms_messages (provider_message_id);

-- Remetentes: fluxo completo de aprovacao
ALTER TABLE public.user_senders
  ADD COLUMN IF NOT EXISTS provider_sender_id text,
  ADD COLUMN IF NOT EXISTS phone_number text,
  ADD COLUMN IF NOT EXISTS justification text,
  ADD COLUMN IF NOT EXISTS review_notes text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;

UPDATE public.user_senders
SET provider_sender_id = COALESCE(provider_sender_id, ombala_sender_id)
WHERE provider_sender_id IS NULL;

UPDATE public.user_senders SET status = 'pending' WHERE status IS NULL;
ALTER TABLE public.user_senders ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.user_senders ALTER COLUMN status SET DEFAULT 'pending';

DO $$ BEGIN
  ALTER TABLE public.user_senders
    ADD CONSTRAINT user_senders_status_check
    CHECK (status IN ('pending', 'approved', 'rejected', 'suspended'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.user_senders
    ADD CONSTRAINT user_senders_unique_name UNIQUE (user_id, sender_name);
EXCEPTION WHEN duplicate_object THEN NULL; WHEN duplicate_table THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS user_senders_status_idx ON public.user_senders (status);

-- Creditos por tenant
CREATE TABLE IF NOT EXISTS public.tenant_credits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 1. Credenciais de provedor (Twilio) - nunca legiveis pelo cliente
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.provider_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'twilio',
  account_sid text,
  auth_token text,
  messaging_service_sid text,
  default_from text,
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- user_id NULL = credencial global do sistema (fallback), gerida pelo super admin
CREATE UNIQUE INDEX IF NOT EXISTS provider_credentials_global_idx
  ON public.provider_credentials (provider)
  WHERE user_id IS NULL;

-- ---------------------------------------------------------------------
-- 2. Palavras-chave bloqueadas (geridas pelo super admin)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.blocked_keywords (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  keyword text NOT NULL,
  match_type text NOT NULL DEFAULT 'contains',
  severity text NOT NULL DEFAULT 'block',
  category text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blocked_keywords_match_type_check
    CHECK (match_type IN ('contains', 'word', 'regex')),
  CONSTRAINT blocked_keywords_severity_check
    CHECK (severity IN ('block', 'warn'))
);

CREATE UNIQUE INDEX IF NOT EXISTS blocked_keywords_unique_idx
  ON public.blocked_keywords (lower(keyword), match_type);

-- Auditoria de mensagens barradas
CREATE TABLE IF NOT EXISTS public.blocked_message_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_text text NOT NULL,
  sender_name text,
  matched_keywords text[] NOT NULL DEFAULT '{}',
  recipients_count integer NOT NULL DEFAULT 0,
  origin text NOT NULL DEFAULT 'send_sms',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS blocked_message_logs_user_idx
  ON public.blocked_message_logs (user_id, created_at DESC);

-- triggers de updated_at para as novas tabelas
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['provider_credentials', 'blocked_keywords']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();',
      t
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 3. Motor de validacao de palavras-chave
-- ---------------------------------------------------------------------

-- Normaliza texto: minusculas + sem acentos
CREATE OR REPLACE FUNCTION public.normalize_text(p_text text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT lower(unaccent(COALESCE(p_text, '')));
$$;

-- Versao "compacta": apenas letras e numeros. Impede fugas como "p-a-l-a-v-r-a"
CREATE OR REPLACE FUNCTION public.compact_text(p_text text)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT regexp_replace(public.normalize_text(p_text), '[^a-z0-9]', '', 'g');
$$;

-- Escapa metacaracteres para uso em regex
CREATE OR REPLACE FUNCTION public.regex_escape(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(COALESCE(p_text, ''), '([.^$*+?()\[\]{}|\\-])', '\\1', 'g');
$$;

-- Verifica uma mensagem contra a lista de palavras bloqueadas.
-- Retorna { blocked, warned, matched[], warnings[] }
CREATE OR REPLACE FUNCTION public.check_message_keywords(p_message text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_norm text := public.normalize_text(p_message);
  v_compact text := public.compact_text(p_message);
  v_blocked text[] := '{}';
  v_warned text[] := '{}';
  r record;
  v_hit boolean;
BEGIN
  IF COALESCE(p_message, '') = '' THEN
    RETURN jsonb_build_object('blocked', false, 'warned', false, 'matched', '[]'::jsonb, 'warnings', '[]'::jsonb);
  END IF;

  FOR r IN
    SELECT keyword, match_type, severity
    FROM public.blocked_keywords
    WHERE is_active = true
  LOOP
    v_hit := false;

    IF r.match_type = 'regex' THEN
      BEGIN
        v_hit := v_norm ~* r.keyword;
      EXCEPTION WHEN others THEN
        v_hit := false;
      END;
    ELSIF r.match_type = 'word' THEN
      v_hit := v_norm ~* ('\m' || public.regex_escape(public.normalize_text(r.keyword)) || '\M');
    ELSE
      v_hit := position(public.normalize_text(r.keyword) IN v_norm) > 0;
    END IF;

    -- Deteccao de fuga por separadores (apenas para termos com 4+ caracteres)
    IF NOT v_hit AND r.match_type <> 'regex' THEN
      IF length(public.compact_text(r.keyword)) >= 4
         AND position(public.compact_text(r.keyword) IN v_compact) > 0 THEN
        v_hit := true;
      END IF;
    END IF;

    IF v_hit THEN
      IF r.severity = 'block' THEN
        v_blocked := array_append(v_blocked, r.keyword);
      ELSE
        v_warned := array_append(v_warned, r.keyword);
      END IF;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'blocked', array_length(v_blocked, 1) IS NOT NULL,
    'warned', array_length(v_warned, 1) IS NOT NULL,
    'matched', to_jsonb(v_blocked),
    'warnings', to_jsonb(v_warned)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_message_keywords(text) TO authenticated, service_role;

-- Registra tentativa barrada (o proprio usuario ou o service_role)
CREATE OR REPLACE FUNCTION public.log_blocked_message(
  p_user_id uuid,
  p_message_text text,
  p_sender_name text,
  p_matched text[],
  p_recipients_count integer,
  p_origin text DEFAULT 'send_sms'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_target uuid := COALESCE(p_user_id, auth.uid());
BEGIN
  IF v_target IS NULL THEN
    RAISE EXCEPTION 'user_id obrigatorio';
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> v_target
     AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  INSERT INTO public.blocked_message_logs (
    user_id, message_text, sender_name, matched_keywords, recipients_count, origin
  )
  VALUES (
    v_target, p_message_text, p_sender_name,
    COALESCE(p_matched, '{}'), COALESCE(p_recipients_count, 0), COALESCE(p_origin, 'send_sms')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_blocked_message(uuid, text, text, text[], integer, text)
  TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Gestao e controle de remetentes
-- ---------------------------------------------------------------------

-- Usuario solicita um remetente (entra como 'pending')
CREATE OR REPLACE FUNCTION public.request_sender(
  p_sender_name text,
  p_phone_number text DEFAULT NULL,
  p_justification text DEFAULT NULL
)
RETURNS public.user_senders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(COALESCE(p_sender_name, ''));
  v_row public.user_senders;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Nome do remetente obrigatorio';
  END IF;

  IF length(v_name) > 11 AND p_phone_number IS NULL THEN
    RAISE EXCEPTION 'Remetente alfanumerico aceita no maximo 11 caracteres';
  END IF;

  INSERT INTO public.user_senders (
    user_id, sender_name, phone_number, justification, status
  )
  VALUES (v_user_id, v_name, NULLIF(btrim(p_phone_number), ''), NULLIF(btrim(p_justification), ''), 'pending')
  ON CONFLICT (user_id, sender_name) DO UPDATE SET
    phone_number = COALESCE(NULLIF(btrim(p_phone_number), ''), user_senders.phone_number),
    justification = COALESCE(NULLIF(btrim(p_justification), ''), user_senders.justification),
    status = CASE WHEN user_senders.status = 'rejected' THEN 'pending' ELSE user_senders.status END,
    review_notes = CASE WHEN user_senders.status = 'rejected' THEN NULL ELSE user_senders.review_notes END,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_sender(text, text, text) TO authenticated;

-- Super admin / admin aprova, rejeita ou suspende um remetente
CREATE OR REPLACE FUNCTION public.admin_review_sender(
  p_sender_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL,
  p_phone_number text DEFAULT NULL
)
RETURNS public.user_senders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_super boolean;
  v_is_admin boolean;
  v_row public.user_senders;
  v_owner uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  v_is_super := public.check_user_role(v_caller, 'super_admin');
  v_is_admin := public.check_user_role(v_caller, 'admin');

  IF NOT v_is_super AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  IF p_status NOT IN ('approved', 'rejected', 'suspended', 'pending') THEN
    RAISE EXCEPTION 'Status invalido: %', p_status;
  END IF;

  SELECT user_id INTO v_owner FROM public.user_senders WHERE id = p_sender_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Remetente nao encontrado';
  END IF;

  -- Admin comum so revisa remetentes dos tenants que ele criou
  IF NOT v_is_super AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = v_owner AND created_by = v_caller
  ) THEN
    RAISE EXCEPTION 'Permissao negada para este tenant';
  END IF;

  UPDATE public.user_senders
  SET status = p_status,
      review_notes = NULLIF(btrim(p_review_notes), ''),
      phone_number = COALESCE(NULLIF(btrim(p_phone_number), ''), phone_number),
      reviewed_by = v_caller,
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_sender_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_review_sender(uuid, text, text, text) TO authenticated;

-- Lista remetentes visiveis ao administrador, com dados do tenant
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
  created_at timestamptz,
  owner_name text,
  owner_company text,
  owner_type public.user_type
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id, s.user_id, s.sender_name, s.phone_number, s.status, s.justification,
    s.review_notes, s.reviewed_at, s.is_default, s.created_at,
    p.full_name, p.company_name, p.user_type
  FROM public.user_senders s
  JOIN public.profiles p ON p.user_id = s.user_id
  WHERE public.check_user_role(auth.uid(), 'super_admin')
     OR (public.check_user_role(auth.uid(), 'admin') AND p.created_by = auth.uid())
  ORDER BY
    CASE s.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
    s.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_senders() TO authenticated;

-- Define remetente padrao do tenant
CREATE OR REPLACE FUNCTION public.set_default_sender(p_sender_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticacao necessaria';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_senders
    WHERE id = p_sender_id AND user_id = v_user_id AND status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Remetente nao encontrado ou nao aprovado';
  END IF;

  UPDATE public.user_senders SET is_default = false, updated_at = now()
  WHERE user_id = v_user_id AND is_default = true;

  UPDATE public.user_senders SET is_default = true, updated_at = now()
  WHERE id = p_sender_id;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_default_sender(uuid) TO authenticated;

-- Impede que o proprio tenant altere status/revisao do seu remetente
CREATE OR REPLACE FUNCTION public.protect_sender_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF (NEW.status IS DISTINCT FROM OLD.status
      OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
      OR NEW.review_notes IS DISTINCT FROM OLD.review_notes)
     AND NOT public.check_user_role(auth.uid(), 'super_admin')
     AND NOT public.check_user_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Apenas administradores podem alterar o status de um remetente';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_sender_status_trigger ON public.user_senders;
CREATE TRIGGER protect_sender_status_trigger
  BEFORE UPDATE ON public.user_senders
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_sender_status();

-- Impede insercao direta ja aprovada pelo proprio tenant
CREATE OR REPLACE FUNCTION public.protect_sender_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NEW.status <> 'pending'
     AND NOT public.check_user_role(auth.uid(), 'super_admin')
     AND NOT public.check_user_role(auth.uid(), 'admin') THEN
    NEW.status := 'pending';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_sender_insert_trigger ON public.user_senders;
CREATE TRIGGER protect_sender_insert_trigger
  BEFORE INSERT ON public.user_senders
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_sender_insert();

-- ---------------------------------------------------------------------
-- 7. Agrupamento de envios em lote e configuracoes globais do sistema
-- ---------------------------------------------------------------------

ALTER TABLE public.sms_messages
  ADD COLUMN IF NOT EXISTS batch_id uuid;

CREATE INDEX IF NOT EXISTS sms_messages_batch_idx ON public.sms_messages (batch_id);

-- Singleton de configuracao controlado pelo super admin
CREATE TABLE IF NOT EXISTS public.system_settings (
  id boolean PRIMARY KEY DEFAULT true,
  enforce_credits boolean NOT NULL DEFAULT false,
  keyword_blocking_enabled boolean NOT NULL DEFAULT true,
  require_sender_approval boolean NOT NULL DEFAULT true,
  default_provider text NOT NULL DEFAULT 'twilio',
  default_country_code text NOT NULL DEFAULT '55',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT system_settings_singleton CHECK (id = true)
);

INSERT INTO public.system_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS set_updated_at ON public.system_settings;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.system_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Todos leem (o frontend precisa saber se creditos sao obrigatorios);
-- apenas o super admin escreve.
DROP POLICY IF EXISTS "system_settings_select" ON public.system_settings;
CREATE POLICY "system_settings_select" ON public.system_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "system_settings_update" ON public.system_settings;
CREATE POLICY "system_settings_update" ON public.system_settings
  FOR UPDATE TO authenticated
  USING (public.check_user_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.check_user_role(auth.uid(), 'super_admin'));
