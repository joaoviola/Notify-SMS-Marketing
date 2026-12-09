import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  MessageSquare, Users, Send, CreditCard, TrendingUp, Clock,
  RefreshCw, ShieldAlert, Calendar,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getMessageStats, getSMSMessagesFiltered, getScheduledMessages, getContacts,
} from "@/services/supabaseApi";
import { getApprovedSenders, getCreditBalance } from "@/services/smsApi";
import { getBlockedMessageLogs, getSystemSettings } from "@/services/adminApi";

const STATUS_LABELS: Record<string, string> = {
  queued: "Na fila",
  sent: "Enviada",
  delivered: "Entregue",
  undelivered: "Nao entregue",
  failed: "Falhou",
  scheduled: "Agendada",
  blocked: "Bloqueada",
};

const STATUS_STYLES: Record<string, string> = {
  delivered: "bg-green-100 text-green-700",
  sent: "bg-blue-100 text-blue-700",
  queued: "bg-yellow-100 text-yellow-700",
  scheduled: "bg-purple-100 text-purple-700",
  failed: "bg-red-100 text-red-700",
  undelivered: "bg-red-100 text-red-700",
  blocked: "bg-gray-200 text-gray-700",
};

export function Dashboard() {
  const queryClient = useQueryClient();

  const { data: stats, isLoading: loadingStats } = useQuery({
    queryKey: ['message-stats'],
    queryFn: () => getMessageStats(),
    refetchInterval: 30000,
  });

  const { data: recent, isLoading: loadingRecent } = useQuery({
    queryKey: ['messages', 'recent'],
    queryFn: () => getSMSMessagesFiltered({ page: 0, limit: 8 }),
    refetchInterval: 30000,
  });

  const { data: senders = [], isLoading: loadingSenders } = useQuery({
    queryKey: ['approved-senders'],
    queryFn: getApprovedSenders,
  });

  const { data: balance = 0, isLoading: loadingBalance } = useQuery({
    queryKey: ['credit-balance'],
    queryFn: () => getCreditBalance(),
    refetchInterval: 30000,
  });

  const { data: scheduled = [] } = useQuery({
    queryKey: ['scheduled-sms'],
    queryFn: getScheduledMessages,
    refetchInterval: 60000,
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ['contacts'],
    queryFn: getContacts,
  });

  const { data: blockedLogs = [] } = useQuery({
    queryKey: ['blocked-logs', 'dashboard'],
    queryFn: () => getBlockedMessageLogs(5),
  });

  const { data: settings } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSystemSettings,
  });

  const refreshAll = () => {
    ['message-stats', 'messages', 'approved-senders', 'credit-balance', 'scheduled-sms', 'blocked-logs']
      .forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  };

  const cards = [
    {
      title: "Mensagens Enviadas",
      value: ((stats?.sent ?? 0) + (stats?.delivered ?? 0)).toLocaleString('pt-BR'),
      change: `${(stats?.total ?? 0).toLocaleString('pt-BR')} no total`,
      icon: MessageSquare,
      color: "from-blue-500 to-blue-600",
      loading: loadingStats,
    },
    {
      title: "Taxa de Entrega",
      value: `${stats?.deliveryRate ?? 0}%`,
      change: `${stats?.delivered ?? 0} entregue(s)`,
      icon: TrendingUp,
      color: "from-purple-500 to-purple-600",
      loading: loadingStats,
    },
    {
      title: "Remetentes Aprovados",
      value: senders.length.toLocaleString('pt-BR'),
      change: `${contacts.length.toLocaleString('pt-BR')} contato(s)`,
      icon: Users,
      color: "from-green-500 to-green-600",
      loading: loadingSenders,
    },
    {
      title: "Creditos",
      value: balance.toLocaleString('pt-BR'),
      change: settings?.enforce_credits ? "controle ativo" : "controle desativado",
      icon: CreditCard,
      color: "from-orange-500 to-orange-600",
      loading: loadingBalance,
    },
  ];

  const statusRows = [
    { key: 'delivered', label: '✅ Entregues', value: stats?.delivered ?? 0, box: 'bg-green-50 border-green-200 text-green-700' },
    { key: 'sent', label: '📤 Enviadas', value: stats?.sent ?? 0, box: 'bg-blue-50 border-blue-200 text-blue-700' },
    { key: 'queued', label: '⏳ Na fila', value: stats?.queued ?? 0, box: 'bg-yellow-50 border-yellow-200 text-yellow-700' },
    { key: 'scheduled', label: '🗓️ Agendadas', value: stats?.scheduled ?? 0, box: 'bg-purple-50 border-purple-200 text-purple-700' },
    { key: 'failed', label: '❌ Falharam', value: (stats?.failed ?? 0) + (stats?.undelivered ?? 0), box: 'bg-red-50 border-red-200 text-red-700' },
    { key: 'blocked', label: '🚫 Bloqueadas', value: stats?.blocked ?? 0, box: 'bg-gray-100 border-gray-200 text-gray-700' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-600 mt-1">
            Visao geral da plataforma — dados reais das suas mensagens
          </p>
        </div>
        <Button onClick={refreshAll} variant="outline" className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.title} className="border-0 shadow-lg bg-white/80 backdrop-blur-sm hover:shadow-xl transition-all duration-300">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-sm font-medium text-gray-600">{card.title}</CardTitle>
              <div className={`p-2 rounded-lg bg-gradient-to-r ${card.color}`}>
                <card.icon className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {card.loading ? (
                <div className="space-y-2">
                  <Skeleton className="h-8 w-16" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ) : (
                <>
                  <div className="text-2xl font-bold text-gray-900">{card.value}</div>
                  <p className="text-xs text-gray-600">{card.change}</p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-blue-600" />
              Atividade Recente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {loadingRecent ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex items-start space-x-3 p-3 rounded-lg bg-gray-50">
                    <Skeleton className="w-2 h-2 rounded-full mt-2" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                ))
              ) : (recent?.data?.length ?? 0) > 0 ? (
                recent!.data.map((msg) => (
                  <div key={msg.id} className="flex items-start gap-3 p-3 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {msg.recipients?.[0] ?? 'sem destinatario'} · {msg.sender_name}
                      </p>
                      <p className="text-xs text-gray-500 truncate">{msg.message_text}</p>
                      <div className="flex items-center justify-between mt-1">
                        <p className="text-xs text-gray-500">
                          {new Date(msg.created_at).toLocaleString('pt-BR', {
                            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                          })}
                        </p>
                        <Badge className={STATUS_STYLES[msg.status] ?? 'bg-gray-100 text-gray-700'}>
                          {STATUS_LABELS[msg.status] ?? msg.status}
                        </Badge>
                      </div>
                      {msg.error_message && (
                        <p className="text-xs text-red-600 mt-1 truncate" title={msg.error_message}>
                          {msg.error_message}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-gray-500">
                  <MessageSquare className="h-10 w-10 mx-auto mb-2 opacity-40" />
                  <p>Nenhuma mensagem ainda</p>
                  <p className="text-sm">Envie a primeira em "Enviar SMS"</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="h-5 w-5 text-purple-600" />
                Relatorio de Status
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {loadingStats ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))
              ) : (
                <>
                  {statusRows.map((row) => (
                    <div key={row.key} className={`flex justify-between items-center p-3 rounded-lg border ${row.box}`}>
                      <span className="text-sm font-medium">{row.label}</span>
                      <span className="text-lg font-bold">{row.value}</span>
                    </div>
                  ))}

                  {(stats?.total ?? 0) > 0 && (
                    <div className="mt-4 p-3 bg-gray-50 rounded-lg border">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium text-gray-700">Taxa de Entrega</span>
                        <span className="text-lg font-bold text-gray-900">{stats?.deliveryRate ?? 0}%</span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                        <div
                          className="bg-gradient-to-r from-green-500 to-green-600 h-2 rounded-full transition-all duration-500"
                          style={{ width: `${Math.min(stats?.deliveryRate ?? 0, 100)}%` }}
                        />
                      </div>
                      <p className="text-xs text-gray-500 mt-2">
                        Calculada sobre mensagens com status final do provedor.
                      </p>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {scheduled.length > 0 && (
            <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Calendar className="h-4 w-4 text-purple-600" />
                  Proximos Agendamentos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {scheduled.slice(0, 4).map((msg) => (
                  <div key={msg.id} className="flex justify-between items-center text-sm p-2 rounded bg-purple-50">
                    <span className="truncate flex-1">{msg.recipients?.[0]} · {msg.sender_name}</span>
                    <span className="text-xs text-gray-600 ml-2">
                      {msg.scheduled_at
                        ? new Date(msg.scheduled_at).toLocaleString('pt-BR', {
                            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                          })
                        : '—'}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {blockedLogs.length > 0 && (
            <Card className="border-0 shadow-lg bg-red-50/60">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-red-900">
                  <ShieldAlert className="h-4 w-4" />
                  Mensagens Bloqueadas
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {blockedLogs.map((log) => (
                  <div key={log.id} className="text-sm p-2 rounded bg-white/70">
                    <p className="truncate text-gray-800">{log.message_text}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {log.matched_keywords.map((word) => (
                        <Badge key={word} variant="destructive" className="text-xs">{word}</Badge>
                      ))}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
