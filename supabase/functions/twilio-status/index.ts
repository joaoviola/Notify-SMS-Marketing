// Webhook de status da Twilio.
// A Twilio faz POST aqui a cada mudanca de estado (queued -> sent -> delivered
// / undelivered / failed) e nos atualizamos a linha correspondente em
// sms_messages, o que alimenta a taxa de entrega real do dashboard.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';

// Estados finais de insucesso devolvem credito ao tenant
const FAILED_STATUSES = new Set(['failed', 'undelivered']);

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Metodo nao permitido. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Ambiente da funcao incompleto.' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // A Twilio envia application/x-www-form-urlencoded
    const contentType = req.headers.get('content-type') ?? '';
    let params: Record<string, string> = {};

    if (contentType.includes('application/json')) {
      params = await req.json();
    } else {
      const form = await req.formData();
      for (const [key, value] of form.entries()) {
        params[key] = String(value);
      }
    }

    const messageSid = params.MessageSid ?? params.SmsSid ?? params.sid;
    const messageStatus = params.MessageStatus ?? params.SmsStatus ?? params.status;
    const errorCode = params.ErrorCode ?? null;

    if (!messageSid || !messageStatus) {
      return jsonResponse(
        { error: 'MessageSid e MessageStatus sao obrigatorios.' },
        400,
      );
    }

    const { data: existing } = await admin
      .from('sms_messages')
      .select('id, user_id, status, segments')
      .eq('provider_message_id', messageSid)
      .maybeSingle();

    if (!existing) {
      // Mensagem desconhecida (p.ex. enviada fora deste sistema): responde 200
      // para a Twilio nao reenviar indefinidamente.
      console.warn('Status recebido para SID desconhecido:', messageSid);
      return jsonResponse({ received: true, matched: false }, 200);
    }

    const wasFailed = FAILED_STATUSES.has(existing.status);
    const isFailed = FAILED_STATUSES.has(messageStatus);

    const { error: updateError } = await admin
      .from('sms_messages')
      .update({
        status: messageStatus,
        error_message: errorCode ? `Twilio error ${errorCode}` : null,
        delivery_rate: messageStatus === 'delivered' ? 100 : messageStatus === 'sent' ? 50 : 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);

    if (updateError) {
      console.error('Erro ao atualizar status:', updateError);
      return jsonResponse({ error: updateError.message }, 500);
    }

    // Estorna credito uma unica vez quando a operadora rejeita a mensagem
    if (isFailed && !wasFailed) {
      const { data: settings } = await admin
        .from('system_settings')
        .select('enforce_credits')
        .eq('id', true)
        .maybeSingle();

      if (settings?.enforce_credits) {
        await admin.rpc('refund_credits', {
          p_user_id: existing.user_id,
          p_amount: existing.segments ?? 1,
          p_reason: `Estorno: mensagem ${messageStatus} pela operadora`,
        });
      }
    }

    return jsonResponse({ received: true, matched: true, status: messageStatus }, 200);
  } catch (error) {
    console.error('Erro no webhook de status:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
