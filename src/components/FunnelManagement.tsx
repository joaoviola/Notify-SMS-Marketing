// Automações: lista de funis e editor completo de um funil.
//
// Um funil junta três coisas: um formulário público que capta contatos, um
// canvas de blocos que define a sequência de mensagens, e regras de quando
// a automação pode disparar.

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Workflow, Plus, ArrowLeft, Play, Pause, Trash2, Loader2, Users,
  Send, CheckCircle2, XCircle, Clock, RefreshCw, Zap, Calendar, ShieldAlert, ShieldCheck, AlertTriangle,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listFunnels, createFunnel, updateFunnel, deleteFunnel, getFunnel,
  getFunnelStats, listFunnelRuns, listFunnelSubmissions, processFunnels,
  cancelFunnelRuns, getFunnelFormUrl, getFunnelWebhookUrl, getFunnelDeliveryStats,
  type Funnel, type FunnelStatus,
} from "@/services/funnelApi";
import { getApprovedSenders } from "@/services/smsApi";
import { FunnelCanvas } from "./funnel/FunnelCanvas";
import { FunnelFormBuilder } from "./funnel/FunnelFormBuilder";
import { FunnelContacts } from "./funnel/FunnelContacts";

const STATUS_META: Record<FunnelStatus, { label: string; className: string }> = {
  draft: { label: "Rascunho", className: "bg-gray-200 text-gray-800" },
  active: { label: "Ativo", className: "bg-green-100 text-green-800" },
  paused: { label: "Pausado", className: "bg-yellow-100 text-yellow-800" },
  archived: { label: "Arquivado", className: "bg-gray-100 text-gray-500" },
};

const WEEKDAYS = [
  { value: 0, label: 'Dom' }, { value: 1, label: 'Seg' }, { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' }, { value: 4, label: 'Qui' }, { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
];

/** ISO para o formato do input datetime-local, no fuso local. */
function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// ---------------------------------------------------------------------------
// Lista de funis
// ---------------------------------------------------------------------------

function FunnelList({ onOpen }: { onOpen: (id: string) => void }) {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });
  const [pendingDelete, setPendingDelete] = useState<Funnel | null>(null);

  const { data: funnels = [], isLoading } = useQuery({
    queryKey: ['funnels'],
    queryFn: listFunnels,
    refetchInterval: 60000,
  });

  const createMutation = useMutation({
    mutationFn: () => createFunnel(form.name.trim(), form.description.trim() || undefined),
    onSuccess: (funnel) => {
      toast.success(`Funil "${funnel.name}" criado. Um grupo de contatos com o mesmo nome foi gerado.`);
      setCreateOpen(false);
      setForm({ name: "", description: "" });
      queryClient.invalidateQueries({ queryKey: ['funnels'] });
      queryClient.invalidateQueries({ queryKey: ['contactGroups'] });
      onOpen(funnel.id);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFunnel(id),
    onSuccess: () => {
      toast.success("Funil removido.");
      queryClient.invalidateQueries({ queryKey: ['funnels'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const processMutation = useMutation({
    mutationFn: processFunnels,
    onSuccess: (result) => {
      if (result.processed === 0) {
        toast.info("Nenhuma automação pendente no momento.");
      } else {
        toast.success(`${result.processed} execução(ões) processada(s), ${result.failed} com falha.`);
      }
      queryClient.invalidateQueries({ queryKey: ['funnels'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Automações</h1>
          <p className="text-gray-600 mt-1">
            Funis multietapa com formulário público e disparo automático
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => processMutation.mutate()}
            disabled={processMutation.isPending}
          >
            {processMutation.isPending
              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              : <Zap className="h-4 w-4 mr-2" />}
            Processar agora
          </Button>
          <Button
            onClick={() => setCreateOpen(true)}
            className="marca-botao"
          >
            <Plus className="h-4 w-4 mr-2" />
            Novo funil
          </Button>
        </div>
      </div>

      <Alert>
        <Workflow className="h-4 w-4" />
        <AlertTitle>Como funciona</AlertTitle>
        <AlertDescription>
          Cada funil gera um formulário com link e QR code. Quem preenche entra no grupo
          de contatos com o nome do funil e começa a receber a sequência que você montou
          no canvas. O disparo acontece no servidor — <strong>não precisa estar com a
          plataforma aberta</strong>, basta o funil estar ativo, o remetente aprovado e
          haver crédito.
        </AlertDescription>
      </Alert>

      {isLoading ? (
        <div className="py-12 text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" />
        </div>
      ) : funnels.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-14">
            <Workflow className="h-12 w-12 text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhuma automação ainda</h3>
            <p className="text-gray-500 text-center max-w-md mb-4">
              Crie um funil para captar contatos por formulário e enviar uma sequência de
              mensagens automaticamente.
            </p>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Criar o primeiro funil
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {funnels.map((funnel) => (
            <Card
              key={funnel.id}
              className="border-0 shadow-lg hover:shadow-xl transition-all cursor-pointer"
              onClick={() => onOpen(funnel.id)}
            >
              <CardHeader className="pb-3">
                <CardTitle className="flex items-start justify-between gap-2 text-base">
                  <span className="truncate">{funnel.name}</span>
                  <Badge className={STATUS_META[funnel.status].className}>
                    {STATUS_META[funnel.status].label}
                  </Badge>
                </CardTitle>
                {funnel.description && (
                  <CardDescription className="line-clamp-2">{funnel.description}</CardDescription>
                )}
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between text-sm text-gray-600">
                  <span className="flex items-center gap-1">
                    <Workflow className="h-3 w-3" />
                    {funnel.canvas?.nodes?.length ?? 0} bloco(s)
                  </span>
                  <span className="font-mono text-xs text-gray-400">/{funnel.slug}</span>
                </div>
                <div className="flex gap-2 mt-3" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => onOpen(funnel.id)}>
                    Abrir
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setPendingDelete(funnel)}>
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo funil de automação</DialogTitle>
            <DialogDescription>
              O nome vira o grupo de contatos e o endereço do formulário público.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="funnel-name">Nome do funil</Label>
              <Input
                id="funnel-name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Sorteio de Natal"
              />
            </div>
            <div>
              <Label htmlFor="funnel-desc">Descrição (opcional)</Label>
              <Textarea
                id="funnel-desc"
                rows={2}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Campanha de captação para o sorteio de fim de ano"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button
              disabled={createMutation.isPending}
              onClick={() => {
                if (!form.name.trim()) return toast.error("Informe o nome do funil");
                createMutation.mutate();
              }}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir "{pendingDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              O formulário deixa de funcionar e as execuções em andamento são canceladas.
              O grupo de contatos e os contatos captados permanecem.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
              setPendingDelete(null);
            }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor de um funil
// ---------------------------------------------------------------------------

function FunnelEditor({ funnelId, onBack }: { funnelId: string; onBack: () => void }) {
  const queryClient = useQueryClient();

  const { data: funnel, isLoading } = useQuery({
    queryKey: ['funnel', funnelId],
    queryFn: () => getFunnel(funnelId),
  });

  const { data: stats } = useQuery({
    queryKey: ['funnel-stats', funnelId],
    queryFn: () => getFunnelStats(funnelId),
    refetchInterval: 15000,
  });

  const { data: runs = [] } = useQuery({
    queryKey: ['funnel-runs', funnelId],
    queryFn: () => listFunnelRuns(funnelId),
    refetchInterval: 15000,
  });

  const { data: submissions = [] } = useQuery({
    queryKey: ['funnel-submissions', funnelId],
    queryFn: () => listFunnelSubmissions(funnelId),
    refetchInterval: 15000,
  });

  const { data: senders = [] } = useQuery({
    queryKey: ['approved-senders'],
    queryFn: getApprovedSenders,
  });

  const invalidate = () => {
    ['funnel', 'funnels', 'funnel-stats', 'funnel-runs'].forEach((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }));
  };

  const saveMutation = useMutation({
    mutationFn: (updates: Partial<Funnel>) => updateFunnel(funnelId, updates),
    onSuccess: () => { toast.success("Funil salvo."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancelRunsMutation = useMutation({
    mutationFn: () => cancelFunnelRuns(funnelId),
    onSuccess: (count) => {
      toast.success(`${count} execução(ões) cancelada(s).`);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Variáveis disponíveis nas mensagens: as chaves do formulário
  const variables = useMemo(
    () => (funnel?.form_fields ?? []).map((f) => f.key).filter(Boolean),
    [funnel?.form_fields],
  );

  if (isLoading || !funnel) {
    return (
      <div className="py-16 text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" />
      </div>
    );
  }

  const noSenders = senders.length === 0;
  const hasMessageNode = (funnel.canvas?.nodes ?? []).some((n) => n.type === 'messageNode');
  const canActivate = !noSenders && hasMessageNode && Boolean(funnel.sender_name);

  const statCards = [
    { label: "Inscrições", value: stats?.submissions ?? 0, icon: Users, hint: `${stats?.submissions_today ?? 0} hoje` },
    { label: "Em andamento", value: stats?.runs_running ?? 0, icon: Clock, hint: "pessoas no funil" },
    { label: "Mensagens enviadas", value: stats?.messages_sent ?? 0, icon: Send, hint: `${stats?.messages_failed ?? 0} com falha` },
    { label: "Concluídos", value: stats?.runs_completed ?? 0, icon: CheckCircle2, hint: `${stats?.runs_failed ?? 0} falharam` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2 flex-wrap">
              {funnel.name}
              <Badge className={STATUS_META[funnel.status].className}>
                {STATUS_META[funnel.status].label}
              </Badge>
            </h1>
            <p className="text-sm text-gray-600 font-mono">/f/{funnel.slug}</p>
          </div>
        </div>

        <div className="flex gap-2">
          {funnel.status === 'active' ? (
            <Button
              variant="outline"
              onClick={() => saveMutation.mutate({ status: 'paused' })}
              disabled={saveMutation.isPending}
            >
              <Pause className="h-4 w-4 mr-2" />
              Pausar
            </Button>
          ) : (
            <Button
              onClick={() => {
                if (!canActivate) {
                  toast.error(
                    noSenders ? "Você precisa de um remetente aprovado."
                      : !funnel.sender_name ? "Escolha o remetente do funil em Regras."
                      : "Adicione pelo menos um bloco de mensagem.",
                  );
                  return;
                }
                saveMutation.mutate({ status: 'active' });
              }}
              disabled={saveMutation.isPending}
              className="bg-green-600 hover:bg-green-700"
            >
              <Play className="h-4 w-4 mr-2" />
              Ativar
            </Button>
          )}
        </div>
      </div>

      {!canActivate && funnel.status !== 'active' && (
        <Alert>
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Falta configurar para poder ativar</AlertTitle>
          <AlertDescription>
            <ul className="list-disc list-inside text-sm space-y-0.5 mt-1">
              {noSenders && <li>Nenhum remetente aprovado disponível.</li>}
              {!funnel.sender_name && <li>Escolha o remetente padrão do funil na aba Regras.</li>}
              {!hasMessageNode && <li>Adicione pelo menos um bloco de mensagem no canvas.</li>}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        {statCards.map((card) => (
          <Card key={card.label} className="border-0 shadow-sm">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-gray-600">{card.label}</p>
                <card.icon className="h-4 w-4 text-gray-400" />
              </div>
              <p className="text-2xl font-bold">{card.value}</p>
              <p className="text-xs text-gray-500">{card.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="canvas">
        <TabsList className="grid w-full grid-cols-5 max-w-3xl">
          <TabsTrigger value="canvas">Automação</TabsTrigger>
          <TabsTrigger value="form">Formulário</TabsTrigger>
          <TabsTrigger value="contacts">Contatos</TabsTrigger>
          <TabsTrigger value="rules">Regras</TabsTrigger>
          <TabsTrigger value="activity">Atividade</TabsTrigger>
        </TabsList>

        <TabsContent value="canvas" className="mt-6">
          <FunnelCanvas
            canvas={funnel.canvas}
            availableVariables={variables}
            direction={funnel.canvas_direction ?? 'TB'}
            entrySource={funnel.entry_source ?? 'both'}
            formUrl={getFunnelFormUrl(funnel.slug)}
            webhookUrl={getFunnelWebhookUrl(funnel.webhook_token)}
            saving={saveMutation.isPending}
            onSave={(canvas, direction, entrySource) =>
              saveMutation.mutate({
                canvas,
                canvas_direction: direction,
                entry_source: entrySource,
              })}
            onApplyTemplate={(canvas, fields, templateName) => {
              // O modelo traz campos sugeridos; só entram se o formulário
              // ainda estiver no padrão, para não apagar o que o lojista montou.
              const noPadrao = (funnel.form_fields ?? []).length <= 2;
              saveMutation.mutate({
                canvas,
                ...(noPadrao ? { form_fields: fields } : {}),
              });
              toast.success(
                noPadrao
                  ? `Modelo "${templateName}" aplicado, com os campos sugeridos.`
                  : `Modelo "${templateName}" aplicado. Os seus campos foram mantidos.`,
              );
            }}
          />
        </TabsContent>

        <TabsContent value="form" className="mt-6">
          <FunnelFormBuilder
            funnel={funnel}
            saving={saveMutation.isPending}
            onSave={(updates) => saveMutation.mutate(updates)}
          />
        </TabsContent>

        <TabsContent value="contacts" className="mt-6">
          <FunnelContacts funnel={funnel} />
        </TabsContent>

        <TabsContent value="rules" className="mt-6">
          <FunnelRules
            funnel={funnel}
            senderNames={senders.map((s) => s.sender_name)}
            saving={saveMutation.isPending}
            onSave={(updates) => saveMutation.mutate(updates)}
            onCancelRuns={() => cancelRunsMutation.mutate()}
            cancelling={cancelRunsMutation.isPending}
          />
        </TabsContent>

        <TabsContent value="activity" className="mt-6 space-y-6">
          <EntregasPorBloco funnel={funnel} />

          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>Execuções ({runs.length})</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => queryClient.invalidateQueries({ queryKey: ['funnel-runs'] })}
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  Atualizar
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {runs.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">
                  Ninguém entrou no funil ainda.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Telefone</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Próximo passo</TableHead>
                        <TableHead>Início</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runs.map((run) => (
                        <TableRow key={run.id}>
                          <TableCell className="font-mono text-sm">{run.phone}</TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {run.status === 'running' ? 'Em andamento'
                                : run.status === 'completed' ? 'Concluído'
                                : run.status === 'failed' ? 'Falhou' : 'Cancelado'}
                            </Badge>
                            {run.last_error && (
                              <p className="text-xs text-red-600 max-w-[200px] truncate" title={run.last_error}>
                                {run.last_error}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap">
                            {run.status === 'running'
                              ? new Date(run.next_run_at).toLocaleString('pt-BR')
                              : '—'}
                          </TableCell>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap">
                            {new Date(run.started_at).toLocaleString('pt-BR')}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Inscrições ({submissions.length})</CardTitle>
              <CardDescription>Dados enviados pelo formulário público.</CardDescription>
            </CardHeader>
            <CardContent>
              {submissions.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">
                  Nenhuma inscrição recebida.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {submissions.map((sub) => (
                    <div key={sub.id} className="p-3 rounded-lg border text-sm">
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {Object.entries(sub.data).map(([key, value]) => (
                          <span key={key}>
                            <span className="text-gray-500">{key}:</span>{' '}
                            <strong>{String(value)}</strong>
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-gray-400 mt-1">
                        {new Date(sub.created_at).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Regras de execução
// ---------------------------------------------------------------------------

/**
 * O que cada bloco já entregou.
 *
 * Mostra o livro-razão que impede o reenvio: cada número aqui é um contato
 * distinto que recebeu aquele bloco uma vez. Se o mesmo contato voltar ao
 * funil, o bloco é saltado e este total não sobe.
 */
function EntregasPorBloco({ funnel }: { funnel: Funnel }) {
  const { data: entregas = [] } = useQuery({
    queryKey: ['funnel-deliveries', funnel.id],
    queryFn: () => getFunnelDeliveryStats(funnel.id),
    refetchInterval: 30000,
  });

  const nos = (funnel.canvas?.nodes ?? []) as Array<{ id: string; type: string; data?: Record<string, unknown> }>;
  const mensagens = nos.filter((n) => n.type === 'messageNode');
  const total = entregas.reduce((soma, e) => soma + e.entregues, 0);

  if (mensagens.length === 0) return null;

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 marca-cor" />
          Entregas por bloco
          <span className="ml-auto text-sm font-normal text-gray-500">{total} no total</span>
        </CardTitle>
        <CardDescription>
          Cada contato recebe cada bloco uma única vez.
          {funnel.allow_resend && ' A repetição está ligada nas Regras deste funil.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {mensagens.map((no, i) => {
          const e = entregas.find((x) => x.node_id === no.id);
          const texto = String(no.data?.message ?? '').trim();
          return (
            <div key={no.id} className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-gray-700">Mensagem {i + 1}</p>
                <p className="truncate text-xs text-gray-500">{texto || '(sem texto)'}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-semibold text-gray-900">{e?.entregues ?? 0}</p>
                <p className="text-[10px] text-gray-400">
                  {e?.ultimo ? new Date(e.ultimo).toLocaleDateString('pt-BR') : 'nenhuma'}
                </p>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function FunnelRules({
  funnel, senderNames, onSave, saving, onCancelRuns, cancelling,
}: {
  funnel: Funnel;
  senderNames: string[];
  onSave: (updates: Partial<Funnel>) => void;
  saving?: boolean;
  onCancelRuns: () => void;
  cancelling?: boolean;
}) {
  const [rules, setRules] = useState({
    sender_name: funnel.sender_name ?? '',
    starts_at: toLocalInput(funnel.starts_at),
    ends_at: toLocalInput(funnel.ends_at),
    send_window_start: funnel.send_window_start?.slice(0, 5) ?? '',
    send_window_end: funnel.send_window_end?.slice(0, 5) ?? '',
    active_weekdays: funnel.active_weekdays ?? [0, 1, 2, 3, 4, 5, 6],
    allow_resend: Boolean(funnel.allow_resend),
  });

  const toggleWeekday = (day: number) => {
    setRules((p) => ({
      ...p,
      active_weekdays: p.active_weekdays.includes(day)
        ? p.active_weekdays.filter((d) => d !== day)
        : [...p.active_weekdays, day].sort(),
    }));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2 max-w-5xl">
      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-600" />
            Quando a automação pode disparar
          </CardTitle>
          <CardDescription>
            Fora destas regras, as mensagens esperam a próxima janela permitida.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="rules-sender">Remetente do funil</Label>
            <Select
              value={rules.sender_name}
              onValueChange={(v) => setRules((p) => ({ ...p, sender_name: v }))}
            >
              <SelectTrigger id="rules-sender">
                <SelectValue placeholder={
                  senderNames.length === 0 ? "Nenhum remetente aprovado" : "Selecione"
                } />
              </SelectTrigger>
              <SelectContent>
                {senderNames.map((name) => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-gray-500 mt-1">
              Cada bloco de mensagem pode sobrescrever este remetente.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="rules-start">Início da campanha</Label>
              <Input
                id="rules-start"
                type="datetime-local"
                value={rules.starts_at}
                onChange={(e) => setRules((p) => ({ ...p, starts_at: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="rules-end">Fim da campanha</Label>
              <Input
                id="rules-end"
                type="datetime-local"
                value={rules.ends_at}
                onChange={(e) => setRules((p) => ({ ...p, ends_at: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="rules-window-start">Enviar a partir das</Label>
              <Input
                id="rules-window-start"
                type="time"
                value={rules.send_window_start}
                onChange={(e) => setRules((p) => ({ ...p, send_window_start: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="rules-window-end">Até às</Label>
              <Input
                id="rules-window-end"
                type="time"
                value={rules.send_window_end}
                onChange={(e) => setRules((p) => ({ ...p, send_window_end: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <Label>Dias ativos</Label>
            <div className="flex flex-wrap gap-1 mt-1">
              {WEEKDAYS.map((day) => (
                <Button
                  key={day.value}
                  type="button"
                  size="sm"
                  variant={rules.active_weekdays.includes(day.value) ? "default" : "outline"}
                  onClick={() => toggleWeekday(day.value)}
                  className="w-12"
                >
                  {day.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Proteção contra repetição: o padrão é seguro, e sair dele é
              uma decisão consciente do dono do funil. */}
          <div className="rounded-lg border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Label htmlFor="rules-resend" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 marca-cor" />
                  Repetir mensagens para o mesmo contato
                </Label>
                <p className="mt-1 text-xs text-gray-600">
                  Desligado, cada pessoa recebe cada mensagem desta automação
                  <strong> uma única vez</strong>, mesmo que entre de novo no
                  funil. É o que impede a mesma oferta de sair dez vezes e
                  consumir crédito à toa.
                </p>
              </div>
              <Switch
                id="rules-resend"
                checked={rules.allow_resend}
                onCheckedChange={(v) => setRules((p) => ({ ...p, allow_resend: v }))}
              />
            </div>
            {rules.allow_resend && (
              <Alert className="mt-2 border-amber-300 bg-amber-50 py-2">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                <AlertDescription className="text-xs text-amber-900">
                  Ligado, a mesma pessoa pode receber a mesma mensagem outra
                  vez. Só faz sentido em funis feitos para repetir, como um
                  lembrete mensal. Acompanhe o consumo de créditos.
                </AlertDescription>
              </Alert>
            )}
          </div>

          <Button
            className="w-full"
            disabled={saving}
            onClick={() => {
              if (rules.send_window_start && rules.send_window_end
                  && rules.send_window_start >= rules.send_window_end) {
                toast.error("O horário final precisa ser depois do inicial.");
                return;
              }
              if (rules.starts_at && rules.ends_at
                  && new Date(rules.starts_at) >= new Date(rules.ends_at)) {
                toast.error("A data final precisa ser depois da inicial.");
                return;
              }
              onSave({
                sender_name: rules.sender_name || null,
                starts_at: rules.starts_at ? new Date(rules.starts_at).toISOString() : null,
                ends_at: rules.ends_at ? new Date(rules.ends_at).toISOString() : null,
                send_window_start: rules.send_window_start || null,
                send_window_end: rules.send_window_end || null,
                active_weekdays: rules.active_weekdays,
                allow_resend: rules.allow_resend,
              });
            }}
          >
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Salvar regras
          </Button>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Execuções em andamento</CardTitle>
          <CardDescription>
            Cancelar interrompe todas as sequências ativas deste funil. As pessoas
            deixam de receber as mensagens seguintes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Alert>
            <Clock className="h-4 w-4" />
            <AlertTitle>Fuso horário</AlertTitle>
            <AlertDescription className="text-sm">
              As janelas de horário são avaliadas em UTC no servidor. Ajuste os horários
              considerando essa diferença.
            </AlertDescription>
          </Alert>

          <Button
            variant="outline"
            className="w-full text-red-600"
            onClick={onCancelRuns}
            disabled={cancelling}
          >
            {cancelling ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <XCircle className="h-4 w-4 mr-2" />}
            Cancelar execuções em andamento
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function FunnelManagement() {
  const [openFunnelId, setOpenFunnelId] = useState<string | null>(null);

  return openFunnelId
    ? <FunnelEditor funnelId={openFunnelId} onBack={() => setOpenFunnelId(null)} />
    : <FunnelList onOpen={setOpenFunnelId} />;
}
