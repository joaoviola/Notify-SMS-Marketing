-- =====================================================================
-- get_public_funnel v2
--
-- Antes, um funil em rascunho ou pausado devolvia NULL e o visitante via
-- "Formulário não encontrado" — o que faz o dono pensar que o link está
-- quebrado, quando na verdade só falta ativar. Agora cada situação tem
-- o seu próprio estado.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.get_public_funnel(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row public.funnels;
BEGIN
  SELECT * INTO v_row FROM public.funnels WHERE slug = p_slug;

  -- Slug não existe mesmo
  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Existe, mas ainda não foi publicado
  IF v_row.status <> 'active' THEN
    RETURN jsonb_build_object(
      'slug', v_row.slug,
      'state', CASE v_row.status
        WHEN 'draft' THEN 'draft'
        WHEN 'paused' THEN 'paused'
        ELSE 'archived'
      END,
      'closed', true,
      'form_title', COALESCE(v_row.form_title, v_row.name),
      'form_brand', v_row.form_brand,
      'form_primary_color', v_row.form_primary_color
    );
  END IF;

  -- Ativo, mas fora da janela de datas
  IF (v_row.starts_at IS NOT NULL AND now() < v_row.starts_at) THEN
    RETURN jsonb_build_object(
      'slug', v_row.slug,
      'state', 'not_started',
      'closed', true,
      'starts_at', v_row.starts_at,
      'form_title', COALESCE(v_row.form_title, v_row.name),
      'form_brand', v_row.form_brand,
      'form_primary_color', v_row.form_primary_color
    );
  END IF;

  IF (v_row.ends_at IS NOT NULL AND now() > v_row.ends_at) THEN
    RETURN jsonb_build_object(
      'slug', v_row.slug,
      'state', 'ended',
      'closed', true,
      'form_title', COALESCE(v_row.form_title, v_row.name),
      'form_brand', v_row.form_brand,
      'form_primary_color', v_row.form_primary_color
    );
  END IF;

  RETURN jsonb_build_object(
    'slug', v_row.slug,
    'state', 'open',
    'closed', false,
    'form_title', COALESCE(v_row.form_title, v_row.name),
    'form_brand', v_row.form_brand,
    'form_description', v_row.form_description,
    'form_success_message', v_row.form_success_message,
    'form_primary_color', v_row.form_primary_color,
    'form_fields', v_row.form_fields
  );
END;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_public_funnel(text) TO anon, authenticated;
