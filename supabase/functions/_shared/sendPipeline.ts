// Pipeline unico de envio de SMS, partilhado por send-sms, process-scheduled
// e webhook-handler. Centraliza as regras do sistema:
//   1. bloqueio por palavras-chave (lista do super admin)
//   2. remetente tem de estar aprovado para aquele tenant
//   3. credenciais Twilio do tenant (ou o fallback global do sistema)
//   4. debito de creditos com estorno automatico em caso de falha
//   5. registo de cada mensagem em sms_messages para rastreio de entrega

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  countSegments,
  sendTwilioMessage,
  toE164,
  type TwilioCredentials,
} from './twilio.ts';

export interface SystemSettings {
  enforce_credits: boolean;
  keyword_blocking_enabled: boolean;
  require_sender_approval: boolean;
  default_provider: string;
  default_country_code: string;
  /** Deslocamento do fuso local em minutos. Angola = 60. */
  timezone_offset_minutes: number;
}

export interface SendRequest {
  userId: string;
  message: string;
  senderName: string;
  recipients: string[];
  groupName?: string | null;
  notificationId?: string | null;
  batchId?: string;
  origin?: string;
  /** Quando preenchido com data futura, a mensagem e guardada como agendada. */
  scheduledAt?: string | null;
}

export interface RecipientOutcome {
  to: string;
  ok: boolean;
  sid?: string;
  status: string;
  error?: string | null;
}

export type SendOutcome =
  | {
      ok: true;
      scheduled: boolean;
      batchId: string;
      total: number;
      sent: number;
      failed: number;
      segments: number;
      creditsCharged: number;
      balance: number | null;
      warnings: string[];
      results: RecipientOutcome[];
    }
  | {
      ok: false;
      code:
        | 'invalid_input'
        | 'blocked_keywords'
        | 'sender_not_approved'
        | 'provider_not_configured'
        | 'insufficient_credits'
        | 'no_valid_recipients';
      error: string;
      matched?: string[];
      warnings?: string[];
      balance?: number;
      required?: number;
      invalidRecipients?: string[];
    };

export async function loadSystemSettings(
  admin: SupabaseClient,
): Promise<SystemSettings> {
  const { data } = await admin
    .from('system_settings')
    .select(
      'enforce_credits, keyword_blocking_enabled, require_sender_approval, default_provider, default_country_code, timezone_offset_minutes',
    )
    .eq('id', true)
    .maybeSingle();

  return {
    enforce_credits: data?.enforce_credits ?? false,
    keyword_blocking_enabled: data?.keyword_blocking_enabled ?? true,
    require_sender_approval: data?.require_sender_approval ?? true,
    default_provider: data?.default_provider ?? 'twilio',
    default_country_code: data?.default_country_code ?? '55',
    timezone_offset_minutes: data?.timezone_offset_minutes ?? 60,
  };
}

function statusCallbackUrl(): string | null {
  const base =
    Deno.env.get('PUBLIC_FUNCTIONS_URL') ?? Deno.env.get('SUPABASE_URL') ?? '';
  if (!base) return null;
  // Twilio nao alcanca enderecos locais; nesse caso nao enviamos callback.
  if (/127\.0\.0\.1|localhost|0\.0\.0\.0/.test(base)) return null;
  return `${base.replace(/\/$/, '')}/functions/v1/twilio-status`;
}

export async function runSendPipeline(
  admin: SupabaseClient,
  request: SendRequest,
  settings: SystemSettings,
): Promise<SendOutcome> {
  const message = (request.message ?? '').trim();
  const senderName = (request.senderName ?? '').trim();
  const batchId = request.batchId ?? crypto.randomUUID();
  const origin = request.origin ?? 'send_sms';
  const warnings: string[] = [];

  if (!message) {
    return { ok: false, code: 'invalid_input', error: 'A mensagem nao pode estar vazia.' };
  }
  if (!senderName) {
    return { ok: false, code: 'invalid_input', error: 'Selecione um remetente.' };
  }
  if (!Array.isArray(request.recipients) || request.recipients.length === 0) {
    return { ok: false, code: 'invalid_input', error: 'Informe pelo menos um destinatario.' };
  }

  // ---- 1. Palavras-chave bloqueadas -------------------------------------
  if (settings.keyword_blocking_enabled) {
    const { data: keywordCheck, error: keywordError } = await admin.rpc(
      'check_message_keywords',
      { p_message: message },
    );

    if (keywordError) {
      console.error('Falha na verificacao de palavras-chave:', keywordError);
      return {
        ok: false,
        code: 'invalid_input',
        error: `Nao foi possivel validar a mensagem: ${keywordError.message}`,
      };
    }

    const check = (keywordCheck ?? {}) as {
      blocked?: boolean;
      matched?: string[];
      warnings?: string[];
    };

    if (check.warnings?.length) {
      warnings.push(...check.warnings);
    }

    if (check.blocked) {
      await admin.rpc('log_blocked_message', {
        p_user_id: request.userId,
        p_message_text: message,
        p_sender_name: senderName,
        p_matched: check.matched ?? [],
        p_recipients_count: request.recipients.length,
        p_origin: origin,
      });

      return {
        ok: false,
        code: 'blocked_keywords',
        error:
          'Mensagem bloqueada: contem palavras proibidas pela politica do sistema.',
        matched: check.matched ?? [],
      };
    }
  }

  // ---- 2. Remetente aprovado -------------------------------------------
  // resolve_sender aceita tanto um remetente do proprio tenant como o
  // remetente marcado como padrao do sistema pelo super admin.
  const { data: senderRow } = await admin.rpc('resolve_sender', {
    p_user_id: request.userId,
    p_sender_name: senderName,
  });
  const sender = senderRow as
    | { id: string; sender_name: string; phone_number: string | null; status: string }
    | null;

  if (settings.require_sender_approval) {
    if (!sender) {
      return {
        ok: false,
        code: 'sender_not_approved',
        error: `O remetente "${senderName}" nao esta registado. Solicite-o em Remetentes.`,
      };
    }
    if (sender.status !== 'approved') {
      return {
        ok: false,
        code: 'sender_not_approved',
        error: `O remetente "${senderName}" esta com estado "${sender.status}". Apenas remetentes aprovados podem enviar.`,
      };
    }
  }

  // ---- 3. Credenciais do provedor --------------------------------------
  const { data: credentialRow, error: credentialError } = await admin.rpc(
    'resolve_provider_credentials',
    { p_user_id: request.userId },
  );

  if (credentialError) {
    console.error('Falha ao resolver credenciais:', credentialError);
  }

  const credentials = credentialRow as TwilioCredentials | null;

  if (!credentials?.account_sid || !credentials?.auth_token) {
    return {
      ok: false,
      code: 'provider_not_configured',
      error:
        'Twilio nao configurado. Preencha Account SID e Auth Token em Configuracoes.',
    };
  }

  // ---- 4. Destinatarios ------------------------------------------------
  const invalidRecipients: string[] = [];
  const normalized = new Map<string, string>();

  for (const raw of request.recipients) {
    const e164 = toE164(String(raw), settings.default_country_code);
    if (!e164) {
      invalidRecipients.push(String(raw));
      continue;
    }
    if (!normalized.has(e164)) normalized.set(e164, String(raw).trim());
  }

  const targets = [...normalized.keys()];

  if (targets.length === 0) {
    return {
      ok: false,
      code: 'no_valid_recipients',
      error: 'Nenhum numero valido encontrado.',
      invalidRecipients,
    };
  }

  if (invalidRecipients.length) {
    warnings.push(
      `${invalidRecipients.length} numero(s) ignorado(s) por formato invalido: ${invalidRecipients
        .slice(0, 5)
        .join(', ')}`,
    );
  }

  const segments = countSegments(message);
  const cost = segments * targets.length;
  const fromNumber = sender?.phone_number || senderName;

  // ---- 5. Agendamento --------------------------------------------------
  const scheduledTime = request.scheduledAt ? new Date(request.scheduledAt) : null;
  const isScheduled =
    scheduledTime !== null &&
    !Number.isNaN(scheduledTime.getTime()) &&
    scheduledTime.getTime() > Date.now() + 30_000;

  if (isScheduled) {
    const rows = targets.map((to) => ({
      user_id: request.userId,
      batch_id: batchId,
      message_text: message,
      sender_name: senderName,
      recipients: [to],
      status: 'scheduled',
      is_scheduled: true,
      scheduled_at: scheduledTime!.toISOString(),
      group_name: request.groupName ?? null,
      notification_id: request.notificationId ?? null,
      provider: settings.default_provider,
      segments,
    }));

    const { error: insertError } = await admin.from('sms_messages').insert(rows);
    if (insertError) {
      return {
        ok: false,
        code: 'invalid_input',
        error: `Erro ao agendar: ${insertError.message}`,
      };
    }

    return {
      ok: true,
      scheduled: true,
      batchId,
      total: targets.length,
      sent: 0,
      failed: 0,
      segments,
      creditsCharged: 0,
      balance: null,
      warnings,
      results: targets.map((to) => ({ to, ok: true, status: 'scheduled' })),
    };
  }

  // ---- 6. Creditos -----------------------------------------------------
  let balance: number | null = null;

  if (settings.enforce_credits) {
    const { data: debit, error: debitError } = await admin.rpc('debit_credits', {
      p_user_id: request.userId,
      p_amount: cost,
      p_reason: `Envio de ${targets.length} SMS (${segments} segmento(s)) via ${senderName}`,
    });

    if (debitError) {
      return {
        ok: false,
        code: 'invalid_input',
        error: `Erro ao debitar creditos: ${debitError.message}`,
      };
    }

    const result = debit as { success: boolean; balance: number; required?: number; error?: string };

    if (!result.success) {
      return {
        ok: false,
        code: 'insufficient_credits',
        error: `Creditos insuficientes: saldo ${result.balance}, necessario ${result.required ?? cost}.`,
        balance: result.balance,
        required: result.required ?? cost,
      };
    }

    balance = result.balance;
  }

  // ---- 7. Envio --------------------------------------------------------
  const callback = statusCallbackUrl();
  const results: RecipientOutcome[] = [];
  const rows: Record<string, unknown>[] = [];

  for (const to of targets) {
    const result = await sendTwilioMessage(credentials, {
      to,
      body: message,
      from: fromNumber,
      statusCallback: callback,
    });

    results.push({
      to,
      ok: result.ok,
      sid: result.sid,
      status: result.ok ? (result.status ?? 'queued') : 'failed',
      error: result.ok ? null : result.errorMessage ?? 'Erro desconhecido',
    });

    rows.push({
      user_id: request.userId,
      batch_id: batchId,
      message_text: message,
      sender_name: senderName,
      recipients: [to],
      status: result.ok ? (result.status ?? 'queued') : 'failed',
      is_scheduled: false,
      sent_at: result.ok ? new Date().toISOString() : null,
      group_name: request.groupName ?? null,
      notification_id: request.notificationId ?? null,
      provider: settings.default_provider,
      provider_message_id: result.sid ?? null,
      error_message: result.ok ? null : result.errorMessage ?? null,
      segments: result.numSegments,
      cost: result.price ?? null,
    });
  }

  const { error: insertError } = await admin.from('sms_messages').insert(rows);
  if (insertError) {
    console.error('Erro ao registar mensagens:', insertError);
  }

  const failed = results.filter((r) => !r.ok).length;
  const sent = results.length - failed;

  // Estorna o que nao saiu
  if (settings.enforce_credits && failed > 0) {
    const { data: refunded } = await admin.rpc('refund_credits', {
      p_user_id: request.userId,
      p_amount: failed * segments,
      p_reason: `Estorno de ${failed} SMS que falharam no provedor`,
    });
    if (typeof refunded === 'number') balance = refunded;
  }

  return {
    ok: true,
    scheduled: false,
    batchId,
    total: targets.length,
    sent,
    failed,
    segments,
    creditsCharged: settings.enforce_credits ? sent * segments : 0,
    balance,
    warnings,
    results,
  };
}

// ---------------------------------------------------------------------------
// Entrega de uma mensagem que ja esta persistida (agendada ou reenvio).
// Atualiza a propria linha em vez de criar uma nova, para nao duplicar
// historico nem perder o vinculo com o lote original.
// ---------------------------------------------------------------------------

export interface PersistedMessage {
  id: string;
  user_id: string;
  message_text: string;
  sender_name: string;
  recipients: string[];
  group_name?: string | null;
  segments?: number | null;
}

export interface DeliveryResult {
  id: string;
  ok: boolean;
  status: string;
  sid?: string | null;
  error?: string | null;
}

export async function deliverPersistedMessage(
  admin: SupabaseClient,
  row: PersistedMessage,
  settings: SystemSettings,
): Promise<DeliveryResult> {
  const message = (row.message_text ?? '').trim();
  const to = toE164(String(row.recipients?.[0] ?? ''), settings.default_country_code);

  const fail = async (status: string, error: string): Promise<DeliveryResult> => {
    await admin
      .from('sms_messages')
      .update({
        status,
        is_scheduled: false,
        error_message: error,
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id);
    return { id: row.id, ok: false, status, error };
  };

  if (!message) return fail('failed', 'Mensagem vazia.');
  if (!to) return fail('failed', `Numero invalido: ${row.recipients?.[0] ?? '(vazio)'}`);

  // A lista de palavras bloqueadas pode ter mudado desde o agendamento
  if (settings.keyword_blocking_enabled) {
    const { data: check } = await admin.rpc('check_message_keywords', {
      p_message: message,
    });
    const result = (check ?? {}) as { blocked?: boolean; matched?: string[] };

    if (result.blocked) {
      await admin.rpc('log_blocked_message', {
        p_user_id: row.user_id,
        p_message_text: message,
        p_sender_name: row.sender_name,
        p_matched: result.matched ?? [],
        p_recipients_count: 1,
        p_origin: 'scheduled',
      });
      return fail(
        'blocked',
        `Bloqueada por palavras proibidas: ${(result.matched ?? []).join(', ')}`,
      );
    }
  }

  const { data: senderRow } = await admin.rpc('resolve_sender', {
    p_user_id: row.user_id,
    p_sender_name: row.sender_name,
  });
  const sender = senderRow as { phone_number: string | null; status: string } | null;

  if (settings.require_sender_approval && sender?.status !== 'approved') {
    return fail(
      'failed',
      `Remetente "${row.sender_name}" nao esta aprovado no momento do envio.`,
    );
  }

  const { data: credentialRow } = await admin.rpc('resolve_provider_credentials', {
    p_user_id: row.user_id,
  });
  const credentials = credentialRow as TwilioCredentials | null;

  if (!credentials?.account_sid || !credentials?.auth_token) {
    return fail('failed', 'Twilio nao configurado para este utilizador.');
  }

  const segments = countSegments(message);

  if (settings.enforce_credits) {
    const { data: debit } = await admin.rpc('debit_credits', {
      p_user_id: row.user_id,
      p_amount: segments,
      p_reason: `Envio agendado via ${row.sender_name}`,
    });
    const debitResult = (debit ?? {}) as { success?: boolean; balance?: number };
    if (!debitResult.success) {
      return fail(
        'failed',
        `Creditos insuficientes no momento do envio (saldo ${debitResult.balance ?? 0}).`,
      );
    }
  }

  const result = await sendTwilioMessage(credentials, {
    to,
    body: message,
    from: sender?.phone_number || row.sender_name,
    statusCallback: statusCallbackUrl(),
  });

  if (!result.ok) {
    if (settings.enforce_credits) {
      await admin.rpc('refund_credits', {
        p_user_id: row.user_id,
        p_amount: segments,
        p_reason: 'Estorno: envio agendado falhou no provedor',
      });
    }
    return fail('failed', result.errorMessage ?? 'Falha no envio');
  }

  await admin
    .from('sms_messages')
    .update({
      status: result.status ?? 'queued',
      is_scheduled: false,
      sent_at: new Date().toISOString(),
      provider_message_id: result.sid ?? null,
      provider: settings.default_provider,
      segments: result.numSegments,
      cost: result.price ?? null,
      error_message: null,
      recipients: [to],
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id);

  return { id: row.id, ok: true, status: result.status ?? 'queued', sid: result.sid };
}
