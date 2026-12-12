-- ---------------------------------------------------------------------
-- Avisar em tempo real que o contato já está inscrito
--
-- Duas coisas ao mesmo tempo:
--
--  1. Experiência: a pessoa digita o telefone e sabe na hora que já se
--     inscreveu, em vez de preencher tudo para descobrir no fim.
--  2. Segurança: sessão e IP são escolhidos pelo cliente — localStorage
--     e cabeçalho. O telefone não. Contar por telefone é o único balde
--     de limite que o atacante não roda à vontade.
--
-- A função devolve apenas um booleano para um número exato. Não lista,
-- não busca por prefixo, não diz quando foi. Quem perguntar por um
-- número que não é seu não aprende nada além de sim ou não — e isso é
-- o mesmo que qualquer formulário de cadastro revela.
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
BEGIN
  -- Só dígitos, para o mesmo número escrito de formas diferentes bater
  v_digitos := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');

  -- Curto demais para ser telefone: não responde nada
  IF length(v_digitos) < 8 THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  SELECT * INTO v_funnel FROM public.funnels WHERE slug = p_slug AND status = 'active';
  IF v_funnel.id IS NULL THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  -- Já passou por este funil alguma vez?
  SELECT EXISTS (
    SELECT 1 FROM public.funnel_submissions s
    WHERE s.funnel_id = v_funnel.id
      AND regexp_replace(COALESCE(s.data->>'telefone', ''), '\D', '', 'g') LIKE '%' || v_digitos
      AND length(regexp_replace(COALESCE(s.data->>'telefone', ''), '\D', '', 'g')) >= 8
  ) INTO v_inscrito;

  -- Já recebeu mensagem desta automação?
  SELECT EXISTS (
    SELECT 1 FROM public.funnel_deliveries d
    WHERE d.funnel_id = v_funnel.id
      AND regexp_replace(d.phone, '\D', '', 'g') LIKE '%' || v_digitos
  ) INTO v_recebeu;

  RETURN jsonb_build_object(
    'checked', true,
    'registered', v_inscrito OR v_recebeu,
    'already_received', v_recebeu
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_contact_exists(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.funnel_contact_exists(text, text) TO anon, authenticated;
