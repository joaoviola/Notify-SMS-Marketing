// Processa mensagens agendadas cujo horario ja chegou.
//
// Dois modos de invocacao:
//   * Cron / servico externo: header "x-cron-secret" igual a CRON_SECRET,
//     processa todas as mensagens vencidas do sistema.
//   * Utilizador autenticado: processa apenas as mensagens dele. Usado pelo
//     botao "Enviar agora" e como rede de seguranca quando abre o painel.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import {
  deliverPersistedMessage,
  loadSystemSettings,
  type PersistedMessage,
} from '../_shared/sendPipeline.ts';

const MAX_BATCH = 200;

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Metodo nao permitido. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const cronSecret = Deno.env.get('CRON_SECRET') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Ambiente da funcao incompleto.' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const providedSecret = req.headers.get('x-cron-secret') ?? '';
  const isCron = Boolean(cronSecret) && providedSecret === cronSecret;

  let userId: string | null = null;

  if (!isCron) {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Autenticacao necessaria.' }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const {
      data: { user },
      error,
    } = await userClient.auth.getUser();

    if (error || !user) {
      return jsonResponse({ error: 'Sessao invalida ou expirada.' }, 401);
    }
    userId = user.id;
  }

  let body: { message_ids?: string[]; force?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  try {
    let query = admin
      .from('sms_messages')
      .select('id, user_id, message_text, sender_name, recipients, group_name, segments')
      .eq('is_scheduled', true)
      .eq('status', 'scheduled')
      .order('scheduled_at', { ascending: true })
      .limit(MAX_BATCH);

    if (body.message_ids?.length) {
      // "Enviar agora": ignora o horario agendado
      query = query.in('id', body.message_ids);
    } else {
      query = query.lte('scheduled_at', new Date().toISOString());
    }

    if (userId) {
      query = query.eq('user_id', userId);
    }

    const { data: due, error: queryError } = await query;

    if (queryError) {
      return jsonResponse({ error: queryError.message }, 500);
    }

    if (!due || due.length === 0) {
      return jsonResponse({ processed: 0, sent: 0, failed: 0, results: [] }, 200);
    }

    const settings = await loadSystemSettings(admin);
    const results = [];

    for (const row of due as PersistedMessage[]) {
      results.push(await deliverPersistedMessage(admin, row, settings));
    }

    const sent = results.filter((r) => r.ok).length;

    return jsonResponse(
      {
        processed: results.length,
        sent,
        failed: results.length - sent,
        results,
      },
      200,
    );
  } catch (error) {
    console.error('Erro em process-scheduled:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
