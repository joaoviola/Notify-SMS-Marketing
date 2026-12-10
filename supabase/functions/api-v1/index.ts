// API pública para integração de aplicativos externos.
//
// Autenticação por chave: `Authorization: Bearer nsk_...`.
// Tudo que a chave faz fica preso à conta dona dela — remetentes, créditos,
// contatos e histórico. Uma chave nunca alcança dados de outro cliente.
//
// Rotas:
//   POST /api-v1/messages        envia SMS
//   GET  /api-v1/messages/:id    estado de uma mensagem
//   GET  /api-v1/senders         remetentes disponíveis
//   GET  /api-v1/balance         saldo de créditos
//
// Nenhuma resposta menciona o provedor usado por baixo.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings, runSendPipeline } from '../_shared/sendPipeline.ts';

/** Mensagens de erro em termos do nosso serviço, nunca do provedor. */
const ERROR_MESSAGES: Record<string, string> = {
  invalid_input: 'Requisição inválida.',
  blocked_keywords: 'Mensagem recusada pela política de conteúdo.',
  sender_not_approved: 'Remetente não aprovado para esta conta.',
  provider_not_configured: 'Conta sem envio habilitado. Fale com o suporte.',
  insufficient_credits: 'Créditos insuficientes.',
  no_valid_recipients: 'Nenhum destinatário válido.',
};

const HTTP_STATUS: Record<string, number> = {
  invalid_input: 400,
  blocked_keywords: 422,
  sender_not_approved: 403,
  provider_not_configured: 409,
  insufficient_credits: 402,
  no_valid_recipients: 400,
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Serviço indisponível.' }, 503);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ---- Autenticação por chave -------------------------------------------
  const auth = req.headers.get('Authorization') ?? '';
  const key = auth.startsWith('Bearer ')
    ? auth.slice(7).trim()
    : (req.headers.get('x-api-key') ?? '').trim();

  if (!key) {
    return jsonResponse(
      { error: 'Chave de API ausente. Envie no cabeçalho Authorization: Bearer <chave>.' },
      401,
    );
  }

  const { data: resolved } = await admin.rpc('resolve_api_key', { p_key: key });

  if (!resolved) {
    return jsonResponse({ error: 'Chave de API inválida ou revogada.' }, 401);
  }

  const { user_id: userId } = resolved as { user_id: string; key_id: string };

  // Conta desativada perde o acesso imediatamente
  const { data: profile } = await admin
    .from('profiles')
    .select('is_active')
    .eq('user_id', userId)
    .maybeSingle();

  if (profile?.is_active === false) {
    return jsonResponse({ error: 'Conta desativada.' }, 403);
  }

  // ---- Roteamento --------------------------------------------------------
  const url = new URL(req.url);
  // Remove o prefixo da função: /functions/v1/api-v1/<rota>
  const path = url.pathname.replace(/^.*\/api-v1/, '').replace(/\/+$/, '') || '/';

  try {
    // GET /balance
    if (req.method === 'GET' && path === '/balance') {
      const { data } = await admin
        .from('tenant_credits')
        .select('balance')
        .eq('user_id', userId)
        .maybeSingle();

      return jsonResponse({ balance: Number(data?.balance ?? 0) });
    }

    // GET /senders
    if (req.method === 'GET' && path === '/senders') {
      const { data } = await admin
        .from('user_senders')
        .select('sender_name, phone_number, status, is_default')
        .eq('user_id', userId)
        .eq('status', 'approved');

      return jsonResponse({
        senders: (data ?? []).map((s) => ({
          name: s.sender_name,
          number: s.phone_number,
          default: s.is_default,
        })),
      });
    }

    // GET /messages/:id
    const messageMatch = path.match(/^\/messages\/([0-9a-f-]{36})$/i);
    if (req.method === 'GET' && messageMatch) {
      const { data } = await admin
        .from('sms_messages')
        .select('id, recipients, sender_name, message_text, status, segments, sent_at, created_at, error_message')
        .eq('id', messageMatch[1])
        // O filtro por dono é o que impede ler mensagem de outra conta
        .eq('user_id', userId)
        .maybeSingle();

      if (!data) return jsonResponse({ error: 'Mensagem não encontrada.' }, 404);

      return jsonResponse({
        id: data.id,
        to: data.recipients?.[0] ?? null,
        from: data.sender_name,
        text: data.message_text,
        status: data.status,
        segments: data.segments,
        error: data.error_message,
        sent_at: data.sent_at,
        created_at: data.created_at,
      });
    }

    // GET /messages
    if (req.method === 'GET' && path === '/messages') {
      const limit = Math.min(Number(url.searchParams.get('limit') ?? 25), 100);
      const { data } = await admin
        .from('sms_messages')
        .select('id, recipients, sender_name, status, segments, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      return jsonResponse({
        messages: (data ?? []).map((m) => ({
          id: m.id,
          to: m.recipients?.[0] ?? null,
          from: m.sender_name,
          status: m.status,
          segments: m.segments,
          created_at: m.created_at,
        })),
      });
    }

    // POST /messages
    if (req.method === 'POST' && path === '/messages') {
      let body: {
        to?: string | string[];
        from?: string;
        text?: string;
        message?: string;
        scheduled_at?: string;
      };

      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
      }

      const recipients = Array.isArray(body.to)
        ? body.to.map(String)
        : String(body.to ?? '').split(/[,;]/).map((v) => v.trim()).filter(Boolean);

      const text = String(body.text ?? body.message ?? '').trim();

      if (!text) return jsonResponse({ error: 'O campo "text" é obrigatório.' }, 400);
      if (recipients.length === 0) {
        return jsonResponse({ error: 'O campo "to" é obrigatório.' }, 400);
      }
      if (recipients.length > 500) {
        return jsonResponse({ error: 'Máximo de 500 destinatários por chamada.' }, 400);
      }

      let sender = String(body.from ?? '').trim();

      // Sem remetente explícito, usa o padrão da conta
      if (!sender) {
        const { data: fallback } = await admin
          .from('user_senders')
          .select('sender_name')
          .eq('user_id', userId)
          .eq('status', 'approved')
          .order('is_default', { ascending: false })
          .limit(1)
          .maybeSingle();

        sender = fallback?.sender_name ?? '';
        if (!sender) {
          return jsonResponse(
            { error: 'Nenhum remetente aprovado nesta conta.' },
            403,
          );
        }
      }

      const settings = await loadSystemSettings(admin);

      const outcome = await runSendPipeline(
        admin,
        {
          userId,
          message: text,
          senderName: sender,
          recipients,
          scheduledAt: body.scheduled_at ?? null,
          origin: 'api',
        },
        settings,
      );

      if (!outcome.ok) {
        return jsonResponse(
          {
            error: ERROR_MESSAGES[outcome.code] ?? 'Não foi possível enviar.',
            code: outcome.code,
            ...(outcome.code === 'insufficient_credits'
              ? { balance: outcome.balance, required: outcome.required }
              : {}),
          },
          HTTP_STATUS[outcome.code] ?? 400,
        );
      }

      return jsonResponse({
        batch_id: outcome.batchId,
        scheduled: outcome.scheduled,
        accepted: outcome.sent,
        failed: outcome.failed,
        segments: outcome.segments,
        credits_charged: outcome.creditsCharged,
        balance: outcome.balance,
        results: outcome.results.map((r) => ({
          to: r.to,
          status: r.status,
          error: r.error ?? undefined,
        })),
        warnings: outcome.warnings,
      }, outcome.failed > 0 && outcome.sent === 0 ? 502 : 200);
    }

    return jsonResponse({ error: `Rota não encontrada: ${req.method} ${path}` }, 404);
  } catch (error) {
    console.error('Erro na API pública:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
