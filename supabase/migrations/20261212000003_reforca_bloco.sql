-- ---------------------------------------------------------------------
-- Reforça a regra: uma mensagem por contato, por bloco, ponto final
--
-- O livro-razão (funnel_deliveries) já impedia o reenvio no momento do
-- disparo. Faltavam duas coisas:
--
--  1. A reentrada era aceite. Terminada a sequência, a mesma pessoa
--     podia submeter de novo: nascia uma submissão, nascia uma execução,
--     e o motor percorria o funil inteiro só para saltar bloco a bloco.
--     Funcionava, mas gastava ciclo, sujava os dados e não avisava
--     ninguém. Agora a porta responde antes de abrir.
--
--  2. Um bloco com regra distante prendia a pessoa. "Dia 31 só aos
--     domingos" pode levar meses; sem data de fim no funil, ela ficava
--     parada lá para sempre. Cada bloco passa a ter um prazo: não
--     conseguindo sair dentro dele, é saltado e o fluxo segue.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- Este número já esgotou este funil?
--
-- Esgotou = recebeu todos os blocos de mensagem que o canvas tem. Só
-- então a reentrada é recusada; quem recebeu parte da sequência volta e
-- recebe o que falta.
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
  v_blocos integer;
  v_entregues integer;
BEGIN
  SELECT allow_resend INTO v_permite_repetir FROM public.funnels WHERE id = p_funnel_id;

  -- Funil feito para repetir: a porta fica aberta
  IF COALESCE(v_permite_repetir, false) THEN
    RETURN false;
  END IF;

  SELECT count(*)::int INTO v_blocos
  FROM public.funnels f, jsonb_array_elements(f.canvas->'nodes') n
  WHERE f.id = p_funnel_id AND n->>'type' = 'messageNode';

  -- Canvas sem mensagem nenhuma: não há o que esgotar
  IF COALESCE(v_blocos, 0) = 0 THEN
    RETURN false;
  END IF;

  SELECT count(DISTINCT d.node_id)::int INTO v_entregues
  FROM public.funnel_deliveries d
  WHERE d.funnel_id = p_funnel_id AND d.phone = p_phone;

  RETURN COALESCE(v_entregues, 0) >= v_blocos;
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_already_served(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- A checagem do formulário passa a considerar o esgotamento, para a
-- pessoa ver na hora que não precisa preencher.
-- ---------------------------------------------------------------------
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
  v_esgotou boolean;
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

  v_esgotou := public.funnel_already_served(v_funnel.id, '+' || v_digitos)
            OR public.funnel_already_served(v_funnel.id, v_digitos);

  RETURN jsonb_build_object(
    'checked', true,
    'registered', v_inscrito OR v_recebeu,
    'already_received', v_recebeu,
    'completed', v_esgotou
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_contact_exists(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.funnel_contact_exists(text, text) TO anon, authenticated;
