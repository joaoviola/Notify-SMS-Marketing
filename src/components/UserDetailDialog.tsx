// Ficha completa de um usuário: perfil, créditos, remetentes, mensagens,
// contatos, webhooks e situação do pedido de exclusão (LGPD).

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Loader2, Eye, EyeOff, Coins, MessageSquare, BadgeCheck, Users,
  Webhook, ShieldAlert, Mail, Phone, Building2, Calendar, FileDown, X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getUserDetail, type UserDetail } from "@/services/adminApi";
import { gerarFichaPdf } from "@/lib/fichaPdf";
import { useBrand } from "@/hooks/useBrand";
import { toast } from "sonner";

const TYPE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  user: 'Usuário',
};

const STATUS_LABELS: Record<string, string> = {
  queued: "Na fila", sent: "Enviada", delivered: "Entregue",
  undelivered: "Não entregue", failed: "Falhou",
  scheduled: "Agendada", blocked: "Bloqueada",
};

const SENDER_STATUS_LABELS: Record<string, string> = {
  pending: "Pendente", approved: "Aprovado",
  rejected: "Rejeitado", suspended: "Suspenso",
};

interface UserDetailDialogProps {
  userId: string | null;
  onOpenChange: (open: boolean) => void;
  onToggleStatus?: (userId: string, isActive: boolean) => void;
  togglePending?: boolean;
}

export function UserDetailDialog({
  userId, onOpenChange, onToggleStatus, togglePending,
}: UserDetailDialogProps) {
  const { brand } = useBrand();

  const { data, isLoading, error } = useQuery({
    queryKey: ['user-detail', userId],
    queryFn: () => getUserDetail(userId!),
    enabled: !!userId,
  });

  const metrics = data ? [
    { label: "Créditos", value: Number(data.credits.balance).toLocaleString('pt-BR'), icon: Coins,
      hint: `${Number(data.credits.spent_30d).toLocaleString('pt-BR')} gastos em 30 dias` },
    { label: "Mensagens", value: data.messages.total, icon: MessageSquare,
      hint: `${data.messages.delivered} entregues · ${data.messages.failed} falhas` },
    { label: "Remetentes", value: data.senders.length, icon: BadgeCheck,
      hint: `${data.senders.filter((s) => s.status === 'approved').length} aprovados` },
    { label: "Contatos", value: data.contacts.total, icon: Users,
      hint: `${data.contacts.groups} grupo(s)` },
  ] : [];

  return (
    <Card className="flex h-[calc(100vh-13rem)] min-h-[30rem] flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-gray-900">Ficha do cliente</h2>
          <p className="text-xs text-gray-500">Toda a atividade da conta num só lugar.</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onOpenChange(false)}
          title="Fechar a ficha"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">

        {isLoading ? (
          <div className="py-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto marca-cor" />
          </div>
        ) : error ? (
          <Alert variant="destructive">
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle>Não foi possível carregar</AlertTitle>
            <AlertDescription>{(error as Error).message}</AlertDescription>
          </Alert>
        ) : data ? (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xl font-bold">{data.profile.full_name ?? 'Sem nome'}</h3>
                  <Badge variant="secondary">{TYPE_LABELS[data.profile.user_type]}</Badge>
                  <Badge variant={data.profile.is_active ? "default" : "destructive"}>
                    {data.profile.is_active ? "Ativo" : "Inativo"}
                  </Badge>
                </div>
                <div className="text-sm text-gray-600 space-y-0.5">
                  {data.profile.email && (
                    <p className="flex items-center gap-1"><Mail className="h-3 w-3" />{data.profile.email}</p>
                  )}
                  {data.profile.phone && (
                    <p className="flex items-center gap-1"><Phone className="h-3 w-3" />{data.profile.phone}</p>
                  )}
                  {data.profile.company_name && (
                    <p className="flex items-center gap-1"><Building2 className="h-3 w-3" />{data.profile.company_name}</p>
                  )}
                  <p className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Desde {new Date(data.profile.created_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    try {
                      gerarFichaPdf(data, {
                        brandName: brand.brand_name,
                        brandSlogan: brand.brand_slogan,
                      });
                    } catch (error) {
                      toast.error(`Não foi possível gerar o PDF: ${(error as Error).message}`);
                    }
                  }}
                >
                  <FileDown className="h-4 w-4 mr-2" />
                  Baixar ficha (PDF)
                </Button>

                {onToggleStatus && data.profile.user_type !== 'super_admin' && (
                  <Button
                    variant="outline"
                    disabled={togglePending}
                    onClick={() => onToggleStatus(data.profile.user_id, !data.profile.is_active)}
                  >
                    {data.profile.is_active
                      ? <><EyeOff className="h-4 w-4 mr-2" />Desativar</>
                      : <><Eye className="h-4 w-4 mr-2" />Ativar</>}
                  </Button>
                )}
              </div>
            </div>

            {data.deletion_request && data.deletion_request.status !== 'completed' && (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Pedido de exclusão de dados em aberto</AlertTitle>
                <AlertDescription>
                  Status <strong>{data.deletion_request.status}</strong>, solicitado em{' '}
                  {new Date(data.deletion_request.requested_at).toLocaleString('pt-BR')}.
                  Trate em "Solicitações LGPD".
                </AlertDescription>
              </Alert>
            )}

            {data.deletion_request?.status === 'completed' && (
              <Alert>
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Dados pessoais já removidos</AlertTitle>
                <AlertDescription>
                  Está conta teve os dados apagados a pedido do titular.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {metrics.map((m) => (
                <Card key={m.label} className="border-0 shadow-sm bg-gray-50">
                  <CardContent className="pt-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-gray-600">{m.label}</p>
                      <m.icon className="h-4 w-4 text-gray-400" />
                    </div>
                    <p className="text-2xl font-bold">{m.value}</p>
                    <p className="text-xs text-gray-500">{m.hint}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Tabs defaultValue="messages">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="messages">Mensagens</TabsTrigger>
                <TabsTrigger value="senders">Remetentes</TabsTrigger>
                <TabsTrigger value="activity">Atividade</TabsTrigger>
              </TabsList>

              <TabsContent value="messages" className="mt-4">
                {data.recent_messages.length === 0 ? (
                  <p className="text-sm text-gray-500 py-6 text-center">
                    Nenhuma mensagem enviada por está conta.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Destinatário</TableHead>
                          <TableHead>Remetente</TableHead>
                          <TableHead>Mensagem</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Data</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.recent_messages.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell className="whitespace-nowrap">{m.recipient ?? '—'}</TableCell>
                            <TableCell className="whitespace-nowrap">{m.sender_name}</TableCell>
                            <TableCell className="max-w-[200px] truncate" title={m.message_text}>
                              {m.message_text}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{STATUS_LABELS[m.status] ?? m.status}</Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-xs text-gray-600">
                              {new Date(m.created_at).toLocaleString('pt-BR')}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="senders" className="mt-4">
                {data.senders.length === 0 ? (
                  <p className="text-sm text-gray-500 py-6 text-center">
                    Nenhum remetente cadastrado.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.senders.map((s) => (
                      <div key={s.id} className="flex items-center justify-between p-3 rounded-lg border">
                        <div>
                          <p className="font-medium flex items-center gap-2 flex-wrap">
                            {s.sender_name}
                            {s.is_default && <Badge variant="secondary" className="text-xs">padrão</Badge>}
                            {s.is_system_default && <Badge className="text-xs">padrão do sistema</Badge>}
                          </p>
                          {s.phone_number && <p className="text-sm text-gray-600">{s.phone_number}</p>}
                        </div>
                        <Badge variant="outline">
                          {SENDER_STATUS_LABELS[s.status] ?? s.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="activity" className="mt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: "Mensagens entregues", value: data.messages.delivered },
                    { label: "Mensagens com falha", value: data.messages.failed },
                    { label: "Mensagens agendadas", value: data.messages.scheduled },
                    { label: "Mensagens bloqueadas", value: data.messages.blocked },
                    { label: "Grupos de contatos", value: data.contacts.groups },
                    { label: "Webhooks ativos", value: `${data.webhooks.active} de ${data.webhooks.total}` },
                  ].map((item) => (
                    <div key={item.label} className="flex justify-between p-3 rounded-lg bg-gray-50">
                      <span className="text-sm text-gray-600">{item.label}</span>
                      <span className="font-medium">{item.value}</span>
                    </div>
                  ))}
                  <div className="flex justify-between p-3 rounded-lg bg-gray-50 sm:col-span-2">
                    <span className="text-sm text-gray-600 flex items-center gap-1">
                      <Webhook className="h-3 w-3" />Último envio
                    </span>
                    <span className="font-medium">
                      {data.messages.last_sent_at
                        ? new Date(data.messages.last_sent_at).toLocaleString('pt-BR')
                        : 'nunca'}
                    </span>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
