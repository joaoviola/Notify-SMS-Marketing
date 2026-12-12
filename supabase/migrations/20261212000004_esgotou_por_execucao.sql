-- ---------------------------------------------------------------------
-- "Já passou por aqui" passa a significar: completou uma execução
--
-- Antes era "recebeu todos os blocos de mensagem". Num funil com
-- condição isso nunca acontece: quem desce pelo ramo SIM nunca recebe
-- os blocos do NÃO, e a porta ficava aberta para sempre.
--
-- O critério certo é o percurso, não a contagem: entrou, andou o
-- caminho dele até o fim, está servido.
--
-- Com uma ressalva. Uma execução pode terminar sem ter entregue nada —
-- canvas sem mensagem, todos os blocos saltados pelo prazo, ramo de
-- condição que acaba em nada. Fechar a porta aí trancaria a pessoa de
-- fora sem ela nunca ter recebido coisa alguma. Por isso: completou
-- E recebeu ao menos uma mensagem.
--
-- Execução que falhou ou foi cancelada não conta: a pessoa não foi
-- servida, e deve poder voltar.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.funnel_already_served(
  p_funnel_id uuid,
  p_phone text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_permite_repetir boolean;
  v_digitos text;
  v_completou boolean;
  v_recebeu boolean;
BEGIN
  SELECT allow_resend INTO v_permite_repetir FROM public.funnels WHERE id = p_funnel_id;

  -- Funil feito para repetir: a porta fica aberta
  IF COALESCE(v_permite_repetir, false) THEN
    RETURN false;
  END IF;

  -- Compara só pelos dígitos: +244923000111 e 923000111 são a mesma pessoa
  v_digitos := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(v_digitos) < 8 THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_runs r
    WHERE r.funnel_id = p_funnel_id
      AND r.status = 'completed'
      AND regexp_replace(r.phone, '\D', '', 'g') LIKE '%' || v_digitos
  ) INTO v_completou;

  IF NOT v_completou THEN
    RETURN false;
  END IF;

  -- Completou sem receber nada não é estar servido
  SELECT EXISTS (
    SELECT 1 FROM public.funnel_deliveries d
    WHERE d.funnel_id = p_funnel_id
      AND regexp_replace(d.phone, '\D', '', 'g') LIKE '%' || v_digitos
  ) INTO v_recebeu;

  RETURN v_recebeu;
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_already_served(uuid, text) FROM PUBLIC, anon, authenticated;

-- A checagem do formulário já normaliza o número; basta uma chamada
CREATE OR REPLACE FUNCTION public.funnel_contact_exists(
  p_slug text,
  p_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_funnel public.funnels;
  v_digitos text;
  v_inscrito boolean;
  v_recebeu boolean;
BEGIN
  v_digitos := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');

  IF length(v_digitos) < 8 THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  SELECT * INTO v_funnel FROM public.funnels WHERE slug = p_slug AND status = 'active';
  IF v_funnel.id IS NULL THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_submissions s
    WHERE s.funnel_id = v_funnel.id
      AND regexp_replace(COALESCE(s.data->>'telefone', ''), '\D', '', 'g') LIKE '%' || v_digitos
      AND length(regexp_replace(COALESCE(s.data->>'telefone', ''), '\D', '', 'g')) >= 8
  ) INTO v_inscrito;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_deliveries d
    WHERE d.funnel_id = v_funnel.id
      AND regexp_replace(d.phone, '\D', '', 'g') LIKE '%' || v_digitos
  ) INTO v_recebeu;

  RETURN jsonb_build_object(
    'checked', true,
    'registered', v_inscrito OR v_recebeu,
    'already_received', v_recebeu,
    'completed', public.funnel_already_served(v_funnel.id, v_digitos)
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_contact_exists(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.funnel_contact_exists(text, text) TO anon, authenticated;
