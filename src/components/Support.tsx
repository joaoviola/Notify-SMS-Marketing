// Central de suporte. A mesma tela serve os dois lados: o inquilino vê só os
// seus chamados, quem tem permissão de suporte vê todos e pode responder.

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  Clock, AlertCircle, User, Headset,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listTickets, listTicketMessages, openTicket, replyTicket,
  type SupportTicket, type TicketCategory, type TicketPriority, type TicketStatus,
} from "@/services/platformApi";
import { getTenantOverview } from "@/services/adminApi";

const STATUS_META: Record<TicketStatus, { label: string; className: string }> = {
  aberto: { label: 'Aberto', className: 'bg-blue-100 text-blue-800' },
  em_andamento: { label: 'Em andamento', className: 'bg-amber-100 text-amber-800' },
  aguardando_cliente: { label: 'Aguardando você', className: 'bg-purple-100 text-purple-800' },
  resolvido: { label: 'Resolvido', className: 'bg-green-100 text-green-800' },
  fechado: { label: 'Fechado', className: 'bg-slate-200 text-slate-700' },
};

const CATEGORY_LABELS: Record<TicketCategory, string> = {
  duvida: 'Dúvida',
  problema: 'Problema técnico',
  credito: 'Créditos e pagamento',
  remetente: 'Remetente',
  integracao: 'Integração / API',
  outro: 'Outro',
};

const PRIORITY_META: Record<TicketPriority, { label: string; className: string }> = {
  baixa: { label: 'Baixa', className: 'text-slate-500' },
  normal: { label: 'Normal', className: 'text-slate-600' },
  alta: { label: 'Alta', className: 'text-orange-600' },
  urgente: { label: 'Urgente', className: 'text-red-600' },
};

export function Support({ canReply = false }: { canReply?: boolean }) {
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [openTicketId, setOpenTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [filter, setFilter] = useState<'todos' | 'abertos'>('abertos');
  const [form, setForm] = useState({
    subject: '', body: '', targetUserId: '',
    category: 'duvida' as TicketCategory,
    priority: 'normal' as TicketPriority,
  });
  const endRef = useRef<HTMLDivElement>(null);

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['support-tickets'],
    queryFn: listTickets,
    refetchInterval: 30000,
  });

  const { data: messages = [], isLoading: loadingMessages } = useQuery({
    queryKey: ['support-messages', openTicketId],
    queryFn: () => listTicketMessages(openTicketId!),
    enabled: !!openTicketId,
    refetchInterval: openTicketId ? 15000 : false,
  });

  // Mantém a conversa rolada para a última mensagem
  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    queryClient.invalidateQueries({ queryKey: ['support-messages'] });
  };

  // A equipe abre o chamado em nome do cliente escolhido
  const { data: tenants = [] } = useQuery({
    queryKey: ['tenant-overview'],
    queryFn: getTenantOverview,
    enabled: canReply,
  });

  const openMutation = useMutation({
    mutationFn: () => openTicket({
      ...form,
      targetUserId: canReply ? form.targetUserId : undefined,
    }),
    onSuccess: (ticket) => {
      toast.success(canReply ? "Conversa iniciada com o cliente." : "Chamado aberto. Respondemos em breve.");
      setCreateOpen(false);
      setForm({ subject: '', body: '', targetUserId: '', category: 'duvida', priority: 'normal' });
      setOpenTicketId(ticket.id);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const replyMutation = useMutation({
    mutationFn: (status?: TicketStatus) => replyTicket(openTicketId!, reply.trim(), status),
    onSuccess: () => {
      setReply('');
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const statusMutation = useMutation({
    mutationFn: (status: TicketStatus) =>
      replyTicket(openTicketId!, `Chamado marcado como ${STATUS_META[status].label.toLowerCase()}.`, status),
    onSuccess: () => { toast.success("Estado atualizado."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const visible = useMemo(() => (
    filter === 'abertos'
      ? tickets.filter((t) => !['resolvido', 'fechado'].includes(t.status))
      : tickets
  ), [tickets, filter]);

  const current = tickets.find((t) => t.id === openTicketId) ?? null;
  const abertos = tickets.filter((t) => !['resolvido', 'fechado'].includes(t.status)).length;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Suporte</h1>
          <p className="text-gray-600 mt-1">
            {canReply
              ? 'Chamados abertos pelos clientes'
              : 'Precisa de ajuda? Abra um chamado e acompanhe por aqui'}
          </p>
        </div>
        {/* Quem atende não abre chamado para si: inicia conversa com um cliente. */}
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          {canReply ? 'Falar com um cliente' : 'Novo chamado'}
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: 'Em aberto', value: abertos, icon: Clock },
          { label: 'Total', value: tickets.length, icon: MessageCircle },
          {
            label: 'Resolvidos',
            value: tickets.filter((t) => ['resolvido', 'fechado'].includes(t.status)).length,
            icon: CheckCircle2,
          },
        ].map((card) => (
          <Card key={card.label} className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="pt-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-500">{card.label}</p>
                <p className="text-3xl font-bold text-gray-900">{card.value}</p>
              </div>
              <card.icon className="h-4 w-4 text-slate-400" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between gap-3 flex-wrap text-base">
            <span className="flex items-center gap-2">
              <LifeBuoy className="h-4 w-4 text-slate-500" />
              Chamados ({visible.length})
            </span>
            <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
              <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="abertos">Em aberto</SelectItem>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center">
              <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-400" />
            </div>
          ) : visible.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              <LifeBuoy className="h-10 w-10 mx-auto mb-2 opacity-30" />
              <p>{filter === 'abertos' ? 'Nenhum chamado em aberto' : 'Nenhum chamado'}</p>
              {!canReply && (
                <p className="text-sm mt-1">
                  Abra um chamado se precisar de ajuda com a plataforma.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => setOpenTicketId(ticket.id)}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{ticket.subject}</p>
                      <div className="flex items-center gap-2 text-xs text-slate-500 mt-1 flex-wrap">
                        <span>{CATEGORY_LABELS[ticket.category]}</span>
                        <span>·</span>
                        <span className={PRIORITY_META[ticket.priority].className}>
                          {PRIORITY_META[ticket.priority].label}
                        </span>
                        <span>·</span>
                        <span>{ticket.message_count} mensagem(ns)</span>
                        {canReply && !ticket.is_mine && (
                          <>
                            <span>·</span>
                            <span className="font-medium">{ticket.owner_name ?? ticket.owner_email}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge className={STATUS_META[ticket.status].className}>
                        {STATUS_META[ticket.status].label}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        {new Date(ticket.last_reply_at).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Conversa */}
      <Dialog open={openTicketId !== null} onOpenChange={(o) => !o && setOpenTicketId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="pr-6">{current?.subject}</DialogTitle>
            <DialogDescription className="flex items-center gap-2 flex-wrap">
              {current && (
                <>
                  <Badge className={STATUS_META[current.status].className}>
                    {STATUS_META[current.status].label}
                  </Badge>
                  <span>{CATEGORY_LABELS[current.category]}</span>
                  {canReply && !current.is_mine && (
                    <span>· {current.owner_name ?? current.owner_email}</span>
                  )}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
            {loadingMessages ? (
              <div className="py-8 text-center">
                <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-400" />
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-2.5 ${message.is_staff ? '' : 'flex-row-reverse'}`}
                >
                  <div className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center ${
                    message.is_staff ? 'bg-blue-100' : 'bg-slate-100'
                  }`}>
                    {message.is_staff
                      ? <Headset className="h-3.5 w-3.5 text-blue-600" />
                      : <User className="h-3.5 w-3.5 text-slate-600" />}
                  </div>
                  <div className={`max-w-[75%] rounded-lg px-3 py-2 ${
                    message.is_staff ? 'bg-blue-50' : 'bg-slate-100'
                  }`}>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">{message.body}</p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {message.is_staff ? 'Suporte' : 'Você'}
                      {' · '}
                      {new Date(message.created_at).toLocaleString('pt-BR')}
                    </p>
                  </div>
                </div>
              ))
            )}
            <div ref={endRef} />
          </div>

          {current && !['fechado'].includes(current.status) && (
            <div className="space-y-2 border-t pt-3">
              <Textarea
                rows={3}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Escreva a sua resposta..."
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {canReply && !current.is_mine ? (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate('resolvido')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      Resolver
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate('em_andamento')}
                    >
                      Em andamento
                    </Button>
                  </div>
                ) : <span />}
                <Button
                  size="sm"
                  disabled={replyMutation.isPending || !reply.trim()}
                  onClick={() => replyMutation.mutate(undefined)}
                >
                  {replyMutation.isPending
                    ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    : <Send className="h-3.5 w-3.5 mr-1.5" />}
                  Responder
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Novo chamado */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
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
                placeholder="Resumo em uma linha"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Categoria</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((p) => ({ ...p, category: v as TicketCategory }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Prioridade</Label>
                <Select
                  value={form.priority}
                  onValueChange={(v) => setForm((p) => ({ ...p, priority: v as TicketPriority }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_META).map(([key, meta]) => (
                      <SelectItem key={key} value={key}>{meta.label}</SelectItem>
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
                placeholder="O que aconteceu? O que você esperava que acontecesse?"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button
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
    </div>
  );
}
