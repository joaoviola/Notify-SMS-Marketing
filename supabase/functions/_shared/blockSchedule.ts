// Regra de disparo de um bloco de mensagem.
//
// A regra geral do funil (início, fim, "enviar das 9h às 18h") é larga demais:
// dentro dela a mensagem ainda cai a qualquer hora. Cada bloco passa a ter a
// sua própria regra, e ela manda sobre a janela do funil.
//
// A data é expressa como dia do mês, não como data de calendário, porque o dia
// em que a pessoa chega naquele bloco depende do caminho dela no fluxo — e
// porque o que importa no negócio se repete todo mês (dia de salário, início
// do mês, fecho).
//
// Tudo é calculado na hora local do país, a partir do deslocamento guardado em
// system_settings. Angola é UTC+1.

export type ScheduleMode = 'imediato' | 'horario' | 'dias_do_mes';

export interface BlockSchedule {
  mode: ScheduleMode;
  /** "HH:MM" na hora local. Usado por 'horario' e 'dias_do_mes'. */
  at?: string;
  /** Dias do mês permitidos, 1 a 31. Usado por 'dias_do_mes'. */
  daysOfMonth?: number[];
  /** Inclui o último dia do mês, seja 28, 29, 30 ou 31. */
  lastDayOfMonth?: boolean;
  /** Dias da semana permitidos, 0 = domingo. Vazio ou ausente: todos. */
  weekdays?: number[];
  /**
   * Prazo, em dias, para esta mensagem conseguir sair.
   *
   * "Dia 31, só aos domingos" pode levar meses. Sem prazo a pessoa fica
   * parada no bloco, ocupando a vaga e sem receber nada. Passando daqui,
   * o bloco é saltado e o fluxo segue para o próximo.
   *
   * Ausente ou 0 = sem prazo, espera o que for preciso.
   */
  maxWaitDays?: number;
  /**
   * Data e hora em que este bloco passa a poder enviar (ISO).
   *
   * É o "início da campanha", mas por bloco: a mensagem de lançamento
   * pode começar numa data e a de reforço noutra, sem precisar de dois
   * funis. Ausente = vale desde já.
   */
  startsAt?: string;
}

/**
 * Folga depois do horário marcado. O motor roda a cada poucos minutos; sem
 * esta folga, um atraso de um minuto empurraria a mensagem para o dia
 * seguinte inteiro.
 */
const FOLGA_MINUTOS = 30;

const MINUTO = 60_000;

/** Converte "HH:MM" em minutos desde a meia-noite. Devolve null se inválido. */
export function horaParaMinutos(valor: string | undefined | null): number | null {
  if (!valor) return null;
  const [h, m] = valor.split(':').map(Number);
  if (Number.isNaN(h) || h < 0 || h > 23) return null;
  return h * 60 + (Number.isNaN(m) ? 0 : Math.min(59, Math.max(0, m)));
}

/** Último dia do mês a que a data pertence, na hora local. */
function ultimoDiaDoMes(localMs: number): number {
  const d = new Date(localMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

/** A regra está completa o bastante para ser aplicada? */
export function regraValida(s: BlockSchedule | null | undefined): boolean {
  if (!s || s.mode === 'imediato') return false;
  if (horaParaMinutos(s.at) === null) return false;
  if (s.mode === 'dias_do_mes') {
    const dias = s.daysOfMonth ?? [];
    return dias.length > 0 || Boolean(s.lastDayOfMonth);
  }
  return true;
}

/** O dia local cai nos dias do mês escolhidos? */
function diaDoMesPermitido(s: BlockSchedule, localMs: number): boolean {
  if (s.mode !== 'dias_do_mes') return true;
  const dia = new Date(localMs).getUTCDate();
  if ((s.daysOfMonth ?? []).includes(dia)) return true;
  return Boolean(s.lastDayOfMonth) && dia === ultimoDiaDoMes(localMs);
}

/** O dia local cai num dia da semana permitido? */
function diaDaSemanaPermitido(s: BlockSchedule, localMs: number): boolean {
  const dias = s.weekdays ?? [];
  if (dias.length === 0) return true;
  return dias.includes(new Date(localMs).getUTCDay());
}

/**
 * Quando este bloco pode disparar.
 *
 * Devolve `null` quando já pode sair agora, ou a data (em UTC) da próxima
 * ocasião permitida. `mode: 'imediato'` devolve sempre null — aí vale a
 * janela geral do funil.
 *
 * @param offsetMinutos deslocamento do fuso local em relação ao UTC (Angola: 60)
 */
export function proximoDisparoDoBloco(
  schedule: BlockSchedule | null | undefined,
  agora: Date,
  offsetMinutos: number,
): Date | null {
  if (!regraValida(schedule)) return null;
  const s = schedule as BlockSchedule;

  const alvoMinutos = horaParaMinutos(s.at) as number;
  const deslocamento = offsetMinutos * MINUTO;

  // Trabalha num "relógio local" deslocando o instante; no fim desfaz.
  const localAgora = agora.getTime() + deslocamento;
  const d = new Date(localAgora);
  const minutosAgora = d.getUTCHours() * 60 + d.getUTCMinutes();

  // Meia-noite local do dia de hoje
  let diaBase = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

  // Procura até 400 dias: cobre qualquer combinação de dia do mês e da semana
  for (let i = 0; i < 400; i++) {
    const ehHoje = i === 0;
    const permitido = diaDoMesPermitido(s, diaBase) && diaDaSemanaPermitido(s, diaBase);

    if (permitido) {
      if (!ehHoje) {
        return new Date(diaBase + alvoMinutos * MINUTO - deslocamento);
      }
      // Hoje: já passou da hora?
      if (minutosAgora < alvoMinutos) {
        return new Date(diaBase + alvoMinutos * MINUTO - deslocamento);
      }
      if (minutosAgora <= alvoMinutos + FOLGA_MINUTOS) {
        return null; // dentro da folga: pode sair agora
      }
      // Passou da folga: cai para o próximo dia permitido
    }

    diaBase += 24 * 60 * MINUTO;
  }

  // Regra impossível de satisfazer (ex.: dia 31 só aos domingos de fevereiro).
  // Devolver null deixa o bloco sair em vez de prender a pessoa no funil.
  return null;
}

/**
 * A espera até o próximo disparo passou do prazo do bloco?
 *
 * Devolve false quando não há prazo definido ou quando o disparo cabe
 * dentro dele.
 */
export function passouDoPrazo(
  schedule: BlockSchedule | null | undefined,
  proximo: Date | null,
  agora: Date,
): boolean {
  const prazo = schedule?.maxWaitDays ?? 0;
  if (!proximo || prazo <= 0) return false;
  const diasDeEspera = (proximo.getTime() - agora.getTime()) / (24 * 60 * 60 * 1000);
  return diasDeEspera > prazo;
}

/** Frase curta que descreve a regra, para mostrar no bloco do canvas. */
export function descreverRegra(s: BlockSchedule | null | undefined): string {
  if (!regraValida(s)) return 'assim que chegar';
  const r = s as BlockSchedule;

  const nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const semana = (r.weekdays ?? []).length > 0 && (r.weekdays ?? []).length < 7
    ? ` (${(r.weekdays ?? []).map((d) => nomes[d]).join(', ')})`
    : '';

  if (r.mode === 'horario') return `todo dia às ${r.at}${semana}`;

  const dias = [...(r.daysOfMonth ?? [])].sort((a, b) => a - b).map(String);
  if (r.lastDayOfMonth) dias.push('último');
  return `dia ${dias.join(', ')} de cada mês às ${r.at}${semana}`;
}
