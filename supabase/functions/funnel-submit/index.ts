// Recebe uma inscrição do formulário público de um funil.
//
// Única função sem autenticação: qualquer pessoa com o link preenche. Por isso
// valida tudo pelo slug, limita submissões por sessão/IP e nunca aceita ids
// vindos do cliente.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings } from '../_shared/sendPipeline.ts';
import { toE164 } from '../_shared/twilio.ts';
import { clientIp, hashIp, intakeContact } from '../_shared/funnelIntake.ts';

interface FormField {
  key: string;
  label: string;
  type: string;
  required?: boolean;
}

const MAX_FIELD_LENGTH = 500;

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
    let body: {
      slug?: string;
      data?: Record<string, unknown>;
      session_id?: string;
      /** Campo isca: humanos não preenchem, robôs sim. */
      website?: string;
      /** Milissegundos entre abrir e enviar o formulário. */
      elapsed_ms?: number;
    };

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

    // Honeypot: só um robô preenche um campo escondido
    if (String(body.website ?? '').trim() !== '') {
      // Responde como sucesso para não ensinar o robô a contornar
      return jsonResponse({ success: true, message: 'Inscrição registrada!' }, 200);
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

    // Preenchimento instantâneo é robô: nenhum humano digita em menos de 1,5 s
    if (typeof body.elapsed_ms === 'number' && body.elapsed_ms < 1500) {
      return jsonResponse(
        { error: 'Preenchimento rápido demais. Tente novamente.' },
        429,
      );
    }

    // ---- Limite por sessão e por IP --------------------------------------
    const ip = clientIp(req);
    const ipHash = await hashIp(ip, funnel.id);
    const sessionId = String(body.session_id ?? '').slice(0, 64) || null;

    const maxSubmissions = funnel.max_submissions_per_session ?? 3;
    const windowMinutes = funnel.submission_window_minutes ?? 60;

    if (maxSubmissions > 0) {
      const { data: recent } = await admin.rpc('count_recent_submissions', {
        p_funnel_id: funnel.id,
        p_session_id: sessionId,
        p_ip_hash: ipHash,
        p_window_minutes: windowMinutes,
      });

      if (Number(recent ?? 0) >= maxSubmissions) {
        return jsonResponse(
          {
            error: `Limite de ${maxSubmissions} inscrição(ões) atingido. Tente novamente mais tarde.`,
            rate_limited: true,
          },
          429,
        );
      }
    }

    // ---- Validação dos campos definidos pelo dono ------------------------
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
        cleaned[field.key] = typeof value === 'string'
          ? value.slice(0, MAX_FIELD_LENGTH)
          : value;
      }
    }

    if (missing.length > 0) {
      return jsonResponse({ error: `Preencha: ${missing.join(', ')}`, missing }, 400);
    }

    const settings = await loadSystemSettings(admin);

    const rawPhone = String(
      cleaned.telefone ?? cleaned.phone ?? cleaned.celular ?? cleaned.whatsapp ?? '',
    );
    const phone = toE164(rawPhone, settings.default_country_code);

    if (!phone) {
      return jsonResponse({ error: 'Informe um número de telefone válido.' }, 400);
    }

    const name = String(cleaned.nome ?? cleaned.name ?? '').trim() || 'Contato';
    const email = String(cleaned.email ?? '').trim() || null;

    const result = await intakeContact(admin, {
      funnel,
      data: cleaned,
      context: { ...cleaned, nome: name, telefone: phone, email },
      name,
      phone,
      email,
      source: 'form',
      sessionId,
      ipHash,
      userAgent: req.headers.get('user-agent'),
    });

    if (!result.ok) {
      return jsonResponse({ success: false, error: result.error }, 500);
    }

    // Quem já recebeu tudo merece uma resposta honesta, não o mesmo
    // "obrigado" de quem acabou de entrar.
    return jsonResponse({
      success: true,
      message: result.alreadyServed
        ? 'Você já está inscrito e já recebeu as nossas mensagens. Não precisa fazer nada.'
        : (funnel.form_success_message ?? 'Inscrição registrada!'),
      automation_started: result.automationStarted,
      already_served: Boolean(result.alreadyServed),
    }, 200);
  } catch (error) {
    console.error('Erro em funnel-submit:', error);
    return new Response(
      JSON.stringify({ error: 'Erro interno', details: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
