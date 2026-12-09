// Envio de SMS via Twilio.
// O cliente nunca fala com a Twilio diretamente: as credenciais ficam na base
// de dados, acessiveis apenas ao service_role, e todas as regras do sistema
// (palavras bloqueadas, remetente aprovado, creditos) correm aqui.

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, preflight } from '../_shared/cors.ts';
import { loadSystemSettings, runSendPipeline } from '../_shared/sendPipeline.ts';

interface SendSmsBody {
  message?: string;
  sender_name?: string;
  recipients?: string[] | string;
  group_name?: string | null;
  group_ids?: string[];
  notification_id?: string | null;
  scheduled_at?: string | null;
  origin?: string;
}

function parseRecipients(input: string[] | string | undefined): string[] {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((v) => String(v).trim()).filter(Boolean);
  }
  return String(input)
    .split(/[,;\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

const httpStatusFor: Record<string, number> = {
  invalid_input: 400,
  blocked_keywords: 422,
  sender_not_approved: 403,
  provider_not_configured: 409,
  insufficient_credits: 402,
  no_valid_recipients: 400,
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight();

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Metodo nao permitido. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(
      { error: 'Ambiente da funcao incompleto (SUPABASE_URL/SERVICE_ROLE_KEY).' },
      500,
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Autenticacao necessaria.' }, 401);
  }

  // Identifica o utilizador com o proprio JWT
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse({ error: 'Sessao invalida ou expirada.' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Conta desativada nao envia
  const { data: profile } = await admin
    .from('profiles')
    .select('is_active')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profile && profile.is_active === false) {
    return jsonResponse({ error: 'Conta desativada. Contacte o administrador.' }, 403);
  }

  let body: SendSmsBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Corpo JSON invalido.' }, 400);
  }

  let recipients = parseRecipients(body.recipients);

  // Permite enviar indicando apenas os grupos de contactos
  if (recipients.length === 0 && body.group_ids?.length) {
    const { data: members } = await admin
      .from('contact_group_members')
      .select('contacts(phone), contact_groups!inner(user_id)')
      .in('group_id', body.group_ids);

    recipients = (members ?? [])
      .filter((row: Record<string, any>) => row.contact_groups?.user_id === user.id)
      .map((row: Record<string, any>) => row.contacts?.phone)
      .filter(Boolean);
  }

  try {
    const settings = await loadSystemSettings(admin);

    const outcome = await runSendPipeline(
      admin,
      {
        userId: user.id,
        message: body.message ?? '',
        senderName: body.sender_name ?? '',
        recipients,
        groupName: body.group_name ?? null,
        notificationId: body.notification_id ?? null,
        scheduledAt: body.scheduled_at ?? null,
        origin: body.origin ?? 'send_sms',
      },
      settings,
    );

    if (!outcome.ok) {
      return jsonResponse(outcome, httpStatusFor[outcome.code] ?? 400);
    }

    return jsonResponse(outcome, 200);
  } catch (error) {
    console.error('Erro inesperado em send-sms:', error);
    return new Response(
      JSON.stringify({
        error: 'Erro interno ao enviar SMS',
        details: (error as Error).message,
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
