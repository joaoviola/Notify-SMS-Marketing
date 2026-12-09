// Cliente minimo da Twilio Programmable Messaging usando a REST API crua.
// Evita dependencias externas na Edge Function.

const TWILIO_API_BASE = 'https://api.twilio.com/2010-04-01';

export interface TwilioCredentials {
  account_sid: string;
  auth_token: string;
  messaging_service_sid?: string | null;
  default_from?: string | null;
}

export interface SendMessageParams {
  to: string;
  body: string;
  /** Remetente alfanumerico ou numero E.164. Ignorado se messagingServiceSid for usado. */
  from?: string | null;
  messagingServiceSid?: string | null;
  statusCallback?: string | null;
}

export interface TwilioMessageResult {
  ok: boolean;
  sid?: string;
  status?: string;
  numSegments: number;
  price?: number | null;
  errorCode?: number | string | null;
  errorMessage?: string | null;
}

/**
 * Normaliza um numero para E.164.
 * defaultCountryCode e usado quando o numero vem sem indicativo (ex.: "911234567").
 */
export function toE164(raw: string, defaultCountryCode = '55'): string | null {
  if (!raw) return null;

  const trimmed = String(raw).trim();
  const hadPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');

  if (!digits) return null;

  // 00XX... usado internacionalmente equivale a +XX...
  if (!hadPlus && digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (!hadPlus) {
    // Numero local: prefixa o indicativo do pais
    if (!digits.startsWith(defaultCountryCode)) {
      digits = defaultCountryCode + digits.replace(/^0+/, '');
    }
  }

  if (digits.length < 8 || digits.length > 15) return null;

  return `+${digits}`;
}

/** Numero de segmentos SMS (GSM-7: 160 chars; UCS-2: 70 chars). */
export function countSegments(text: string): number {
  if (!text) return 1;

  // Caracteres fora do GSM-7 forcam UCS-2
  const gsm7 =
    /^[A-Za-z0-9@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà\n\r^{}\\[~\]|€]*$/;
  const isGsm7 = gsm7.test(text);
  const single = isGsm7 ? 160 : 70;
  const multi = isGsm7 ? 153 : 67;

  if (text.length <= single) return 1;
  return Math.ceil(text.length / multi);
}

/** Le um caminho com pontos dentro de um objeto: "cliente.nome", "itens.0.sku". */
function readPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, part) => {
    if (acc === null || acc === undefined) return undefined;
    if (Array.isArray(acc)) {
      const index = Number(part);
      return Number.isInteger(index) ? acc[index] : undefined;
    }
    if (typeof acc === 'object') {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, source);
}

/**
 * Substitui {variaveis} no template.
 * Aceita caminhos aninhados vindos do payload da plataforma terceira
 * ({cliente.nome}) alem dos atalhos planos ({nome}, {produto}, {valor}).
 * Uma variavel sem valor e substituida por vazio, para nao enviar "{x}" ao cliente.
 */
export function renderTemplate(
  template: string,
  vars: Record<string, unknown>,
): string {
  return template.replace(/\{([\w.]+)\}/g, (_match, key: string) => {
    let value = readPath(vars, key);

    if (value === undefined || value === null) {
      value = readPath(vars, key.toLowerCase());
    }

    if (value === undefined || value === null) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  });
}

export async function sendTwilioMessage(
  credentials: TwilioCredentials,
  params: SendMessageParams,
): Promise<TwilioMessageResult> {
  const numSegments = countSegments(params.body);
  const form = new URLSearchParams();
  form.set('To', params.to);
  form.set('Body', params.body);

  const messagingServiceSid =
    params.messagingServiceSid ?? credentials.messaging_service_sid ?? null;

  // O Messaging Service escolhe o remetente no pool; caso contrario usamos o From explicito.
  if (params.from) {
    form.set('From', params.from);
  } else if (messagingServiceSid) {
    form.set('MessagingServiceSid', messagingServiceSid);
  } else if (credentials.default_from) {
    form.set('From', credentials.default_from);
  } else {
    return {
      ok: false,
      numSegments,
      errorMessage:
        'Nenhum remetente disponivel: configure um numero Twilio, um Messaging Service ou um remetente aprovado.',
    };
  }

  if (params.statusCallback) {
    form.set('StatusCallback', params.statusCallback);
  }

  const auth = btoa(`${credentials.account_sid}:${credentials.auth_token}`);

  let response: Response;
  try {
    response = await fetch(
      `${TWILIO_API_BASE}/Accounts/${credentials.account_sid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );
  } catch (networkError) {
    return {
      ok: false,
      numSegments,
      errorMessage: `Falha de rede ao contactar a Twilio: ${
        (networkError as Error).message
      }`,
    };
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  if (!response.ok) {
    return {
      ok: false,
      numSegments,
      errorCode: (payload.code as number) ?? response.status,
      errorMessage:
        (payload.message as string) ??
        `Twilio respondeu ${response.status} ${response.statusText}`,
    };
  }

  return {
    ok: true,
    sid: payload.sid as string,
    status: (payload.status as string) ?? 'queued',
    numSegments: Number(payload.num_segments ?? numSegments) || numSegments,
    price: payload.price ? Number(payload.price) : null,
    errorCode: (payload.error_code as number) ?? null,
    errorMessage: (payload.error_message as string) ?? null,
  };
}
