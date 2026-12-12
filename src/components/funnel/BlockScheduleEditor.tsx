// Regra de disparo de um bloco de mensagem.
//
// A regra geral do funil ("enviar das 9h às 18h") diz apenas quando é aceitável
// enviar. Esta diz quando a mensagem deve sair. A data é um dia do mês, não uma
// data de calendário: o dia em que a pessoa chega ao bloco depende do caminho
// dela no fluxo, e o que importa no negócio se repete todo mês.

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Clock, Zap, CalendarDays, CalendarClock, Repeat } from "lucide-react";
import { Switch } from "@/components/ui/switch";

type ScheduleMode = 'imediato' | 'horario' | 'dias_do_mes';

export interface BlockSchedule {
  mode: ScheduleMode;
  at?: string;
  daysOfMonth?: number[];
  lastDayOfMonth?: boolean;
  weekdays?: number[];
  /** Prazo em dias para a mensagem conseguir sair. 0 ou ausente = sem prazo. */
  maxWaitDays?: number;
  /** Quando este bloco passa a poder enviar (ISO). Ausente = desde já. */
  startsAt?: string;
  /** false = pode repetir para o mesmo contato. Ausente/true = uma vez só. */
  noRepeat?: boolean;
}

const MODOS: Array<{
  value: ScheduleMode; label: string; hint: string; icon: typeof Zap;
}> = [
  { value: 'imediato', label: 'Assim que chegar', hint: 'Sai logo que a espera anterior terminar', icon: Zap },
  { value: 'horario', label: 'Num horário', hint: 'Segura até a hora certa do dia', icon: Clock },
  { value: 'dias_do_mes', label: 'Em dias do mês', hint: 'Só nos dias que você escolher, todo mês', icon: CalendarDays },
];

const SEMANA = [
  { d: 1, l: 'S' }, { d: 2, l: 'T' }, { d: 3, l: 'Q' }, { d: 4, l: 'Q' },
  { d: 5, l: 'S' }, { d: 6, l: 'S' }, { d: 0, l: 'D' },
];

const NOMES_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Atalhos que cobrem o que mais se usa numa campanha. */
const ATALHOS: Array<{ label: string; hint: string; schedule: BlockSchedule }> = [
  {
    label: 'Manhã',
    hint: 'todo dia às 09:00',
    schedule: { mode: 'horario', at: '09:00' },
  },
  {
    label: 'Hora de almoço',
    hint: 'todo dia às 12:30',
    schedule: { mode: 'horario', at: '12:30' },
  },
  {
    label: 'Dia de ordenado',
    hint: 'dia 1 e 15 às 09:00',
    schedule: { mode: 'dias_do_mes', at: '09:00', daysOfMonth: [1, 15] },
  },
  {
    label: 'Fecho do mês',
    hint: 'último dia às 10:00',
    schedule: { mode: 'dias_do_mes', at: '10:00', daysOfMonth: [], lastDayOfMonth: true },
  },
  {
    label: 'Só em dias úteis',
    hint: 'seg a sex às 10:00',
    schedule: { mode: 'horario', at: '10:00', weekdays: [1, 2, 3, 4, 5] },
  },
];

/** A regra está completa o bastante para valer? Espelha o motor. */
const regraValida = (s?: BlockSchedule | null): boolean => {
  if (!s || s.mode === 'imediato') return false;
  if (!s.at || !/^\d{1,2}:\d{2}$/.test(s.at)) return false;
  if (s.mode === 'dias_do_mes') {
    return (s.daysOfMonth ?? []).length > 0 || Boolean(s.lastDayOfMonth);
  }
  return true;
};

/** Frase curta para o bloco no canvas. */
export const descreverRegra = (s?: BlockSchedule | null): string => {
  if (!regraValida(s)) return 'assim que chegar';
  const r = s as BlockSchedule;
  const dias = r.weekdays ?? [];
  const semana = dias.length > 0 && dias.length < 7
    ? ` (${dias.map((d) => NOMES_SEMANA[d]).join(', ')})`
    : '';
  if (r.mode === 'horario') return `todo dia às ${r.at}${semana}`;
  const lista = [...(r.daysOfMonth ?? [])].sort((a, b) => a - b).map(String);
  if (r.lastDayOfMonth) lista.push('último');
  return `dia ${lista.join(', ')} às ${r.at}${semana}`;
};

interface BlockScheduleEditorProps {
  value?: BlockSchedule;
  onChange: (schedule: BlockSchedule) => void;
}

export function BlockScheduleEditor({ value, onChange }: BlockScheduleEditorProps) {
  const schedule: BlockSchedule = value ?? { mode: 'imediato' };
  const { mode } = schedule;

  const alterar = (patch: Partial<BlockSchedule>) =>
    onChange({ ...schedule, ...patch });

  const trocarModo = (novo: ScheduleMode) => {
    if (novo === 'imediato') return onChange({ mode: 'imediato' });
    if (novo === 'horario') return onChange({ mode: 'horario', at: schedule.at ?? '09:00', weekdays: schedule.weekdays });
    onChange({
      mode: 'dias_do_mes',
      at: schedule.at ?? '09:00',
      daysOfMonth: schedule.daysOfMonth ?? [1],
      lastDayOfMonth: schedule.lastDayOfMonth,
      weekdays: schedule.weekdays,
    });
  };

  const alternarDiaDoMes = (dia: number) => {
    const atuais = schedule.daysOfMonth ?? [];
    alterar({
      daysOfMonth: atuais.includes(dia)
        ? atuais.filter((d) => d !== dia)
        : [...atuais, dia].sort((a, b) => a - b),
    });
  };

  const alternarDiaDaSemana = (dia: number) => {
    const atuais = schedule.weekdays ?? [];
    const novos = atuais.includes(dia)
      ? atuais.filter((d) => d !== dia)
      : [...atuais, dia].sort((a, b) => a - b);
    // Todos marcados equivale a sem restrição
    alterar({ weekdays: novos.length === 7 ? [] : novos });
  };

  return (
    <div className="space-y-3 rounded-lg border bg-gray-50 p-2.5">
      <div>
        <Label className="text-xs font-semibold">Quando esta mensagem sai</Label>
        <p className="text-[11px] leading-snug text-gray-500">
          Uma oferta certa na hora errada é uma oferta perdida.
        </p>
      </div>

      {/* ------------------------- Modo ------------------------- */}
      <div className="space-y-1">
        {MODOS.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => trocarModo(m.value)}
            className={`flex w-full items-start gap-2 rounded-md border p-2 text-left transition-colors ${
              mode === m.value
                ? 'border-blue-500 bg-white ring-1 ring-blue-200'
                : 'border-gray-200 bg-white hover:border-gray-300'
            }`}
          >
            <m.icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${mode === m.value ? 'marca-cor' : 'text-gray-400'}`} />
            <span className="min-w-0">
              <span className="block text-[11px] font-medium text-gray-800">{m.label}</span>
              <span className="block text-[10px] leading-snug text-gray-500">{m.hint}</span>
            </span>
          </button>
        ))}
      </div>

      {mode !== 'imediato' && (
        <>
          {/* ------------------------ Hora ------------------------ */}
          <div>
            <Label htmlFor="regra-hora" className="text-xs">Hora do disparo</Label>
            <Input
              id="regra-hora"
              type="time"
              className="h-8 text-xs"
              value={schedule.at ?? '09:00'}
              onChange={(e) => alterar({ at: e.target.value })}
            />
          </div>

          {/* --------------------- Dias do mês --------------------- */}
          {mode === 'dias_do_mes' && (
            <div>
              <Label className="text-xs">Dias do mês</Label>
              <div className="mt-1 grid grid-cols-8 gap-0.5">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((dia) => {
                  const ativo = (schedule.daysOfMonth ?? []).includes(dia);
                  return (
                    <button
                      key={dia}
                      type="button"
                      onClick={() => alternarDiaDoMes(dia)}
                      className={`rounded py-1 text-[10px] transition-colors ${
                        ativo ? 'marca-botao' : 'bg-white border text-gray-600 hover:border-gray-400'
                      }`}
                    >
                      {dia}
                    </button>
                  );
                })}
              </div>
              <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-gray-700">
                <input
                  type="checkbox"
                  checked={Boolean(schedule.lastDayOfMonth)}
                  onChange={(e) => alterar({ lastDayOfMonth: e.target.checked })}
                />
                Último dia do mês, seja 28, 29, 30 ou 31
              </label>
              {(schedule.daysOfMonth ?? []).some((d) => d > 28) && (
                <p className="mt-1 text-[10px] text-amber-700">
                  Dias acima de 28 não existem em todos os meses — nesses meses
                  o bloco espera o mês seguinte.
                </p>
              )}
            </div>
          )}

          {/* ------------------- Dias da semana ------------------- */}
          <div>
            <Label className="text-xs">Dias da semana</Label>
            <div className="mt-1 flex gap-0.5">
              {SEMANA.map(({ d, l }) => {
                const lista = schedule.weekdays ?? [];
                const ativo = lista.length === 0 || lista.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => alternarDiaDaSemana(d)}
                    title={NOMES_SEMANA[d]}
                    className={`flex-1 rounded py-1 text-[10px] transition-colors ${
                      ativo ? 'marca-botao' : 'bg-white border text-gray-400 hover:border-gray-400'
                    }`}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[10px] text-gray-500">
              Todos marcados = sem restrição de dia da semana.
            </p>
          </div>
          {/* ------------------------ Prazo ------------------------ */}
          <div>
            <Label htmlFor="regra-prazo" className="text-xs">
              Desistir depois de
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="regra-prazo"
                type="number"
                min={0}
                max={365}
                className="h-8 w-20 text-xs"
                value={schedule.maxWaitDays ?? 0}
                onChange={(e) => alterar({ maxWaitDays: Math.max(0, Number(e.target.value)) })}
              />
              <span className="text-[11px] text-gray-600">
                {(schedule.maxWaitDays ?? 0) > 0 ? 'dias de espera' : 'dias (0 = espera o que for preciso)'}
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-snug text-gray-500">
              Uma regra apertada pode só voltar a bater daqui a semanas. Com
              prazo, o bloco é saltado e o fluxo segue em vez de prender a
              pessoa aqui.
            </p>
          </div>
        </>
      )}

      {/* ------------------- Início do bloco ------------------- */}
      <div className="border-t pt-3">
        <Label htmlFor="regra-inicio" className="flex items-center gap-1.5 text-xs">
          <CalendarClock className="h-3.5 w-3.5 marca-cor" />
          Começa a valer em
        </Label>
        <Input
          id="regra-inicio"
          type="datetime-local"
          className="mt-1 h-8 text-xs"
          value={schedule.startsAt ? schedule.startsAt.slice(0, 16) : ''}
          onChange={(e) => alterar({
            startsAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
          })}
        />
        <p className="mt-1 text-[10px] leading-snug text-gray-500">
          Antes desta data o bloco não envia, mesmo que a regra acima permita.
          Vazio = vale desde já. O fim é a própria entrega: saiu, acabou.
        </p>
      </div>

      {/* ------------------ Repetição do bloco ------------------ */}
      <div className="flex items-start justify-between gap-3 border-t pt-3">
        <div className="min-w-0">
          <Label htmlFor="regra-repetir" className="flex items-center gap-1.5 text-xs">
            <Repeat className="h-3.5 w-3.5 marca-cor" />
            Uma vez por contato
          </Label>
          <p className="mt-0.5 text-[10px] leading-snug text-gray-500">
            Ligado, cada pessoa recebe esta mensagem uma única vez — ainda que
            volte a entrar no funil. É o que impede o crédito de evaporar.
          </p>
        </div>
        <Switch
          id="regra-repetir"
          checked={schedule.noRepeat !== false}
          onCheckedChange={(v) => alterar({ noRepeat: v })}
        />
      </div>

      {/* ----------------------- Atalhos ----------------------- */}
      <div>
        <Label className="text-xs text-gray-500">Atalhos</Label>
        <div className="mt-1 flex flex-wrap gap-1">
          {ATALHOS.map((a) => (
            <Button
              key={a.label}
              type="button"
              size="sm"
              variant="outline"
              className="h-6 bg-white px-1.5 text-[10px]"
              title={a.hint}
              onClick={() => onChange(a.schedule)}
            >
              {a.label}
            </Button>
          ))}
        </div>
      </div>

      <p className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] text-blue-900">
        {regraValida(schedule)
          ? <>Esta mensagem sai <strong>{descreverRegra(schedule)}</strong>, na hora de Angola.</>
          : <>Esta mensagem sai assim que a espera anterior terminar, dentro da janela do funil.</>}
      </p>
    </div>
  );
}
