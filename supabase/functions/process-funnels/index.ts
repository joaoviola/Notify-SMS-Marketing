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

const MAX_RUNS_PER_INVOCATION = 100;
// Um bloco que falha é tentado novamente; passando disso a execução é encerrada.
const MAX_ATTEMPTS = 3;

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
  const edge = canvas.edges?.find(
    (e) => e.source === nodeId && (handle ? e.sourceHandle === handle : true),
  ) ?? canvas.edges?.find((e) => e.source === nodeId);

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
    const multiplier = unit === 'minutes' ? 60_000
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
  if (node.type === 'conditionNode') {
    const field = String(node.data?.field ?? '');
    const operator = String(node.data?.operator ?? 'exists');
    const expected = String(node.data?.value ?? '').toLowerCase();
    const actual = String(run.context?.[field] ?? '').toLowerCase();

    let result: boolean;
    switch (operator) {
      case 'equals': result = actual === expected; break;
      case 'contains': result = actual.includes(expected); break;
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
    // Respeita janela de horário antes de disparar
    const allowed = nextAllowedTime(funnel, new Date());
    if (allowed) {
      await admin
        .from('funnel_runs')
        .update({ next_run_at: allowed.toISOString() })
        .eq('id', run.id);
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
      .select('id, funnel_id, user_id, contact_id, phone, current_node_id, context, attempts')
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
