// Camada de SMS do frontend.
//
// O browser nunca fala com a Twilio: tudo passa pela Edge Function send-sms,
// que guarda as credenciais do lado do servidor e aplica as regras do sistema
// (palavras bloqueadas, remetente aprovado, creditos).

import { supabase } from '@/integrations/supabase/client';
import { getSessionUser } from "@/integrations/supabase/session";

export interface SendSMSPayload {
  message: string;
  sender_name: string;
  /** Numeros soltos. Aceita array ou string separada por virgula/ponto-e-virgula. */
  recipients?: string[] | string;
  /** Alternativa aos numeros: os grupos sao resolvidos no servidor. */
  group_ids?: string[];
  group_name?: string | null;
  notification_id?: string | null;
  scheduled_at?: string | null;
  origin?: string;
}

export interface RecipientOutcome {
  to: string;
  ok: boolean;
  sid?: string;
  status: string;
  error?: string | null;
}

export interface SendSMSResult {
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

export type SendErrorCode =
  | 'invalid_input'
  | 'blocked_keywords'
  | 'sender_not_approved'
  | 'provider_not_configured'
  | 'insufficient_credits'
  | 'no_valid_recipients'
  | 'unknown';

/** Erro de envio com o detalhe que o servidor devolveu, para a UI poder reagir. */
export class SendSMSError extends Error {
  code: SendErrorCode;
  matched?: string[];
  balance?: number;
  required?: number;
  invalidRecipients?: string[];

  constructor(message: string, code: SendErrorCode = 'unknown', extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'SendSMSError';
    this.code = code;
    this.matched = extra.matched as string[] | undefined;
    this.balance = extra.balance as number | undefined;
    this.required = extra.required as number | undefined;
    this.invalidRecipients = extra.invalidRecipients as string[] | undefined;
  }
}

/**
 * functions.invoke devolve o corpo do erro dentro de error.context (uma Response).
 * Sem isto perdiamos a mensagem real e mostravamos sempre "Edge Function returned
 * a non-2xx status code", que foi um dos motivos de nada parecer funcionar.
 */
async function unwrapFunctionError(error: unknown): Promise<never> {
  const context = (error as { context?: Response })?.context;

  if (context && typeof context.json === 'function') {
    try {
      const body = await context.json();
      throw new SendSMSError(
        body.error ?? (error as Error).message ?? 'Erro ao enviar SMS',
        body.code ?? 'unknown',
        body,
      );
    } catch (parseError) {
      if (parseError instanceof SendSMSError) throw parseError;
    }
  }

  throw new SendSMSError((error as Error)?.message ?? 'Erro ao enviar SMS');
}

export const sendSMS = async (payload: SendSMSPayload): Promise<SendSMSResult> => {
  const { data, error } = await supabase.functions.invoke<SendSMSResult>('send-sms', {
    body: payload,
  });

  if (error) await unwrapFunctionError(error);
  if (!data) throw new SendSMSError('Resposta vazia do servidor de envio');

  return data;
};

export interface ProcessScheduledResult {
  processed: number;
  sent: number;
  failed: number;
  results: Array<{ id: string; ok: boolean; status: string; error?: string | null }>;
}

/** Dispara mensagens agendadas. Sem ids, processa as que ja venceram. */
export const processScheduled = async (
  messageIds?: string[],
): Promise<ProcessScheduledResult> => {
  const { data, error } = await supabase.functions.invoke<ProcessScheduledResult>(
    'process-scheduled',
    { body: messageIds?.length ? { message_ids: messageIds } : {} },
  );

  if (error) await unwrapFunctionError(error);
  return data ?? { processed: 0, sent: 0, failed: 0, results: [] };
};

// ---------------------------------------------------------------------------
// Remetentes
// ---------------------------------------------------------------------------

export type SenderStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface UserSender {
  id: string;
  user_id: string;
  sender_name: string;
  phone_number?: string | null;
  status: SenderStatus;
  justification?: string | null;
  review_notes?: string | null;
  reviewed_at?: string | null;
  is_default: boolean;
  is_system_default?: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminSenderRow {
  id: string;
  user_id: string;
  sender_name: string;
  phone_number: string | null;
  status: SenderStatus;
  justification: string | null;
  review_notes: string | null;
  reviewed_at: string | null;
  is_default: boolean;
  is_system_default: boolean;
  created_at: string;
  owner_name: string | null;
  owner_company: string | null;
  owner_type: 'super_admin' | 'admin' | 'user';
}

export const getMySenders = async (): Promise<UserSender[]> => {
  const user = await getSessionUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('user_senders')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao buscar remetentes:', error);
    return [];
  }
  return (data ?? []) as UserSender[];
};

export interface UsableSender {
  id: string;
  sender_name: string;
  phone_number: string | null;
  is_default: boolean;
  is_system_default: boolean;
  /** false quando vem do remetente padrao do sistema, nao do proprio tenant */
  owned: boolean;
}

/**
 * Remetentes que o tenant pode realmente usar num envio: os seus aprovados
 * mais o remetente padrao do sistema, se o super admin tiver definido um.
 */
export const getApprovedSenders = async (): Promise<UsableSender[]> => {
  const { data, error } = await supabase.rpc('get_usable_senders');
  if (error) {
    console.error('Erro ao buscar remetentes utilizaveis:', error);
    return [];
  }
  return (data ?? []) as UsableSender[];
};

/** Super admin cria um remetente ja aprovado e atribui a um tenant. */
export const adminCreateSender = async (
  userId: string,
  senderName: string,
  phoneNumber?: string,
  status: SenderStatus = 'approved',
  reviewNotes?: string,
): Promise<UserSender> => {
  const { data, error } = await supabase.rpc('admin_create_sender', {
    p_user_id: userId,
    p_sender_name: senderName,
    p_phone_number: phoneNumber || null,
    p_status: status,
    p_review_notes: reviewNotes || null,
  });

  if (error) throw new Error(error.message);
  return data as unknown as UserSender;
};

/** Marca (ou desmarca) o remetente padrao do sistema, disponivel a todos. */
export const setSystemDefaultSender = async (
  senderId: string,
  enabled = true,
): Promise<void> => {
  const { error } = await supabase.rpc('admin_set_system_default_sender', {
    p_sender_id: senderId,
    p_enabled: enabled,
  });
  if (error) throw new Error(error.message);
};

export const requestSender = async (
  senderName: string,
  phoneNumber?: string,
  justification?: string,
): Promise<UserSender> => {
  const { data, error } = await supabase.rpc('request_sender', {
    p_sender_name: senderName,
    p_phone_number: phoneNumber || null,
    p_justification: justification || null,
  });

  if (error) throw new Error(error.message);
  return data as unknown as UserSender;
};

export const deleteSender = async (senderId: string): Promise<void> => {
  const { error } = await supabase.from('user_senders').delete().eq('id', senderId);
  if (error) throw new Error(error.message);
};

export const setDefaultSender = async (senderId: string): Promise<void> => {
  const { error } = await supabase.rpc('set_default_sender', { p_sender_id: senderId });
  if (error) throw new Error(error.message);
};

export const adminListSenders = async (): Promise<AdminSenderRow[]> => {
  const { data, error } = await supabase.rpc('admin_list_senders');
  if (error) {
    console.error('Erro ao listar remetentes:', error);
    return [];
  }
  return (data ?? []) as AdminSenderRow[];
};

export const adminReviewSender = async (
  senderId: string,
  status: SenderStatus,
  reviewNotes?: string,
  phoneNumber?: string,
): Promise<AdminSenderRow> => {
  const { data, error } = await supabase.rpc('admin_review_sender', {
    p_sender_id: senderId,
    p_status: status,
    p_review_notes: reviewNotes || null,
    p_phone_number: phoneNumber || null,
  });

  if (error) throw new Error(error.message);
  return data as unknown as AdminSenderRow;
};

// ---------------------------------------------------------------------------
// Credenciais do provedor (Twilio)
// ---------------------------------------------------------------------------

export type ProviderScope = 'self' | 'global';

export interface ProviderConfig {
  configured: boolean;
  scope: ProviderScope;
  account_sid?: string | null;
  messaging_service_sid?: string | null;
  default_from?: string | null;
  is_active?: boolean;
  has_token?: boolean;
  updated_at?: string;
}

export const getProviderConfig = async (
  scope: ProviderScope = 'self',
): Promise<ProviderConfig> => {
  const { data, error } = await supabase.rpc('get_provider_credentials', { p_scope: scope });
  if (error) throw new Error(error.message);
  return (data ?? { configured: false, scope }) as unknown as ProviderConfig;
};

export interface SaveProviderInput {
  account_sid: string;
  /** Vazio mantem o token atual: nunca devolvemos o token para o browser. */
  auth_token?: string;
  messaging_service_sid?: string | null;
  default_from?: string | null;
  scope?: ProviderScope;
  is_active?: boolean;
}

export const saveProviderConfig = async (
  input: SaveProviderInput,
): Promise<ProviderConfig> => {
  const { data, error } = await supabase.rpc('save_provider_credentials', {
    p_account_sid: input.account_sid,
    p_auth_token: input.auth_token || null,
    p_messaging_service_sid: input.messaging_service_sid ?? null,
    p_default_from: input.default_from ?? null,
    p_scope: input.scope ?? 'self',
    p_is_active: input.is_active ?? true,
  });

  if (error) throw new Error(error.message);
  return data as unknown as ProviderConfig;
};

export const hasUsableProvider = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('has_usable_provider');
  if (error) {
    console.error('Erro ao verificar provedor:', error);
    return false;
  }
  return Boolean(data);
};

// ---------------------------------------------------------------------------
// Creditos
// ---------------------------------------------------------------------------

export const getCreditBalance = async (userId?: string): Promise<number> => {
  const { data, error } = await supabase.rpc('get_credit_balance', {
    p_user_id: userId ?? null,
  });

  if (error) {
    console.error('Erro ao buscar saldo:', error);
    return 0;
  }
  return Number(data ?? 0);
};

export const adminAdjustCredits = async (
  userId: string,
  amount: number,
  reason?: string,
): Promise<number> => {
  const { data, error } = await supabase.rpc('admin_adjust_credits', {
    p_user_id: userId,
    p_amount: amount,
    p_reason: reason || null,
  });

  if (error) throw new Error(error.message);
  return Number(data ?? 0);
};
