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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Maximize2, Minimize2, Eraser, Info, X, Link2Off, Wand2,
} from "lucide-react";
import { toast } from "sonner";
import type { CanvasEdge, CanvasNode, FunnelCanvas as CanvasData } from "@/services/funnelApi";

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
    hint: "Divide o caminho conforme um dado",
  },
} as const;

type NodeKind = keyof typeof NODE_META;

const NODE_DEFAULTS: Record<NodeKind, Record<string, unknown>> = {
  startNode: {},
  messageNode: { message: "" },
  delayNode: { amount: 1, unit: "hours" },
  conditionNode: { field: "nome", operator: "not_empty", value: "" },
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

function StartNode({ selected }: NodeProps) {
  return (
    <NodeShell kind="startNode" selected={selected}>
      <p className="text-gray-500">Inscrição no formulário</p>
      <Handle type="source" position={Position.Bottom} style={handleStyle(NODE_META.startNode.accent)} />
    </NodeShell>
  );
}

function MessageNode({ data, selected }: NodeProps) {
  const message = String(data?.message ?? '');
  return (
    <NodeShell kind="messageNode" selected={selected} onDelete={data?.onDelete as () => void}>
      <Handle type="target" position={Position.Top} style={handleStyle(NODE_META.messageNode.accent)} />
      {message ? (
        <p className="line-clamp-3 leading-relaxed">{message}</p>
      ) : (
        <p className="text-amber-600 italic">clique e escreva a mensagem</p>
      )}
      <Handle type="source" position={Position.Bottom} style={handleStyle(NODE_META.messageNode.accent)} />
    </NodeShell>
  );
}

function DelayNode({ data, selected }: NodeProps) {
  const amount = Number(data?.amount ?? 1);
  const unit = String(data?.unit ?? 'hours');
  const label = unit === 'minutes' ? 'minuto' : unit === 'hours' ? 'hora' : 'dia';
  return (
    <NodeShell kind="delayNode" selected={selected} onDelete={data?.onDelete as () => void}>
      <Handle type="target" position={Position.Top} style={handleStyle(NODE_META.delayNode.accent)} />
      <p>
        Aguardar <strong>{amount} {label}{amount === 1 ? '' : 's'}</strong>
      </p>
      <Handle type="source" position={Position.Bottom} style={handleStyle(NODE_META.delayNode.accent)} />
    </NodeShell>
  );
}

function ConditionNode({ data, selected }: NodeProps) {
  const field = String(data?.field ?? '');
  const operator = String(data?.operator ?? 'not_empty');
  const opLabel = operator === 'equals' ? 'é igual a'
    : operator === 'contains' ? 'contém' : 'está preenchido';
  return (
    <NodeShell kind="conditionNode" selected={selected} onDelete={data?.onDelete as () => void}>
      <Handle type="target" position={Position.Top} style={handleStyle(NODE_META.conditionNode.accent)} />
      <p className="leading-relaxed">
        <strong>{field || 'campo'}</strong> {opLabel}
        {operator !== 'not_empty' && <> <strong>{String(data?.value ?? '')}</strong></>}
      </p>
      <div className="flex justify-between text-[10px] font-semibold mt-2 px-1">
        <span className="text-green-600">SIM</span>
        <span className="text-red-500">NÃO</span>
      </div>
      <Handle
        type="source" position={Position.Bottom} id="yes"
        style={{ ...handleStyle('#16a34a'), left: '28%' }}
      />
      <Handle
        type="source" position={Position.Bottom} id="no"
        style={{ ...handleStyle('#ef4444'), left: '72%' }}
      />
    </NodeShell>
  );
}

const nodeTypes = {
  startNode: StartNode,
  messageNode: MessageNode,
  delayNode: DelayNode,
  conditionNode: ConditionNode,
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
  onSave: (canvas: CanvasData) => void;
  saving?: boolean;
}

function FunnelCanvasInner({ canvas, availableVariables, onSave, saving }: FunnelCanvasProps) {
  const { screenToFlowPosition, fitView } = useReactFlow();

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
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const markDirty = () => setDirty(true);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId],
  );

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
  const nodesWithHandlers = useMemo(
    () => nodes.map((n) => (
      n.type === 'startNode'
        ? n
        : { ...n, data: { ...n.data, onDelete: () => removeNode(n.id) } }
    )),
    [nodes, removeNode],
  );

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
      const position = anchor
        ? { x: anchor.position.x, y: anchor.position.y + 170 }
        : { x: 280, y: 60 };

      return [...nds, { id, type: kind, position, data: { ...NODE_DEFAULTS[kind] } } as Node];
    });

    // Liga automaticamente: montar a sequência fica a um clique por etapa
    setEdges((eds) => {
      const anchorId = selectedId ?? nodes[nodes.length - 1]?.id;
      if (!anchorId) return eds;

      const anchorNode = nodes.find((n) => n.id === anchorId);
      // Condição tem duas saídas: o usuário escolhe manualmente qual ligar
      if (anchorNode?.type === 'conditionNode') return eds;
      if (eds.some((e) => e.source === anchorId && !e.sourceHandle)) return eds;

      return [...eds, { id: `e-${anchorId}-${id}`, source: anchorId, target: id }];
    });

    setSelectedId(id);
    markDirty();
    setTimeout(() => fitView({ duration: 300, padding: 0.2 }), 60);
  }, [selectedId, nodes, setNodes, setEdges, fitView]);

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

  const clearCanvas = () => {
    const start = nodes.find((n) => n.type === 'startNode');
    setNodes(start ? [{ ...start, position: { x: 280, y: 60 } }] : []);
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

    // Remove o callback antes de persistir: é função, não dado
    const clean = nodes.map((n) => {
      const { onDelete, ...data } = n.data as Record<string, unknown>;
      return { ...n, data };
    });

    onSave({
      nodes: clean as unknown as CanvasNode[],
      edges: edges as unknown as CanvasEdge[],
    });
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
          <AlertDescription>
            Clique em <strong>Mensagem</strong> acima para adicionar o primeiro SMS — ele
            já entra ligado ao bloco de entrada. Depois use <strong>Espera</strong> para dar
            intervalo entre as mensagens. Selecione um bloco para escrever o texto no painel
            à direita.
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
          <ReactFlow
            nodes={nodesWithHandlers}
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
                <p className="text-xs text-gray-500">
                  Toda pessoa que preenche o formulário começa por aqui. Ligue este bloco
                  ao primeiro passo da automação.
                </p>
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

                  <div>
                    <Label htmlFor="node-sender" className="text-xs">Remetente (opcional)</Label>
                    <Input
                      id="node-sender"
                      className="text-xs"
                      value={String(selectedNode.data?.sender_name ?? '')}
                      onChange={(e) => updateSelected({ sender_name: e.target.value })}
                      placeholder="usa o remetente do funil"
                    />
                  </div>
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
                          <SelectItem value="minutes">Minutos</SelectItem>
                          <SelectItem value="hours">Horas</SelectItem>
                          <SelectItem value="days">Dias</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex gap-1 flex-wrap">
                    {[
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
                    Se a espera cair fora da janela de horário do funil, o envio escorrega
                    para a próxima janela permitida.
                  </p>
                </>
              ) : (
                <>
                  <div>
                    <Label htmlFor="node-field" className="text-xs">Campo do formulário</Label>
                    {availableVariables.length > 0 ? (
                      <Select
                        value={String(selectedNode.data?.field ?? '')}
                        onValueChange={(v) => updateSelected({ field: v })}
                      >
                        <SelectTrigger id="node-field" className="text-xs">
                          <SelectValue placeholder="Escolha o campo" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableVariables.map((v) => (
                            <SelectItem key={v} value={v}>{v}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id="node-field"
                        className="text-xs"
                        value={String(selectedNode.data?.field ?? '')}
                        onChange={(e) => updateSelected({ field: e.target.value })}
                      />
                    )}
                  </div>
                  <div>
                    <Label className="text-xs">Condição</Label>
                    <Select
                      value={String(selectedNode.data?.operator ?? 'not_empty')}
                      onValueChange={(v) => updateSelected({ operator: v })}
                    >
                      <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="not_empty">Está preenchido</SelectItem>
                        <SelectItem value="equals">É igual a</SelectItem>
                        <SelectItem value="contains">Contém</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {selectedNode.data?.operator !== 'not_empty' && (
                    <div>
                      <Label htmlFor="node-value" className="text-xs">Valor</Label>
                      <Input
                        id="node-value"
                        className="text-xs"
                        value={String(selectedNode.data?.value ?? '')}
                        onChange={(e) => updateSelected({ value: e.target.value })}
                      />
                    </div>
                  )}
                  <Alert className="py-2">
                    <Info className="h-3.5 w-3.5" />
                    <AlertDescription className="text-[11px]">
                      Ligue a bolinha verde (SIM) e a vermelha (NÃO) a blocos diferentes.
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
