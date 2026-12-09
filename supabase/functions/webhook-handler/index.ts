// Recebe eventos de sistemas externos (checkout, carrinho abandonado, etc.),
// registra/atualiza o contacto no grupo automatico do template e dispara o SMS
// pelo mesmo pipeline do envio manual - portanto sujeito a bloqueio por
// palavras-chave, remetente aprovado e creditos.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings, runSendPipeline } from '../_shared/sendPipeline.ts';
import { renderTemplate } from '../_shared/twilio.ts';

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
    let body: Record<string, any>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Corpo JSON invalido.' }, 400);
    }

    const urlTemplateId = new URL(req.url).searchParams.get('template_id');
    const templateId = body.template_id || urlTemplateId;
    const eventData = body.event_data ?? body;

    const contact = body.contact ?? {
      name: body.name ?? body.nome,
      phone: body.phone ?? body.telefone,
      email: body.email,
    };

    const phone = contact?.phone ?? contact?.telefone ?? null;
    const name = contact?.name ?? contact?.nome ?? 'Cliente';

    if (!templateId) {
      return jsonResponse(
        { error: 'template_id obrigatorio (no corpo ou na query string).' },
        400,
      );
    }

    if (!phone) {
      return jsonResponse(
        { error: 'Telefone do contacto obrigatorio (contact.phone).' },
        400,
      );
    }

    const { data: template, error: templateError } = await admin
      .from('webhook_templates')
      .select('*')
      .eq('id', templateId)
      .maybeSingle();

    if (templateError || !template) {
      return jsonResponse({ error: 'Template de webhook nao encontrado.' }, 404);
    }

    // Guarda o payload cru antes de qualquer validacao: mesmo que o envio
    // falhe, o usuario precisa ver quais variaveis a plataforma terceira manda.
    await admin.rpc('record_webhook_payload', {
      p_template_id: templateId,
      p_payload: body,
      p_source: req.headers.get('user-agent') ?? null,
    });

    if (!template.is_active) {
      return jsonResponse(
        { success: false, error: 'Template de webhook esta inativo.' },
        409,
      );
    }

    // Cria/atualiza contacto e grupo automatico
    const { data: processed, error: rpcError } = await admin.rpc(
      'process_webhook_event',
      {
        p_template_id: templateId,
        p_event_data: eventData,
        p_contact_name: name,
        p_contact_phone: phone,
        p_contact_email: contact?.email ?? null,
      },
    );

    if (rpcError) {
      console.error('Erro em process_webhook_event:', rpcError);
    }

    const processResult = (processed ?? {}) as {
      success?: boolean;
      group_name?: string;
      contact_id?: string;
    };

    // O contexto inclui o payload inteiro, para {cliente.nome} e afins
    // funcionarem, mais os atalhos planos que ja existiam.
    const message = renderTemplate(template.message_template, {
      ...(typeof eventData === 'object' && eventData !== null ? eventData : {}),
      ...body,
      contact,
      nome: name,
      name,
      email: contact?.email ?? '',
      produto: eventData.produto ?? eventData.product ?? '',
      product: eventData.produto ?? eventData.product ?? '',
      valor: eventData.valor ?? eventData.value ?? '',
      value: eventData.valor ?? eventData.value ?? '',
      telefone: phone,
      phone,
    });

    const settings = await loadSystemSettings(admin);

    const outcome = await runSendPipeline(
      admin,
      {
        userId: template.user_id,
        message,
        senderName: template.sender_name,
        recipients: [phone],
        groupName: processResult.group_name ?? template.name,
        origin: `webhook:${template.type}`,
      },
      settings,
    );

    if (!outcome.ok) {
      await admin.rpc('increment_webhook_error', { template_id: templateId });
      return jsonResponse(
        {
          success: false,
          error: outcome.error,
          code: outcome.code,
          contact_saved: processResult.success ?? false,
        },
        outcome.code === 'blocked_keywords' ? 422 : 400,
      );
    }

    if (outcome.failed > 0) {
      await admin.rpc('increment_webhook_error', { template_id: templateId });
    } else {
      await admin.rpc('increment_webhook_success', { template_id: templateId });
    }

    return jsonResponse(
      {
        success: outcome.failed === 0,
        contact_saved: processResult.success ?? false,
        contact_id: processResult.contact_id ?? null,
        group_name: processResult.group_name ?? null,
        sent: outcome.sent,
        failed: outcome.failed,
        sms_id: outcome.results[0]?.sid ?? null,
        sms_status: outcome.results[0]?.status ?? null,
        error: outcome.results[0]?.error ?? null,
        warnings: outcome.warnings,
      },
      200,
    );
  } catch (error) {
    console.error('Erro no webhook-handler:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
