-- ---------------------------------------------------------------------
-- Nenhum contato recebe a mesma mensagem duas vezes
--
-- Três caminhos levavam ao envio repetido, e todos gastam crédito real:
--
--   1. Dois processadores pegando a mesma execução ao mesmo tempo — o
--      motor fazia SELECT e só depois UPDATE, sem reserva no meio.
--   2. Um laço no canvas: nada impedia ligar uma mensagem de volta a um
--      bloco anterior, e a execução girava para sempre.
--   3. Reentrada: o índice único de execução ativa só vale enquanto o
--      status é 'running'. Terminada a sequência, o mesmo número entrava
--      de novo e recebia tudo outra vez.
--
-- A defesa central é um livro-razão: antes de enviar, o motor reserva o
-- par (funil, bloco, contato). A reserva é uma linha com chave única, de
-- modo que a segunda tentativa falha no banco, não na lógica.
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.funnel_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  funnel_id uuid NOT NULL REFERENCES public.funnels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE CASCADE,
  -- O telefone fica como rede de segurança: se o contato for apagado e
  -- recriado, o id muda mas o número não.
  phone text NOT NULL,
  run_id uuid REFERENCES public.funnel_runs(id) ON DELETE SET NULL,
  message_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- O coração da proteção: um bloco entrega no máximo uma vez por número.
CREATE UNIQUE INDEX IF NOT EXISTS funnel_deliveries_unica_idx
  ON public.funnel_deliveries (funnel_id, node_id, phone);

CREATE INDEX IF NOT EXISTS funnel_deliveries_funnel_idx
  ON public.funnel_deliveries (funnel_id, created_at DESC);

ALTER TABLE public.funnel_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "funnel_deliveries_owner_select" ON public.funnel_deliveries;
CREATE POLICY "funnel_deliveries_owner_select" ON public.funnel_deliveries
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.check_user_role(auth.uid(), 'super_admin'));

-- Só o motor escreve, via service_role. Ninguém apaga o próprio histórico
-- de entregas: é ele que impede o reenvio.

-- ---------------------------------------------------------------------
-- Reserva atômica de uma execução
--
-- Devolve a execução só para quem conseguir empurrar o next_run_at. Quem
-- chegar depois recebe zero linhas e segue em frente. Resolve a corrida
-- entre o cron e o botão "Processar agora".
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_funnel_run(
  p_run_id uuid,
  p_lease_seconds integer DEFAULT 600
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $fn$
  WITH reservada AS (
    UPDATE public.funnel_runs
    SET next_run_at = now() + make_interval(secs => p_lease_seconds)
    WHERE id = p_run_id
      AND status = 'running'
      AND next_run_at <= now()
    RETURNING id
  )
  SELECT EXISTS (SELECT 1 FROM reservada);
$fn$;

REVOKE ALL ON FUNCTION public.claim_funnel_run(uuid, integer) FROM public, authenticated, anon;

-- ---------------------------------------------------------------------
-- Teto de passos por execução
--
-- Mesmo com o livro-razão, um laço faria a execução girar sem enviar
-- nada, consumindo processamento. Acima do teto a execução é encerrada
-- com erro, e o dono vê o motivo na aba Atividade.
-- ---------------------------------------------------------------------
ALTER TABLE public.funnel_runs
  ADD COLUMN IF NOT EXISTS steps_taken integer NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------
-- Reenvio: desligado por padrão
--
-- O comportamento seguro é cada pessoa receber cada mensagem uma vez. Um
-- funil que existe para repetir de propósito (lembrete todo mês) liga
-- isto de forma explícita, sabendo o que está a fazer.
-- ---------------------------------------------------------------------
ALTER TABLE public.funnels
  ADD COLUMN IF NOT EXISTS allow_resend boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.funnels.allow_resend IS
  'Quando falso (padrão), cada contato recebe cada bloco de mensagem uma única vez.';

-- ---------------------------------------------------------------------
-- O que já foi entregue, para a tela de Atividade
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_funnel_delivery_stats(p_funnel_id uuid)
RETURNS TABLE (
  node_id text,
  entregues integer,
  ultimo timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT d.node_id, count(*)::int, max(d.created_at)
  FROM public.funnel_deliveries d
  JOIN public.funnels f ON f.id = d.funnel_id
  WHERE d.funnel_id = p_funnel_id
    AND (f.user_id = auth.uid() OR public.check_user_role(auth.uid(), 'super_admin'))
  GROUP BY d.node_id;
$fn$;

GRANT EXECUTE ON FUNCTION public.get_funnel_delivery_stats(uuid) TO authenticated;
