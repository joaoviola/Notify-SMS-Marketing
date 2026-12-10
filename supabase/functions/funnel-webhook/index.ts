// Webhook próprio de cada funil.
//
// Serve para quem já capta leads noutra ferramenta (Typeform, Elementor,
// Tally, um checkout próprio...) e quer que esses contatos entrem na
// automação daqui. Não exige mapeamento: descobre nome, telefone e e-mail
// no payload, seja qual for o formato.
//
//   POST /functions/v1/funnel-webhook?token=<token do funil>
//   { "qualquer": "json", "cliente": { "nome": "Ana", "telemovel": "923..." } }

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings } from '../_shared/sendPipeline.ts';
import {
  clientIp, extractContact, hashIp, intakeContact,
} from '../_shared/funnelIntake.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método não permitido. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Ambiente da função incompleto.' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const url = new URL(req.url);
    const token = url.searchParams.get('token')
      ?? req.headers.get('x-funnel-token')
      ?? '';

    if (!token) {
      return jsonResponse(
        { error: 'Token do funil ausente. Use ?token=<token> na URL.' },
        401,
      );
    }

    let payload: Record<string, unknown>;
    try {
      const raw = await req.json();
      payload = (raw && typeof raw === 'object' && !Array.isArray(raw))
        ? raw as Record<string, unknown>
        : { data: raw };
    } catch {
      return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
    }

    const { data: funnel } = await admin.rpc('resolve_funnel_by_token', {
      p_token: token,
    });

    if (!funnel) {
      return jsonResponse({ error: 'Funil não encontrado para este token.' }, 404);
    }

    // Guarda sempre o payload: é o que alimenta a descoberta de variáveis,
    // mesmo quando o processamento falha depois.
    await admin.rpc('record_funnel_payload', {
      p_funnel_id: funnel.id,
      p_payload: payload,
      p_source: req.headers.get('user-agent') ?? 'webhook',
    });

    if (funnel.status !== 'active') {
      return jsonResponse(
        {
          success: false,
          error: `Funil está em "${funnel.status}". Ative-o para processar os contatos.`,
          payload_recorded: true,
        },
        409,
      );
    }

    const now = Date.now();
    if (funnel.starts_at && now < new Date(funnel.starts_at).getTime()) {
      return jsonResponse(
        { success: false, error: 'A campanha ainda não começou.', payload_recorded: true },
        409,
      );
    }
    if (funnel.ends_at && now > new Date(funnel.ends_at).getTime()) {
      return jsonResponse(
        { success: false, error: 'A campanha já terminou.', payload_recorded: true },
        409,
      );
    }

    const settings = await loadSystemSettings(admin);
    const extracted = extractContact(payload, settings.default_country_code);

    if (!extracted.phone) {
      return jsonResponse(
        {
          success: false,
          error: 'Nenhum telefone válido encontrado no payload.',
          payload_recorded: true,
          // Ajuda quem está integrando a ver o que chegou
          hint: 'Inclua um campo telefone, phone, celular ou whatsapp.',
          received_keys: Object.keys(extracted.context).slice(0, 25),
        },
        422,
      );
    }

    const ip = clientIp(req);
    const ipHash = await hashIp(ip, funnel.id);

    const result = await intakeContact(admin, {
      funnel,
      data: payload,
      context: extracted.context,
      name: extracted.name,
      phone: extracted.phone,
      email: extracted.email,
      source: 'webhook',
      ipHash,
      userAgent: req.headers.get('user-agent'),
    });

    if (!result.ok) {
      return jsonResponse({ success: false, error: result.error }, 500);
    }

    return jsonResponse({
      success: true,
      contact_id: result.contactId,
      automation_started: result.automationStarted,
      detected: {
        nome: extracted.name,
        telefone: extracted.phone,
        email: extracted.email,
      },
    }, 200);
  } catch (error) {
    console.error('Erro em funnel-webhook:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
