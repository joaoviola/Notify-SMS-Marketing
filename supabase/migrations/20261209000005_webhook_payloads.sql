-- =====================================================================
-- Captura dos payloads recebidos de plataformas terceiras, para que o
-- usuario veja as variaveis reais disponiveis e as use no template.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.webhook_payloads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_template_id uuid NOT NULL REFERENCES public.webhook_templates(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  source text,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_payloads_template_idx
  ON public.webhook_payloads (webhook_template_id, received_at DESC);

ALTER TABLE public.webhook_payloads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "webhook_payloads_select" ON public.webhook_payloads;
CREATE POLICY "webhook_payloads_select" ON public.webhook_payloads
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.check_user_role(auth.uid(), 'super_admin')
  );

DROP POLICY IF EXISTS "webhook_payloads_delete" ON public.webhook_payloads;
CREATE POLICY "webhook_payloads_delete" ON public.webhook_payloads
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- Mantem apenas as 20 ultimas amostras por template
CREATE OR REPLACE FUNCTION public.trim_webhook_payloads()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  DELETE FROM public.webhook_payloads
  WHERE webhook_template_id = NEW.webhook_template_id
    AND id NOT IN (
      SELECT id FROM public.webhook_payloads
      WHERE webhook_template_id = NEW.webhook_template_id
      ORDER BY received_at DESC
      LIMIT 20
    );
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS trim_webhook_payloads_trigger ON public.webhook_payloads;
CREATE TRIGGER trim_webhook_payloads_trigger
  AFTER INSERT ON public.webhook_payloads
  FOR EACH ROW
  EXECUTE FUNCTION public.trim_webhook_payloads();

-- Registra um payload recebido (chamado pelo service_role na Edge Function)
CREATE OR REPLACE FUNCTION public.record_webhook_payload(
  p_template_id uuid,
  p_payload jsonb,
  p_source text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
  v_id uuid;
BEGIN
  SELECT user_id INTO v_owner FROM public.webhook_templates WHERE id = p_template_id;
  IF v_owner IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.webhook_payloads (webhook_template_id, user_id, payload, source)
  VALUES (p_template_id, v_owner, p_payload, p_source)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.record_webhook_payload(uuid, jsonb, text)
  TO service_role, authenticated;

-- ---------------------------------------------------------------------
-- Extrai as variaveis disponiveis a partir dos payloads ja recebidos.
-- Achata o JSON em caminhos com ponto: cliente.nome, itens.0.preco, ...
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.flatten_jsonb(p_data jsonb, p_prefix text DEFAULT '')
RETURNS TABLE (path text, value text, value_type text)
LANGUAGE plpgsql
IMMUTABLE
AS $fn$
DECLARE
  k text;
  v jsonb;
  i integer;
  v_path text;
BEGIN
  IF p_data IS NULL THEN
    RETURN;
  END IF;

  IF jsonb_typeof(p_data) = 'object' THEN
    FOR k, v IN SELECT * FROM jsonb_each(p_data) LOOP
      v_path := CASE WHEN p_prefix = '' THEN k ELSE p_prefix || '.' || k END;

      IF jsonb_typeof(v) IN ('object', 'array') THEN
        RETURN QUERY SELECT * FROM public.flatten_jsonb(v, v_path);
      ELSE
        RETURN QUERY SELECT
          v_path,
          CASE WHEN jsonb_typeof(v) = 'string' THEN v #>> '{}' ELSE v::text END,
          jsonb_typeof(v);
      END IF;
    END LOOP;

  ELSIF jsonb_typeof(p_data) = 'array' THEN
    -- Apenas o primeiro item: serve de amostra sem explodir a lista
    i := 0;
    FOR v IN SELECT * FROM jsonb_array_elements(p_data) LOOP
      v_path := p_prefix || '.' || i::text;

      IF jsonb_typeof(v) IN ('object', 'array') THEN
        RETURN QUERY SELECT * FROM public.flatten_jsonb(v, v_path);
      ELSE
        RETURN QUERY SELECT
          v_path,
          CASE WHEN jsonb_typeof(v) = 'string' THEN v #>> '{}' ELSE v::text END,
          jsonb_typeof(v);
      END IF;

      i := i + 1;
      EXIT WHEN i >= 1;
    END LOOP;
  END IF;
END;
$fn$;

-- Variaveis descobertas para um template, com valor de exemplo
CREATE OR REPLACE FUNCTION public.get_webhook_variables(p_template_id uuid)
RETURNS TABLE (
  variable text,
  sample_value text,
  value_type text,
  occurrences integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
BEGIN
  SELECT user_id INTO v_owner FROM public.webhook_templates WHERE id = p_template_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Template nao encontrado';
  END IF;

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> v_owner
     AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  RETURN QUERY
  SELECT
    f.path,
    (array_agg(f.value ORDER BY p.received_at DESC))[1],
    (array_agg(f.value_type ORDER BY p.received_at DESC))[1],
    count(*)::int
  FROM public.webhook_payloads p
  CROSS JOIN LATERAL public.flatten_jsonb(p.payload) f
  WHERE p.webhook_template_id = p_template_id
  GROUP BY f.path
  ORDER BY count(*) DESC, f.path;
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_webhook_variables(uuid) TO authenticated;

-- Último payload recebido, para a tela de captura em tempo real
CREATE OR REPLACE FUNCTION public.get_last_webhook_payload(p_template_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_owner uuid;
  v_row public.webhook_payloads;
BEGIN
  SELECT user_id INTO v_owner FROM public.webhook_templates WHERE id = p_template_id;
  IF v_owner IS NULL THEN
    RETURN NULL;
  END IF;

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> v_owner
     AND NOT public.check_user_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Permissao negada';
  END IF;

  SELECT * INTO v_row
  FROM public.webhook_payloads
  WHERE webhook_template_id = p_template_id
  ORDER BY received_at DESC
  LIMIT 1;

  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'payload', v_row.payload,
    'source', v_row.source,
    'received_at', v_row.received_at
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_last_webhook_payload(uuid) TO authenticated;
