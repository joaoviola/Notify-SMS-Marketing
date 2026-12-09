// Editor do funil em canvas: arrasta blocos da paleta, liga um ao outro e
// configura cada etapa. É o mesmo modelo de automação visual do FioChat/Smart SMS.

import { useCallback, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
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
import {
  MessageSquare, Timer, GitBranch, Play, Trash2, Save, Loader2, MousePointerClick,
} from "lucide-react";
import { toast } from "sonner";
import type { CanvasEdge, CanvasNode, FunnelCanvas as CanvasData } from "@/services/funnelApi";

// ---------------------------------------------------------------------------
// Blocos
// ---------------------------------------------------------------------------

const NODE_META = {
  startNode: { label: "Entrada", icon: Play, color: "bg-green-500", hint: "Quem preenche o formulário entra por aqui" },
  messageNode: { label: "Mensagem", icon: MessageSquare, color: "bg-blue-500", hint: "Envia um SMS" },
  delayNode: { label: "Espera", icon: Timer, color: "bg-amber-500", hint: "Aguarda antes do próximo passo" },
  conditionNode: { label: "Condição", icon: GitBranch, color: "bg-purple-500", hint: "Divide o caminho conforme um dado" },
} as const;

type NodeKind = keyof typeof NODE_META;

function NodeShell({
  kind, children, selected,
}: { kind: NodeKind; children: React.ReactNode; selected?: boolean }) {
  const meta = NODE_META[kind];
  const Icon = meta.icon;

  return (
    <div
      className={`rounded-lg border-2 bg-white shadow-md min-w-[190px] max-w-[230px] transition-all ${
        selected ? 'border-blue-500 shadow-lg' : 'border-gray-200'
      }`}
    >
      <div className={`${meta.color} text-white px-3 py-1.5 rounded-t-md flex items-center gap-2`}>
        <Icon className="h-3.5 w-3.5" />
        <span className="text-xs font-semibold">{meta.label}</span>
      </div>
      <div className="px-3 py-2 text-xs text-gray-700">{children}</div>
    </div>
  );
}

function StartNode({ selected }: NodeProps) {
  return (
    <NodeShell kind="startNode" selected={selected}>
      <p className="text-gray-500">Entrada do formulário</p>
      <Handle type="source" position={Position.Bottom} className="!bg-green-500" />
    </NodeShell>
  );
}

function MessageNode({ data, selected }: NodeProps) {
  const message = String(data?.message ?? '');
  return (
    <NodeShell kind="messageNode" selected={selected}>
      <Handle type="target" position={Position.Top} className="!bg-blue-500" />
      <p className={message ? "line-clamp-3" : "text-gray-400 italic"}>
        {message || "clique para escrever a mensagem"}
      </p>
      <Handle type="source" position={Position.Bottom} className="!bg-blue-500" />
    </NodeShell>
  );
}

function DelayNode({ data, selected }: NodeProps) {
  const amount = Number(data?.amount ?? 1);
  const unit = String(data?.unit ?? 'hours');
  const unitLabel = unit === 'minutes' ? 'minuto(s)' : unit === 'hours' ? 'hora(s)' : 'dia(s)';
  return (
    <NodeShell kind="delayNode" selected={selected}>
      <Handle type="target" position={Position.Top} className="!bg-amber-500" />
      <p>Aguardar <strong>{amount} {unitLabel}</strong></p>
      <Handle type="source" position={Position.Bottom} className="!bg-amber-500" />
    </NodeShell>
  );
}

function ConditionNode({ data, selected }: NodeProps) {
  const field = String(data?.field ?? '');
  const operator = String(data?.operator ?? 'not_empty');
  const opLabel = operator === 'equals' ? 'é igual a'
    : operator === 'contains' ? 'contém' : 'está preenchido';
  return (
    <NodeShell kind="conditionNode" selected={selected}>
      <Handle type="target" position={Position.Top} className="!bg-purple-500" />
      <p>
        <strong>{field || 'campo'}</strong> {opLabel}
        {operator !== 'not_empty' && <> <strong>{String(data?.value ?? '')}</strong></>}
      </p>
      <div className="flex justify-between text-[10px] text-gray-500 mt-2">
        <span>sim ↙</span><span>↘ não</span>
      </div>
      <Handle
        type="source" position={Position.Bottom} id="yes"
        style={{ left: '25%' }} className="!bg-green-500"
      />
      <Handle
        type="source" position={Position.Bottom} id="no"
        style={{ left: '75%' }} className="!bg-red-500"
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
  const wrapperRef = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    (canvas.nodes ?? []) as unknown as Node[],
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    (canvas.edges ?? []) as unknown as Edge[],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) => addEdge({ ...connection, animated: true }, eds));
    },
    [setEdges],
  );

  // Arrastar da paleta para o canvas
  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const kind = event.dataTransfer.getData('application/funnel-node') as NodeKind;
      if (!kind || !NODE_META[kind]) return;

      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });

      const defaults: Record<string, Record<string, unknown>> = {
        messageNode: { message: '' },
        delayNode: { amount: 1, unit: 'hours' },
        conditionNode: { field: 'nome', operator: 'not_empty', value: '' },
        startNode: {},
      };

      const id = `${kind}-${Date.now()}-${Math.round(Math.random() * 1000)}`;
      setNodes((nds) => [
        ...nds,
        { id, type: kind, position, data: defaults[kind] ?? {} } as Node,
      ]);
      setSelectedId(id);
    },
    [screenToFlowPosition, setNodes],
  );

  const updateSelected = (patch: Record<string, unknown>) => {
    if (!selectedId) return;
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } } : n)),
    );
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    if (selectedNode?.type === 'startNode') {
      toast.error("O bloco de entrada não pode ser removido.");
      return;
    }
    setNodes((nds) => nds.filter((n) => n.id !== selectedId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedId && e.target !== selectedId));
    setSelectedId(null);
  };

  const handleSave = () => {
    const hasStart = nodes.some((n) => n.type === 'startNode');
    if (!hasStart) {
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

    onSave({
      nodes: nodes as unknown as CanvasNode[],
      edges: edges as unknown as CanvasEdge[],
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[180px_1fr_280px]">
      {/* Paleta */}
      <Card className="border-0 shadow-sm h-fit">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <MousePointerClick className="h-4 w-4 text-blue-600" />
            Blocos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(Object.keys(NODE_META) as NodeKind[])
            .filter((kind) => kind !== 'startNode')
            .map((kind) => {
              const meta = NODE_META[kind];
              const Icon = meta.icon;
              return (
                <div
                  key={kind}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/funnel-node', kind);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  className="flex items-center gap-2 p-2 rounded-lg border bg-white cursor-grab active:cursor-grabbing hover:border-blue-400 hover:shadow transition-all"
                  title={meta.hint}
                >
                  <div className={`${meta.color} p-1.5 rounded text-white`}>
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="text-xs font-medium">{meta.label}</span>
                </div>
              );
            })}
          <p className="text-[11px] text-gray-500 pt-2 border-t">
            Arraste um bloco para o quadro e ligue a bolinha de baixo à bolinha de cima do
            bloco seguinte.
          </p>
        </CardContent>
      </Card>

      {/* Canvas */}
      <div
        ref={wrapperRef}
        className="h-[560px] rounded-lg border bg-gray-50 overflow-hidden"
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
        onDrop={onDrop}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => setSelectedId(node.id)}
          onPaneClick={() => setSelectedId(null)}
          nodeTypes={nodeTypes}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background />
          <Controls />
          <MiniMap pannable zoomable className="!bg-white" />
        </ReactFlow>
      </div>

      {/* Inspetor */}
      <Card className="border-0 shadow-sm h-fit">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            {selectedNode ? `Configurar: ${NODE_META[selectedNode.type as NodeKind]?.label}` : 'Bloco'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {!selectedNode ? (
            <p className="text-xs text-gray-500">
              Clique num bloco do quadro para configurá-lo.
            </p>
          ) : selectedNode.type === 'startNode' ? (
            <p className="text-xs text-gray-500">
              Toda pessoa que preenche o formulário começa por aqui. Ligue este bloco ao
              primeiro passo da automação.
            </p>
          ) : selectedNode.type === 'messageNode' ? (
            <>
              <div>
                <Label htmlFor="node-message" className="text-xs">Texto do SMS</Label>
                <Textarea
                  id="node-message"
                  rows={5}
                  value={String(selectedNode.data?.message ?? '')}
                  onChange={(e) => updateSelected({ message: e.target.value })}
                  placeholder="Olá {nome}, obrigado por se inscrever!"
                  className="text-xs"
                />
              </div>
              {availableVariables.length > 0 && (
                <div>
                  <Label className="text-xs text-gray-500">Variáveis do formulário</Label>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {availableVariables.map((v) => (
                      <Button
                        key={v}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px] font-mono px-1.5"
                        onClick={() => updateSelected({
                          message: `${String(selectedNode.data?.message ?? '')}{${v}}`,
                        })}
                      >
                        {`{${v}}`}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <Label htmlFor="node-sender" className="text-xs">
                  Remetente (opcional)
                </Label>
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
              <p className="text-[11px] text-gray-500">
                Se a espera cair fora da janela de horário do funil, o envio escorrega
                para a próxima janela permitida.
              </p>
            </>
          ) : (
            <>
              <div>
                <Label htmlFor="node-field" className="text-xs">Campo do formulário</Label>
                <Input
                  id="node-field"
                  className="text-xs"
                  value={String(selectedNode.data?.field ?? '')}
                  onChange={(e) => updateSelected({ field: e.target.value })}
                  placeholder="nome"
                />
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
              <p className="text-[11px] text-gray-500">
                Ligue a saída verde (sim) e a vermelha (não) a blocos diferentes.
              </p>
            </>
          )}

          {selectedNode && selectedNode.type !== 'startNode' && (
            <Button
              variant="outline"
              size="sm"
              className="w-full text-red-600"
              onClick={deleteSelected}
            >
              <Trash2 className="h-3 w-3 mr-1" />
              Remover bloco
            </Button>
          )}

          <div className="pt-3 border-t space-y-2">
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{nodes.length} bloco(s)</span>
              <Badge variant="outline" className="text-[10px]">{edges.length} ligação(ões)</Badge>
            </div>
            <Button onClick={handleSave} disabled={saving} className="w-full">
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Salvar automação
            </Button>
          </div>
        </CardContent>
      </Card>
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
