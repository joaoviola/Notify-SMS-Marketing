-- =====================================================================
-- Plataforma como serviço:
--   1. Planos e pedidos de licença (o tenant nunca vê o provedor)
--   2. Funções de equipe com permissões por recurso
--   3. Central de suporte
--   4. Chaves de API por tenant
--   5. Marca branca
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Planos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  price numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'AOA',
  billing_period text NOT NULL DEFAULT 'mensal',
  included_credits integer NOT NULL DEFAULT 0,
  -- Tetos: {max_forms, max_contacts, max_senders, max_webhooks, max_api_keys}
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Recursos liberados: ['funnels','webhooks','api','scheduling',...]
  features text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plans_period_check
    CHECK (billing_period IN ('mensal', 'trimestral', 'semestral', 'anual', 'avulso'))
);

DROP TRIGGER IF EXISTS set_updated_at ON public.plans;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Assinatura ativa de cada tenant
CREATE TABLE IF NOT EXISTS public.tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_subscriptions_status_check
    CHECK (status IN ('active', 'expired', 'cancelled', 'suspended'))
);

-- Uma assinatura ativa por tenant
CREATE UNIQUE INDEX IF NOT EXISTS tenant_subscriptions_active_idx
  ON public.tenant_subscriptions (user_id)
  WHERE status = 'active';

-- Pedidos de crédito / licença feitos pelo tenant
CREATE TABLE IF NOT EXISTS public.license_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES public.plans(id) ON DELETE SET NULL,
  -- Quando o pedido é de crédito avulso em vez de plano
  requested_credits integer,
  contact_phone text,
  note text,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  granted_credits integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT license_requests_status_check
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS license_requests_status_idx
  ON public.license_requests (status, created_at DESC);

-- Só um pedido em aberto por tenant
CREATE UNIQUE INDEX IF NOT EXISTS license_requests_open_idx
  ON public.license_requests (user_id)
  WHERE status = 'pending';

-- ---------------------------------------------------------------------
-- 2. Funções de equipe e permissões
-- ---------------------------------------------------------------------
ALTER TABLE public.profiles
  -- NULL = tenant comum. Preenchido = membro da equipe da plataforma.
  ADD COLUMN IF NOT EXISTS staff_role text,
  -- Permissões explícitas; vazio usa o padrão da função
  ADD COLUMN IF NOT EXISTS permissions text[] NOT NULL DEFAULT '{}';

DO $$ BEGIN
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_staff_role_check
    CHECK (staff_role IS NULL OR staff_role IN ('comercial', 'gestor', 'suporte', 'operacoes'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Permissões padrão de cada função. Mantido em função para o frontend e o
-- backend lerem a mesma fonte.
CREATE OR REPLACE FUNCTION public.default_permissions(p_role text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CASE p_role
    WHEN 'comercial' THEN ARRAY[
      'tenants.view', 'tenants.create', 'plans.view',
      'licenses.view', 'licenses.review', 'credits.grant'
    ]
    WHEN 'gestor' THEN ARRAY[
      'tenants.view', 'tenants.create', 'tenants.toggle',
      'senders.view', 'senders.review', 'plans.view',
      'licenses.view', 'licenses.review', 'credits.grant',
      'support.view', 'support.reply', 'messages.view'
    ]
    WHEN 'suporte' THEN ARRAY[
      'tenants.view', 'support.view', 'support.reply',
      'messages.view', 'senders.view'
    ]
    WHEN 'operacoes' THEN ARRAY[
      'tenants.view', 'senders.view', 'senders.review',
      'keywords.manage', 'messages.view', 'support.view'
    ]
    ELSE ARRAY[]::text[]
  END;
$fn$;

-- Permissões efetivas: super admin tem tudo; equipe usa explícitas ou o padrão
CREATE OR REPLACE FUNCTION public.effective_permissions(p_user_id uuid)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_profile public.profiles;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  IF v_profile.id IS NULL THEN RETURN ARRAY[]::text[]; END IF;

  IF v_profile.user_type = 'super_admin' THEN
    RETURN ARRAY['*'];
  END IF;

  IF array_length(v_profile.permissions, 1) IS NOT NULL THEN
    RETURN v_profile.permissions;
  END IF;

  IF v_profile.staff_role IS NOT NULL THEN
    RETURN public.default_permissions(v_profile.staff_role);
  END IF;

  -- Admin sem função específica mantém o conjunto de gestor
  IF v_profile.user_type = 'admin' THEN
    RETURN public.default_permissions('gestor');
  END IF;

  RETURN ARRAY[]::text[];
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.effective_permissions(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM unnest(public.effective_permissions(auth.uid())) AS p
    WHERE p = '*' OR p = p_permission
  );
$fn$;

GRANT EXECUTE ON FUNCTION public.has_permission(text) TO authenticated;

-- Super admin define função e permissões de um membro da equipe
CREATE OR REPLACE FUNCTION public.admin_set_staff_role(
  p_user_id uuid,
  p_staff_role text,
  p_permissions text[] DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_row public.profiles;
BEGIN
  IF v_caller IS NULL OR NOT public.check_user_role(v_caller, 'super_admin') THEN
    RAISE EXCEPTION 'Apenas o super admin define funcoes de equipe';
  END IF;

  IF p_staff_role IS NOT NULL
     AND p_staff_role NOT IN ('comercial', 'gestor', 'suporte', 'operacoes') THEN
    RAISE EXCEPTION 'Funcao invalida: %', p_staff_role;
  END IF;

  UPDATE public.profiles
  SET staff_role = p_staff_role,
      permissions = COALESCE(p_permissions, '{}'),
      -- Membro de equipe opera como admin; sem função, volta a tenant comum
      user_type = CASE
        WHEN p_staff_role IS NULL AND user_type <> 'super_admin' THEN 'user'::public.user_type
        WHEN p_staff_role IS NOT NULL AND user_type <> 'super_admin' THEN 'admin'::public.user_type
        ELSE user_type
      END,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_set_staff_role(uuid, text, text[]) TO authenticated;

-- ---------------------------------------------------------------------
-- 3. Suporte
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'duvida',
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'aberto',
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_reply_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_tickets_category_check
    CHECK (category IN ('duvida', 'problema', 'credito', 'remetente', 'integracao', 'outro')),
  CONSTRAINT support_tickets_priority_check
    CHECK (priority IN ('baixa', 'normal', 'alta', 'urgente')),
  CONSTRAINT support_tickets_status_check
    CHECK (status IN ('aberto', 'em_andamento', 'aguardando_cliente', 'resolvido', 'fechado'))
);

CREATE INDEX IF NOT EXISTS support_tickets_user_idx
  ON public.support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx
  ON public.support_tickets (status, last_reply_at DESC);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  is_staff boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_ticket_idx
  ON public.support_messages (ticket_id, created_at);

-- ---------------------------------------------------------------------
-- 4. Chaves de API
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  -- Guardamos só o hash; a chave em claro aparece uma única vez na criação
  key_hash text NOT NULL UNIQUE,
  key_prefix text NOT NULL,
  last_used_at timestamptz,
  request_count integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS api_keys_user_idx ON public.api_keys (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS api_keys_hash_idx ON public.api_keys (key_hash) WHERE is_active;

-- ---------------------------------------------------------------------
-- 5. Marca branca
-- ---------------------------------------------------------------------
ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS brand_name text NOT NULL DEFAULT 'Notify',
  ADD COLUMN IF NOT EXISTS brand_slogan text NOT NULL DEFAULT 'SMS Marketing',
  ADD COLUMN IF NOT EXISTS brand_logo_url text,
  ADD COLUMN IF NOT EXISTS brand_favicon_url text,
  ADD COLUMN IF NOT EXISTS brand_primary_color text NOT NULL DEFAULT '#2563eb',
  ADD COLUMN IF NOT EXISTS brand_accent_color text NOT NULL DEFAULT '#7c3aed',
  ADD COLUMN IF NOT EXISTS support_email text,
  ADD COLUMN IF NOT EXISTS support_phone text;

-- Qualquer usuário autenticado lê a marca; o resto fica no RPC de settings
CREATE OR REPLACE FUNCTION public.get_brand_settings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT jsonb_build_object(
    'brand_name', brand_name,
    'brand_slogan', brand_slogan,
    'brand_logo_url', brand_logo_url,
    'brand_favicon_url', brand_favicon_url,
    'brand_primary_color', brand_primary_color,
    'brand_accent_color', brand_accent_color,
    'support_email', support_email,
    'support_phone', support_phone
  )
  FROM public.system_settings WHERE id = true;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_brand_settings() TO anon, authenticated;
