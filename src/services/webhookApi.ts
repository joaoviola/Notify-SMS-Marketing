
import { supabase, SUPABASE_URL } from "@/integrations/supabase/client";

export interface WebhookTemplate {
  id: string;
  user_id: string;
  name: string;
  type: 'purchase' | 'abandoned_cart' | 'purchase_started' | 'express_payment' | 'reference_payment' | 'pending_purchase' | 'new_registration';
  webhook_url: string;
  message_template: string;
  sender_name: string;
  is_active: boolean;
  success_count: number;
  error_count: number;
  last_triggered?: string;
  created_at: string;
  updated_at: string;
}

export interface WebhookGroup {
  id: string;
  webhook_template_id: string;
  contact_group_id: string;
  created_at: string;
}

interface ProcessWebhookResponse {
  success: boolean;
  error?: string;
  contact_id?: string;
  group_id?: string;
  group_name?: string;
}

// Get all webhook templates for the current user
export const getWebhookTemplates = async (): Promise<WebhookTemplate[]> => {
  const { data, error } = await supabase
    .from('webhook_templates')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching webhook templates:', error);
    return [];
  }
  return (data || []) as WebhookTemplate[];
};

// Create a new webhook template
export const createWebhookTemplate = async (template: Omit<WebhookTemplate, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'success_count' | 'error_count'>): Promise<WebhookTemplate | null> => {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    console.error('User not authenticated');
    return null;
  }

  const { data, error } = await supabase
    .from('webhook_templates')
    .insert({
      ...template,
      user_id: user.id,
    })
    .select()
    .single();

  if (error) {
    console.error('Error creating webhook template:', error);
    return null;
  }
  return data as WebhookTemplate;
};

// Update a webhook template
export const updateWebhookTemplate = async (id: string, updates: Partial<WebhookTemplate>): Promise<WebhookTemplate | null> => {
  const { data, error } = await supabase
    .from('webhook_templates')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('Error updating webhook template:', error);
    return null;
  }
  return data as WebhookTemplate;
};

// Delete a webhook template
export const deleteWebhookTemplate = async (id: string): Promise<boolean> => {
  const { error } = await supabase
    .from('webhook_templates')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Error deleting webhook template:', error);
    return false;
  }
  return true;
};

// Get webhook groups for a template
export const getWebhookGroups = async (templateId: string): Promise<WebhookGroup[]> => {
  const { data, error } = await supabase
    .from('webhook_groups')
    .select('*')
    .eq('webhook_template_id', templateId);

  if (error) {
    console.error('Error fetching webhook groups:', error);
    return [];
  }
  return data || [];
};

// Dispara o webhook de verdade, pela mesma Edge Function que os sistemas
// externos chamam. Assim o teste exercita o caminho real: cria o contacto,
// valida palavras bloqueadas, confere o remetente e envia pela Twilio.
export interface WebhookTestResult {
  success: boolean;
  error?: string | null;
  code?: string;
  contact_saved?: boolean;
  contact_id?: string | null;
  group_name?: string | null;
  sent?: number;
  failed?: number;
  sms_status?: string | null;
  warnings?: string[];
}

export const triggerWebhook = async (
  templateId: string,
  eventData: Record<string, unknown>,
  contactData: { name: string; phone: string; email?: string },
): Promise<WebhookTestResult> => {
  const { data, error } = await supabase.functions.invoke<WebhookTestResult>(
    'webhook-handler',
    {
      body: {
        template_id: templateId,
        event_data: eventData,
        contact: contactData,
      },
    },
  );

  if (error) {
    // O corpo do erro traz o motivo real (bloqueio, remetente, Twilio).
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = await context.json();
        return {
          success: false,
          error: body.error ?? error.message,
          code: body.code,
          contact_saved: body.contact_saved,
        };
      } catch {
        // cai no retorno generico abaixo
      }
    }
    return { success: false, error: error.message };
  }

  return data ?? { success: false, error: 'Resposta vazia do servidor' };
};

// Apenas registra/atualiza o contacto e o grupo, sem enviar SMS.
export const processWebhookEvent = async (
  templateId: string,
  eventData: any,
  contactData: { name: string; phone: string; email?: string },
): Promise<ProcessWebhookResponse> => {
  const { data, error } = await supabase.rpc('process_webhook_event', {
    p_template_id: templateId,
    p_event_data: eventData,
    p_contact_name: contactData.name,
    p_contact_phone: contactData.phone,
    p_contact_email: contactData.email || null,
  });

  if (error) {
    console.error('Error processing webhook event:', error);
    return { success: false, error: error.message };
  }

  const result = (data || {}) as unknown as ProcessWebhookResponse;
  if (!result.success) {
    return {
      success: false,
      error: result.error || 'Falha ao processar evento do webhook',
    };
  }
  return result;
};

// Increment success count for a webhook template
export const incrementWebhookSuccess = async (templateId: string): Promise<boolean> => {
  const { data, error } = await supabase.rpc('increment_webhook_success', {
    template_id: templateId
  });

  if (error) {
    console.error('Error incrementing webhook success:', error);
    return false;
  }
  return data;
};

// Increment error count for a webhook template
export const incrementWebhookError = async (templateId: string): Promise<boolean> => {
  const { data, error } = await supabase.rpc('increment_webhook_error', {
    template_id: templateId
  });

  if (error) {
    console.error('Error incrementing webhook error:', error);
    return false;
  }
  return data;
};

// Generate real webhook URL for external systems - APENAS A URL
export const generateWebhookUrl = (templateId: string): string => {
  return `${SUPABASE_URL}/functions/v1/webhook-handler?template_id=${templateId}`;
};

// Get webhook type display names
export const getWebhookTypeNames = (): Record<string, string> => {
  return {
    'purchase': 'Compra Realizada',
    'abandoned_cart': 'Carrinho Abandonado',
    'purchase_started': 'Compra Iniciada',
    'express_payment': 'Pagamento Via Express',
    'reference_payment': 'Pagamento Por Referência',
    'pending_purchase': 'Compras Pendentes',
    'new_registration': 'Novos Cadastros'
  };
};

// ---------------------------------------------------------------------------
// Variaveis descobertas a partir dos payloads reais da plataforma terceira
// ---------------------------------------------------------------------------

export interface WebhookVariable {
  variable: string;
  sample_value: string | null;
  value_type: string;
  occurrences: number;
}

export const getWebhookVariables = async (
  templateId: string,
): Promise<WebhookVariable[]> => {
  const { data, error } = await supabase.rpc('get_webhook_variables', {
    p_template_id: templateId,
  });

  if (error) {
    console.error('Erro ao buscar variaveis do webhook:', error);
    return [];
  }
  return (data ?? []) as unknown as WebhookVariable[];
};

export interface WebhookPayloadSample {
  id: string;
  payload: Record<string, unknown>;
  source: string | null;
  received_at: string;
}

export const getLastWebhookPayload = async (
  templateId: string,
): Promise<WebhookPayloadSample | null> => {
  const { data, error } = await supabase.rpc('get_last_webhook_payload', {
    p_template_id: templateId,
  });

  if (error) {
    console.error('Erro ao buscar ultimo payload:', error);
    return null;
  }
  return (data ?? null) as unknown as WebhookPayloadSample | null;
};

/**
 * Registra um payload de exemplo colado a mao, para quem quer montar o template
 * antes de ligar a plataforma terceira.
 */
export const recordSamplePayload = async (
  templateId: string,
  payload: Record<string, unknown>,
): Promise<void> => {
  const { error } = await supabase.rpc('record_webhook_payload', {
    p_template_id: templateId,
    p_payload: payload as never,
    p_source: 'exemplo colado no painel',
  });
  if (error) throw new Error(error.message);
};

/** Aplica as variaveis a um texto, do mesmo jeito que o servidor faz no envio. */
export const renderWithVariables = (
  template: string,
  payload: Record<string, unknown>,
): string => {
  const readPath = (source: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((acc, part) => {
      if (acc === null || acc === undefined) return undefined;
      if (Array.isArray(acc)) {
        const index = Number(part);
        return Number.isInteger(index) ? acc[index] : undefined;
      }
      if (typeof acc === 'object') return (acc as Record<string, unknown>)[part];
      return undefined;
    }, source);

  return template.replace(/\{([\w.]+)\}/g, (_m, key: string) => {
    const value = readPath(payload, key) ?? readPath(payload, key.toLowerCase());
    if (value === undefined || value === null) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  });
};
