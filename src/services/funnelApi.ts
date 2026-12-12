// Funis de automação: CRUD, formulário público, execuções e estatísticas.

import { supabase, SUPABASE_URL } from '@/integrations/supabase/client';
import { getSessionUser } from "@/integrations/supabase/session";

export type FunnelStatus = 'draft' | 'active' | 'paused' | 'archived';

export interface FormField {
  key: string;
  label: string;
  type: 'text' | 'tel' | 'email' | 'number' | 'textarea';
  required?: boolean;
  placeholder?: string;
}

export interface CanvasNode {
  id: string;
  type: 'startNode' | 'messageNode' | 'delayNode' | 'conditionNode';
  position: { x: number; y: number };
  data: Record<string, unknown>;
}

export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface FunnelCanvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export type FormLayout = 'classic' | 'split' | 'cover';
export type CanvasDirection = 'TB' | 'LR';
/** Por onde os contatos entram no funil. */
export type EntrySource = 'form' | 'webhook' | 'both';

/** Uma etapa do formulario multi-step. */
export interface FormStep {
  id: string;
  title: string;
  description?: string;
  /** Chaves dos campos que aparecem nesta etapa. */
  fields: string[];
}

export interface FormTheme {
  primary?: string;
  background?: string;
  surface?: string;
  text?: string;
  muted?: string;
  buttonText?: string;
  radius?: 'sharp' | 'soft' | 'round';
}

/** Pixels de rastreamento para as campanhas do lojista. */
export interface TrackingConfig {
  meta_pixel_id?: string;
  ga_measurement_id?: string;
  gtm_id?: string;
  tiktok_pixel_id?: string;
  /** Evento disparado ao abrir o formulario. */
  view_event?: string;
  /** Evento disparado na conversao. */
  conversion_event?: string;
}

export interface Funnel {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  status: FunnelStatus;
  slug: string;
  form_title: string | null;
  form_brand: string | null;
  form_description: string | null;
  form_success_message: string | null;
  form_primary_color: string | null;
  form_logo_url: string | null;
  form_banner_url: string | null;
  form_layout: FormLayout;
  form_theme: FormTheme;
  form_steps: FormStep[];
  tracking: TrackingConfig;
  max_submissions_per_session: number;
  submission_window_minutes: number;
  webhook_token: string | null;
  /** Falso (padrão): cada contato recebe cada bloco uma única vez. */
  allow_resend: boolean;
  canvas_direction: CanvasDirection;
  entry_source: EntrySource;
  form_fields: FormField[];
  contact_group_id: string | null;
  canvas: FunnelCanvas;
  sender_name: string | null;
  starts_at: string | null;
  ends_at: string | null;
  send_window_start: string | null;
  send_window_end: string | null;
  active_weekdays: number[] | null;
  created_at: string;
  updated_at: string;
}

export interface FunnelStats {
  submissions: number;
  submissions_today: number;
  runs_running: number;
  runs_completed: number;
  runs_failed: number;
  messages_sent: number;
  messages_failed: number;
  last_submission_at: string | null;
  daily: Array<{ dia: string; total: number }>;
}

export const listFunnels = async (): Promise<Funnel[]> => {
  const { data, error } = await supabase
    .from('funnels')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Erro ao listar funis:', error);
    return [];
  }
  return (data ?? []) as unknown as Funnel[];
};

export const getFunnel = async (id: string): Promise<Funnel | null> => {
  const { data, error } = await supabase
    .from('funnels')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as Funnel | null;
};

export const createFunnel = async (name: string, description?: string): Promise<Funnel> => {
  const { data, error } = await supabase.rpc('create_funnel', {
    p_name: name,
    p_description: description || null,
  });

  if (error) throw new Error(error.message);
  return data as unknown as Funnel;
};

export const updateFunnel = async (
  id: string,
  updates: Partial<Omit<Funnel, 'id' | 'user_id' | 'slug' | 'created_at' | 'updated_at'>>,
): Promise<Funnel> => {
  const { data, error } = await supabase
    .from('funnels')
    .update(updates as never)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as unknown as Funnel;
};

export const deleteFunnel = async (id: string): Promise<void> => {
  const { error } = await supabase.from('funnels').delete().eq('id', id);
  if (error) throw new Error(error.message);
};

export const getFunnelStats = async (id: string): Promise<FunnelStats> => {
  const { data, error } = await supabase.rpc('get_funnel_stats', { p_funnel_id: id });
  if (error) throw new Error(error.message);
  return data as unknown as FunnelStats;
};

/** Cancela todas as execuções em andamento. Usado ao pausar ou arquivar. */
export const cancelFunnelRuns = async (id: string): Promise<number> => {
  const { data, error } = await supabase.rpc('cancel_funnel_runs', { p_funnel_id: id });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
};

export interface FunnelRun {
  id: string;
  phone: string;
  status: string;
  current_node_id: string | null;
  next_run_at: string;
  last_error: string | null;
  started_at: string;
  completed_at: string | null;
}

export const listFunnelRuns = async (funnelId: string, limit = 50): Promise<FunnelRun[]> => {
  const { data, error } = await supabase
    .from('funnel_runs')
    .select('id, phone, status, current_node_id, next_run_at, last_error, started_at, completed_at')
    .eq('funnel_id', funnelId)
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Erro ao listar execuções:', error);
    return [];
  }
  return (data ?? []) as FunnelRun[];
};

export interface FunnelSubmission {
  id: string;
  data: Record<string, unknown>;
  created_at: string;
}

export const listFunnelSubmissions = async (
  funnelId: string,
  limit = 100,
): Promise<FunnelSubmission[]> => {
  const { data, error } = await supabase
    .from('funnel_submissions')
    .select('id, data, created_at')
    .eq('funnel_id', funnelId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('Erro ao listar inscrições:', error);
    return [];
  }
  return (data ?? []) as unknown as FunnelSubmission[];
};

/** Dispara o motor para os funis do próprio usuário, sem esperar o cron. */
export const processFunnels = async (): Promise<{
  processed: number; advanced: number; failed: number; skipped?: number;
}> => {
  const { data, error } = await supabase.functions.invoke('process-funnels', { body: {} });

  if (error) {
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = await context.json();
        throw new Error(body.error ?? error.message);
      } catch (parsed) {
        if (parsed instanceof Error && parsed.message !== error.message) throw parsed;
      }
    }
    throw new Error(error.message);
  }

  return data ?? { processed: 0, advanced: 0, failed: 0 };
};

// ---------------------------------------------------------------------------
// Formulário público
// ---------------------------------------------------------------------------

export type PublicFunnelState =
  | 'open'
  /** existe mas ainda nao foi ativado pelo dono */
  | 'draft'
  | 'paused'
  | 'archived'
  /** ativo, mas a data de inicio ainda nao chegou */
  | 'not_started'
  | 'ended';

export interface PublicFunnel {
  slug: string;
  state: PublicFunnelState;
  closed: boolean;
  form_title: string;
  form_brand: string | null;
  form_logo_url: string | null;
  form_banner_url: string | null;
  form_layout: FormLayout;
  form_theme: FormTheme;
  form_primary_color: string | null;
  form_description?: string | null;
  form_success_message?: string | null;
  form_fields?: FormField[];
  form_steps?: FormStep[];
  tracking?: TrackingConfig;
  starts_at?: string | null;
}

export const getPublicFunnel = async (slug: string): Promise<PublicFunnel | null> => {
  const { data, error } = await supabase.rpc('get_public_funnel', { p_slug: slug });
  if (error) throw new Error(error.message);
  return (data ?? null) as unknown as PublicFunnel | null;
};

export interface SubmitOptions {
  /** Id da sessao do navegador, usado no limite anti-abuso. */
  sessionId?: string;
  /** Campo isca: preenchido so por robos. */
  website?: string;
  /** Tempo entre abrir e enviar; preenchimento instantaneo e recusado. */
  elapsedMs?: number;
}

export const submitFunnelForm = async (
  slug: string,
  formData: Record<string, unknown>,
  options: SubmitOptions = {},
): Promise<{ success: boolean; message: string; automation_started: boolean }> => {
  const { data, error } = await supabase.functions.invoke('funnel-submit', {
    body: {
      slug,
      data: formData,
      session_id: options.sessionId,
      website: options.website,
      elapsed_ms: options.elapsedMs,
    },
  });

  if (error) {
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = await context.json();
        throw new Error(body.error ?? 'Não foi possível enviar o formulário');
      } catch (parsed) {
        if (parsed instanceof Error) throw parsed;
      }
    }
    throw new Error(error.message);
  }

  return data;
};

/** URL pública do formulário, para partilhar e gerar o QR code. */
export const getFunnelFormUrl = (slug: string): string =>
  `${window.location.origin}/f/${slug}`;

/** Gera um novo token do webhook, invalidando o anterior. */
export const rotateFunnelWebhookToken = async (funnelId: string): Promise<string> => {
  const { data, error } = await supabase.rpc('rotate_funnel_webhook_token', {
    p_funnel_id: funnelId,
  });
  if (error) throw new Error(error.message);
  return String(data);
};

/** URL da Edge Function, útil para integrações diretas. */

// ---------------------------------------------------------------------------
// Contatos captados pelo funil
// ---------------------------------------------------------------------------

export interface FunnelContact {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  created_at: string;
  /** Respostas do formulario, como foram enviadas. */
  data: Record<string, unknown> | null;
}

/**
 * Contatos que entraram pelo grupo do funil.
 * Le pelo grupo e nao pelas submissoes, para refletir quem esta no grupo agora
 * (incluindo quem foi removido a mao).
 */
export const listFunnelContacts = async (
  groupId: string | null,
): Promise<FunnelContact[]> => {
  if (!groupId) return [];

  const { data, error } = await supabase
    .from('contact_group_members')
    .select('contacts(id, name, phone, email, created_at, webhook_data)')
    .eq('group_id', groupId);

  if (error) {
    console.error('Erro ao listar contatos do funil:', error);
    return [];
  }

  type ContactRow = {
    id: string; name: string; phone: string;
    email: string | null; created_at: string;
    webhook_data: Record<string, unknown> | null;
  };

  return (data ?? [])
    .map((row) => (row as { contacts?: ContactRow }).contacts)
    .filter((c): c is ContactRow => Boolean(c))
    .map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email ?? null,
      created_at: c.created_at,
      data: c.webhook_data ?? null,
    }))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
};

/** Gera o CSV dos contatos, com uma coluna por campo do formulario. */
/** CRLF porque e o que o Excel espera num CSV. */
export const buildContactsCsv = (
  contacts: FunnelContact[],
  fields: FormField[],
): string => {
  const extraKeys = fields
    .map((f) => f.key)
    .filter((k) => !['nome', 'name', 'telefone', 'phone', 'email'].includes(k));

  const header = ['Nome', 'Telefone', 'Email', 'Cadastro', ...extraKeys];

  // Escapa aspas e envolve tudo: campos com virgula quebrariam o CSV
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  };

  const rows = contacts.map((c) => [
    c.name,
    c.phone,
    c.email ?? '',
    new Date(c.created_at).toLocaleString('pt-BR'),
    ...extraKeys.map((k) => c.data?.[k] ?? ''),
  ].map(escape).join(','));

  return [header.map(escape).join(','), ...rows].join(String.fromCharCode(13, 10));
};

// ---------------------------------------------------------------------------
// Assets da marca (logo e banner)
// ---------------------------------------------------------------------------

const ASSET_BUCKET = 'funnel-assets';

/**
 * Envia uma imagem para o bucket publico. O caminho comeca pelo id do usuario
 * porque a policy de escrita exige isso.
 */
export const uploadFunnelAsset = async (
  funnelId: string,
  kind: 'logo' | 'banner',
  file: File,
): Promise<string> => {
  const user = await getSessionUser();
  if (!user) throw new Error('Sessão expirada. Entre novamente.');

  if (file.size > 2 * 1024 * 1024) {
    throw new Error('A imagem precisa ter no máximo 2 MB.');
  }

  const extension = file.name.split('.').pop()?.toLowerCase() || 'png';
  // Timestamp no nome evita cache antigo depois de trocar a imagem
  const path = `${user.id}/${funnelId}/${kind}-${Date.now()}.${extension}`;

  const { error } = await supabase.storage
    .from(ASSET_BUCKET)
    .upload(path, file, { cacheControl: '3600', upsert: true });

  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from(ASSET_BUCKET).getPublicUrl(path);
  return data.publicUrl;
};

export const deleteFunnelAsset = async (publicUrl: string): Promise<void> => {
  const marker = `/${ASSET_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return;

  const path = publicUrl.slice(index + marker.length);
  await supabase.storage.from(ASSET_BUCKET).remove([path]);
};

// ---------------------------------------------------------------------------
// Webhook do funil (entrada de ferramentas externas)
// ---------------------------------------------------------------------------

export const getFunnelWebhookUrl = (token: string | null): string =>
  token ? `${SUPABASE_URL}/functions/v1/funnel-webhook?token=${token}` : '';

export interface FunnelVariable {
  variable: string;
  sample_value: string | null;
  value_type: string;
  occurrences: number;
}

/** Variaveis descobertas nos payloads que chegaram ao webhook do funil. */
export const getFunnelVariables = async (
  funnelId: string,
): Promise<FunnelVariable[]> => {
  const { data, error } = await supabase.rpc('get_funnel_variables', {
    p_funnel_id: funnelId,
  });

  if (error) {
    console.error('Erro ao buscar variáveis do funil:', error);
    return [];
  }
  return (data ?? []) as unknown as FunnelVariable[];
};

/** Registra um payload de exemplo colado a mao, para montar as mensagens antes. */
export const recordFunnelSamplePayload = async (
  funnelId: string,
  payload: Record<string, unknown>,
): Promise<void> => {
  const { error } = await supabase.rpc('record_funnel_payload', {
    p_funnel_id: funnelId,
    p_payload: payload as never,
    p_source: 'exemplo colado no painel',
  });
  if (error) throw new Error(error.message);
};

/**
 * O número já passou por este funil?
 *
 * Devolve só um booleano para um número exato — não lista nem busca por
 * prefixo. Serve para avisar a pessoa antes de ela preencher o resto.
 */
export interface ContatoJaInscrito {
  checked: boolean;
  registered?: boolean;
  already_received?: boolean;
}

export const checkFunnelContact = async (
  slug: string,
  phone: string,
): Promise<ContatoJaInscrito> => {
  const { data, error } = await supabase.rpc('funnel_contact_exists', {
    p_slug: slug,
    p_phone: phone,
  });

  // Falha de rede não pode travar o formulário: segue como não verificado
  if (error) return { checked: false };
  return (data ?? { checked: false }) as unknown as ContatoJaInscrito;
};

/** Quantos contatos distintos cada bloco já entregou. É o livro-razão que impede o reenvio. */
export interface FunnelDeliveryStat {
  node_id: string;
  entregues: number;
  ultimo: string;
}

export const getFunnelDeliveryStats = async (
  funnelId: string,
): Promise<FunnelDeliveryStat[]> => {
  const { data, error } = await supabase.rpc('get_funnel_delivery_stats', {
    p_funnel_id: funnelId,
  });
  if (error) {
    console.error('Erro ao buscar entregas do funil:', error);
    return [];
  }
  return (data ?? []) as unknown as FunnelDeliveryStat[];
};
