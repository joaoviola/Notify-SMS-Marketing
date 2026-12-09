
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, Users, Calendar as CalendarIcon, Edit, Trash2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteNotification } from "@/services/supabaseApi";
import { toast } from "sonner";
import type { Notification } from "@/services/supabaseApi";

interface NotificationsListProps {
  notifications: Notification[];
  isLoading: boolean;
}

export function NotificationsList({ notifications, isLoading }: NotificationsListProps) {
  const queryClient = useQueryClient();

  const deleteMutation = useMutation({
    mutationFn: deleteNotification,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Notificação excluída com sucesso!');
    },
    onError: () => {
      toast.error('Erro ao excluir notificação');
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
        <span className="ml-2">Carregando notificações...</span>
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <Bell className="h-12 w-12 text-gray-400 mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhuma notificação criada</h3>
          <p className="text-gray-500 text-center">Crie sua primeira notificação para começar a enviar mensagens curtas e diretas.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      {notifications.map((notification) => (
        <Card key={notification.id} className="border-l-4 border-l-purple-500">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-100">
                  <Bell className="h-4 w-4 text-purple-600" />
                </div>
                <div>
                  <CardTitle className="text-lg">{notification.title}</CardTitle>
                  <div className="flex items-center gap-4 text-sm text-gray-500 mt-1">
                    <div className="flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {notification.recipients.length} destinatário(s)
                    </div>
                    {notification.is_scheduled && notification.scheduled_at && (
                      <div className="flex items-center gap-1">
                        <CalendarIcon className="h-3 w-3" />
                        {new Date(notification.scheduled_at).toLocaleString('pt-BR')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={notification.status === 'sent' ? 'default' : notification.status === 'scheduled' ? 'secondary' : 'outline'}>
                  {notification.status === 'sent' ? 'Enviada' : 
                   notification.status === 'scheduled' ? 'Agendada' :
                   notification.status === 'draft' ? 'Rascunho' : 'Cancelada'}
                </Badge>
                <Badge variant="outline">
                  {notification.notification_type === 'offer' ? 'Oferta' :
                   notification.notification_type === 'promotion' ? 'Promoção' :
                   notification.notification_type === 'discount' ? 'Desconto' : 'Personalizada'}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div>
                <p className="text-sm bg-gray-50 p-3 rounded-lg border">{notification.message_text}</p>
              </div>
              
              <div className="flex items-center justify-between pt-4 border-t">
                <div className="text-xs text-gray-500">
                  Criado em: {new Date(notification.created_at).toLocaleString('pt-BR')}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline">
                    <Edit className="h-3 w-3 mr-1" />
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteMutation.mutate(notification.id)}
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
      ))}
    </div>
  );
}
