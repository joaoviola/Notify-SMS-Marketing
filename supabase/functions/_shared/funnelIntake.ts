// Entrada de contatos num funil, partilhada pelo formulário nativo
// (funnel-submit) e pelo webhook de ferramentas externas (funnel-webhook).
//
// As duas portas acabam no mesmo lugar: contato no grupo do funil e execução
// da automação iniciada.

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { toE164 } from './twilio.ts';

/** Chaves que costumam carregar cada dado, em ordem de preferência. */
const PHONE_KEYS = [
  'telefone', 'phone', 'celular', 'whatsapp', 'mobile', 'telemovel',
  'phone_number', 'telefone_celular', 'numero', 'tel',
];
const NAME_KEYS = [
  'nome', 'name', 'full_name', 'fullname', 'nome_completo',
  'first_name', 'firstname', 'cliente', 'customer_name',
];
const EMAIL_KEYS = ['email', 'e_mail', 'mail', 'email_address'];

/** Achata o JSON em caminhos com ponto: cliente.nome, itens.0.sku. */
export function flatten(
  data: unknown,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  if (data === null || data === undefined) return out;

  if (Array.isArray(data)) {
    // Só o primeiro item: serve de amostra sem explodir listas longas
    if (data.length > 0) flatten(data[0], `${prefix}.0`, out);
    return out;
  }

  if (typeof data === 'object') {
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (value !== null && typeof value === 'object') {
        flatten(value, path, out);
      } else {
        out[path] = value;
      }
    }
    return out;
  }

  if (prefix) out[prefix] = data;
  return out;
}

/**
 * Procura um valor por nome de chave, em qualquer profundidade.
 * "cliente.telefone" casa com a chave "telefone".
 */
function pick(flat: Record<string, unknown>, candidates: string[]): string | null {
  const entries = Object.entries(flat);

  for (const candidate of candidates) {
    // Primeiro a correspondência exata na raiz
    const exact = entries.find(([k]) => k.toLowerCase() === candidate);
    if (exact && String(exact[1]).trim()) return String(exact[1]).trim();
  }

  for (const candidate of candidates) {
    // Depois o último segmento do caminho
    const nested = entries.find(([k]) => {
      const last = k.split('.').pop()?.toLowerCase();
      return last === candidate;
    });
    if (nested && String(nested[1]).trim()) return String(nested[1]).trim();
  }

  return null;
}

export interface ExtractedContact {
  name: string;
  phone: string | null;
  email: string | null;
  /** Payload achatado, usado como contexto das variáveis da automação. */
  context: Record<string, unknown>;
}

/**
 * Descobre nome, telefone e e-mail num payload de formato desconhecido.
 * É o que permite ligar uma ferramenta externa sem configurar mapeamento.
 */
export function extractContact(
  payload: Record<string, unknown>,
  defaultCountryCode: string,
): ExtractedContact {
  const flat = flatten(payload);

  const rawPhone = pick(flat, PHONE_KEYS);
  const phone = rawPhone ? toE164(rawPhone, defaultCountryCode) : null;
  const name = pick(flat, NAME_KEYS) ?? 'Contato';
  const email = pick(flat, EMAIL_KEYS);

  // Contexto: payload achatado + atalhos, para {nome} e {cliente.nome} funcionarem
  const context: Record<string, unknown> = {
    ...payload,
    ...flat,
    nome: name,
    name,
    telefone: phone ?? rawPhone ?? '',
    phone: phone ?? rawPhone ?? '',
    email: email ?? '',
  };

  return { name, phone, email, context };
}

export interface IntakeResult {
  ok: boolean;
  error?: string;
  contactId?: string | null;
  submissionId?: string | null;
  automationStarted?: boolean;
  /** Já tinha recebido todas as mensagens deste funil. */
  alreadyServed?: boolean;
}

export interface IntakeParams {
  funnel: Record<string, any>;
  data: Record<string, unknown>;
  context: Record<string, unknown>;
  name: string;
  phone: string;
  email: string | null;
  source: 'form' | 'webhook';
  sessionId?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
}

/**
 * Grava o contato, põe no grupo do funil, registra a submissão e inicia a
 * automação. Idempotente por telefone: reenviar não duplica a execução.
 */
export async function intakeContact(
  admin: SupabaseClient,
  params: IntakeParams,
): Promise<IntakeResult> {
  const { funnel, data, context, name, phone, email, source } = params;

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
        webhook_data: data,
        webhook_event_type: `funnel:${funnel.slug}`,
        updated_at: new Date().toISOString(),
      })
      .eq('id', contactId);
  } else {
    const { data: created, error } = await admin
      .from('contacts')
      .insert({
        user_id: funnel.user_id,
        name,
        phone,
        email,
        webhook_data: data,
        webhook_event_type: `funnel:${funnel.slug}`,
      })
      .select('id')
      .single();

    if (error) {
      console.error('Erro ao criar contato:', error);
      return { ok: false, error: 'Não foi possível registrar a inscrição.' };
    }
    contactId = created.id;
  }

  // O grupo é garantido aqui, não assumido. Um funil criado sem grupo
  // deixava o contato do webhook solto, sem lista para disparar depois —
  // e a pessoa tinha de montar o grupo à mão.
  let grupoId = funnel.contact_group_id as string | null;
  if (!grupoId) {
    const { data } = await admin.rpc('ensure_funnel_group', { p_funnel_id: funnel.id });
    grupoId = (data as string | null) ?? null;
  }

  if (grupoId && contactId) {
    await admin.from('contact_group_members').upsert(
      { contact_id: contactId, group_id: grupoId },
      { onConflict: 'contact_id,group_id', ignoreDuplicates: true },
    );
  }

  const { data: submission } = await admin
    .from('funnel_submissions')
    .insert({
      funnel_id: funnel.id,
      user_id: funnel.user_id,
      contact_id: contactId,
      data,
      source,
      session_id: params.sessionId ?? null,
      ip_hash: params.ipHash ?? null,
      user_agent: params.userAgent ?? null,
    })
    .select('id')
    .single();

  // Inicia a automação a partir do bloco de entrada
  const canvas = (funnel.canvas ?? {}) as { nodes?: Array<{ id: string; type: string }> };
  const startNode = canvas.nodes?.find((n) => n.type === 'startNode');

  let automationStarted = false;

  // Já recebeu tudo o que este funil tem a dizer? Então não entra de novo.
  // Sem esta porta, a reentrada criava execução nova só para o motor
  // percorrer o canvas a saltar bloco a bloco no livro-razão: gasto de
  // ciclo, dados sujos e nenhum aviso a ninguém.
  const { data: jaServido } = await admin.rpc('funnel_already_served', {
    p_funnel_id: funnel.id,
    p_phone: phone,
  });

  if (jaServido) {
    return {
      ok: true,
      contactId,
      submissionId: submission?.id ?? null,
      automationStarted: false,
      alreadyServed: true,
    };
  }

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
      context,
    });

    // 23505 = já existe execução ativa para este número
    if (runError && runError.code !== '23505') {
      console.error('Erro ao iniciar execução:', runError);
    } else if (!runError) {
      automationStarted = true;
    }
  }

  return {
    ok: true,
    contactId,
    submissionId: submission?.id ?? null,
    automationStarted,
  };
}

/** Hash do IP: permite limitar abuso sem guardar o endereço em claro. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Primeiro IP real da cadeia de proxies. */
export function clientIp(req: Request): string {
  // x-forwarded-for e uma lista que cresce da esquerda para a direita, e a
  // ponta esquerda e escrita pelo proprio cliente: quem manda
  // "X-Forwarded-For: 1.2.3.4" ganhava um balde de limite novo a cada
  // pedido e passava por cima do anti-abuso.
  //
  // Os cabecalhos abaixo sao postos pela borda da infraestrutura e o
  // cliente nao consegue falsifica-los; o x-forwarded-for so entra como
  // ultimo recurso, e pela DIREITA, que e o salto mais proximo de nos.
  const confiaveis = ['cf-connecting-ip', 'true-client-ip', 'fly-client-ip', 'x-real-ip'];
  for (const nome of confiaveis) {
    const valor = req.headers.get(nome)?.trim();
    if (valor) return valor;
  }

  const encadeado = req.headers.get('x-forwarded-for');
  if (encadeado) {
    const saltos = encadeado.split(',').map((p) => p.trim()).filter(Boolean);
    if (saltos.length > 0) return saltos[saltos.length - 1];
  }

  return 'desconhecido';
}
