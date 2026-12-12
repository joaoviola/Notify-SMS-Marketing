// Construtor visual do funil.
//
// Decisões que valem explicar:
//  * Adicionar bloco é por CLIQUE, não só por arrastar. Arrastar continua
//    funcionando, mas clicar é o caminho principal — drag-and-drop falha em
//    touch, em telas pequenas e com o mouse mais lento.
//  * Um bloco novo liga-se sozinho ao bloco selecionado, então montar uma
//    sequência é um clique por etapa.
//  * Tema claro fixo. O CSS do React Flow usa light-dark(), que fica preto
//    quando o sistema do usuário está em modo escuro — destoando do resto.

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Handle,
  Position,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useUpdateNodeInternals,
  MarkerType,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  MessageSquare, Timer, GitBranch, Play, Trash2, Save, Loader2, Plus,
  Maximize2, Minimize2, Eraser, Info, X, Link2Off, Wand2, Clock, UserPlus,
  MoveHorizontal, MoveVertical, LayoutTemplate, Copy,
} from "lucide-react";
import { toast } from "sonner";
import type {
  CanvasDirection, CanvasEdge, CanvasNode, EntrySource, FormField,
  FunnelCanvas as CanvasData,
} from "@/services/funnelApi";
import { FUNNEL_TEMPLATES, relayoutCanvas } from "./funnelTemplates";
import {
  BlockScheduleEditor, descreverRegra, type BlockSchedule,
} from "@/components/funnel/BlockScheduleEditor";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

// ---------------------------------------------------------------------------
// Definição dos blocos
// ---------------------------------------------------------------------------

const NODE_META = {
  startNode: {
    label: "Entrada",
    icon: Play,
    accent: "#16a34a",
    soft: "#dcfce7",
    hint: "Quem preenche o formulário entra por aqui",
  },
  messageNode: {
    label: "Mensagem",
    icon: MessageSquare,
    accent: "#2563eb",
    soft: "#dbeafe",
    hint: "Envia um SMS",
  },
  delayNode: {
    label: "Espera",
    icon: Timer,
    accent: "#d97706",
    soft: "#fef3c7",
    hint: "Aguarda antes do próximo passo",
  },
  conditionNode: {
    label: "Condição",
    icon: GitBranch,
    accent: "#9333ea",
    soft: "#f3e8ff",
    hint: "Divide o caminho conforme um dado do formulário",
  },
  newContactNode: {
    label: "Só novos",
    icon: UserPlus,
    accent: "#0d9488",
    soft: "#ccfbf1",
    hint: "Quem já está na sua base sai pelo NÃO; só o contato novo segue pelo SIM",
  },
} as const;

type NodeKind = keyof typeof NODE_META;

/**
 * Direção e ação de remover viajam por contexto, não dentro de node.data.
 *
 * Injetar um callback novo em data a cada render fazia o React Flow ver todos
 * os blocos como alterados sem parar, reiniciando a medição: nodesInitialized
 * nunca ficava true e, sem medidas, as ligações não eram desenhadas.
 */
const CanvasUiContext = createContext<{
  direction: CanvasDirection;
  onDeleteNode: (id: string) => void;
  onChangeEntrySource: (source: EntrySource) => void;
}>({ direction: 'TB', onDeleteNode: () => {}, onChangeEntrySource: () => {} });

/** Leitura em português de cada teste, para a frase que explica a condição. */
const OPERADOR_TEXTO: Record<string, string> = {
  is_contact: 'já estiver na minha base de contatos',
  is_not_contact: 'ainda não estiver na minha base de contatos',
  not_empty: 'estiver preenchido',
  empty: 'estiver vazio',
  equals: 'for igual a',
  not_equals: 'for diferente de',
  contains: 'contiver',
  not_contains: 'não contiver',
  starts_with: 'começar por',
  gt: 'for maior que',
  lt: 'for menor que',
};

const NODE_DEFAULTS: Record<NodeKind, Record<string, unknown>> = {
  startNode: {},
  messageNode: { message: "" },
  delayNode: { amount: 1, unit: "hours" },
  conditionNode: { field: "nome", operator: "not_empty", value: "" },
  newContactNode: { field: "", operator: "is_not_contact", value: "" },
};

/** Casca visual comum a todos os blocos, com botão de remover no canto. */
function NodeShell({
  kind, selected, onDelete, children,
}: {
  kind: NodeKind;
  selected?: boolean;
  onDelete?: () => void;
  children: React.ReactNode;
}) {
  const meta = NODE_META[kind];
  const Icon = meta.icon;

  return (
    <div
      className="group/node relative rounded-xl bg-white min-w-[210px] max-w-[250px] transition-shadow"
      style={{
        border: `2px solid ${selected ? meta.accent : '#e5e7eb'}`,
        boxShadow: selected
          ? `0 6px 20px -4px ${meta.accent}55`
          : '0 1px 3px rgba(0,0,0,0.08)',
      }}
    >
      {onDelete && (
        <button
          type="button"
          aria-label={`Remover bloco ${meta.label}`}
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="nodrag absolute -top-2.5 -right-2.5 z-10 h-6 w-6 rounded-full bg-white border border-gray-300 text-gray-500 opacity-0 group-hover/node:opacity-100 hover:bg-red-50 hover:text-red-600 hover:border-red-300 transition-all flex items-center justify-center shadow-sm"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      <div
        className="px-3 py-2 rounded-t-[10px] flex items-center gap-2"
        style={{ backgroundColor: meta.soft }}
      >
        <Icon className="h-4 w-4" style={{ color: meta.accent }} />
        <span className="text-xs font-bold" style={{ color: meta.accent }}>
          {meta.label}
        </span>
      </div>
      <div className="px-3 py-2.5 text-xs text-gray-700">{children}</div>
    </div>
  );
}

const handleStyle = (color: string) => ({
  width: 11,
  height: 11,
  background: '#fff',
  border: `2.5px solid ${color}`,
});

/** Em modo horizontal as bolinhas vão para os lados, não para cima e baixo. */
function useHandlePositions() {
  const { direction } = useContext(CanvasUiContext);
  const horizontal = direction === 'LR';
  return {
    target: horizontal ? Position.Left : Position.Top,
    source: horizontal ? Position.Right : Position.Bottom,
    horizontal,
  };
}

/** Ação de remover para o × do bloco. */
function useDeleteNode(id: string) {
  const { onDeleteNode } = useContext(CanvasUiContext);
  return useCallback(() => onDeleteNode(id), [onDeleteNode, id]);
}

const ENTRY_LABELS: Record<EntrySource, string> = {
  form: 'Formulário',
  webhook: 'Webhook',
  both: 'Formulário + Webhook',
};

function StartNode({ data, selected }: NodeProps) {
  const pos = useHandlePositions();
  const source = (data?.entrySource as EntrySource) ?? 'both';

  return (
    <NodeShell kind="startNode" selected={selected}>
      <p className="text-gray-600">Entrada por</p>
      <p className="font-semibold text-green-700">{ENTRY_LABELS[source]}</p>
      <Handle type="source" position={pos.source} style={handleStyle(NODE_META.startNode.accent)} />
    </NodeShell>
  );
}

function MessageNode({ id, data, selected }: NodeProps) {
  const message = String(data?.message ?? '');
  const schedule = data?.schedule as BlockSchedule | undefined;
  const pos = useHandlePositions();
  const onDelete = useDeleteNode(id);
  return (
    <NodeShell kind="messageNode" selected={selected} onDelete={onDelete}>
      <Handle type="target" position={pos.target} style={handleStyle(NODE_META.messageNode.accent)} />
      {message ? (
        <p className="line-clamp-3 leading-relaxed">{message}</p>
      ) : (
        <p className="text-amber-600 italic">clique e escreva a mensagem</p>
      )}
      {/* A regra de horário é tão importante quanto o texto: fica à vista */}
      <p className="mt-1 flex items-center gap-1 border-t pt-1 text-[9px] text-gray-500">
        <Clock className="h-2.5 w-2.5 shrink-0" />
        <span className="truncate">{descreverRegra(schedule)}</span>
      </p>
      <Handle type="source" position={pos.source} style={handleStyle(NODE_META.messageNode.accent)} />
    </NodeShell>
  );
}

function DelayNode({ id, data, selected }: NodeProps) {
  const amount = Number(data?.amount ?? 1);
  const unit = String(data?.unit ?? 'hours');
  const label = unit === 'seconds' ? 'segundo'
    : unit === 'minutes' ? 'minuto'
    : unit === 'hours' ? 'hora' : 'dia';
  const pos = useHandlePositions();
  const onDelete = useDeleteNode(id);
  return (
    <NodeShell kind="delayNode" selected={selected} onDelete={onDelete}>
      <Handle type="target" position={pos.target} style={handleStyle(NODE_META.delayNode.accent)} />
      <p>
        Aguardar <strong>{amount} {label}{amount === 1 ? '' : 's'}</strong>
      </p>
      <Handle type="source" position={pos.source} style={handleStyle(NODE_META.delayNode.accent)} />
    </NodeShell>
  );
}

function ConditionNode({ id, data, selected }: NodeProps) {
  const field = String(data?.field ?? '');
  const operator = String(data?.operator ?? 'not_empty');
  const opLabel = operator === 'equals' ? 'é igual a'
    : operator === 'contains' ? 'contém' : 'está preenchido';
  const pos = useHandlePositions();
  const onDelete = useDeleteNode(id);
  return (
    <NodeShell kind="conditionNode" selected={selected} onDelete={onDelete}>
      <Handle type="target" position={pos.target} style={handleStyle(NODE_META.conditionNode.accent)} />
      <p className="leading-relaxed">
        <strong>{field || 'campo'}</strong> {opLabel}
        {operator !== 'not_empty' && <> <strong>{String(data?.value ?? '')}</strong></>}
      </p>
      <div className="flex justify-between text-[10px] font-semibold mt-2 px-1">
        <span className="text-green-600">SIM</span>
        <span className="text-red-500">NÃO</span>
      </div>
      <Handle
        type="source" position={pos.source} id="yes"
        style={pos.horizontal
          ? { ...handleStyle('#16a34a'), top: '35%' }
          : { ...handleStyle('#16a34a'), left: '28%' }}
      />
      <Handle
        type="source" position={pos.source} id="no"
        style={pos.horizontal
          ? { ...handleStyle('#ef4444'), top: '70%' }
          : { ...handleStyle('#ef4444'), left: '72%' }}
      />
    </NodeShell>
  );
}

function NewContactNode({ id, data, selected }: NodeProps) {
  const inverso = String(data?.operator ?? 'is_not_contact') === 'is_contact';
  const pos = useHandlePositions();
  const onDelete = useDeleteNode(id);
  return (
    <NodeShell kind="newContactNode" selected={selected} onDelete={onDelete}>
      <Handle type="target" position={pos.target} style={handleStyle(NODE_META.newContactNode.accent)} />
      <p className="leading-relaxed">
        {inverso ? 'já é meu contato?' : 'ainda não é meu contato?'}
      </p>
      <p className="mt-1 text-[9px] text-gray-500">
        {inverso ? 'SIM = já conheço · NÃO = é novo' : 'SIM = é novo · NÃO = já conheço'}
      </p>
      <div className="mt-1.5 flex items-center justify-between text-[9px] font-semibold">
        <span className="text-green-700">SIM</span>
        <span className="text-red-700">NÃO</span>
      </div>
      <Handle
        type="source" id="yes" position={pos.source}
        style={{ ...handleStyle('#16a34a'), ...(pos.source === Position.Bottom ? { left: '30%' } : { top: '30%' }) }}
      />
      <Handle
        type="source" id="no" position={pos.source}
        style={{ ...handleStyle('#dc2626'), ...(pos.source === Position.Bottom ? { left: '70%' } : { top: '70%' }) }}
      />
    </NodeShell>
  );
}

const nodeTypes = {
  startNode: StartNode,
  messageNode: MessageNode,
  delayNode: DelayNode,
  conditionNode: ConditionNode,
  newContactNode: NewContactNode,
};

const defaultEdgeOptions = {
  animated: true,
  style: { stroke: '#94a3b8', strokeWidth: 2 },
  markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8' },
};

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

interface FunnelCanvasProps {
  canvas: CanvasData;
  availableVariables: string[];
  direction: CanvasDirection;
  entrySource: EntrySource;
  /** Endereço público do formulário, mostrado ao configurar a entrada. */
  formUrl?: string;
  webhookUrl?: string;
  onSave: (canvas: CanvasData, direction: CanvasDirection, entrySource: EntrySource) => void;
  /** Aplica um modelo pronto, trazendo também os campos sugeridos. */
  onApplyTemplate?: (canvas: CanvasData, fields: FormField[], templateName: string) => void;
  saving?: boolean;
}

function FunnelCanvasInner({
  canvas, availableVariables, direction: initialDirection,
  entrySource: initialEntrySource, formUrl, webhookUrl,
  onSave, onApplyTemplate, saving,
}: FunnelCanvasProps) {
  const { screenToFlowPosition, fitView } = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    (canvas.nodes ?? []) as unknown as Node[],
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    (canvas.edges ?? []) as unknown as Edge[],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [direction, setDirection] = useState<CanvasDirection>(initialDirection ?? 'TB');
  const [entrySource, setEntrySourceState] = useState<EntrySource>(initialEntrySource ?? 'both');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const markDirty = () => setDirty(true);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId],
  );

  const setEntrySource = useCallback((source: EntrySource) => {
    setEntrySourceState(source);
    setNodes((nds) => nds.map((n) => (
      n.type === 'startNode' ? { ...n, data: { ...n.data, entrySource: source } } : n
    )));
    setDirty(true);
  }, [setNodes]);

  const removeNode = useCallback((id: string) => {
    setNodes((nds) => {
      const target = nds.find((n) => n.id === id);
      if (target?.type === 'startNode') {
        toast.error("O bloco de entrada não pode ser removido.");
        return nds;
      }
      toast.success("Bloco removido.");
      return nds.filter((n) => n.id !== id);
    });
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
    markDirty();
  }, [setNodes, setEdges]);

  // Injeta o callback de remoção nos dados de cada bloco, para o × funcionar
  // Valor do contexto memoizado: muda só quando a direção muda, mantendo
  // a identidade dos nós estável para o React Flow conseguir medi-los.
  const canvasUi = useMemo(
    () => ({ direction, onDeleteNode: removeNode, onChangeEntrySource: setEntrySource }),
    [direction, removeNode, setEntrySource],
  );

  // O React Flow guarda a posição de cada ponto em cache. Ao trocar a direção
  // os pontos mudam de lado, e sem este aviso as ligações continuam ancoradas
  // nas coordenadas antigas — a seta aparece, mas não encosta nos pontos.
  useEffect(() => {
    updateNodeInternals(nodes.map((n) => n.id));
  }, [direction, nodes, updateNodeInternals]);

  const onConnect = useCallback((connection: Connection) => {
    setEdges((eds) => {
      // Um bloco só pode ter uma saída por handle: substitui a ligação anterior
      const cleaned = eds.filter(
        (e) => !(e.source === connection.source && e.sourceHandle === connection.sourceHandle),
      );
      return addEdge(connection, cleaned);
    });
    markDirty();
  }, [setEdges]);

  /** Adiciona um bloco e já o liga ao selecionado (ou ao último da cadeia). */
  const addNode = useCallback((kind: NodeKind) => {
    const id = `${kind}-${Date.now()}-${Math.round(Math.random() * 1000)}`;

    setNodes((nds) => {
      const anchor = nds.find((n) => n.id === selectedId) ?? nds[nds.length - 1];
      const deslocamento = direction === 'LR'
        ? { x: 300, y: 0 }
        : { x: 0, y: 170 };
      const position = anchor
        ? { x: anchor.position.x + deslocamento.x, y: anchor.position.y + deslocamento.y }
        : (direction === 'LR' ? { x: 60, y: 180 } : { x: 280, y: 60 });

      return [...nds, { id, type: kind, position, data: { ...NODE_DEFAULTS[kind] } } as Node];
    });

    // Liga automaticamente: montar a sequência fica a um clique por etapa
    setEdges((eds) => {
      const anchorId = selectedId ?? nodes[nodes.length - 1]?.id;
      if (!anchorId) return eds;

      const anchorNode = nodes.find((n) => n.id === anchorId);
      // Condição tem duas saídas: o usuário escolhe manualmente qual ligar
      if (anchorNode?.type === 'conditionNode' || anchorNode?.type === 'newContactNode') return eds;
      if (eds.some((e) => e.source === anchorId && !e.sourceHandle)) return eds;

      return [...eds, { id: `e-${anchorId}-${id}`, source: anchorId, target: id }];
    });

    setSelectedId(id);
    markDirty();
    setTimeout(() => fitView({ duration: 300, padding: 0.2 }), 60);
  }, [selectedId, nodes, setNodes, setEdges, fitView, direction]);

  // Arrastar da paleta continua disponível para quem prefere
  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const kind = event.dataTransfer.getData('application/funnel-node') as NodeKind;
    if (!kind || !NODE_META[kind]) return;

    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const id = `${kind}-${Date.now()}-${Math.round(Math.random() * 1000)}`;

    setNodes((nds) => [...nds, { id, type: kind, position, data: { ...NODE_DEFAULTS[kind] } } as Node]);
    setSelectedId(id);
    markDirty();
  }, [screenToFlowPosition, setNodes]);

  // Delete/Backspace remove o bloco ou a ligação selecionada
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const tag = (event.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!selectedId) return;
      event.preventDefault();
      removeNode(selectedId);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedId, removeNode]);

  const updateSelected = (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } } : n)),
    );
    markDirty();
  };

  /** Insere a variável na posição do cursor, não no fim do texto. */
  const insertVariable = (variable: string) => {
    const token = `{${variable}}`;
    const el = messageRef.current;
    const current = String(selectedNode?.data?.message ?? '');

    if (!el) {
      updateSelected({ message: current + token });
      return;
    }

    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    updateSelected({ message: next });

    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  /** Troca entre vertical e horizontal, reposicionando o fluxo inteiro. */
  const toggleDirection = () => {
    const next: CanvasDirection = direction === 'TB' ? 'LR' : 'TB';
    const relaid = relayoutCanvas(
      { nodes: nodes as unknown as CanvasNode[], edges: edges as unknown as CanvasEdge[] },
      next,
    );
    setDirection(next);
    setNodes(relaid.nodes as unknown as Node[]);
    markDirty();
    setTimeout(() => fitView({ duration: 300, padding: 0.2 }), 80);
    toast.success(next === 'LR' ? 'Fluxo na horizontal.' : 'Fluxo na vertical.');
  };

  const applyTemplate = (templateId: string) => {
    const template = FUNNEL_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;

    const built = template.build(direction);
    setNodes(built.nodes as unknown as Node[]);
    setEdges(built.edges as unknown as Edge[]);
    setSelectedId(null);
    setTemplatesOpen(false);
    markDirty();
    onApplyTemplate?.(built, template.fields, template.name);
    setTimeout(() => fitView({ duration: 300, padding: 0.2 }), 80);
  };

  const clearCanvas = () => {
    const start = nodes.find((n) => n.type === 'startNode');
    const origem = direction === 'LR' ? { x: 60, y: 180 } : { x: 280, y: 60 };
    setNodes(start ? [{ ...start, position: origem }] : []);
    setEdges([]);
    setSelectedId(null);
    setConfirmClear(false);
    markDirty();
    toast.success("Fluxo limpo. Só o bloco de entrada ficou.");
  };

  const handleSave = () => {
    if (!nodes.some((n) => n.type === 'startNode')) {
      toast.error("O funil precisa de um bloco de entrada.");
      return;
    }

    const emptyMessage = nodes.find(
      (n) => n.type === 'messageNode' && !String(n.data?.message ?? '').trim(),
    );
    if (emptyMessage) {
      toast.error("Há um bloco de mensagem sem texto.");
      setSelectedId(emptyMessage.id);
      return;
    }

    // Blocos soltos não recebem ninguém: avisa antes de salvar
    const orphans = nodes.filter(
      (n) => n.type !== 'startNode' && !edges.some((e) => e.target === n.id),
    );
    if (orphans.length > 0) {
      toast.warning(
        `${orphans.length} bloco(s) sem ligação de entrada não serão executados.`,
        { duration: 6000 },
      );
    }

    onSave(
      {
        nodes: nodes as unknown as CanvasNode[],
        edges: edges as unknown as CanvasEdge[],
      },
      direction,
      entrySource,
    );
    setDirty(false);
  };

  const messageCount = nodes.filter((n) => n.type === 'messageNode').length;

  return (
    <div className="space-y-3">
      {/* Barra de ações */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm text-gray-600 mr-1">Adicionar:</span>
          {(Object.keys(NODE_META) as NodeKind[])
            .filter((kind) => kind !== 'startNode')
            .map((kind) => {
              const meta = NODE_META[kind];
              const Icon = meta.icon;
              return (
                <Button
                  key={kind}
                  type="button"
                  variant="outline"
                  size="sm"
                  title={meta.hint}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/funnel-node', kind);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => addNode(kind)}
                  className="gap-1.5 cursor-pointer"
                  style={{ borderColor: meta.soft }}
                >
                  <Icon className="h-3.5 w-3.5" style={{ color: meta.accent }} />
                  {meta.label}
                  <Plus className="h-3 w-3 text-gray-400" />
                </Button>
              );
            })}
        </div>

        <div className="flex items-center gap-2">
          {dirty && (
            <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50">
              alterações não salvas
            </Badge>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setTemplatesOpen(true)}>
            <LayoutTemplate className="h-4 w-4 mr-1" />
            Modelos
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggleDirection}
            title={direction === 'TB' ? 'Mudar para horizontal' : 'Mudar para vertical'}
          >
            {direction === 'TB'
              ? <MoveHorizontal className="h-4 w-4 mr-1" />
              : <MoveVertical className="h-4 w-4 mr-1" />}
            {direction === 'TB' ? 'Horizontal' : 'Vertical'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmClear(true)}>
            <Eraser className="h-4 w-4 mr-1" />
            Limpar
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)}>
            {expanded ? <Minimize2 className="h-4 w-4 mr-1" /> : <Maximize2 className="h-4 w-4 mr-1" />}
            {expanded ? 'Reduzir' : 'Ampliar'}
          </Button>
          <Button onClick={handleSave} disabled={saving} size="sm">
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Salvar automação
          </Button>
        </div>
      </div>

      {nodes.length <= 1 && (
        <Alert>
          <Wand2 className="h-4 w-4" />
          <AlertTitle>Monte a sequência</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              Comece por um <strong>Modelo</strong> pronto, ou clique em{' '}
              <strong>Mensagem</strong> para montar do zero — o bloco já entra ligado ao
              anterior. Selecione um bloco para escrever o texto no painel à direita.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => setTemplatesOpen(true)}>
              <LayoutTemplate className="h-4 w-4 mr-1.5" />
              Ver modelos prontos
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className={`grid gap-4 ${expanded ? '' : 'xl:grid-cols-[1fr_320px]'}`}>
        {/* Canvas */}
        <div
          // funnel-canvas: a classe carrega o tema claro fixo definido em
          // index.css. Sem ela o React Flow herda o modo escuro do sistema.
          className="funnel-canvas rounded-xl border-2 border-gray-200 bg-slate-50 overflow-hidden"
          style={{ height: expanded ? '78vh' : 'min(68vh, 640px)' }}
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
          onDrop={onDrop}
        >
          <CanvasUiContext.Provider value={canvasUi}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            // Mover um bloco conta como alteração; selecionar, não.
            onNodeDragStop={markDirty}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedId(node.id)}
            onPaneClick={() => setSelectedId(null)}
            onEdgeClick={(_, edge) => {
              setEdges((eds) => eds.filter((e) => e.id !== edge.id));
              markDirty();
              toast.success("Ligação removida.");
            }}
            nodeTypes={nodeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            fitView
            minZoom={0.3}
            maxZoom={1.6}
            proOptions={{ hideAttribution: true }}
            className="bg-slate-50"
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1.6} color="#cbd5e1" />
            <Controls showInteractive={false} className="!shadow-md !border !border-gray-200" />
            <MiniMap
              pannable
              zoomable
              className="!bg-white !border !border-gray-200 !rounded-lg"
              nodeColor={(n) => NODE_META[(n.type as NodeKind) ?? 'messageNode']?.accent ?? '#94a3b8'}
              maskColor="rgba(241,245,249,0.7)"
            />
          </ReactFlow>
          </CanvasUiContext.Provider>
        </div>

        {/* Inspetor */}
        {!expanded && (
          <Card className="border-gray-200 h-fit sticky top-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center justify-between">
                <span>
                  {selectedNode
                    ? NODE_META[selectedNode.type as NodeKind]?.label
                    : 'Nenhum bloco selecionado'}
                </span>
                {selectedNode && selectedNode.type !== 'startNode' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-red-600 hover:bg-red-50"
                    onClick={() => removeNode(selectedNode.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!selectedNode ? (
                <div className="text-xs text-gray-500 space-y-2">
                  <p>Clique num bloco do quadro para configurá-lo.</p>
                  <div className="pt-2 border-t space-y-1.5">
                    <p className="font-medium text-gray-700">Atalhos</p>
                    <p>· Clique numa <strong>ligação</strong> para removê-la</p>
                    <p>· <strong>Delete</strong> remove o bloco selecionado</p>
                    <p>· Passe o mouse num bloco e use o <strong>×</strong></p>
                    <p>· Arraste de uma bolinha à outra para ligar</p>
                  </div>
                </div>
              ) : selectedNode.type === 'startNode' ? (
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs">Por onde os contatos entram</Label>
                    <Select
                      value={entrySource}
                      onValueChange={(v) => setEntrySource(v as EntrySource)}
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="form">Só pelo formulário</SelectItem>
                        <SelectItem value="webhook">Só por webhook</SelectItem>
                        <SelectItem value="both">Formulário e webhook</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-gray-500 mt-1">
                      As duas portas criam o contato no mesmo grupo do funil, sem duplicar
                      quem já está dentro.
                    </p>
                  </div>

                  {entrySource !== 'webhook' && formUrl && (
                    <div>
                      <Label className="text-[11px] text-gray-500">Endereço do formulário</Label>
                      <div className="flex gap-1 mt-0.5">
                        <Input readOnly value={formUrl} className="h-7 text-[10px] font-mono" />
                        <Button
                          type="button" size="icon" variant="outline" className="h-7 w-7 shrink-0"
                          onClick={() => {
                            navigator.clipboard.writeText(formUrl);
                            toast.success('Link copiado');
                          }}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {entrySource !== 'form' && webhookUrl && (
                    <div>
                      <Label className="text-[11px] text-gray-500">Endereço do webhook</Label>
                      <div className="flex gap-1 mt-0.5">
                        <Input readOnly value={webhookUrl} className="h-7 text-[10px] font-mono" />
                        <Button
                          type="button" size="icon" variant="outline" className="h-7 w-7 shrink-0"
                          onClick={() => {
                            navigator.clipboard.writeText(webhookUrl);
                            toast.success('Webhook copiado');
                          }}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-gray-500 pt-2 border-t">
                    Ligue este bloco ao primeiro passo da automação.
                  </p>
                </div>
              ) : selectedNode.type === 'messageNode' ? (
                <>
                  <div>
                    <Label htmlFor="node-message" className="text-xs">Texto do SMS</Label>
                    <Textarea
                      id="node-message"
                      ref={messageRef}
                      rows={6}
                      value={String(selectedNode.data?.message ?? '')}
                      onChange={(e) => updateSelected({ message: e.target.value })}
                      placeholder="Olá {nome}, obrigado por se inscrever!"
                      className="text-xs"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">
                      {String(selectedNode.data?.message ?? '').length} caracteres
                      {' · '}
                      {Math.max(1, Math.ceil(String(selectedNode.data?.message ?? '').length / 160))} SMS
                    </p>
                  </div>

                  {availableVariables.length > 0 && (
                    <div>
                      <Label className="text-xs text-gray-500">Inserir dado do formulário</Label>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {availableVariables.map((v) => (
                          <Button
                            key={v}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 text-[11px] font-mono px-1.5"
                            onClick={() => insertVariable(v)}
                          >
                            {`{${v}}`}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <BlockScheduleEditor
                    value={selectedNode.data?.schedule as BlockSchedule | undefined}
                    onChange={(schedule) => updateSelected({ schedule })}
                  />
                </>
              ) : selectedNode.type === 'newContactNode' ? (
                <>
                  <div>
                    <Label className="text-xs">O que este bloco pergunta</Label>
                    <Select
                      value={String(selectedNode.data?.operator ?? 'is_not_contact')}
                      onValueChange={(v) => updateSelected({ operator: v })}
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="is_not_contact">Ainda não é meu contato</SelectItem>
                        <SelectItem value="is_contact">Já é meu contato</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <p className="rounded border border-teal-200 bg-teal-50 px-2 py-1.5 text-[11px] text-teal-900">
                    Olha o telemóvel de quem entrou e procura na sua base de
                    contatos. Não usa campo do formulário.
                    {String(selectedNode.data?.operator ?? 'is_not_contact') === 'is_contact'
                      ? ' Quem já é contato segue pelo SIM.'
                      : ' Quem é novo segue pelo SIM; quem já está na base sai pelo NÃO.'}
                  </p>

                  <Alert className="py-2">
                    <Info className="h-3.5 w-3.5" />
                    <AlertDescription className="text-[11px]">
                      Para falar só com quem é novo, ligue a bolinha verde (SIM)
                      à mensagem e deixe a vermelha (NÃO) sem ligação — quem já
                      é contato termina ali, sem gastar crédito.
                    </AlertDescription>
                  </Alert>
                </>
              ) : selectedNode.type === 'delayNode' ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="node-amount" className="text-xs">Aguardar</Label>
                      <Input
                        id="node-amount"
                        type="number"
                        min={0}
                        className="text-xs"
                        value={String(selectedNode.data?.amount ?? 1)}
                        onChange={(e) => updateSelected({ amount: Number(e.target.value) })}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Unidade</Label>
                      <Select
                        value={String(selectedNode.data?.unit ?? 'hours')}
                        onValueChange={(v) => updateSelected({ unit: v })}
                      >
                        <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="seconds">Segundos</SelectItem>
                          <SelectItem value="minutes">Minutos</SelectItem>
                          <SelectItem value="hours">Horas</SelectItem>
                          <SelectItem value="days">Dias</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    {[
                      { a: 30, u: 'seconds', l: '30 s' },
                      { a: 5, u: 'minutes', l: '5 min' },
                      { a: 1, u: 'hours', l: '1 h' },
                      { a: 24, u: 'hours', l: '1 dia' },
                      { a: 3, u: 'days', l: '3 dias' },
                    ].map((preset) => (
                      <Button
                        key={preset.l}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px]"
                        onClick={() => updateSelected({ amount: preset.a, unit: preset.u })}
                      >
                        {preset.l}
                      </Button>
                    ))}
                  </div>
                  <p className="text-[11px] text-gray-500">
                    A espera conta a partir do bloco anterior. A hora exata do envio
                    é a regra do bloco de mensagem seguinte.
                  </p>
                </>
              ) : (
                <>
                  {!['is_contact', 'is_not_contact']
                    .includes(String(selectedNode.data?.operator ?? '')) && (
                  <div>
                    <Label htmlFor="node-field" className="text-xs">Campo a verificar</Label>
                    {/* Sempre digitável: o campo pode vir de um webhook que
                        ainda não enviou nada, e aí a lista está vazia. */}
                    <Input
                      id="node-field"
                      className="text-xs"
                      value={String(selectedNode.data?.field ?? '')}
                      onChange={(e) => updateSelected({ field: e.target.value })}
                      placeholder="nome, cidade, pedido.valor…"
                    />
                    {availableVariables.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {availableVariables.map((v) => (
                          <Button
                            key={v}
                            type="button"
                            size="sm"
                            variant={selectedNode.data?.field === v ? 'default' : 'outline'}
                            className="h-6 px-1.5 font-mono text-[10px]"
                            onClick={() => updateSelected({ field: v })}
                          >
                            {v}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  <div>
                    <Label className="text-xs">Teste</Label>
                    <Select
                      value={String(selectedNode.data?.operator ?? 'not_empty')}
                      onValueChange={(v) => updateSelected({ operator: v })}
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="is_not_contact">Ainda não é meu contato</SelectItem>
                        <SelectItem value="is_contact">Já é meu contato</SelectItem>
                        <SelectItem value="not_empty">Está preenchido</SelectItem>
                        <SelectItem value="empty">Está vazio</SelectItem>
                        <SelectItem value="equals">É igual a</SelectItem>
                        <SelectItem value="not_equals">É diferente de</SelectItem>
                        <SelectItem value="contains">Contém</SelectItem>
                        <SelectItem value="not_contains">Não contém</SelectItem>
                        <SelectItem value="starts_with">Começa por</SelectItem>
                        <SelectItem value="gt">É maior que (número)</SelectItem>
                        <SelectItem value="lt">É menor que (número)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {!['not_empty', 'empty', 'is_contact', 'is_not_contact']
                    .includes(String(selectedNode.data?.operator ?? 'not_empty')) && (
                    <div>
                      <Label htmlFor="node-value" className="text-xs">Valor de comparação</Label>
                      <Input
                        id="node-value"
                        className="text-xs"
                        value={String(selectedNode.data?.value ?? '')}
                        onChange={(e) => updateSelected({ value: e.target.value })}
                        placeholder="Luanda, 50000, VIP…"
                      />
                    </div>
                  )}

                  {/* Lê a regra em voz alta, para não restar dúvida */}
                  {['is_contact', 'is_not_contact']
                    .includes(String(selectedNode.data?.operator ?? '')) ? (
                    <p className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] text-blue-900">
                      Se o telemóvel de quem entrou{' '}
                      <strong>{OPERADOR_TEXTO[String(selectedNode.data?.operator)]}</strong>,
                      segue pelo <strong className="text-green-700">SIM</strong>.
                      Senão, pelo <strong className="text-red-700">NÃO</strong>.
                      Não usa campo do formulário: pergunta direto à sua base.
                    </p>
                  ) : (
                  <p className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] text-blue-900">
                    Se <strong>{String(selectedNode.data?.field ?? '(escolha o campo)')}</strong>{' '}
                    {OPERADOR_TEXTO[String(selectedNode.data?.operator ?? 'not_empty')] ?? ''}
                    {!['not_empty', 'empty'].includes(String(selectedNode.data?.operator ?? 'not_empty'))
                      && <> <strong>{String(selectedNode.data?.value ?? '…')}</strong></>}
                    , segue pelo <strong className="text-green-700">SIM</strong>.
                    Senão, pelo <strong className="text-red-700">NÃO</strong>.
                  </p>
                  )}

                  <Alert className="py-2">
                    <Info className="h-3.5 w-3.5" />
                    <AlertDescription className="text-[11px]">
                      Ligue a bolinha verde (SIM) e a vermelha (NÃO) a blocos
                      diferentes. Um lado sem ligação encerra o fluxo ali.
                    </AlertDescription>
                  </Alert>
                </>
              )}

              <div className="pt-3 border-t space-y-2">
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>{messageCount} mensagem(ns)</span>
                  <span className="flex items-center gap-1">
                    <Link2Off className="h-3 w-3" />
                    {edges.length} ligação(ões)
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={templatesOpen} onOpenChange={setTemplatesOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Modelos de automação</DialogTitle>
            <DialogDescription>
              Aplique um modelo e ajuste os textos. Substitui o fluxo atual.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            {FUNNEL_TEMPLATES.map((template) => {
              const preview = template.build('TB');
              const mensagens = preview.nodes.filter((n) => n.type === 'messageNode').length;
              const esperas = preview.nodes.filter((n) => n.type === 'delayNode').length;
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => applyTemplate(template.id)}
                  className="text-left p-4 rounded-xl border-2 border-gray-200 hover:border-blue-500 hover:bg-blue-50/40 transition-all"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-2xl leading-none">{template.badge}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm">{template.name}</p>
                        <Badge variant="secondary" className="text-[10px]">
                          {template.category}
                        </Badge>
                      </div>
                      <p className="text-xs text-gray-600 mt-0.5">{template.description}</p>
                      <p className="text-[11px] text-gray-400 mt-1.5">
                        {mensagens} mensagem(ns) · {esperas} espera(s)
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Limpar todo o fluxo?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os blocos e ligações são removidos, ficando apenas a entrada.
              As alterações só valem depois de salvar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={clearCanvas}>Limpar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function FunnelCanvas(props: FunnelCanvasProps) {
  return (
    <ReactFlowProvider>
      <FunnelCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
