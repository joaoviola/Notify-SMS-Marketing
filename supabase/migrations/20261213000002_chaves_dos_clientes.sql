-- ---------------------------------------------------------------------
-- Quem ativou a API, visto pela administração
--
-- O super admin tinha a tela de Integração escondida, e nenhuma forma de
-- saber quais clientes estavam a usar a API nem quanto. Sem isso não há
-- como apoiar quem integra, nem perceber que um consumo disparou.
--
-- Mostra o estado da chave e o uso — nunca o segredo: a tabela guarda só
-- o resumo criptográfico, e nem ele sai daqui.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_api_keys()
RETURNS TABLE (
  id uuid,
  user_id uuid,
  dono text,
  empresa text,
  nome text,
  prefixo text,
  ativa boolean,
  criada_em timestamptz,
  ultimo_uso timestamptz,
  mensagens_api integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    k.id, k.user_id,
    COALESCE(p.full_name, 'Sem nome'), p.company_name,
    k.name, k.key_prefix, k.is_active, k.created_at, k.last_used_at,
    (SELECT count(*)::int FROM public.sms_messages m
      WHERE m.user_id = k.user_id)
  FROM public.api_keys k
  LEFT JOIN public.profiles p ON p.user_id = k.user_id
  WHERE public.has_permission('tenants.view')
  ORDER BY k.is_active DESC, k.last_used_at DESC NULLS LAST, k.created_at DESC;
$fn$;

REVOKE ALL ON FUNCTION public.admin_list_api_keys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_api_keys() TO authenticated;
