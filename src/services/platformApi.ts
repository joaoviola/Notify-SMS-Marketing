// Camada de plataforma: planos, licenças, equipe, suporte, chaves de API e marca.
//
// Nada aqui expõe o nome do provedor de envio. Para o inquilino, o serviço
// simplesmente "envia mensagens" — quem fala em Twilio é só o painel do
// super admin, em Configurações.

import { createClient } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { getSessionUser } from "@/integrations/supabase/session";

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------

export interface PlanLimits {
  max_forms?: number;
  max_contacts?: number;
  max_senders?: number;
  max_webhooks?: number;
  max_api_keys?: number;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  currency: string;
  billing_period: string;
  included_credits: number;
  limits: PlanLimits;
  features: string[];
  is_active: boolean;
  is_public: boolean;
  sort_order: number;
}

export const listPlans = async (): Promise<Plan[]> => {
  const { data, error } = await supabase
    .from('plans')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) {
    console.error('Erro ao listar planos:', error);
    return [];
  }
  return (data ?? []) as unknown as Plan[];
};

export const upsertPlan = async (plan: Partial<Plan> & { name: string }): Promise<Plan> => {
  const slug = plan.slug
    ?? plan.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const payload = { ...plan, slug };

  const { data, error } = plan.id
    ? await supabase.from('plans').update(payload as never).eq('id', plan.id).select().single()
    : await supabase.from('plans').insert(payload as never).select().single();

  if (error) throw new Error(error.message);
  return data as unknown as Plan;
};

export const deletePlan = async (id: string): Promise<void> => {
  const { error } = await supabase.from('plans').delete().eq('id', id);
  if (error) throw new Error(error.message);
};

export interface MyPlan {
  has_plan: boolean;
  plan_name: string | null;
  plan_slug: string | null;
  features: string[];
  limits: PlanLimits;
  expires_at: string | null;
  balance: number;
  usage: {
    forms: number; contacts: number; senders: number;
    webhooks: number; api_keys: number;
  };
}

export const getMyPlan = async (): Promise<MyPlan> => {
  const { data, error } = await supabase.rpc('get_my_plan');
  if (error) throw new Error(error.message);
  return data as unknown as MyPlan;
};

// ---------------------------------------------------------------------------
// Pedidos de licença / crédito
// ---------------------------------------------------------------------------

export type LicenseStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LicenseRequest {
  id: string;
  user_id: string;
  plan_id: string | null;
  plan_name?: string | null;
  requested_credits: number | null;
  contact_phone: string | null;
  note: string | null;
  status: LicenseStatus;
  review_notes: string | null;
  granted_credits: number | null;
  reviewed_at: string | null;
  created_at: string;
  owner_name?: string | null;
  owner_company?: string | null;
  owner_email?: string | null;
  owner_balance?: number;
}

export const requestLicense = async (input: {
  planId?: string | null;
  credits?: number | null;
  phone?: string;
  note?: string;
}): Promise<LicenseRequest> => {
  const { data, error } = await supabase.rpc('request_license', {
    p_plan_id: input.planId ?? null,
    p_requested_credits: input.credits ?? null,
    p_contact_phone: input.phone ?? null,
    p_note: input.note ?? null,
  });
  if (error) throw new Error(error.message);
  return data as unknown as LicenseRequest;
};

export const getMyLicenseRequests = async (): Promise<LicenseRequest[]> => {
  const user = await getSessionUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('license_requests')
    .select('*, plans(name)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao listar pedidos:', error);
    return [];
  }

  return (data ?? []).map((row) => {
    const { plans, ...rest } = row as Record<string, unknown> & { plans?: { name: string } };
    return { ...rest, plan_name: plans?.name ?? null } as LicenseRequest;
  });
};

export const cancelLicenseRequest = async (id: string): Promise<void> => {
  const { error } = await supabase.from('license_requests').delete().eq('id', id);
  if (error) throw new Error(error.message);
};

export const adminListLicenseRequests = async (): Promise<LicenseRequest[]> => {
  const { data, error } = await supabase.rpc('admin_list_license_requests');
  if (error) {
    console.error('Erro ao listar pedidos:', error);
    return [];
  }
  return (data ?? []) as unknown as LicenseRequest[];
};

export const reviewLicenseRequest = async (input: {
  id: string;
  status: 'approved' | 'rejected';
  credits?: number;
  notes?: string;
  expiresAt?: string | null;
}): Promise<LicenseRequest> => {
  const { data, error } = await supabase.rpc('admin_review_license_request', {
    p_request_id: input.id,
    p_status: input.status,
    p_granted_credits: input.credits ?? null,
    p_review_notes: input.notes ?? null,
    p_expires_at: input.expiresAt ?? null,
  });
  if (error) throw new Error(error.message);
  return data as unknown as LicenseRequest;
};

// ---------------------------------------------------------------------------
// Equipe e permissões
// ---------------------------------------------------------------------------

export type StaffRole = 'comercial' | 'gestor' | 'suporte' | 'operacoes';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  comercial: 'Comercial',
  gestor: 'Gestor de clientes',
  suporte: 'Suporte',
  operacoes: 'Operações',
};

/** Catálogo de permissões, agrupado para a tela de atribuição. */
export const PERMISSION_GROUPS: Array<{
  group: string;
  items: Array<{ key: string; label: string }>;
}> = [
  {
    group: 'Clientes',
    items: [
      { key: 'tenants.view', label: 'Ver clientes' },
      { key: 'tenants.create', label: 'Criar clientes' },
      { key: 'tenants.toggle', label: 'Ativar e desativar' },
    ],
  },
  {
    group: 'Comercial',
    items: [
      { key: 'plans.view', label: 'Ver planos' },
      { key: 'licenses.view', label: 'Ver pedidos de licença' },
      { key: 'licenses.review', label: 'Aprovar e rejeitar pedidos' },
      { key: 'credits.grant', label: 'Conceder créditos' },
    ],
  },
  {
    group: 'Operação',
    items: [
      { key: 'senders.view', label: 'Ver remetentes' },
      { key: 'senders.create', label: 'Criar remetentes' },
      { key: 'senders.review', label: 'Aprovar remetentes' },
      { key: 'keywords.manage', label: 'Gerir palavras bloqueadas' },
      { key: 'messages.view', label: 'Ver mensagens dos clientes' },
    ],
  },
  {
    group: 'Suporte',
    items: [
      { key: 'support.view', label: 'Ver chamados' },
      { key: 'support.reply', label: 'Responder chamados' },
    ],
  },
];

export const getMyPermissions = async (): Promise<string[]> => {
  const user = await getSessionUser();
  if (!user) return [];

  const { data, error } = await supabase.rpc('effective_permissions', {
    p_user_id: user.id,
  });

  if (error) {
    console.error('Erro ao buscar permissões:', error);
    return [];
  }
  return (data ?? []) as string[];
};

export interface StaffMember {
  user_id: string;
  full_name: string | null;
  company_name: string | null;
  phone: string | null;
  user_type: string;
  staff_role: StaffRole | null;
  permissions: string[];
  is_active: boolean;
  created_at: string;
  open_tickets: number;
}

export interface StaffCandidate {
  user_id: string;
  full_name: string | null;
  company_name: string | null;
  created_at: string;
}

/** Quem já tem função na equipe, incluindo o próprio super admin. */
export const listStaff = async (): Promise<StaffMember[]> => {
  const { data, error } = await supabase.rpc('admin_list_staff');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StaffMember[];
};

/** Contas comuns que podem ser promovidas a membro de equipe. */
export const listStaffCandidates = async (): Promise<StaffCandidate[]> => {
  const { data, error } = await supabase.rpc('admin_list_staff_candidates');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StaffCandidate[];
};

/** Permissões que cada função recebe por padrão, espelhando default_permissions() no banco. */
export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRole, string[]> = {
  comercial: [
    'tenants.view', 'tenants.create', 'plans.view',
    'licenses.view', 'licenses.review', 'credits.grant',
  ],
  gestor: [
    'tenants.view', 'tenants.create', 'tenants.toggle',
    'senders.view', 'senders.create', 'senders.review', 'plans.view',
    'licenses.view', 'licenses.review', 'credits.grant',
    'support.view', 'support.reply', 'messages.view',
  ],
  suporte: [
    'tenants.view', 'support.view', 'support.reply',
    'messages.view', 'senders.view',
  ],
  operacoes: [
    'tenants.view', 'senders.view', 'senders.create', 'senders.review',
    'keywords.manage', 'messages.view', 'support.view',
  ],
};

export const setStaffRole = async (
  userId: string,
  role: StaffRole | null,
  permissions?: string[],
): Promise<void> => {
  const { error } = await supabase.rpc('admin_set_staff_role', {
    p_user_id: userId,
    p_staff_role: role,
    p_permissions: permissions ?? null,
  });
  if (error) throw new Error(error.message);
};

// ---------------------------------------------------------------------------
// Suporte
// ---------------------------------------------------------------------------

export type TicketStatus = 'aberto' | 'em_andamento' | 'aguardando_cliente' | 'resolvido' | 'fechado';
export type TicketCategory = 'duvida' | 'problema' | 'credito' | 'remetente' | 'integracao' | 'outro';
export type TicketPriority = 'baixa' | 'normal' | 'alta' | 'urgente';

export interface SupportTicket {
  id: string;
  user_id: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  last_reply_at: string;
  created_at: string;
  owner_name: string | null;
  owner_company: string | null;
  owner_email: string | null;
  message_count: number;
  is_mine: boolean;
  /** Quem da equipe está com o caso. */
  assigned_to: string | null;
  assigned_name: string | null;
  assigned_to_me: boolean;
  /** Prévia da última mensagem, para a lista lateral. */
  last_message: string | null;
}

export interface SupportMessage {
  id: string;
  ticket_id: string;
  author_id: string;
  /** Nome de quem escreveu — o cliente precisa saber com quem falou. */
  author_name: string;
  author_role: string;
  body: string;
  is_staff: boolean;
  created_at: string;
}

export const listTickets = async (): Promise<SupportTicket[]> => {
  const { data, error } = await supabase.rpc('list_support_tickets');
  if (error) {
    console.error('Erro ao listar chamados:', error);
    return [];
  }
  return (data ?? []) as unknown as SupportTicket[];
};

export const listTicketMessages = async (ticketId: string): Promise<SupportMessage[]> => {
  const { data, error } = await supabase.rpc('list_ticket_messages', {
    p_ticket_id: ticketId,
  });

  if (error) {
    console.error('Erro ao carregar mensagens:', error);
    return [];
  }
  return (data ?? []) as unknown as SupportMessage[];
};

/**
 * Passa o caso para alguém da equipe. Pegar para si é livre; transferir
 * para outra pessoa é do super admin.
 */
export const assignTicket = async (
  ticketId: string,
  assigneeId: string | null,
): Promise<void> => {
  const { error } = await supabase.rpc('assign_support_ticket', {
    p_ticket_id: ticketId,
    p_assignee_id: assigneeId,
  });
  if (error) throw new Error(error.message);
};

export const openTicket = async (input: {
  subject: string;
  body: string;
  category?: TicketCategory;
  priority?: TicketPriority;
  /** Só quem atende pode abrir a conversa em nome de um cliente. */
  targetUserId?: string;
}): Promise<SupportTicket> => {
  const { data, error } = await supabase.rpc('open_support_ticket', {
    p_subject: input.subject,
    p_body: input.body,
    p_category: input.category ?? 'duvida',
    p_priority: input.priority ?? 'normal',
    p_target_user_id: input.targetUserId || null,
  });
  if (error) throw new Error(error.message);
  return data as unknown as SupportTicket;
};

export const replyTicket = async (
  ticketId: string,
  body: string,
  newStatus?: TicketStatus,
): Promise<void> => {
  const { error } = await supabase.rpc('reply_support_ticket', {
    p_ticket_id: ticketId,
    p_body: body,
    p_new_status: newStatus ?? null,
  });
  if (error) throw new Error(error.message);
};

// ---------------------------------------------------------------------------
// Chaves de API
// ---------------------------------------------------------------------------

export interface ApiKey {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  request_count: number;
  is_active: boolean;
  created_at: string;
}

export const listApiKeys = async (): Promise<ApiKey[]> => {
  const { data, error } = await supabase
    .from('api_keys')
    .select('id, name, key_prefix, last_used_at, request_count, is_active, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao listar chaves:', error);
    return [];
  }
  return (data ?? []) as ApiKey[];
};

/** A chave em claro volta só nesta chamada; depois fica apenas o hash. */
export const createApiKey = async (name: string): Promise<{ id: string; key: string; prefix: string }> => {
  const { data, error } = await supabase.rpc('create_api_key', { p_name: name });
  if (error) throw new Error(error.message);
  return data as unknown as { id: string; key: string; prefix: string };
};

export const revokeApiKey = async (id: string): Promise<void> => {
  const { error } = await supabase
    .from('api_keys')
    .update({ is_active: false, revoked_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
};

export const getApiBaseUrl = (): string => `${SUPABASE_URL}/functions/v1/api-v1`;

// ---------------------------------------------------------------------------
// Marca branca
// ---------------------------------------------------------------------------

export interface BrandSettings {
  brand_name: string;
  brand_slogan: string;
  brand_logo_url: string | null;
  brand_favicon_url: string | null;
  brand_primary_color: string;
  brand_accent_color: string;
  support_email: string | null;
  support_phone: string | null;
}

export const getBrandSettings = async (): Promise<BrandSettings> => {
  const { data, error } = await supabase.rpc('get_brand_settings');

  if (error) {
    console.error('Erro ao buscar marca:', error);
  }

  const brand = (data ?? {}) as Partial<BrandSettings>;
  return {
    brand_name: brand.brand_name || 'Notify',
    brand_slogan: brand.brand_slogan || 'SMS Marketing',
    brand_logo_url: brand.brand_logo_url ?? null,
    brand_favicon_url: brand.brand_favicon_url ?? null,
    brand_primary_color: brand.brand_primary_color || '#2563eb',
    brand_accent_color: brand.brand_accent_color || '#7c3aed',
    support_email: brand.support_email ?? null,
    support_phone: brand.support_phone ?? null,
  };
};

export const updateBrandSettings = async (
  updates: Partial<BrandSettings>,
): Promise<void> => {
  const { error } = await supabase
    .from('system_settings')
    .update(updates as never)
    .eq('id', true);
  if (error) throw new Error(error.message);
};

/**
 * Envia o logotipo da marca. Reaproveita o bucket publico dos formularios,
 * cuja policy exige que o caminho comece pelo id do usuario.
 */
export const uploadBrandAsset = async (file: File): Promise<string> => {
  const user = await getSessionUser();
  if (!user) throw new Error('Sessão expirada. Entre novamente.');

  if (file.size > 2 * 1024 * 1024) {
    throw new Error('A imagem precisa ter no máximo 2 MB.');
  }

  const extension = file.name.split('.').pop()?.toLowerCase() || 'png';
  const path = `${user.id}/marca/logo-${Date.now()}.${extension}`;

  const { error } = await supabase.storage
    .from('funnel-assets')
    .upload(path, file, { cacheControl: '3600', upsert: true });

  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from('funnel-assets').getPublicUrl(path);
  return data.publicUrl;
};

/**
 * Cria a conta e já a deixa pronta como membro de equipe.
 *
 * A conta nasce num cliente de auth isolado: o signUp padrão trocaria a
 * sessão de quem está a criar pela do recém-criado, e o super admin seria
 * deslogado no meio da operação.
 */
export const createStaffMember = async (input: {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  role: StaffRole;
  permissions?: string[];
}): Promise<{ userId: string; avisado: boolean; avisoErro?: string }> => {
  const isolado = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'notify-criar-equipe' },
  });

  const { data: auth, error: authError } = await isolado.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: { data: { full_name: input.full_name.trim() } },
  });

  if (authError) {
    throw new Error(
      authError.message.includes('already registered')
        ? 'Já existe uma conta com este e-mail. Use "Dar acesso" para promovê-la.'
        : authError.message,
    );
  }
  if (!auth.user) throw new Error('Não foi possível criar a conta.');

  const { error: perfilErro } = await supabase.rpc('admin_setup_staff_member', {
    p_user_id: auth.user.id,
    p_full_name: input.full_name.trim(),
    p_phone: input.phone?.trim() || null,
    p_staff_role: input.role,
    p_permissions: input.permissions ?? null,
  });

  if (perfilErro) throw new Error(perfilErro.message);

  // Avisa por SMS, se houver telefone. O envio falhar não desfaz a conta —
  // ela já existe e funciona; o aviso é cortesia, não requisito.
  let avisado = false;
  let avisoErro: string | undefined;

  if (input.phone?.trim()) {
    try {
      const { data: marca } = await supabase.rpc('get_brand_settings');
      const nomeMarca = (marca as { brand_name?: string } | null)?.brand_name ?? 'Notify';
      const texto =
        `Ola ${input.full_name.split(' ')[0]}! Recebeu acesso de equipe em ${nomeMarca}. `
        + `Entre em ${window.location.origin} com o email ${input.email.trim()}.`;

      const { data: envio, error: envioErro } = await supabase.functions.invoke('send-sms', {
        body: { recipients: [input.phone.trim()], message: texto },
      });
      if (envioErro) throw envioErro;
      avisado = Boolean((envio as { sent?: number } | null)?.sent);
    } catch (error) {
      avisoErro = (error as Error).message;
    }
  }

  return { userId: auth.user.id, avisado, avisoErro };
};

/** Remetente do próprio super admin, para os envios dele. Nasce aprovado. */
export const createOwnSender = async (input: {
  sender_name: string;
  phone_number?: string;
  notes?: string;
}): Promise<void> => {
  const { error } = await supabase.rpc('admin_create_own_sender', {
    p_sender_name: input.sender_name,
    p_phone_number: input.phone_number || null,
    p_notes: input.notes || null,
  });
  if (error) throw new Error(error.message);
};

/** Uma linha do rasto da equipe. */
export interface StaffActivity {
  quando: string;
  ator_id: string;
  ator: string;
  funcao: string;
  acao: string;
  detalhe: string | null;
  remetente: string | null;
}

/** Tudo o que a equipe fez: entradas, envios, remetentes, créditos, suporte. */
export const listStaffActivity = async (
  userId?: string,
  days = 30,
): Promise<StaffActivity[]> => {
  const { data, error } = await supabase.rpc('admin_staff_activity', {
    p_user_id: userId ?? null,
    p_days: days,
    p_limit: 300,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StaffActivity[];
};

/** Uma chave de API vista pela administração. Nunca traz o segredo. */
export interface AdminApiKey {
  id: string;
  user_id: string;
  dono: string;
  empresa: string | null;
  nome: string;
  prefixo: string;
  ativa: boolean;
  criada_em: string;
  ultimo_uso: string | null;
  mensagens_api: number;
}

/** Quem ativou a API, para a administração acompanhar e apoiar. */
export const listAllApiKeys = async (): Promise<AdminApiKey[]> => {
  const { data, error } = await supabase.rpc('admin_list_api_keys');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AdminApiKey[];
};
