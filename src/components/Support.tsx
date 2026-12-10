// Central de suporte, lado a lado: a fila de conversas à esquerda, a conversa
// aberta à direita. Não é um pop-up — quem atende passa o dia aqui e precisa
// saltar de um caso para outro sem perder o contexto.
//
// A mesma tela serve os dois lados. O cliente vê só os seus chamados e com
// quem está falando; quem atende vê todos, filtra por estado, assume um caso
// e — sendo super admin — transfere para outra pessoa da equipe.

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  LifeBuoy, Plus, Loader2, Send, MessageCircle, CheckCircle2,
  Clock, AlertCircle, User, Headset, Search, UserCheck, ArrowLeftRight,
  Building2, Mail, Inbox,
} from "lucide-react";
import { toast } from "sonner";
import {
  listTickets, listTicketMessages, openTicket, replyTicket, assignTicket, listStaff,
  type SupportTicket, type TicketCategory, type TicketPriority, type TicketStatus,
} from "@/services/platformApi";
import { getTenantOverview } from "@/services/adminApi";
import { useBrand } from "@/hooks/useBrand";
import { useAuth } from "@/hooks/useAuth";

const STATUS_META: Record<TicketStatus, { label: string; className: string; dot: string }> = {
  aberto: { label: 'Aberto', className: 'bg-blue-100 text-blue-800', dot: 'bg-blue-500' },
  em_andamento: { label: 'Em andamento', className: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  aguardando_cliente: { label: 'Aguardando você', className: 'bg-purple-100 text-purple-800', dot: 'bg-purple-500' },
  resolvido: { label: 'Resolvido', className: 'bg-green-100 text-green-800', dot: 'bg-green-500' },
  fechado: { label: 'Fechado', className: 'bg-gray-100 text-gray-700', dot: 'bg-gray-400' },
};

const CATEGORIAS: Record<TicketCategory, string> = {
  duvida: 'Dúvida',
  problema: 'Problema',
  credito: 'Créditos e pagamento',
  remetente: 'Remetente',
  integracao: 'Integração / API',
  outro: 'Outro',
};

const PRIORIDADES: Record<TicketPriority, { label: string; className: string }> = {
  baixa: { label: 'Baixa', className: 'text-gray-500' },
  normal: { label: 'Normal', className: 'text-gray-600' },
  alta: { label: 'Alta', className: 'text-orange-600' },
  urgente: { label: 'Urgente', className: 'text-red-600 font-semibold' },
};

type Filtro = 'todos' | 'abertos' | 'meus' | 'resolvidos';

/** Hora curta para mensagens de hoje, data completa para as antigas. */
const quando = (iso: string) => {
  const d = new Date(iso);
  const hoje = new Date();
  const mesmoDia = d.toDateString() === hoje.toDateString();
  return mesmoDia
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
};

/** Iniciais para o avatar, sem depender de imagem. */
const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';

export function Support() {
  const queryClient = useQueryClient();
  const { can } = useBrand();
  const { user } = useAuth();

  const canReply = can('support.reply');
  const isSuperAdmin = can('*');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busca, setBusca] = useState('');
  const [resposta, setResposta] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [destino, setDestino] = useState('');

  const fimDaConversa = useRef<HTMLDivElement>(null);

  const [form, setForm] = useState({
    subject: '', body: '', targetUserId: '',
    category: 'duvida' as TicketCategory,
    priority: 'normal' as TicketPriority,
  });

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: listTickets,
    refetchInterval: 30000,
  });

  const selected = tickets.find((t) => t.id === selectedId) ?? null;

  const { data: messages = [], isLoading: loadingMessages } = useQuery({
    queryKey: ['support-messages', selectedId],
    queryFn: () => listTicketMessages(selectedId!),
    enabled: Boolean(selectedId),
    refetchInterval: selectedId ? 15000 : false,
  });

  // Clientes, para a equipe iniciar uma conversa
  const { data: tenants = [] } = useQuery({
    queryKey: ['tenant-overview'],
    queryFn: getTenantOverview,
    enabled: canReply && createOpen,
  });

  // Equipe, para transferir o caso
  const { data: staff = [] } = useQuery({
    queryKey: ['staff'],
    queryFn: listStaff,
    enabled: isSuperAdmin,
  });

  // Abre o primeiro da fila quando ainda não há nada selecionado
  useEffect(() => {
    if (!selectedId && tickets.length > 0) setSelectedId(tickets[0].id);
  }, [tickets, selectedId]);

  // Rola para a última mensagem ao abrir ou ao chegar resposta
  useEffect(() => {
    fimDaConversa.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, selectedId]);

  const invalidar = () => {
    queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    queryClient.invalidateQueries({ queryKey: ['support-messages', selectedId] });
  };

  const openMutation = useMutation({
    mutationFn: () => openTicket({
      ...form,
      targetUserId: canReply ? form.targetUserId : undefined,
    }),
    onSuccess: (novo) => {
      toast.success(canReply ? "Conversa iniciada com o cliente." : "Chamado aberto. Respondemos em breve.");
      setForm({ subject: '', body: '', targetUserId: '', category: 'duvida', priority: 'normal' });
      setCreateOpen(false);
      setSelectedId(novo.id);
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const replyMutation = useMutation({
    mutationFn: (novoStatus?: TicketStatus) =>
      replyTicket(selectedId!, resposta, novoStatus),
    onSuccess: () => {
      setResposta('');
      invalidar();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const assignMutation = useMutation({
    mutationFn: (assigneeId: string | null) => assignTicket(selectedId!, assigneeId),
    onSuccess: () => {
      toast.success("Atendimento atualizado.");
      setTransferOpen(false);
      setDestino('');
      invalidar();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filtro === 'abertos' && ['resolvido', 'fechado'].includes(t.status)) return false;
      if (filtro === 'resolvidos' && !['resolvido', 'fechado'].includes(t.status)) return false;
      if (filtro === 'meus' && !t.assigned_to_me) return false;
      if (!termo) return true;
      return [t.subject, t.owner_name, t.owner_company, t.owner_email]
        .some((campo) => campo?.toLowerCase().includes(termo));
    });
  }, [tickets, filtro, busca]);

  const emAberto = tickets.filter((t) => !['resolvido', 'fechado'].includes(t.status)).length;
  const conversaFechada = selected && ['resolvido', 'fechado'].includes(selected.status);

  return (
    <div className="space-y-4">
      {/* ----------------------------- Topo ----------------------------- */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Suporte</h2>
          <p className="text-sm text-gray-600">
            {canReply
              ? `${emAberto} conversa(s) em aberto de ${tickets.length}`
              : 'Fale com a nossa equipe e acompanhe as respostas'}
          </p>
        </div>
        <Button className="marca-botao" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          {canReply ? 'Falar com um cliente' : 'Novo chamado'}
        </Button>
      </div>

      {/* ------------------- Fila | Conversa, lado a lado ------------------ */}
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">

        {/* --------------------------- Fila --------------------------- */}
        <Card className="flex h-[calc(100vh-15rem)] min-h-[28rem] flex-col overflow-hidden">
          <CardHeader className="space-y-3 border-b pb-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={canReply ? "Buscar por assunto ou cliente" : "Buscar nos meus chamados"}
                className="h-9 pl-8"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {([
                ['todos', 'Todos'],
                ['abertos', 'Em aberto'],
                ...(canReply ? [['meus', 'Comigo'] as [Filtro, string]] : []),
                ['resolvidos', 'Resolvidos'],
              ] as Array<[Filtro, string]>).map(([chave, rotulo]) => (
                <button
                  key={chave}
                  type="button"
                  onClick={() => setFiltro(chave)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    filtro === chave
                      ? 'marca-botao'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </CardHeader>

          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="py-12 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-gray-400" />
              </div>
            ) : lista.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <Inbox className="mx-auto h-8 w-8 text-gray-300" />
                <p className="mt-2 text-sm text-gray-500">
                  {tickets.length === 0
                    ? (canReply ? 'Nenhuma conversa ainda.' : 'Você ainda não abriu nenhum chamado.')
                    : 'Nada bate com esse filtro.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {lista.map((t) => {
                  const meta = STATUS_META[t.status];
                  const ativo = t.id === selectedId;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(t.id)}
                        className={`w-full px-3 py-3 text-left transition-colors ${
                          ativo ? 'bg-gray-100' : 'hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-medium text-gray-900">
                                {t.subject}
                              </span>
                              <span className="shrink-0 text-[11px] text-gray-400">
                                {quando(t.last_reply_at)}
                              </span>
                            </div>
                            {canReply && (
                              <p className="truncate text-xs text-gray-600">
                                {t.owner_name ?? 'Sem nome'}
                                {t.owner_company ? ` · ${t.owner_company}` : ''}
                              </p>
                            )}
                            <p className="mt-0.5 truncate text-xs text-gray-400">
                              {t.last_message ?? '—'}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <Badge variant="secondary" className={`${meta.className} text-[10px]`}>
                                {meta.label}
                              </Badge>
                              {t.priority !== 'normal' && (
                                <span className={`text-[10px] ${PRIORIDADES[t.priority].className}`}>
                                  {PRIORIDADES[t.priority].label}
                                </span>
                              )}
                              {canReply && t.assigned_name && (
                                <span className="truncate text-[10px] text-gray-500">
                                  · {t.assigned_to_me ? 'comigo' : t.assigned_name}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* ------------------------- Conversa ------------------------- */}
        <Card className="flex h-[calc(100vh-15rem)] min-h-[28rem] flex-col overflow-hidden">
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-gray-400">
              <MessageCircle className="h-10 w-10" />
              <p className="text-sm">Escolha uma conversa à esquerda.</p>
            </div>
          ) : (
            <>
              {/* Cabeçalho da conversa */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-semibold text-gray-900">{selected.subject}</h3>
                    <Badge variant="secondary" className={STATUS_META[selected.status].className}>
                      {STATUS_META[selected.status].label}
                    </Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
                    <span>{CATEGORIAS[selected.category]}</span>
                    <span className={PRIORIDADES[selected.priority].className}>
                      {PRIORIDADES[selected.priority].label}
                    </span>
                    {canReply && (
                      <>
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {selected.owner_name ?? 'Sem nome'}
                        </span>
                        {selected.owner_company && (
                          <span className="flex items-center gap-1">
                            <Building2 className="h-3 w-3" />
                            {selected.owner_company}
                          </span>
                        )}
                        {selected.owner_email && (
                          <span className="flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {selected.owner_email}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Quem está com o caso — o cliente também vê */}
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs">
                    <Headset className="h-3.5 w-3.5 marca-cor" />
                    {selected.assigned_name ? (
                      <span className="text-gray-700">
                        Atendido por <strong>{selected.assigned_name}</strong>
                        {selected.assigned_to_me && ' (você)'}
                      </span>
                    ) : (
                      <span className="text-gray-500">
                        {canReply ? 'Sem responsável — ninguém assumiu ainda.' : 'Aguardando um atendente.'}
                      </span>
                    )}
                  </p>
                </div>

                {canReply && (
                  <div className="flex shrink-0 flex-wrap gap-1">
                    {!selected.assigned_to_me && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={assignMutation.isPending}
                        onClick={() => user && assignMutation.mutate(user.id)}
                      >
                        <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                        Assumir
                      </Button>
                    )}
                    {isSuperAdmin && (
                      <Button size="sm" variant="outline" onClick={() => setTransferOpen(true)}>
                        <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                        Transferir
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Mensagens */}
              <div className="flex-1 space-y-4 overflow-y-auto bg-gray-50 p-4">
                {loadingMessages ? (
                  <div className="py-10 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-gray-400" />
                  </div>
                ) : (
                  messages.map((m) => {
                    // Do meu lado fica à direita, venha de quem vier
                    const minha = m.author_id === user?.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex gap-2 ${minha ? 'flex-row-reverse' : ''}`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                            m.is_staff ? 'marca-degrade-solida' : 'bg-gray-200 text-gray-700'
                          }`}
                          title={m.author_name}
                        >
                          {iniciais(m.author_name)}
                        </span>
                        <div className={`max-w-[80%] ${minha ? 'text-right' : ''}`}>
                          <p className="mb-0.5 text-[11px] text-gray-500">
                            <strong className="text-gray-700">{m.author_name}</strong>
                            {' · '}{m.author_role}{' · '}{quando(m.created_at)}
                          </p>
                          <div
                            className={`inline-block whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                              minha
                                ? 'marca-botao'
                                : 'border bg-white text-gray-800'
                            }`}
                          >
                            {m.body}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={fimDaConversa} />
              </div>

              {/* Responder */}
              <div className="border-t p-3">
                {conversaFechada ? (
                  <p className="flex items-center justify-center gap-2 py-2 text-sm text-gray-500">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    Conversa encerrada.
                    {canReply && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7"
                        onClick={() => {
                          setResposta('Reabrindo o atendimento.');
                          replyMutation.mutate('em_andamento');
                        }}
                      >
                        Reabrir
                      </Button>
                    )}
                  </p>
                ) : (
                  <>
                    <Textarea
                      rows={3}
                      value={resposta}
                      onChange={(e) => setResposta(e.target.value)}
                      placeholder={canReply ? "Responder ao cliente…" : "Escreva a sua mensagem…"}
                      className="resize-none"
                      onKeyDown={(e) => {
                        // Ctrl+Enter envia, como em qualquer chat
                        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && resposta.trim()) {
                          replyMutation.mutate(undefined);
                        }
                      }}
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-400">Ctrl+Enter envia</span>
                      <div className="flex gap-2">
                        {canReply && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!resposta.trim() || replyMutation.isPending}
                            onClick={() => replyMutation.mutate('resolvido')}
                          >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                            Responder e resolver
                          </Button>
                        )}
                        <Button
                          size="sm"
                          className="marca-botao"
                          disabled={!resposta.trim() || replyMutation.isPending}
                          onClick={() => replyMutation.mutate(undefined)}
                        >
                          {replyMutation.isPending
                            ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            : <Send className="mr-1.5 h-3.5 w-3.5" />}
                          Enviar
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* ---------------------- Nova conversa ---------------------- */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{canReply ? 'Falar com um cliente' : 'Novo chamado'}</DialogTitle>
            <DialogDescription>
              {canReply
                ? 'Escolha o cliente e escreva a mensagem. Ele vê a conversa no painel dele.'
                : 'Descreva o que precisa. Quanto mais detalhe, mais rápido resolvemos.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {canReply && (
              <div>
                <Label htmlFor="ticket-target">Cliente</Label>
                <Select
                  value={form.targetUserId}
                  onValueChange={(v) => setForm((p) => ({ ...p, targetUserId: v }))}
                >
                  <SelectTrigger id="ticket-target">
                    <SelectValue placeholder="Selecione o cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {tenants.map((t) => (
                      <SelectItem key={t.user_id} value={t.user_id}>
                        {t.full_name ?? 'Sem nome'}
                        {t.company_name ? ` — ${t.company_name}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label htmlFor="ticket-subject">Assunto</Label>
              <Input
                id="ticket-subject"
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                placeholder="Resuma em poucas palavras"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="ticket-category">Categoria</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((p) => ({ ...p, category: v as TicketCategory }))}
                >
                  <SelectTrigger id="ticket-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CATEGORIAS) as TicketCategory[]).map((c) => (
                      <SelectItem key={c} value={c}>{CATEGORIAS[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="ticket-priority">Prioridade</Label>
                <Select
                  value={form.priority}
                  onValueChange={(v) => setForm((p) => ({ ...p, priority: v as TicketPriority }))}
                >
                  <SelectTrigger id="ticket-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PRIORIDADES) as TicketPriority[]).map((p) => (
                      <SelectItem key={p} value={p}>{PRIORIDADES[p].label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label htmlFor="ticket-body">Mensagem</Label>
              <Textarea
                id="ticket-body"
                rows={5}
                value={form.body}
                onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
                placeholder={canReply ? "O que quer dizer ao cliente?" : "Conte o que está acontecendo"}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button
              className="marca-botao"
              disabled={
                openMutation.isPending || !form.subject.trim() || !form.body.trim()
                || (canReply && !form.targetUserId)
              }
              onClick={() => openMutation.mutate()}
            >
              {openMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {canReply ? 'Enviar mensagem' : 'Abrir chamado'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------ Transferir ------------------------ */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Transferir atendimento</DialogTitle>
            <DialogDescription>
              O caso passa para outra pessoa da equipe. A troca fica registrada
              na conversa, para o cliente saber com quem está falando.
            </DialogDescription>
          </DialogHeader>

          <div>
            <Label htmlFor="transfer-to">Passar para</Label>
            <Select value={destino} onValueChange={setDestino}>
              <SelectTrigger id="transfer-to">
                <SelectValue placeholder="Escolha quem vai atender" />
              </SelectTrigger>
              <SelectContent>
                {staff
                  .filter((m) => m.user_id !== selected?.assigned_to)
                  .map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.full_name ?? 'Sem nome'}
                      {m.open_tickets > 0 ? ` — ${m.open_tickets} em mão` : ' — livre'}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row">
            {selected?.assigned_to && (
              <Button
                variant="ghost"
                className="sm:mr-auto"
                disabled={assignMutation.isPending}
                onClick={() => assignMutation.mutate(null)}
              >
                Devolver para a fila
              </Button>
            )}
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancelar</Button>
            <Button
              className="marca-botao"
              disabled={!destino || assignMutation.isPending}
              onClick={() => assignMutation.mutate(destino)}
            >
              {assignMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Transferir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
