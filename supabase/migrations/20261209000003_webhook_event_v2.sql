-- =====================================================================
-- process_webhook_event v2
--
-- Mudancas:
--  * deixa de incrementar success_count. "Sucesso" passou a significar
--    "SMS aceite pelo provedor", e quem sabe isso e a Edge Function.
--    Antes o contador subia so por ter gravado o contacto, e ainda era
--    incrementado outra vez pela funcao -> contagem dupla.
--  * devolve tambem se o contacto foi criado ou atualizado.
-- =====================================================================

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
AS $fn$
DECLARE
  v_template public.webhook_templates;
  v_group_name text;
  v_group_id uuid;
  v_contact_id uuid;
  v_created boolean := false;
BEGIN
  SELECT * INTO v_template
  FROM public.webhook_templates
  WHERE id = p_template_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Template de webhook nao encontrado');
  END IF;

  -- Chamadas autenticadas so podem mexer nos proprios templates.
  -- O service_role (Edge Function) tem auth.uid() NULL e passa.
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_template.user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Acesso negado ao template');
  END IF;

  IF COALESCE(btrim(p_contact_phone), '') = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Telefone do contacto obrigatorio');
  END IF;

  v_group_name := CASE v_template.type
    WHEN 'purchase' THEN 'Compra Realizada'
    WHEN 'abandoned_cart' THEN 'Carrinho Abandonado'
    WHEN 'purchase_started' THEN 'Compra Iniciada'
    WHEN 'express_payment' THEN 'Pagamento Via Express'
    WHEN 'reference_payment' THEN 'Pagamento Por Referencia'
    WHEN 'pending_purchase' THEN 'Compras Pendentes'
    WHEN 'new_registration' THEN 'Novos Cadastros'
    ELSE v_template.name
  END;

  -- Reaproveita grupo ja ligado ao template, ou um com o mesmo nome no tenant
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
      format('Grupo automatico para eventos de %s (%s)', v_group_name, v_template.name)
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

  -- Upsert do contacto do tenant pelo telefone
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
      COALESCE(NULLIF(btrim(p_contact_name), ''), 'Cliente'),
      p_contact_phone,
      NULLIF(btrim(p_contact_email), ''),
      p_event_data,
      v_template.type
    )
    RETURNING id INTO v_contact_id;
    v_created := true;
  ELSE
    UPDATE public.contacts
    SET name = COALESCE(NULLIF(btrim(p_contact_name), ''), name),
        email = COALESCE(NULLIF(btrim(p_contact_email), ''), email),
        webhook_data = p_event_data,
        webhook_event_type = v_template.type,
        updated_at = now()
    WHERE id = v_contact_id;
  END IF;

  INSERT INTO public.contact_group_members (contact_id, group_id)
  VALUES (v_contact_id, v_group_id)
  ON CONFLICT (contact_id, group_id) DO NOTHING;

  UPDATE public.webhook_templates
  SET last_triggered = now(),
      updated_at = now()
  WHERE id = p_template_id;

  RETURN jsonb_build_object(
    'success', true,
    'contact_id', v_contact_id,
    'contact_created', v_created,
    'group_id', v_group_id,
    'group_name', v_group_name
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.process_webhook_event(uuid, jsonb, text, text, text)
  TO authenticated, service_role;
