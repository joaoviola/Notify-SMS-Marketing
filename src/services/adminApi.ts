// Funcoes exclusivas da administracao do sistema:
// lista de palavras bloqueadas, auditoria de mensagens barradas,
// configuracoes globais e visao geral dos tenants.

import { supabase } from '@/integrations/supabase/client';

// ---------------------------------------------------------------------------
// Palavras bloqueadas
// ---------------------------------------------------------------------------

export type KeywordMatchType = 'contains' | 'word' | 'regex';
export type KeywordSeverity = 'block' | 'warn';

export interface BlockedKeyword {
  id: string;
  keyword: string;
  match_type: KeywordMatchType;
  severity: KeywordSeverity;
  category?: string | null;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BlockedKeywordInput {
  keyword: string;
  match_type: KeywordMatchType;
  severity: KeywordSeverity;
  category?: string | null;
  notes?: string | null;
  is_active?: boolean;
}

export const getBlockedKeywords = async (): Promise<BlockedKeyword[]> => {
  const { data, error } = await supabase
    .from('blocked_keywords')
    .select('*')
    .order('is_active', { ascending: false })
    .order('keyword', { ascending: true });

  if (error) {
    console.error('Erro ao buscar palavras bloqueadas:', error);
    throw new Error(error.message);
  }
  return (data ?? []) as BlockedKeyword[];
};

export const createBlockedKeyword = async (
  input: BlockedKeywordInput,
): Promise<BlockedKeyword> => {
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('blocked_keywords')
    .insert({
      keyword: input.keyword.trim(),
      match_type: input.match_type,
      severity: input.severity,
      category: input.category?.trim() || null,
      notes: input.notes?.trim() || null,
      is_active: input.is_active ?? true,
      created_by: user?.id ?? null,
    })
    .select()
    .single();

  if (error) {
    // 23505 = violacao de unique: palavra ja existe com o mesmo tipo de match
    if (error.code === '23505') {
      throw new Error('Essa palavra ja esta cadastrada com o mesmo tipo de correspondencia.');
    }
    throw new Error(error.message);
  }
  return data as BlockedKeyword;
};

export const updateBlockedKeyword = async (
  id: string,
  updates: Partial<BlockedKeywordInput>,
): Promise<BlockedKeyword> => {
  const payload: Record<string, unknown> = {};
  if (updates.keyword !== undefined) payload.keyword = updates.keyword.trim();
  if (updates.match_type !== undefined) payload.match_type = updates.match_type;
  if (updates.severity !== undefined) payload.severity = updates.severity;
  if (updates.category !== undefined) payload.category = updates.category?.trim() || null;
  if (updates.notes !== undefined) payload.notes = updates.notes?.trim() || null;
  if (updates.is_active !== undefined) payload.is_active = updates.is_active;

  const { data, error } = await supabase
    .from('blocked_keywords')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as BlockedKeyword;
};

export const deleteBlockedKeyword = async (id: string): Promise<void> => {
  const { error } = await supabase.from('blocked_keywords').delete().eq('id', id);
  if (error) throw new Error(error.message);
};

/** Importa varias palavras de uma vez (uma por linha). Devolve quantas entraram. */
export const bulkCreateBlockedKeywords = async (
  keywords: string[],
  options: { match_type: KeywordMatchType; severity: KeywordSeverity; category?: string },
): Promise<number> => {
  const { data: { user } } = await supabase.auth.getUser();

  const rows = keywords
    .map((k) => k.trim())
    .filter(Boolean)
    .map((keyword) => ({
      keyword,
      match_type: options.match_type,
      severity: options.severity,
      category: options.category?.trim() || null,
      is_active: true,
      created_by: user?.id ?? null,
    }));

  if (rows.length === 0) return 0;

  // ignoreDuplicates evita falhar o lote inteiro por uma palavra repetida
  const { data, error } = await supabase
    .from('blocked_keywords')
    .upsert(rows, { onConflict: 'keyword,match_type', ignoreDuplicates: true })
    .select('id');

  if (error) throw new Error(error.message);
  return data?.length ?? 0;
};

export interface KeywordCheckResult {
  blocked: boolean;
  warned: boolean;
  matched: string[];
  warnings: string[];
}

/** Valida um texto contra a lista. Disponivel para qualquer usuario autenticado. */
export const checkMessageKeywords = async (
  message: string,
): Promise<KeywordCheckResult> => {
  const { data, error } = await supabase.rpc('check_message_keywords', {
    p_message: message,
  });

  if (error) {
    console.error('Erro ao validar mensagem:', error);
    return { blocked: false, warned: false, matched: [], warnings: [] };
  }

  const result = (data ?? {}) as Partial<KeywordCheckResult>;
  return {
    blocked: Boolean(result.blocked),
    warned: Boolean(result.warned),
    matched: result.matched ?? [],
    warnings: result.warnings ?? [],
  };
};

// ---------------------------------------------------------------------------
// Auditoria de mensagens barradas
// ---------------------------------------------------------------------------

export interface BlockedMessageLog {
  id: string;
  user_id: string;
  message_text: string;
  sender_name: string | null;
  matched_keywords: string[];
  recipients_count: number;
  origin: string;
  created_at: string;
}

export const getBlockedMessageLogs = async (
  limit = 100,
): Promise<BlockedMessageLog[]> => {
  const { data, error } = await supabase
    .from('blocked_message_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Erro ao buscar auditoria de bloqueios:', error);
    return [];
  }
  return (data ?? []) as BlockedMessageLog[];
};

// ---------------------------------------------------------------------------
// Configuracoes globais do sistema
// ---------------------------------------------------------------------------

export interface SystemSettings {
  enforce_credits: boolean;
  keyword_blocking_enabled: boolean;
  require_sender_approval: boolean;
  default_provider: string;
  default_country_code: string;
  updated_at?: string;
}

export const getSystemSettings = async (): Promise<SystemSettings> => {
  const { data, error } = await supabase
    .from('system_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();

  if (error) {
    console.error('Erro ao buscar configuracoes do sistema:', error);
  }

  return {
    enforce_credits: data?.enforce_credits ?? false,
    keyword_blocking_enabled: data?.keyword_blocking_enabled ?? true,
    require_sender_approval: data?.require_sender_approval ?? true,
    default_provider: data?.default_provider ?? 'twilio',
    default_country_code: data?.default_country_code ?? '55',
    updated_at: data?.updated_at,
  };
};

export const updateSystemSettings = async (
  updates: Partial<SystemSettings>,
): Promise<SystemSettings> => {
  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('system_settings')
    .update({ ...updates, updated_by: user?.id ?? null })
    .eq('id', true)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as SystemSettings;
};

// ---------------------------------------------------------------------------
// Visao geral dos tenants
// ---------------------------------------------------------------------------

export interface TenantOverview {
  user_id: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  user_type: 'super_admin' | 'admin' | 'user';
  is_active: boolean;
  created_at: string;
  credit_balance: number;
  approved_senders: number;
  pending_senders: number;
  messages_sent: number;
}

export const getTenantOverview = async (): Promise<TenantOverview[]> => {
  const { data, error } = await supabase.rpc('admin_list_tenants');

  if (error) {
    console.error('Erro ao listar tenants:', error);
    return [];
  }
  return (data ?? []) as TenantOverview[];
};

// ---------------------------------------------------------------------------
// Ficha completa de um usuario
// ---------------------------------------------------------------------------

export interface UserDetail {
  profile: {
    user_id: string;
    full_name: string | null;
    company_name: string | null;
    phone: string | null;
    email: string | null;
    user_type: 'super_admin' | 'admin' | 'user';
    is_active: boolean;
    created_at: string;
  };
  credits: { balance: number; spent_30d: number };
  messages: {
    total: number; delivered: number; failed: number;
    scheduled: number; blocked: number; last_sent_at: string | null;
  };
  senders: Array<{
    id: string; sender_name: string; phone_number: string | null;
    status: string; is_default: boolean; is_system_default: boolean; created_at: string;
  }>;
  contacts: { total: number; groups: number };
  webhooks: { total: number; active: number };
  recent_messages: Array<{
    id: string; recipient: string | null; sender_name: string;
    status: string; message_text: string; created_at: string;
  }>;
  deletion_request: { id: string; status: string; requested_at: string } | null;
}

export const getUserDetail = async (userId: string): Promise<UserDetail> => {
  const { data, error } = await supabase.rpc('admin_get_user_detail', { p_user_id: userId });
  if (error) throw new Error(error.message);
  return data as unknown as UserDetail;
};

// ---------------------------------------------------------------------------
// LGPD: exclusao de dados pessoais
// ---------------------------------------------------------------------------

export type DeletionStatus = 'pending' | 'approved' | 'rejected' | 'completed';

export interface DeletionRequest {
  id: string;
  user_id: string;
  status: DeletionStatus;
  reason: string | null;
  requested_at: string;
  reviewed_at: string | null;
  review_notes: string | null;
  completed_at: string | null;
  deletion_report: Record<string, number | string> | null;
  /** Preenchidos apenas pela RPC administrativa; ausentes na leitura do proprio pedido. */
  owner_name?: string | null;
  owner_company?: string | null;
  owner_email?: string | null;
}

/** Inventario dos dados pessoais guardados. Sem argumento, os do proprio usuario. */
export const getPersonalDataSummary = async (
  userId?: string,
): Promise<Record<string, number | string>> => {
  const { data, error } = await supabase.rpc('get_personal_data_summary', {
    p_user_id: userId ?? null,
  });
  if (error) throw new Error(error.message);
  return (data ?? {}) as Record<string, number | string>;
};

export const requestDataDeletion = async (reason?: string): Promise<void> => {
  const { error } = await supabase.rpc('request_data_deletion', {
    p_reason: reason || null,
  });
  if (error) throw new Error(error.message);
};

export const cancelDataDeletion = async (): Promise<void> => {
  const { error } = await supabase.rpc('cancel_data_deletion');
  if (error) throw new Error(error.message);
};

/** Pedido em aberto do proprio usuario, se houver. */
export const getMyDeletionRequest = async (): Promise<DeletionRequest | null> => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('data_deletion_requests')
    .select('*')
    .eq('user_id', user.id)
    .order('requested_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Erro ao buscar pedido de exclusao:', error);
    return null;
  }
  return data as unknown as DeletionRequest | null;
};

export const listDeletionRequests = async (): Promise<DeletionRequest[]> => {
  const { data, error } = await supabase.rpc('admin_list_deletion_requests');
  if (error) {
    console.error('Erro ao listar pedidos de exclusao:', error);
    return [];
  }
  return (data ?? []) as DeletionRequest[];
};

export const reviewDeletionRequest = async (
  requestId: string,
  status: 'approved' | 'rejected' | 'completed',
  reviewNotes?: string,
): Promise<DeletionRequest> => {
  const { data, error } = await supabase.rpc('admin_review_deletion_request', {
    p_request_id: requestId,
    p_status: status,
    p_review_notes: reviewNotes || null,
  });
  if (error) throw new Error(error.message);
  return data as unknown as DeletionRequest;
};
