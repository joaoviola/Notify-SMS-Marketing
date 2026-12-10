// Modelos de funil prontos.
//
// Cada modelo é um canvas completo e um conjunto sugerido de campos de
// formulário. O lojista aplica, troca os textos e já tem a campanha de pé —
// em vez de encarar um quadro vazio.

import type { CanvasDirection, FormField, FunnelCanvas } from "@/services/funnelApi";
import type { BlockSchedule } from "@/components/funnel/BlockScheduleEditor";

export interface FunnelTemplate {
  id: string;
  name: string;
  description: string;
  /** Emoji usado como marcador visual no catálogo. */
  badge: string;
  category: 'captação' | 'vendas' | 'relacionamento' | 'evento';
  /** Campos sugeridos; só entram se o formulário ainda estiver no padrão. */
  fields: FormField[];
  build: (direction: CanvasDirection) => FunnelCanvas;
}

const CAMPOS_BASE: FormField[] = [
  { key: 'nome', label: 'Nome', type: 'text', required: true },
  { key: 'telefone', label: 'Telefone', type: 'tel', required: true },
];

/**
 * Monta um canvas a partir de uma lista linear de passos.
 * Posiciona na horizontal ou na vertical conforme a direção escolhida.
 */
function linear(
  direction: CanvasDirection,
  passos: Array<
    | { tipo: 'mensagem'; texto: string; regra?: BlockSchedule }
    | { tipo: 'espera'; quantidade: number; unidade: 'minutes' | 'hours' | 'days' }
  >,
): FunnelCanvas {
  const horizontal = direction === 'LR';
  const PASSO_X = horizontal ? 300 : 0;
  const PASSO_Y = horizontal ? 0 : 170;
  const BASE_X = horizontal ? 60 : 280;
  const BASE_Y = horizontal ? 180 : 60;

  const nodes: FunnelCanvas['nodes'] = [{
    id: 'start',
    type: 'startNode',
    position: { x: BASE_X, y: BASE_Y },
    data: {},
  }];
  const edges: FunnelCanvas['edges'] = [];

  let anterior = 'start';

  passos.forEach((passo, index) => {
    const id = passo.tipo === 'mensagem' ? `msg-${index}` : `wait-${index}`;
    const ordem = index + 1;

    nodes.push({
      id,
      type: passo.tipo === 'mensagem' ? 'messageNode' : 'delayNode',
      position: { x: BASE_X + PASSO_X * ordem, y: BASE_Y + PASSO_Y * ordem },
      data: passo.tipo === 'mensagem'
        ? { message: passo.texto, schedule: passo.regra ?? { mode: 'imediato' } }
        : { amount: passo.quantidade, unit: passo.unidade },
    });

    edges.push({ id: `e-${anterior}-${id}`, source: anterior, target: id });
    anterior = id;
  });

  return { nodes, edges };
}

/**
 * Monta um fluxo que se divide num bloco de condição.
 *
 * Antes da condição o caminho é único; depois dela, dois braços que nunca
 * voltam a juntar-se. É o desenho que torna a condição legível no quadro:
 * o SIM sobe, o NÃO desce.
 */
function ramificado(
  direction: CanvasDirection,
  config: {
    antes: Array<{ texto: string; regra?: BlockSchedule }>;
    condicao: { field: string; operator: string; value?: string };
    sim: Array<{ texto: string; regra?: BlockSchedule }>;
    nao: Array<{ texto: string; regra?: BlockSchedule }>;
  },
): FunnelCanvas {
  const horizontal = direction === 'LR';
  const PASSO = horizontal ? 300 : 190;
  const DESVIO = horizontal ? 190 : 330;
  const BASE_X = horizontal ? 60 : 320;
  const BASE_Y = horizontal ? 240 : 60;

  const nodes: FunnelCanvas['nodes'] = [{
    id: 'start', type: 'startNode', position: { x: BASE_X, y: BASE_Y }, data: {},
  }];
  const edges: FunnelCanvas['edges'] = [];

  const posicao = (ordem: number, desvio: number) => horizontal
    ? { x: BASE_X + PASSO * ordem, y: BASE_Y + desvio }
    : { x: BASE_X + desvio, y: BASE_Y + PASSO * ordem };

  let anterior = 'start';
  let ordem = 0;

  config.antes.forEach((m, i) => {
    ordem += 1;
    const id = `antes-${i}`;
    nodes.push({
      id, type: 'messageNode', position: posicao(ordem, 0),
      data: { message: m.texto, schedule: m.regra ?? { mode: 'imediato' } },
    });
    edges.push({ id: `e-${anterior}-${id}`, source: anterior, target: id });
    anterior = id;
  });

  ordem += 1;
  nodes.push({
    id: 'cond', type: 'conditionNode', position: posicao(ordem, 0),
    data: {
      field: config.condicao.field,
      operator: config.condicao.operator,
      value: config.condicao.value ?? '',
    },
  });
  edges.push({ id: `e-${anterior}-cond`, source: anterior, target: 'cond' });

  // Cada braço segue a partir da bolinha correspondente da condição
  ([['yes', config.sim, -DESVIO], ['no', config.nao, DESVIO]] as const)
    .forEach(([handle, mensagens, desvio]) => {
      let anteriorBraco = 'cond';
      mensagens.forEach((m, i) => {
        const id = `${handle}-${i}`;
        nodes.push({
          id, type: 'messageNode', position: posicao(ordem + 1 + i, desvio),
          data: { message: m.texto, schedule: m.regra ?? { mode: 'imediato' } },
        });
        edges.push({
          id: `e-${anteriorBraco}-${id}`,
          source: anteriorBraco,
          target: id,
          ...(anteriorBraco === 'cond' ? { sourceHandle: handle } : {}),
        });
        anteriorBraco = id;
      });
    });

  return { nodes, edges };
}

export const FUNNEL_TEMPLATES: FunnelTemplate[] = [
  {
    id: 'cidade-ramificada',
    name: 'Oferta por cidade',
    description: 'Divide o fluxo: quem é de Luanda recebe entrega grátis, o resto recebe portes reduzidos.',
    badge: '🗺️',
    category: 'vendas',
    fields: [
      ...CAMPOS_BASE,
      { key: 'cidade', label: 'Cidade', type: 'text', required: true },
    ],
    build: (d) => ramificado(d, {
      antes: [
        { texto: 'Ola {nome}! Recebemos o seu contacto. Ja vamos ver a melhor oferta para si.' },
      ],
      condicao: { field: 'cidade', operator: 'contains', value: 'Luanda' },
      sim: [
        {
          texto: '{nome}, em Luanda a entrega e GRATIS. Encomende ate as 18h e recebe amanha.',
          regra: { mode: 'horario', at: '09:00', weekdays: [1, 2, 3, 4, 5] },
        },
      ],
      nao: [
        {
          texto: '{nome}, para {cidade} temos portes reduzidos esta semana. Fale connosco.',
          regra: { mode: 'horario', at: '10:00', weekdays: [1, 2, 3, 4, 5] },
        },
      ],
    }),
  },
  {
    id: 'lead-qualificado',
    name: 'Separar lead quente',
    description: 'Quem deixou o e-mail entra na sequência longa; quem não deixou recebe só um lembrete.',
    badge: '🔥',
    category: 'captação',
    fields: [
      ...CAMPOS_BASE,
      { key: 'email', label: 'E-mail (opcional)', type: 'email' },
    ],
    build: (d) => ramificado(d, {
      antes: [
        { texto: 'Ola {nome}, obrigado pelo seu interesse!' },
      ],
      condicao: { field: 'email', operator: 'not_empty' },
      sim: [
        { texto: '{nome}, enviamos o catalogo completo para o seu e-mail. Veja e diga-nos o que achou.' },
        {
          texto: '{nome}, ainda tem duvidas sobre o catalogo? Respondemos em minutos.',
          regra: { mode: 'horario', at: '14:00', weekdays: [1, 2, 3, 4, 5] },
        },
      ],
      nao: [
        {
          texto: '{nome}, deixe o seu e-mail e enviamos o catalogo completo com os precos.',
          regra: { mode: 'horario', at: '11:00' },
        },
      ],
    }),
  },
  {
    id: 'cobranca-mensal',
    name: 'Lembrete mensal',
    description: 'Avisa no dia 1 e volta a avisar no dia 5 de cada mês, sempre de manhã.',
    badge: '📅',
    category: 'relacionamento',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      {
        tipo: 'mensagem',
        texto: 'Ola {nome}! A sua mensalidade vence esta semana. Qualquer duvida, fale connosco.',
        regra: { mode: 'dias_do_mes', at: '09:00', daysOfMonth: [1], weekdays: [] },
      },
      { tipo: 'espera', quantidade: 3, unidade: 'days' },
      {
        tipo: 'mensagem',
        texto: '{nome}, lembrete amigavel: a sua mensalidade ainda esta em aberto.',
        regra: { mode: 'dias_do_mes', at: '09:30', daysOfMonth: [5], weekdays: [1, 2, 3, 4, 5] },
      },
    ]),
  },
  {
    id: 'boas-vindas',
    name: 'Boas-vindas',
    description: 'Confirma a inscrição na hora e reforça no dia seguinte.',
    badge: '👋',
    category: 'captação',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: 'Ola {nome}! Obrigado por se inscrever. Em breve temos novidades para si.' },
      { tipo: 'espera', quantidade: 1, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, ja viu as nossas novidades? Responda a esta mensagem para falar connosco.' },
    ]),
  },
  {
    id: 'sorteio',
    name: 'Sorteio / Concurso',
    description: 'Confirma a participação, lembra de partilhar e avisa do resultado.',
    badge: '🎁',
    category: 'captação',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: 'Ola {nome}! A sua participacao no sorteio foi confirmada. Boa sorte!' },
      { tipo: 'espera', quantidade: 2, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, partilhe o link com amigos e aumente as suas chances de ganhar!' },
      { tipo: 'espera', quantidade: 5, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, o sorteio e amanha. Fique atento ao seu telemovel!' },
    ]),
  },
  {
    id: 'carrinho-abandonado',
    name: 'Carrinho abandonado',
    description: 'Recupera a venda em três toques, com urgência crescente.',
    badge: '🛒',
    category: 'vendas',
    fields: [
      ...CAMPOS_BASE,
      { key: 'produto', label: 'Produto de interesse', type: 'text' },
    ],
    build: (d) => linear(d, [
      { tipo: 'espera', quantidade: 1, unidade: 'hours' },
      { tipo: 'mensagem', texto: '{nome}, esqueceu algo no carrinho? Finalize a sua compra e garanta o seu pedido.' },
      { tipo: 'espera', quantidade: 23, unidade: 'hours' },
      { tipo: 'mensagem', texto: '{nome}, o seu carrinho ainda esta reservado. Conclua hoje e receba condicoes especiais.' },
      { tipo: 'espera', quantidade: 2, unidade: 'days' },
      { tipo: 'mensagem', texto: 'Ultima chamada, {nome}! O seu carrinho expira hoje.' },
    ]),
  },
  {
    id: 'lancamento',
    name: 'Lançamento de oferta',
    description: 'Aquece a lista antes, abre a oferta e fecha com prazo.',
    badge: '🚀',
    category: 'vendas',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: '{nome}, voce esta na lista! Em breve abrimos a oferta so para inscritos.' },
      { tipo: 'espera', quantidade: 2, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, amanha abrimos as vendas. Prepare-se, as vagas sao limitadas.' },
      { tipo: 'espera', quantidade: 1, unidade: 'days' },
      { tipo: 'mensagem', texto: 'Esta aberto, {nome}! Garanta a sua condicao especial agora.' },
      { tipo: 'espera', quantidade: 3, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, a oferta encerra hoje a meia-noite. Nao fique de fora.' },
    ]),
  },
  {
    id: 'pos-venda',
    name: 'Pós-venda',
    description: 'Agradece, confirma a entrega e pede avaliação.',
    badge: '📦',
    category: 'relacionamento',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: 'Obrigado pela sua compra, {nome}! Estamos a preparar o seu pedido.' },
      { tipo: 'espera', quantidade: 3, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, o seu pedido ja chegou? Qualquer coisa, fale connosco.' },
      { tipo: 'espera', quantidade: 4, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, o que achou? A sua opiniao ajuda-nos a melhorar.' },
    ]),
  },
  {
    id: 'reativacao',
    name: 'Reativação de clientes',
    description: 'Traz de volta quem está parado, com oferta de retorno.',
    badge: '💤',
    category: 'relacionamento',
    fields: CAMPOS_BASE,
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: '{nome}, sentimos a sua falta! Temos novidades desde a sua ultima visita.' },
      { tipo: 'espera', quantidade: 3, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, preparamos uma condicao especial de regresso so para si.' },
    ]),
  },
  {
    id: 'confirmação-evento',
    name: 'Confirmação de presença',
    description: 'Confirma a inscrição e lembra na véspera e no dia.',
    badge: '📅',
    category: 'evento',
    fields: [
      ...CAMPOS_BASE,
      { key: 'email', label: 'E-mail', type: 'email' },
    ],
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: '{nome}, a sua inscricao esta confirmada! Guarde a data.' },
      { tipo: 'espera', quantidade: 6, unidade: 'days' },
      { tipo: 'mensagem', texto: '{nome}, o evento e amanha. Chegue 15 minutos antes.' },
      { tipo: 'espera', quantidade: 20, unidade: 'hours' },
      { tipo: 'mensagem', texto: 'E hoje, {nome}! Esperamos por si.' },
    ]),
  },
  {
    id: 'agendamento',
    name: 'Agendamento',
    description: 'Confirma o pedido e lembra do compromisso.',
    badge: '🗓️',
    category: 'evento',
    fields: [
      ...CAMPOS_BASE,
      { key: 'servico', label: 'Serviço desejado', type: 'text' },
    ],
    build: (d) => linear(d, [
      { tipo: 'mensagem', texto: '{nome}, recebemos o seu pedido de agendamento. Entramos em contacto para confirmar o horario.' },
      { tipo: 'espera', quantidade: 2, unidade: 'hours' },
      { tipo: 'mensagem', texto: '{nome}, precisa de remarcar? Responda a esta mensagem.' },
    ]),
  },
];

/** Converte um canvas existente entre vertical e horizontal. */
export function relayoutCanvas(
  canvas: FunnelCanvas,
  direction: CanvasDirection,
): FunnelCanvas {
  const horizontal = direction === 'LR';
  const PASSO_X = horizontal ? 300 : 0;
  const PASSO_Y = horizontal ? 0 : 170;
  const BASE_X = horizontal ? 60 : 280;
  const BASE_Y = horizontal ? 180 : 60;

  // Percorre a cadeia a partir da entrada para manter a ordem real do fluxo
  const porId = new Map(canvas.nodes.map((n) => [n.id, n]));
  const ordem: string[] = [];
  const visitados = new Set<string>();

  const inicio = canvas.nodes.find((n) => n.type === 'startNode');
  let atual = inicio?.id;

  while (atual && !visitados.has(atual)) {
    visitados.add(atual);
    ordem.push(atual);
    atual = canvas.edges.find((e) => e.source === atual)?.target;
  }

  // Blocos fora da cadeia principal (ramos de condição) vão para uma faixa abaixo
  const soltos = canvas.nodes.filter((n) => !visitados.has(n.id));

  const nodes = [
    ...ordem.map((id, index) => ({
      ...porId.get(id)!,
      position: { x: BASE_X + PASSO_X * index, y: BASE_Y + PASSO_Y * index },
    })),
    ...soltos.map((node, index) => ({
      ...node,
      position: horizontal
        ? { x: BASE_X + PASSO_X * index, y: BASE_Y + 220 }
        : { x: BASE_X + 320, y: BASE_Y + PASSO_Y * index },
    })),
  ];

  return { nodes, edges: canvas.edges };
}
