-- Multi-tenant schema for Notify SMS Blaze (local & production compatible)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE public.user_type AS ENUM ('super_admin', 'admin', 'user');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 1. Profiles (users & tenants)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  company_name text,
  phone text,
  ombala_token text,
  user_type public.user_type NOT NULL DEFAULT 'user',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Contacts (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  email text,
  webhook_data jsonb,
  webhook_event_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Contact groups (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.contact_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Contact group members
CREATE TABLE IF NOT EXISTS public.contact_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.contact_groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, group_id)
);

-- 5. SMS messages (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.sms_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message_text text NOT NULL,
  sender_name text NOT NULL,
  recipients text[] NOT NULL,
  status text DEFAULT 'sent',
  is_scheduled boolean DEFAULT false,
  scheduled_at timestamptz,
  sent_at timestamptz,
  group_name text,
  ombala_message_id text,
  delivery_rate numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Notifications (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  message_text text NOT NULL,
  notification_type text NOT NULL DEFAULT 'sms',
  sender_name text NOT NULL,
  recipients text[] NOT NULL,
  contact_groups text[],
  status text DEFAULT 'pending',
  is_scheduled boolean DEFAULT false,
  scheduled_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Credit logs (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.credit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  balance numeric NOT NULL,
  change_amount numeric,
  change_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. User senders (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.user_senders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  ombala_sender_id text,
  sender_name text NOT NULL,
  status text DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 9. Webhook templates (tenant-scoped by user_id)
CREATE TABLE IF NOT EXISTS public.webhook_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,
  webhook_url text NOT NULL,
  message_template text NOT NULL,
  sender_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  success_count integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  last_triggered timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Webhook groups
CREATE TABLE IF NOT EXISTS public.webhook_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_template_id uuid REFERENCES public.webhook_templates(id) ON DELETE CASCADE,
  contact_group_id uuid REFERENCES public.contact_groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'contacts',
    'contact_groups',
    'sms_messages',
    'notifications',
    'user_senders',
    'webhook_templates'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();',
      t
    );
  END LOOP;
END $$;

-- Security-definer role check
CREATE OR REPLACE FUNCTION public.check_user_role(user_uuid uuid, required_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = user_uuid
      AND is_active = true
      AND user_type::text = required_role
  );
$$;

-- Safe public check for Super Admin existence (does not expose profile columns)
CREATE OR REPLACE FUNCTION public.has_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_type = 'super_admin'
      AND is_active = true
  );
$$;

GRANT EXECUTE ON FUNCTION public.has_super_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_user_role(uuid, text) TO authenticated;

-- Prevent self-escalation of user_type by non-super-admins
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.user_type IS DISTINCT FROM OLD.user_type OR NEW.created_by IS DISTINCT FROM OLD.created_by)
     AND auth.uid() IS NOT NULL
     AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Only super_admin can change user_type or created_by';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_role_trigger ON public.profiles;
CREATE TRIGGER protect_profile_role_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- Trigger on auth.users to automatically create profile (and bootstrap first super_admin atomically)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_super_admin boolean;
  v_role public.user_type;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bootstrap_super_admin'));

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE user_type = 'super_admin' AND is_active = true
  ) INTO v_has_super_admin;

  IF NOT v_has_super_admin THEN
    v_role := 'super_admin';
  ELSE
    v_role := 'user';
  END IF;

  INSERT INTO public.profiles (
    user_id,
    full_name,
    company_name,
    phone,
    user_type,
    is_active
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NULLIF(NEW.raw_user_meta_data->>'company_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    v_role,
    true
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Admin helper to configure tenant user profile without losing admin session
CREATE OR REPLACE FUNCTION public.admin_configure_user_profile(
  target_user_id uuid,
  p_full_name text,
  p_company_name text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_user_type text DEFAULT 'user'
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_is_super boolean;
  v_is_admin boolean;
  v_final_type public.user_type;
  v_profile public.profiles;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_is_super := public.check_user_role(v_caller_id, 'super_admin');
  v_is_admin := public.check_user_role(v_caller_id, 'admin');

  IF NOT v_is_super AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF p_user_type = 'super_admin' THEN
    RAISE EXCEPTION 'Cannot create another super_admin via this endpoint';
  END IF;

  IF p_user_type = 'admin' AND NOT v_is_super THEN
    RAISE EXCEPTION 'Only super_admin can create admin tenants';
  END IF;

  v_final_type := p_user_type::public.user_type;

  INSERT INTO public.profiles (
    user_id, full_name, company_name, phone, user_type, is_active, created_by
  )
  VALUES (
    target_user_id, p_full_name, NULLIF(p_company_name, ''), NULLIF(p_phone, ''), v_final_type, true, v_caller_id
  )
  ON CONFLICT (user_id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    company_name = EXCLUDED.company_name,
    phone = EXCLUDED.phone,
    user_type = EXCLUDED.user_type,
    is_active = true,
    created_by = COALESCE(public.profiles.created_by, EXCLUDED.created_by),
    updated_at = now()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_configure_user_profile(uuid, text, text, text, text) TO authenticated;

-- Webhook counter RPCs
CREATE OR REPLACE FUNCTION public.increment_webhook_success(template_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.webhook_templates
  SET success_count = success_count + 1,
      last_triggered = now(),
      updated_at = now()
  WHERE id = template_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_webhook_error(template_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.webhook_templates
  SET error_count = error_count + 1,
      last_triggered = now(),
      updated_at = now()
  WHERE id = template_id;
  RETURN FOUND;
END;
$$;

GRANT EXECUTE ON FUNCTION public.increment_webhook_success(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_webhook_error(uuid) TO authenticated, service_role;

-- Real webhook event processor: creates/updates contact, creates/links group in real time
CREATE OR REPLACE FUNCTION public.process_webhook_event(
  p_template_id uuid,
  p_event_data jsonb,
  p_contact_name text,
  p_contact_phone text,
  p_contact_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_template public.webhook_templates;
  v_group_name text;
  v_group_id uuid;
  v_contact_id uuid;
BEGIN
  SELECT * INTO v_template
  FROM public.webhook_templates
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Template de webhook não encontrado');
  END IF;

  IF auth.uid() IS NOT NULL AND auth.uid() <> v_template.user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Acesso negado ao template');
  END IF;

  v_group_name := CASE v_template.type
    WHEN 'purchase' THEN 'Compra Realizada'
    WHEN 'abandoned_cart' THEN 'Carrinho Abandonado'
    WHEN 'purchase_started' THEN 'Compra Iniciada'
    WHEN 'express_payment' THEN 'Pagamento Via Express'
    WHEN 'reference_payment' THEN 'Pagamento Por Referência'
    WHEN 'pending_purchase' THEN 'Compras Pendentes'
    WHEN 'new_registration' THEN 'Novos Cadastros'
    ELSE v_template.name
  END;

  -- Reuse linked group or group with same name for this tenant
  SELECT wg.contact_group_id INTO v_group_id
  FROM public.webhook_groups wg
  JOIN public.contact_groups cg ON cg.id = wg.contact_group_id
  WHERE wg.webhook_template_id = p_template_id
    AND cg.user_id = v_template.user_id
  LIMIT 1;

  IF v_group_id IS NULL THEN
    SELECT id INTO v_group_id
    FROM public.contact_groups
    WHERE user_id = v_template.user_id
      AND name = v_group_name
    LIMIT 1;
  END IF;

  IF v_group_id IS NULL THEN
    INSERT INTO public.contact_groups (user_id, name, description)
    VALUES (
      v_template.user_id,
      v_group_name,
      format('Grupo automático para eventos de %s (%s)', v_group_name, v_template.name)
    )
    RETURNING id INTO v_group_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.webhook_groups
    WHERE webhook_template_id = p_template_id AND contact_group_id = v_group_id
  ) THEN
    INSERT INTO public.webhook_groups (webhook_template_id, contact_group_id)
    VALUES (p_template_id, v_group_id);
  END IF;

  -- Upsert contact for this tenant by phone
  SELECT id INTO v_contact_id
  FROM public.contacts
  WHERE user_id = v_template.user_id
    AND phone = p_contact_phone
  LIMIT 1;

  IF v_contact_id IS NULL THEN
    INSERT INTO public.contacts (
      user_id, name, phone, email, webhook_data, webhook_event_type
    )
    VALUES (
      v_template.user_id,
      COALESCE(NULLIF(p_contact_name, ''), 'Cliente'),
      p_contact_phone,
      NULLIF(p_contact_email, ''),
      p_event_data,
      v_template.type
    )
    RETURNING id INTO v_contact_id;
  ELSE
    UPDATE public.contacts
    SET name = COALESCE(NULLIF(p_contact_name, ''), name),
        email = COALESCE(NULLIF(p_contact_email, ''), email),
        webhook_data = p_event_data,
        webhook_event_type = v_template.type,
        updated_at = now()
    WHERE id = v_contact_id;
  END IF;

  INSERT INTO public.contact_group_members (contact_id, group_id)
  VALUES (v_contact_id, v_group_id)
  ON CONFLICT (contact_id, group_id) DO NOTHING;

  UPDATE public.webhook_templates
  SET success_count = success_count + 1,
      last_triggered = now(),
      updated_at = now()
  WHERE id = p_template_id;

  RETURN jsonb_build_object(
    'success', true,
    'contact_id', v_contact_id,
    'group_id', v_group_id,
    'group_name', v_group_name
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.process_webhook_event(uuid, jsonb, text, text, text) TO authenticated, service_role;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_senders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_groups ENABLE ROW LEVEL SECURITY;

-- Profiles RLS (multi-tenant)
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR created_by = auth.uid()
  );

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR created_by = auth.uid()
  )
  WITH CHECK (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
    OR created_by = auth.uid()
  );

-- Tenant-scoped policies for user-owned tables
DROP POLICY IF EXISTS "contacts_tenant_policy" ON public.contacts;
CREATE POLICY "contacts_tenant_policy" ON public.contacts
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "contact_groups_tenant_policy" ON public.contact_groups;
CREATE POLICY "contact_groups_tenant_policy" ON public.contact_groups
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "contact_group_members_tenant_policy" ON public.contact_group_members;
CREATE POLICY "contact_group_members_tenant_policy" ON public.contact_group_members
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.contact_groups cg
      WHERE cg.id = group_id AND cg.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.contact_groups cg
      WHERE cg.id = group_id AND cg.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "sms_messages_tenant_policy" ON public.sms_messages;
CREATE POLICY "sms_messages_tenant_policy" ON public.sms_messages
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_tenant_policy" ON public.notifications;
CREATE POLICY "notifications_tenant_policy" ON public.notifications
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "credit_logs_tenant_policy" ON public.credit_logs;
CREATE POLICY "credit_logs_tenant_policy" ON public.credit_logs
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_senders_tenant_policy" ON public.user_senders;
CREATE POLICY "user_senders_tenant_policy" ON public.user_senders
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "webhook_templates_tenant_policy" ON public.webhook_templates;
CREATE POLICY "webhook_templates_tenant_policy" ON public.webhook_templates
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "webhook_groups_tenant_policy" ON public.webhook_groups;
CREATE POLICY "webhook_groups_tenant_policy" ON public.webhook_groups
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.webhook_templates wt
      WHERE wt.id = webhook_template_id AND wt.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.webhook_templates wt
      WHERE wt.id = webhook_template_id AND wt.user_id = auth.uid()
    )
  );
