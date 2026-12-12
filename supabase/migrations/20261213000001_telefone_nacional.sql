-- ---------------------------------------------------------------------
-- Comparar telefones pelos últimos 9 dígitos
--
-- A comparação era por sufixo numa direção só: o guardado tinha de
-- terminar com o digitado. Na prática a base tem "923888777" e a pessoa
-- escreve "+244923888777" — mais longo — e a verificação dizia que era
-- número novo. O aviso nunca aparecia justamente a quem já estava
-- inscrito.
--
-- Angola usa 9 dígitos nacionais. Comparar os últimos 9 de cada lado
-- resolve +244, 00244, espaços e traços de uma vez.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.telefone_nacional(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT right(regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g'), 9);
$fn$;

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
  v_nac text;
  v_inscrito boolean;
  v_recebeu boolean;
BEGIN
  v_nac := public.telefone_nacional(p_phone);

  IF length(v_nac) < 8 THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  SELECT * INTO v_funnel FROM public.funnels WHERE slug = p_slug AND status = 'active';
  IF v_funnel.id IS NULL THEN
    RETURN jsonb_build_object('checked', false);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_submissions s
    WHERE s.funnel_id = v_funnel.id
      AND public.telefone_nacional(s.data->>'telefone') = v_nac
  ) INTO v_inscrito;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_deliveries d
    WHERE d.funnel_id = v_funnel.id
      AND public.telefone_nacional(d.phone) = v_nac
  ) INTO v_recebeu;

  RETURN jsonb_build_object(
    'checked', true,
    'registered', v_inscrito OR v_recebeu,
    'already_received', v_recebeu,
    'completed', public.funnel_already_served(v_funnel.id, p_phone)
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_contact_exists(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.funnel_contact_exists(text, text) TO anon, authenticated;

-- A porta de entrada sofria do mesmo problema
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
  v_nac text;
  v_completou boolean;
  v_recebeu boolean;
BEGIN
  SELECT allow_resend INTO v_permite_repetir FROM public.funnels WHERE id = p_funnel_id;
  IF COALESCE(v_permite_repetir, false) THEN RETURN false; END IF;

  v_nac := public.telefone_nacional(p_phone);
  IF length(v_nac) < 8 THEN RETURN false; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_runs r
    WHERE r.funnel_id = p_funnel_id
      AND r.status = 'completed'
      AND public.telefone_nacional(r.phone) = v_nac
  ) INTO v_completou;

  IF NOT v_completou THEN RETURN false; END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.funnel_deliveries d
    WHERE d.funnel_id = p_funnel_id
      AND public.telefone_nacional(d.phone) = v_nac
  ) INTO v_recebeu;

  RETURN v_recebeu;
END;
$fn$;

REVOKE ALL ON FUNCTION public.funnel_already_served(uuid, text) FROM PUBLIC, anon, authenticated;

-- E o teste "já é meu contato" do bloco de condição
CREATE OR REPLACE FUNCTION public.contact_exists_for_user(
  p_user_id uuid,
  p_phone text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM public.contacts c
    WHERE c.user_id = p_user_id
      AND length(public.telefone_nacional(p_phone)) >= 8
      AND public.telefone_nacional(c.phone) = public.telefone_nacional(p_phone)
  );
$fn$;

REVOKE ALL ON FUNCTION public.contact_exists_for_user(uuid, text) FROM PUBLIC, anon, authenticated;
