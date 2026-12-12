// Motor dos funis de automação.
//
// Percorre as execuções cujo horário chegou e avança um bloco de cada vez.
// Roda no servidor, portanto a automação continua mesmo com o usuário offline —
// basta o funil estar ativo, o remetente aprovado e haver crédito.
//
// Invocação:
//   * cron/externo: header "x-cron-secret"
//   * usuário autenticado: processa apenas os funis dele (botão "Processar agora")

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings, runSendPipeline, type SystemSettings } from '../_shared/sendPipeline.ts';
import { renderTemplate } from '../_shared/twilio.ts';
import {
  proximoDisparoDoBloco, regraValida, passouDoPrazo, type BlockSchedule,
} from '../_shared/blockSchedule.ts';

const MAX_RUNS_PER_INVOCATION = 100;
// Um bloco que falha é tentado novamente; passando disso a execução é encerrada.
const MAX_ATTEMPTS = 3;
// Teto de blocos percorridos numa execução. Um laço no canvas faria a
// execução girar para sempre; acima disto ela é encerrada com erro.
const MAX_STEPS_POR_EXECUCAO = 200;
// Enquanto um processador trabalha numa execução, ela fica reservada por
// este tempo. Protege da corrida entre o cron e o botão "Processar agora".
const RESERVA_SEGUNDOS = 600;

interface CanvasNode {
  id: string;
  type: string;
  data: Record<string, unknown>;
}

interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

interface Canvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

interface FunnelRow {
  id: string;
  user_id: string;
  name: string;
  status: string;
  sender_name: string | null;
  canvas: Canvas;
  starts_at: string | null;
  ends_at: string | null;
  allow_resend: boolean;
  send_window_start: string | null;
  send_window_end: string | null;
  active_weekdays: number[] | null;
}

interface RunRow {
  id: string;
  funnel_id: string;
  user_id: string;
  contact_id: string | null;
  phone: string;
  current_node_id: string | null;
  context: Record<string, unknown>;
  attempts: number;
  steps_taken: number;
}

/** Converte "HH:MM:SS" em minutos desde a meia-noite. */
function timeToMinutes(value: string | null): number | null {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h)) return null;
  return h * 60 + (m || 0);
}

/**
 * Próximo instante em que o funil aceita enviar, respeitando janela de horário
 * e dias da semana ativos. Devolve null quando já pode enviar agora.
 */
function nextAllowedTime(funnel: FunnelRow, from: Date): Date | null {
  const weekdays = funnel.active_weekdays ?? [0, 1, 2, 3, 4, 5, 6];
  const start = timeToMinutes(funnel.send_window_start);
  const end = timeToMinutes(funnel.send_window_end);

  const candidate = new Date(from);

  // No máximo uma semana à frente: evita laço infinito com configuração inválida
  for (let i = 0; i < 8; i++) {
    const weekdayOk = weekdays.includes(candidate.getUTCDay());

    if (weekdayOk && start !== null && end !== null) {
      const minutes = candidate.getUTCHours() * 60 + candidate.getUTCMinutes();

      if (minutes < start) {
        const next = new Date(candidate);
        next.setUTCHours(Math.floor(start / 60), start % 60, 0, 0);
        return next;
      }
      if (minutes <= end) return null; // dentro da janela
    } else if (weekdayOk) {
      return null; // sem janela definida: qualquer hora serve
    }

    // Vai para o começo do próximo dia
    candidate.setUTCDate(candidate.getUTCDate() + 1);
    candidate.setUTCHours(start !== null ? Math.floor(start / 60) : 0, start !== null ? start % 60 : 0, 0, 0);
  }

  return null;
}

function findNextNode(canvas: Canvas, nodeId: string, handle?: string): CanvasNode | null {
  // Com saída indicada (SIM/NÃO), é aquela saída ou nenhuma.
  //
  // Havia aqui um recuo para "qualquer aresta deste bloco" quando a saída
  // pedida não existia. O efeito era grave e silencioso: numa condição com
  // só o SIM ligado, quem devia sair pelo NÃO seguia pelo SIM e recebia a
  // mensagem — exatamente quem o filtro existia para poupar. Ramo sem
  // ligação encerra a execução, que é o que o desenho diz.
  const edge = handle
    ? canvas.edges?.find((e) => e.source === nodeId && e.sourceHandle === handle)
    : canvas.edges?.find((e) => e.source === nodeId);

  if (!edge) return null;
  return canvas.nodes?.find((n) => n.id === edge.target) ?? null;
}

async function logStep(
  admin: SupabaseClient,
  run: RunRow,
  node: CanvasNode,
  status: string,
  detail?: string,
) {
  await admin.from('funnel_run_steps').insert({
    run_id: run.id,
    funnel_id: run.funnel_id,
    node_id: node.id,
    node_type: node.type,
    status,
    detail: detail ?? null,
  });
}

async function finishRun(
  admin: SupabaseClient,
  runId: string,
  status: 'completed' | 'failed' | 'cancelled',
  error?: string,
) {
  await admin
    .from('funnel_runs')
    .update({
      status,
      completed_at: new Date().toISOString(),
      last_error: error ?? null,
    })
    .eq('id', runId);
}

/** Executa um bloco e devolve quando a execução deve acordar outra vez. */
async function advanceRun(
  admin: SupabaseClient,
  run: RunRow,
  funnel: FunnelRow,
  settings: SystemSettings,
): Promise<'done' | 'scheduled' | 'failed'> {
  const canvas = funnel.canvas ?? { nodes: [], edges: [] };
  const node = canvas.nodes?.find((n) => n.id === run.current_node_id);

  if (!node) {
    await finishRun(admin, run.id, 'completed');
    return 'done';
  }

  // --- bloco de entrada: apenas segue adiante -----------------------------
  if (node.type === 'startNode') {
    const next = findNextNode(canvas, node.id);
    if (!next) {
      await finishRun(admin, run.id, 'completed');
      return 'done';
    }
    await admin
      .from('funnel_runs')
      .update({ current_node_id: next.id, next_run_at: new Date().toISOString(), attempts: 0 })
      .eq('id', run.id);
    return 'scheduled';
  }

  // --- bloco de espera ----------------------------------------------------
  if (node.type === 'delayNode') {
    const amount = Number(node.data?.amount ?? 1);
    const unit = String(node.data?.unit ?? 'hours');
    const multiplier = unit === 'seconds' ? 1_000
      : unit === 'minutes' ? 60_000
      : unit === 'hours' ? 3_600_000
      : 86_400_000; // days

    const next = findNextNode(canvas, node.id);
    if (!next) {
      await logStep(admin, run, node, 'skipped', 'Sem bloco seguinte');
      await finishRun(admin, run.id, 'completed');
      return 'done';
    }

    let wakeAt = new Date(Date.now() + Math.max(amount, 0) * multiplier);
    const allowed = nextAllowedTime(funnel, wakeAt);
    if (allowed) wakeAt = allowed;

    await logStep(admin, run, node, 'waiting', `Espera ${amount} ${unit}`);
    await admin
      .from('funnel_runs')
      .update({
        current_node_id: next.id,
        next_run_at: wakeAt.toISOString(),
        attempts: 0,
      })
      .eq('id', run.id);
    return 'scheduled';
  }

  // --- bloco de condição --------------------------------------------------
  // "Só novos" é um bloco à parte no quadro, mas segue o mesmo caminho da
  // condição — o que muda é só o rótulo e o teste já vir escolhido.
  if (node.type === 'conditionNode' || node.type === 'newContactNode') {
    const field = String(node.data?.field ?? '');
    const operator = String(
      node.data?.operator ?? (node.type === 'newContactNode' ? 'is_not_contact' : 'exists'),
    );
    const expected = String(node.data?.value ?? '').toLowerCase();
    const actual = String(run.context?.[field] ?? '').toLowerCase();

    // Este teste não olha o payload: pergunta à base de contatos. Serve
    // para falar só com quem é novo e poupar crédito com quem já é cliente.
    if (operator === 'is_contact' || operator === 'is_not_contact') {
      const { data: jaEContato } = await admin.rpc('contact_exists_for_user', {
        p_user_id: funnel.user_id,
        p_phone: run.phone,
      });

      const resultado = operator === 'is_contact'
        ? Boolean(jaEContato)
        : !jaEContato;

      await logStep(
        admin, run, node, 'evaluated',
        `${run.phone} ${jaEContato ? 'já é contato' : 'não é contato'} → ${resultado ? 'SIM' : 'NÃO'}`,
      );

      const destino = findNextNode(canvas, node.id, resultado ? 'yes' : 'no');
      if (!destino) {
        await finishRun(admin, run.id, 'completed');
        return 'done';
      }
      await admin
        .from('funnel_runs')
        .update({ current_node_id: destino.id, next_run_at: new Date().toISOString(), attempts: 0 })
        .eq('id', run.id);
      return 'scheduled';
    }

    // Comparação numérica só quando os dois lados são números
    const numA = Number(actual.replace(',', '.'));
    const numB = Number(expected.replace(',', '.'));
    const numerico = !Number.isNaN(numA) && !Number.isNaN(numB);

    let result: boolean;
    switch (operator) {
      case 'equals': result = actual === expected; break;
      case 'not_equals': result = actual !== expected; break;
      case 'contains': result = actual.includes(expected); break;
      case 'not_contains': result = !actual.includes(expected); break;
      case 'starts_with': result = actual.startsWith(expected); break;
      case 'empty': result = actual.trim() === ''; break;
      case 'gt': result = numerico && numA > numB; break;
      case 'lt': result = numerico && numA < numB; break;
      case 'not_empty': result = actual.trim() !== ''; break;
      default: result = actual.trim() !== '';
    }

    const next = findNextNode(canvas, node.id, result ? 'yes' : 'no');
    await logStep(admin, run, node, 'evaluated', `${field} ${operator} ${expected} = ${result}`);

    if (!next) {
      await finishRun(admin, run.id, 'completed');
      return 'done';
    }

    await admin
      .from('funnel_runs')
      .update({ current_node_id: next.id, next_run_at: new Date().toISOString(), attempts: 0 })
      .eq('id', run.id);
    return 'scheduled';
  }

  // --- bloco de mensagem --------------------------------------------------
  if (node.type === 'messageNode') {
    // A regra do próprio bloco manda sobre a janela geral do funil: ela é
    // específica ("dia 1 de cada mês às 09:00"), a do funil é só um limite.
    const regra = node.data?.schedule as BlockSchedule | undefined;

    // Início próprio do bloco: antes desta data ele não sai, mesmo que o
    // resto da regra permita. É a data de campanha, agora por bloco, onde
    // ela de facto pertence.
    if (regra?.startsAt) {
      const inicio = new Date(regra.startsAt);
      if (!Number.isNaN(inicio.getTime()) && Date.now() < inicio.getTime()) {
        await admin
          .from('funnel_runs')
          .update({ next_run_at: inicio.toISOString() })
          .eq('id', run.id);
        await logStep(
          admin, run, node, 'scheduled',
          `Bloco só começa em ${inicio.toISOString().slice(0, 16).replace('T', ' ')}`,
        );
        return 'scheduled';
      }
    }

    const allowed = regraValida(regra)
      ? proximoDisparoDoBloco(regra, new Date(), settings.timezone_offset_minutes)
      : nextAllowedTime(funnel, new Date());

    if (allowed) {
      // A espera passou do prazo deste bloco: salta em vez de prender a
      // pessoa aqui por semanas.
      if (passouDoPrazo(regra, allowed, new Date())) {
        await logStep(
          admin, run, node, 'skipped',
          `A regra deste bloco só permitiria enviar em ${allowed.toISOString().slice(0, 10)}, `
          + `além do prazo de ${regra?.maxWaitDays} dia(s). Bloco saltado.`,
        );
        const apos = findNextNode(canvas, node.id);
        if (!apos) {
          await finishRun(admin, run.id, 'completed');
          return 'done';
        }
        await admin
          .from('funnel_runs')
          .update({ current_node_id: apos.id, next_run_at: new Date().toISOString() })
          .eq('id', run.id);
        return 'scheduled';
      }

      await admin
        .from('funnel_runs')
        .update({ next_run_at: allowed.toISOString() })
        .eq('id', run.id);
      await logStep(
        admin, run, node, 'scheduled',
        `Aguardando a regra do bloco: ${allowed.toISOString()}`,
      );
      return 'scheduled';
    }

    const template = String(node.data?.message ?? '').trim();
    const senderName = String(node.data?.sender_name || funnel.sender_name || '').trim();

    if (!template) {
      await logStep(admin, run, node, 'skipped', 'Bloco sem texto');
      const next = findNextNode(canvas, node.id);
      if (!next) {
        await finishRun(admin, run.id, 'completed');
        return 'done';
      }
      await admin
        .from('funnel_runs')
        .update({ current_node_id: next.id, next_run_at: new Date().toISOString() })
        .eq('id', run.id);
      return 'scheduled';
    }

    const message = renderTemplate(template, run.context ?? {});

    // Reserva a entrega antes de gastar crédito. A chave única no banco é
    // quem garante que este contato não recebe este bloco duas vezes —
    // valha o que valer o desenho do canvas ou quantos processadores
    // estejam a correr. Um funil que queira repetir de propósito liga
    // allow_resend.
    // O bloco pode exigir não repetir mesmo num funil que permite
    const naoRepeteEsteBloco = node.data?.noRepeat !== false;
    if (!funnel.allow_resend || naoRepeteEsteBloco) {
      const { error: reservaErro } = await admin
        .from('funnel_deliveries')
        .insert({
          funnel_id: funnel.id,
          user_id: funnel.user_id,
          node_id: node.id,
          contact_id: run.contact_id,
          phone: run.phone,
          run_id: run.id,
        });

      // 23505 = violação da chave única: já foi entregue antes
      if (reservaErro && (reservaErro as { code?: string }).code === '23505') {
        await logStep(
          admin, run, node, 'skipped',
          'Este contato já recebeu esta mensagem. Nada enviado.',
        );
        const seguinte = findNextNode(canvas, node.id);
        if (!seguinte) {
          await finishRun(admin, run.id, 'completed');
          return 'done';
        }
        await admin
          .from('funnel_runs')
          .update({ current_node_id: seguinte.id, next_run_at: new Date().toISOString() })
          .eq('id', run.id);
        return 'scheduled';
      }

      if (reservaErro) {
        await logStep(admin, run, node, 'failed', reservaErro.message);
        await finishRun(admin, run.id, 'failed', reservaErro.message);
        return 'failed';
      }
    }

    const outcome = await runSendPipeline(
      admin,
      {
        userId: funnel.user_id,
        message,
        senderName,
        recipients: [run.phone],
        groupName: funnel.name,
        origin: `funnel:${funnel.id}`,
      },
      settings,
    );

    if (!outcome.ok) {
      // Nada saiu: devolve a reserva para a tentativa seguinte poder enviar
      if (!funnel.allow_resend || node.data?.noRepeat !== false) {
        await admin
          .from('funnel_deliveries')
          .delete()
          .eq('funnel_id', funnel.id)
          .eq('node_id', node.id)
          .eq('phone', run.phone);
      }

      const attempts = run.attempts + 1;
      await logStep(admin, run, node, 'failed', outcome.error);

      // Bloqueio de conteúdo e remetente não aprovado não melhoram com retry
      const permanent = ['blocked_keywords', 'sender_not_approved', 'provider_not_configured'];
      if (permanent.includes(outcome.code) || attempts >= MAX_ATTEMPTS) {
        await finishRun(admin, run.id, 'failed', outcome.error);
        return 'failed';
      }

      // Créditos acabaram: tenta de novo mais tarde
      await admin
        .from('funnel_runs')
        .update({
          attempts,
          last_error: outcome.error,
          next_run_at: new Date(Date.now() + 30 * 60_000).toISOString(),
        })
        .eq('id', run.id);
      return 'scheduled';
    }

    await logStep(
      admin, run, node,
      outcome.failed === 0 ? 'sent' : 'failed',
      outcome.failed === 0 ? message.slice(0, 120) : outcome.results[0]?.error ?? 'falha no envio',
    );

    const next = findNextNode(canvas, node.id);
    if (!next) {
      await finishRun(admin, run.id, 'completed');
      return 'done';
    }

    await admin
      .from('funnel_runs')
      .update({ current_node_id: next.id, next_run_at: new Date().toISOString(), attempts: 0 })
      .eq('id', run.id);
    return 'scheduled';
  }

  // Tipo desconhecido: encerra sem travar a fila
  await logStep(admin, run, node, 'skipped', `Tipo não suportado: ${node.type}`);
  await finishRun(admin, run.id, 'completed');
  return 'done';
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const cronSecret = Deno.env.get('CRON_SECRET') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Ambiente da função incompleto.' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const isCron = Boolean(cronSecret) && req.headers.get('x-cron-secret') === cronSecret;
  let userId: string | null = null;

  if (!isCron) {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Autenticação necessária.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user) {
      return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
    }
    userId = user.id;
  }

  try {
    let query = admin
      .from('funnel_runs')
      .select('id, funnel_id, user_id, contact_id, phone, current_node_id, context, attempts, steps_taken')
      .eq('status', 'running')
      .lte('next_run_at', new Date().toISOString())
      .order('next_run_at', { ascending: true })
      .limit(MAX_RUNS_PER_INVOCATION);

    if (userId) query = query.eq('user_id', userId);

    const { data: runs, error: runsError } = await query;

    if (runsError) {
      return jsonResponse({ error: runsError.message }, 500);
    }

    if (!runs || runs.length === 0) {
      return jsonResponse({ processed: 0, advanced: 0, failed: 0 }, 200);
    }

    const settings = await loadSystemSettings(admin);

    // Carrega os funis envolvidos uma única vez
    const funnelIds = [...new Set(runs.map((r) => r.funnel_id))];
    const { data: funnelRows } = await admin
      .from('funnels')
      .select('*')
      .in('id', funnelIds);

    const funnels = new Map<string, FunnelRow>(
      (funnelRows ?? []).map((f) => [f.id, f as FunnelRow]),
    );

    let advanced = 0;
    let failed = 0;
    let skipped = 0;

    for (const run of runs as RunRow[]) {
      const funnel = funnels.get(run.funnel_id);

      if (!funnel) {
        await finishRun(admin, run.id, 'cancelled', 'Funil removido');
        skipped++;
        continue;
      }

      // Funil pausado: a execução espera, não é descartada
      if (funnel.status !== 'active') {
        await admin
          .from('funnel_runs')
          .update({ next_run_at: new Date(Date.now() + 60 * 60_000).toISOString() })
          .eq('id', run.id);
        skipped++;
        continue;
      }

      if (funnel.ends_at && Date.now() > new Date(funnel.ends_at).getTime()) {
        await finishRun(admin, run.id, 'cancelled', 'Período do funil encerrado');
        skipped++;
        continue;
      }

      // Um laço no canvas faria esta execução girar sem fim. O teto corta.
      if (run.steps_taken >= MAX_STEPS_POR_EXECUCAO) {
        await finishRun(
          admin, run.id, 'failed',
          `A execução passou de ${MAX_STEPS_POR_EXECUCAO} blocos. Verifique se há uma ligação em círculo no canvas.`,
        );
        failed++;
        continue;
      }

      // Reserva atômica: se outro processador já pegou esta execução, a
      // função devolve false e seguimos em frente sem a tocar.
      const { data: reservada } = await admin.rpc('claim_funnel_run', {
        p_run_id: run.id,
        p_lease_seconds: RESERVA_SEGUNDOS,
      });

      if (!reservada) {
        skipped++;
        continue;
      }

      await admin
        .from('funnel_runs')
        .update({ steps_taken: run.steps_taken + 1 })
        .eq('id', run.id);

      const result = await advanceRun(admin, run, funnel, settings);
      if (result === 'failed') failed++;
      else advanced++;
    }

    return jsonResponse({
      processed: runs.length,
      advanced,
      failed,
      skipped,
    }, 200);
  } catch (error) {
    console.error('Erro em process-funnels:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
