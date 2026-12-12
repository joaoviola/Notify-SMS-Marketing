-- ---------------------------------------------------------------------
-- Pré-voo: rodar na PRODUÇÃO antes de aplicar 20261212000001
--
-- Essa migração revoga a execução de todas as funções e devolve uma
-- lista fixa, montada a partir do banco local. Se a produção tiver
-- função que o local não tem, ela fica sem GRANT nenhum e quem a chama
-- passa a receber "permission denied".
--
-- Este script não altera nada. Só mostra o que a migração vai deixar
-- para trás, para a lista ser corrigida ANTES e não depois.
--
-- Como rodar (só leitura, seguro):
--   psql "<STRING_DE_CONEXAO_DA_PRODUCAO>" -f scripts/pre-voo-producao.sql
-- ---------------------------------------------------------------------

\echo ''
\echo '=== 1. Funções da produção que a migração NÃO devolve a ninguém ==='
\echo '    Se algo aparecer aqui e for chamado pelo painel, a lista do'
\echo '    passo 3 da migração precisa ser corrigida antes de aplicar.'
\echo ''

WITH devolvidas AS (
  SELECT unnest(ARRAY[
    -- sem login
    'get_public_funnel', 'get_brand_settings', 'has_super_admin',
    'funnel_contact_exists',
    -- com login
    'admin_adjust_credits', 'admin_configure_user_profile', 'admin_create_sender',
    'admin_get_user_detail', 'admin_list_deletion_requests', 'admin_list_license_requests',
    'admin_list_senders', 'admin_list_staff', 'admin_list_staff_candidates',
    'admin_list_tenants', 'admin_review_deletion_request', 'admin_review_license_request',
    'admin_review_sender', 'admin_set_staff_role', 'admin_set_system_default_sender',
    'assign_support_ticket', 'cancel_data_deletion', 'cancel_funnel_runs',
    'check_message_keywords', 'check_user_role', 'create_api_key', 'create_funnel',
    'delete_contacts_bulk', 'effective_permissions', 'get_credit_balance',
    'get_funnel_delivery_stats', 'get_funnel_stats', 'get_funnel_variables',
    'get_last_webhook_payload', 'get_my_plan', 'get_personal_data_summary',
    'get_provider_credentials', 'get_usable_senders', 'get_webhook_variables',
    'has_permission', 'has_usable_provider', 'list_support_tickets',
    'list_ticket_messages', 'open_support_ticket', 'record_funnel_payload',
    'record_webhook_payload', 'reply_support_ticket', 'request_data_deletion',
    'request_license', 'request_sender', 'rotate_funnel_webhook_token',
    'save_provider_credentials', 'set_default_sender'
  ]) AS nome
),
-- Gatilhos e ajudantes internos nunca são chamados pelo navegador
internas AS (
  SELECT unnest(ARRAY[
    'handle_new_user', 'update_updated_at_column', 'protect_profile_role',
    'protect_sender_insert', 'protect_sender_status', 'cleanup_group_contacts',
    'set_funnel_webhook_token', 'trim_webhook_payloads', 'slugify',
    'normalize_text', 'compact_text', 'regex_escape', 'flatten_jsonb',
    'unaccent', 'unaccent_init', 'unaccent_lexize', 'default_permissions'
  ]) AS nome
),
-- Só as Edge Functions tocam nestas, com o service_role
so_servico AS (
  SELECT unnest(ARRAY[
    'resolve_provider_credentials', 'debit_credits', 'refund_credits',
    'resolve_api_key', 'resolve_funnel_by_token', 'resolve_sender',
    'count_recent_submissions', 'log_blocked_message', 'claim_funnel_run',
    'process_webhook_event', 'increment_webhook_success', 'increment_webhook_error'
  ]) AS nome
)
SELECT p.proname AS funcao_sem_grant,
       CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE')
            THEN 'hoje anon chama' ELSE '' END AS situacao_atual,
       CASE WHEN has_function_privilege('authenticated', p.oid, 'EXECUTE')
            THEN 'hoje authenticated chama' ELSE '' END AS situacao_atual_2
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prokind = 'f'
  AND p.proname NOT IN (SELECT nome FROM devolvidas)
  AND p.proname NOT IN (SELECT nome FROM internas)
  AND p.proname NOT IN (SELECT nome FROM so_servico)
ORDER BY 1;

\echo ''
\echo '=== 2. As três falhas críticas estão abertas nesta produção? ==='
\echo ''

SELECT 'resolve_provider_credentials' AS funcao,
       has_function_privilege('anon', 'public.resolve_provider_credentials(uuid)', 'EXECUTE') AS anon_pode_chamar
UNION ALL SELECT 'refund_credits',
       has_function_privilege('anon', 'public.refund_credits(uuid,numeric,text)', 'EXECUTE')
UNION ALL SELECT 'debit_credits',
       has_function_privilege('anon', 'public.debit_credits(uuid,numeric,text)', 'EXECUTE');

\echo ''
\echo '=== 3. Tabelas em que anon ainda escreve ==='
\echo ''

SELECT table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS permissoes
FROM information_schema.role_table_grants
WHERE grantee = 'anon' AND table_schema = 'public'
  AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
GROUP BY table_name ORDER BY 1;

\echo ''
\echo '=== 4. Histórico de migrações já aplicado lá ==='
\echo '    Se estiver vazio ou muito atrás, a produção não foi construída'
\echo '    por estas migrações e um db push vai divergir. Nesse caso,'
\echo '    aplicar SÓ a de segurança, à mão.'
\echo ''

SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 12;
