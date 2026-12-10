-- ---------------------------------------------------------------------
-- Equipe interna: listagem para a tela de funções e permissões
--
-- admin_list_tenants devolve a carteira de clientes. Para a equipe, o
-- super admin precisa ver quem já tem função, com que permissões e com
-- quantos chamados em mão.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_staff()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  company_name text,
  phone text,
  user_type public.user_type,
  staff_role text,
  permissions text[],
  is_active boolean,
  created_at timestamptz,
  open_tickets integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT
    p.user_id,
    p.full_name,
    p.company_name,
    p.phone,
    p.user_type,
    p.staff_role,
    COALESCE(p.permissions, '{}') AS permissions,
    p.is_active,
    p.created_at,
    (SELECT count(*)::int FROM public.support_tickets t
      WHERE t.assigned_to = p.user_id
        AND t.status NOT IN ('resolvido', 'fechado')) AS open_tickets
  FROM public.profiles p
  WHERE public.check_user_role(auth.uid(), 'super_admin')
    AND (p.staff_role IS NOT NULL OR p.user_type IN ('admin', 'super_admin'))
  ORDER BY
    CASE WHEN p.user_type = 'super_admin' THEN 0 ELSE 1 END,
    p.created_at;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_staff() TO authenticated;

-- Candidatos a receber função: contas comuns, que ainda não são equipe.
CREATE OR REPLACE FUNCTION public.admin_list_staff_candidates()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  company_name text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT p.user_id, p.full_name, p.company_name, p.created_at
  FROM public.profiles p
  WHERE public.check_user_role(auth.uid(), 'super_admin')
    AND p.staff_role IS NULL
    AND p.user_type = 'user'
  ORDER BY p.full_name NULLS LAST;
$fn$;

GRANT EXECUTE ON FUNCTION public.admin_list_staff_candidates() TO authenticated;
