// Recebe uma inscrição do formulário público de um funil.
//
// É a única função sem autenticação: qualquer pessoa com o link pode preencher.
// Por isso valida tudo pelo slug do funil e nunca aceita ids vindos do cliente.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings } from '../_shared/sendPipeline.ts';
import { toE164 } from '../_shared/twilio.ts';

interface FormField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
}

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
    let body: { slug?: string; data?: Record<string, unknown> };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
    }

    const slug = String(body.slug ?? '').trim();
    const formData = body.data ?? {};

    if (!slug) {
      return jsonResponse({ error: 'Formulário não identificado.' }, 400);
    }

    const { data: funnel } = await admin
      .from('funnels')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (!funnel) {
      return jsonResponse({ error: 'Formulário não encontrado.' }, 404);
    }

    if (funnel.status !== 'active') {
      return jsonResponse({ error: 'Este formulário não está aceitando inscrições.' }, 409);
    }

    const now = Date.now();
    if (funnel.starts_at && now < new Date(funnel.starts_at).getTime()) {
      return jsonResponse({ error: 'As inscrições ainda não começaram.' }, 409);
    }
    if (funnel.ends_at && now > new Date(funnel.ends_at).getTime()) {
      return jsonResponse({ error: 'As inscrições foram encerradas.' }, 409);
    }

    // Valida contra os campos definidos pelo dono do funil
    const fields = (funnel.form_fields ?? []) as FormField[];
    const cleaned: Record<string, unknown> = {};
    const missing: string[] = [];

    for (const field of fields) {
      const raw = formData[field.key];
      const value = typeof raw === 'string' ? raw.trim() : raw;

      if (field.required && (value === undefined || value === null || value === '')) {
        missing.push(field.label || field.key);
        continue;
      }
      if (value !== undefined && value !== null && value !== '') {
        // Limita o tamanho para o formulário público não virar vetor de abuso
        cleaned[field.key] = typeof value === 'string' ? value.slice(0, 500) : value;
      }
    }

    if (missing.length > 0) {
      return jsonResponse(
        { error: `Preencha: ${missing.join(', ')}`, missing },
        400,
      );
    }

    const settings = await loadSystemSettings(admin);

    // O telefone é obrigatório: sem ele não há automação a correr
    const rawPhone = String(
      cleaned.telefone ?? cleaned.phone ?? cleaned.celular ?? cleaned.whatsapp ?? '',
    );
    const phone = toE164(rawPhone, settings.default_country_code);

    if (!phone) {
      return jsonResponse(
        { error: 'Informe um número de telefone válido.' },
        400,
      );
    }

    const name = String(cleaned.nome ?? cleaned.name ?? '').trim() || 'Contato';
    const email = String(cleaned.email ?? '').trim() || null;

    // Upsert do contato no tenant dono do funil
    const { data: existing } = await admin
      .from('contacts')
      .select('id')
      .eq('user_id', funnel.user_id)
      .eq('phone', phone)
      .maybeSingle();

    let contactId = existing?.id ?? null;

    if (contactId) {
      await admin
        .from('contacts')
        .update({
          name,
          email: email ?? undefined,
          webhook_data: cleaned,
          webhook_event_type: `funnel:${funnel.slug}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', contactId);
    } else {
      const { data: created, error: contactError } = await admin
        .from('contacts')
        .insert({
          user_id: funnel.user_id,
          name,
          phone,
          email,
          webhook_data: cleaned,
          webhook_event_type: `funnel:${funnel.slug}`,
        })
        .select('id')
        .single();

      if (contactError) {
        console.error('Erro ao criar contato:', contactError);
        return jsonResponse({ error: 'Não foi possível registrar a inscrição.' }, 500);
      }
      contactId = created.id;
    }

    // Entra no grupo que leva o nome do funil
    if (funnel.contact_group_id && contactId) {
      await admin
        .from('contact_group_members')
        .upsert(
          { contact_id: contactId, group_id: funnel.contact_group_id },
          { onConflict: 'contact_id,group_id', ignoreDuplicates: true },
        );
    }

    const { data: submission } = await admin
      .from('funnel_submissions')
      .insert({
        funnel_id: funnel.id,
        user_id: funnel.user_id,
        contact_id: contactId,
        data: cleaned,
      })
      .select('id')
      .single();

    // Inicia a automação. O índice único impede duplicar a execução para o
    // mesmo número: quem já está no funil apenas confirma a inscrição.
    const canvas = (funnel.canvas ?? {}) as { nodes?: Array<{ id: string; type: string }> };
    const startNode = canvas.nodes?.find((n) => n.type === 'startNode');

    let runStarted = false;

    if (startNode) {
      const { error: runError } = await admin.from('funnel_runs').insert({
        funnel_id: funnel.id,
        user_id: funnel.user_id,
        contact_id: contactId,
        submission_id: submission?.id ?? null,
        phone,
        status: 'running',
        current_node_id: startNode.id,
        next_run_at: new Date().toISOString(),
        context: { ...cleaned, nome: name, telefone: phone, email },
      });

      // 23505 = já existe execução ativa para este número
      if (runError && runError.code !== '23505') {
        console.error('Erro ao iniciar execução do funil:', runError);
      } else if (!runError) {
        runStarted = true;
      }
    }

    return jsonResponse({
      success: true,
      message: funnel.form_success_message ?? 'Inscrição registrada!',
      automation_started: runStarted,
    }, 200);
  } catch (error) {
    console.error('Erro em funnel-submit:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
