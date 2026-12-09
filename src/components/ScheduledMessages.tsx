import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Calendar, Clock, Users, Edit, Trash2, Play, MessageSquare, Bell, Loader2, RefreshCw,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getScheduledMessages, getScheduledNotifications, deleteSMSMessage,
  deleteNotification, updateSMSMessage, updateNotification,
  type SMSMessage, type Notification,
} from "@/services/supabaseApi";
import { processScheduled } from "@/services/smsApi";
import { toast } from "sonner";

type ScheduledItem =
  | ({ kind: 'sms' } & SMSMessage)
  | ({ kind: 'notification' } & Notification);

/** Converte ISO para o formato aceito por input[type=datetime-local] no fuso local. */
function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ScheduledMessages() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ScheduledItem | null>(null);
  const [editForm, setEditForm] = useState({ message_text: "", scheduled_at: "" });
  const [pendingDelete, setPendingDelete] = useState<ScheduledItem | null>(null);

  const { data: scheduledSMS = [], isLoading: loadingSMS } = useQuery({
    queryKey: ['scheduled-sms'],
    queryFn: getScheduledMessages,
    refetchInterval: 30000,
  });

  const { data: scheduledNotifications = [], isLoading: loadingNotifications } = useQuery({
    queryKey: ['scheduled-notifications'],
    queryFn: getScheduledNotifications,
    refetchInterval: 30000,
  });

  const invalidateAll = () => {
    ['scheduled-sms', 'scheduled-notifications', 'messages', 'message-stats', 'credit-balance', 'notifications']
      .forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
  };

  // Envia agora de verdade: a Edge Function dispara pela Twilio e atualiza a linha.
  // Antes isto so trocava o status no banco, sem nunca enviar nada.
  const sendNowMutation = useMutation({
    mutationFn: (ids: string[]) => processScheduled(ids),
    onSuccess: (result) => {
      if (result.sent > 0 && result.failed === 0) {
        toast.success(`${result.sent} mensagem(ns) enviada(s) agora.`);
      } else if (result.sent === 0) {
        const first = result.results.find((r) => !r.ok);
        toast.error(`Nao foi possivel enviar: ${first?.error ?? 'erro desconhecido'}`);
      } else {
        toast.warning(`${result.sent} enviada(s), ${result.failed} falhou/falharam.`);
      }
      invalidateAll();
    },
    onError: (error: Error) => toast.error(error.message || 'Erro ao enviar agora'),
  });

  const processDueMutation = useMutation({
    mutationFn: () => processScheduled(),
    onSuccess: (result) => {
      if (result.processed === 0) {
        toast.info('Nenhuma mensagem vencida para processar.');
      } else {
        toast.success(`${result.processed} processada(s): ${result.sent} enviada(s), ${result.failed} com falha.`);
      }
      invalidateAll();
    },
    onError: (error: Error) => toast.error(error.message || 'Erro ao processar agendamentos'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (item: ScheduledItem) =>
      item.kind === 'sms' ? deleteSMSMessage(item.id) : deleteNotification(item.id),
    onSuccess: () => {
      toast.success('Agendamento excluido.');
      invalidateAll();
    },
    onError: (error: Error) => toast.error(error.message || 'Erro ao excluir'),
  });

  const updateMutation = useMutation({
    mutationFn: async (payload: { item: ScheduledItem; message_text: string; scheduled_at: string }) => {
      const updates = {
        message_text: payload.message_text,
        scheduled_at: new Date(payload.scheduled_at).toISOString(),
      };
      return payload.item.kind === 'sms'
        ? updateSMSMessage(payload.item.id, updates)
        : updateNotification(payload.item.id, updates);
    },
    onSuccess: () => {
      toast.success('Agendamento atualizado.');
      setEditing(null);
      invalidateAll();
    },
    onError: (error: Error) => toast.error(error.message || 'Erro ao atualizar'),
  });

  const isLoading = loadingSMS || loadingNotifications;

  const allScheduled: ScheduledItem[] = [
    ...scheduledSMS.map((m) => ({ kind: 'sms' as const, ...m })),
    ...scheduledNotifications.map((n) => ({ kind: 'notification' as const, ...n })),
  ].sort((a, b) =>
    new Date(a.scheduled_at ?? 0).getTime() - new Date(b.scheduled_at ?? 0).getTime(),
  );

  const overdueCount = allScheduled.filter(
    (item) => item.scheduled_at && new Date(item.scheduled_at).getTime() <= Date.now(),
  ).length;

  const openEdit = (item: ScheduledItem) => {
    setEditing(item);
    setEditForm({
      message_text: item.message_text,
      scheduled_at: toLocalInput(item.scheduled_at),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Mensagens Agendadas</h1>
          <p className="text-gray-600 mt-1">
            Gerencie mensagens e notificacoes programadas
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => processDueMutation.mutate()}
          disabled={processDueMutation.isPending}
          className="flex items-center gap-2"
        >
          {processDueMutation.isPending
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <RefreshCw className="h-4 w-4" />}
          Processar vencidas{overdueCount > 0 ? ` (${overdueCount})` : ''}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <span className="ml-2 text-gray-600">Carregando agendamentos...</span>
        </div>
      ) : allScheduled.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Calendar className="h-12 w-12 text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhuma mensagem agendada</h3>
            <p className="text-gray-500 text-center">
              Agende um envio marcando "Agendar envio" na tela de Enviar SMS.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6">
          {allScheduled.map((item) => {
            const isSMS = item.kind === 'sms';
            const isOverdue = item.scheduled_at
              ? new Date(item.scheduled_at).getTime() <= Date.now()
              : false;

            return (
              <Card
                key={`${item.kind}-${item.id}`}
                className={`border-l-4 ${isOverdue ? 'border-l-orange-500' : 'border-l-blue-500'}`}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${isSMS ? 'bg-blue-100' : 'bg-purple-100'}`}>
                        {isSMS
                          ? <MessageSquare className="h-4 w-4 text-blue-600" />
                          : <Bell className="h-4 w-4 text-purple-600" />}
                      </div>
                      <div>
                        <CardTitle className="text-lg">
                          {isSMS ? 'SMS Agendado' : `Notificacao — ${(item as Notification).title}`}
                        </CardTitle>
                        <div className="flex items-center gap-4 text-sm text-gray-500 mt-1 flex-wrap">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {item.scheduled_at
                              ? new Date(item.scheduled_at).toLocaleString('pt-BR')
                              : 'Sem data'}
                          </span>
                          <span className="flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            {item.recipients?.length ?? 0} destinatario(s)
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isOverdue && <Badge variant="destructive">Vencida</Badge>}
                      <Badge variant="secondary">
                        {item.status === 'scheduled' ? 'Agendado' : item.status}
                      </Badge>
                      {!isSMS && (
                        <Badge variant="outline">
                          {(item as Notification).notification_type === 'offer' ? 'Oferta'
                            : (item as Notification).notification_type === 'promotion' ? 'Promocao'
                            : (item as Notification).notification_type === 'discount' ? 'Desconto'
                            : 'Personalizada'}
                        </Badge>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <h4 className="text-sm font-medium text-gray-700 mb-2">Conteudo:</h4>
                      <p className="text-sm bg-gray-50 p-3 rounded-lg border">{item.message_text}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium text-gray-700">Remetente:</span>
                        <p className="text-gray-600">{item.sender_name}</p>
                      </div>
                      {isSMS && (item as SMSMessage).group_name && (
                        <div>
                          <span className="font-medium text-gray-700">Grupo:</span>
                          <p className="text-gray-600">{(item as SMSMessage).group_name}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-4 border-t gap-4 flex-wrap">
                      <div className="text-xs text-gray-500">
                        Criado em {new Date(item.created_at).toLocaleString('pt-BR')}
                      </div>
                      <div className="flex items-center gap-2">
                        {isSMS ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => sendNowMutation.mutate([item.id])}
                            disabled={sendNowMutation.isPending}
                          >
                            {sendNowMutation.isPending
                              ? <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                              : <Play className="h-3 w-3 mr-1" />}
                            Enviar Agora
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled
                            title="Notificacoes sao enviadas pela tela de Notificacoes"
                          >
                            <Play className="h-3 w-3 mr-1" />
                            Enviar Agora
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => openEdit(item)}>
                          <Edit className="h-3 w-3 mr-1" />
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setPendingDelete(item)}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="h-3 w-3 mr-1" />
                          Excluir
                        </Button>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar agendamento</DialogTitle>
            <DialogDescription>
              Altere o texto ou a data. O conteudo e revalidado contra a lista de palavras
              proibidas no momento do envio.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-message">Mensagem</Label>
              <Textarea
                id="edit-message"
                rows={4}
                value={editForm.message_text}
                onChange={(e) => setEditForm((f) => ({ ...f, message_text: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="edit-schedule">Data e hora</Label>
              <Input
                id="edit-schedule"
                type="datetime-local"
                value={editForm.scheduled_at}
                onChange={(e) => setEditForm((f) => ({ ...f, scheduled_at: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button
              onClick={() => {
                if (!editing) return;
                if (!editForm.message_text.trim()) {
                  toast.error('A mensagem nao pode ficar vazia');
                  return;
                }
                if (!editForm.scheduled_at) {
                  toast.error('Escolha a data e hora');
                  return;
                }
                updateMutation.mutate({
                  item: editing,
                  message_text: editForm.message_text.trim(),
                  scheduled_at: editForm.scheduled_at,
                });
              }}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir este agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              A mensagem nao sera enviada e o registo e removido. Esta acao nao pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) deleteMutation.mutate(pendingDelete);
                setPendingDelete(null);
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
