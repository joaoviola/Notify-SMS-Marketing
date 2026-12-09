import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bell, Send, Calendar as CalendarIcon, ShieldAlert, Loader2, Users } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createNotification, getContactGroups, getContactsByGroup, updateNotification,
} from "@/services/supabaseApi";
import { getApprovedSenders, sendSMS, SendSMSError, type UsableSender } from "@/services/smsApi";
import { checkMessageKeywords } from "@/services/adminApi";
import { toast } from "sonner";

const MAX_LENGTH = 160;

const notificationTemplates: Record<string, string> = {
  offer: "OFERTA ESPECIAL! {produto} com {desconto}% OFF. Aproveite agora!",
  promotion: "PROMOCAO IMPERDIVEL! {produto} por apenas {preco}. Nao perca!",
  discount: "DESCONTO EXCLUSIVO! {desconto}% OFF em {produto}. Valido hoje!",
  custom: "",
};

interface NotificationFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export function NotificationForm({ onSuccess, onCancel }: NotificationFormProps) {
  const [form, setForm] = useState({
    title: '',
    message_text: '',
    notification_type: 'custom' as 'offer' | 'promotion' | 'discount' | 'custom',
    sender_name: '',
    is_scheduled: false,
    scheduled_at: '',
  });
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [blockedWords, setBlockedWords] = useState<string[]>([]);

  const queryClient = useQueryClient();

  const { data: approvedSenders = [], isLoading: sendersLoading } = useQuery({
    queryKey: ['approved-senders'],
    queryFn: getApprovedSenders,
  });

  const { data: contactGroups = [] } = useQuery({
    queryKey: ['contact-groups'],
    queryFn: getContactGroups,
  });

  // Resolve os contatos para mostrar o alcance real antes de enviar
  const { data: groupContacts = [], isLoading: loadingContacts } = useQuery({
    queryKey: ['group-contacts', selectedGroups],
    queryFn: async () => {
      const lists = await Promise.all(selectedGroups.map((id) => getContactsByGroup(id)));
      const seen = new Set<string>();
      return lists.flat().filter((contact) => {
        if (!contact?.phone || seen.has(contact.phone)) return false;
        seen.add(contact.phone);
        return true;
      });
    },
    enabled: selectedGroups.length > 0,
  });

  useEffect(() => {
    if (form.sender_name || approvedSenders.length === 0) return;
    const preferred = approvedSenders.find((s: UsableSender) => s.is_default) ?? approvedSenders[0];
    setForm((prev) => ({ ...prev, sender_name: preferred.sender_name }));
  }, [approvedSenders, form.sender_name]);

  useEffect(() => {
    const text = form.message_text.trim();
    if (!text) {
      setBlockedWords([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await checkMessageKeywords(text);
      if (!cancelled) setBlockedWords(result.matched);
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [form.message_text]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      const recipients = groupContacts.map((c) => c.phone);
      const groupNames = contactGroups
        .filter((g) => selectedGroups.includes(g.id))
        .map((g) => g.name)
        .join(', ');

      const scheduledAt = form.is_scheduled && form.scheduled_at
        ? new Date(form.scheduled_at).toISOString()
        : null;

      // 1. Registra a notificacao como pendente
      const notification = await createNotification({
        title: form.title.trim(),
        message_text: form.message_text.trim(),
        notification_type: form.notification_type,
        sender_name: form.sender_name,
        recipients,
        contact_groups: selectedGroups,
        status: 'pending',
        is_scheduled: form.is_scheduled,
        scheduled_at: scheduledAt ?? undefined,
      });

      if (!notification) throw new Error('Nao foi possivel registar a notificacao');

      // 2. Envia (ou agenda) de verdade pela Edge Function
      try {
        const result = await sendSMS({
          message: form.message_text.trim(),
          sender_name: form.sender_name,
          recipients,
          group_name: groupNames || null,
          notification_id: notification.id,
          scheduled_at: scheduledAt,
          origin: `notification:${form.notification_type}`,
        });

        // 3. Alinha o status da notificacao com o resultado real
        await updateNotification(notification.id, {
          status: result.scheduled
            ? 'scheduled'
            : result.failed === 0 ? 'sent'
            : result.sent === 0 ? 'failed' : 'partial',
          sent_at: result.scheduled ? undefined : new Date().toISOString(),
        });

        return result;
      } catch (error) {
        await updateNotification(notification.id, {
          status: error instanceof SendSMSError && error.code === 'blocked_keywords'
            ? 'blocked'
            : 'failed',
        });
        throw error;
      }
    },
    onSuccess: (result) => {
      if (result.scheduled) {
        toast.success(`Notificacao agendada para ${result.total} contato(s).`);
      } else if (result.failed === 0) {
        toast.success(`Notificacao enviada para ${result.sent} contato(s).`);
      } else {
        toast.warning(`${result.sent} enviada(s), ${result.failed} falhou/falharam.`);
      }
      result.warnings.forEach((w) => toast.warning(w));
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['message-stats'] });
      queryClient.invalidateQueries({ queryKey: ['scheduled-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['credit-balance'] });
      onSuccess();
    },
    onError: (error: Error) => {
      if (error instanceof SendSMSError && error.code === 'blocked_keywords') {
        setBlockedWords(error.matched ?? []);
        toast.error(
          `Notificacao bloqueada. Termos proibidos: ${(error.matched ?? []).join(', ')}`,
          { duration: 8000 },
        );
        return;
      }
      toast.error(error.message || 'Erro ao criar notificacao');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.title.trim()) return toast.error('Informe o titulo da notificacao');
    if (!form.message_text.trim()) return toast.error('Informe a mensagem');
    if (!form.sender_name) return toast.error('Selecione um remetente aprovado');
    if (selectedGroups.length === 0) return toast.error('Selecione pelo menos um grupo');
    if (blockedWords.length > 0) return toast.error('Remova os termos proibidos da mensagem');
    if (groupContacts.length === 0) {
      return toast.error('Os grupos selecionados nao possuem contatos');
    }
    if (form.is_scheduled) {
      if (!form.scheduled_at) return toast.error('Escolha a data e hora do agendamento');
      if (new Date(form.scheduled_at).getTime() <= Date.now()) {
        return toast.error('A data de agendamento tem de estar no futuro');
      }
    }

    submitMutation.mutate();
  };

  const noSenders = !sendersLoading && approvedSenders.length === 0;

  return (
    <Card className="border-purple-200 shadow-lg">
      <CardHeader className="bg-gradient-to-r from-purple-50 to-purple-100">
        <CardTitle className="flex items-center gap-2 text-purple-800">
          <Bell className="h-5 w-5" />
          Criar Nova Notificacao
        </CardTitle>
      </CardHeader>
      <CardContent className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          {noSenders && (
            <Alert>
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Nenhum remetente aprovado</AlertTitle>
              <AlertDescription>
                Solicite a aprovacao de um remetente na secao <strong>Remetentes</strong>.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="notif-title">Titulo da Notificacao</Label>
              <Input
                id="notif-title"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Ex: Oferta Especial"
              />
            </div>
            <div>
              <Label htmlFor="notif-type">Tipo</Label>
              <Select
                value={form.notification_type}
                onValueChange={(value) => setForm((p) => ({
                  ...p,
                  notification_type: value as typeof p.notification_type,
                  message_text: notificationTemplates[value] ?? p.message_text,
                }))}
              >
                <SelectTrigger id="notif-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="offer">Oferta</SelectItem>
                  <SelectItem value="promotion">Promocao</SelectItem>
                  <SelectItem value="discount">Desconto</SelectItem>
                  <SelectItem value="custom">Personalizada</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="notif-message">
              Mensagem ({form.message_text.length}/{MAX_LENGTH} caracteres)
            </Label>
            <Textarea
              id="notif-message"
              value={form.message_text}
              onChange={(e) => setForm((p) => ({ ...p, message_text: e.target.value }))}
              placeholder="Digite sua mensagem curta e direta..."
              maxLength={MAX_LENGTH}
              rows={3}
              className={blockedWords.length > 0 ? 'border-red-500' : ''}
            />
            <p className="text-xs text-gray-500 mt-1">
              Um SMS cabe em 160 caracteres. Acentos e emoji reduzem esse limite para 70.
            </p>
          </div>

          {blockedWords.length > 0 && (
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Mensagem bloqueada</AlertTitle>
              <AlertDescription>
                <div className="flex flex-wrap gap-1 mt-2">
                  {blockedWords.map((word) => (
                    <Badge key={word} variant="destructive">{word}</Badge>
                  ))}
                </div>
              </AlertDescription>
            </Alert>
          )}

          <div>
            <Label htmlFor="notif-sender">Remetente</Label>
            <Select
              value={form.sender_name}
              onValueChange={(value) => setForm((p) => ({ ...p, sender_name: value }))}
              disabled={sendersLoading || noSenders}
            >
              <SelectTrigger id="notif-sender">
                <SelectValue placeholder={
                  sendersLoading ? 'Carregando...'
                    : noSenders ? 'Nenhum remetente aprovado'
                    : 'Selecione o remetente'
                } />
              </SelectTrigger>
              <SelectContent>
                {approvedSenders.map((sender: UsableSender) => (
                  <SelectItem key={sender.id} value={sender.sender_name}>
                    {sender.sender_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Grupos de Contatos</Label>
            {contactGroups.length === 0 ? (
              <p className="text-sm text-gray-500 py-2">
                Nenhum grupo cadastrado. Crie grupos na secao Contatos.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto border rounded p-2 mt-1">
                {contactGroups.map((group) => (
                  <div key={group.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`notif-group-${group.id}`}
                      checked={selectedGroups.includes(group.id)}
                      onCheckedChange={(checked) =>
                        setSelectedGroups((prev) =>
                          checked ? [...prev, group.id] : prev.filter((id) => id !== group.id),
                        )
                      }
                    />
                    <Label htmlFor={`notif-group-${group.id}`} className="text-sm cursor-pointer">
                      {group.name}
                    </Label>
                  </div>
                ))}
              </div>
            )}
            {selectedGroups.length > 0 && (
              <p className="text-sm text-gray-600 mt-2 flex items-center gap-1">
                <Users className="h-3 w-3" />
                {loadingContacts
                  ? 'Carregando contatos...'
                  : `${groupContacts.length} contato(s) unico(s) serao notificados`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <Checkbox
                id="notif-schedule"
                checked={form.is_scheduled}
                onCheckedChange={(checked) =>
                  setForm((p) => ({ ...p, is_scheduled: !!checked }))
                }
              />
              <Label htmlFor="notif-schedule" className="cursor-pointer">
                Agendar para envio posterior
              </Label>
            </div>
            {form.is_scheduled && (
              <Input
                type="datetime-local"
                value={form.scheduled_at}
                min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
                onChange={(e) => setForm((p) => ({ ...p, scheduled_at: e.target.value }))}
                className="w-auto"
              />
            )}
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
            <Button
              type="submit"
              disabled={submitMutation.isPending || blockedWords.length > 0 || noSenders}
              className="bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700"
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processando...
                </>
              ) : form.is_scheduled ? (
                <>
                  <CalendarIcon className="h-4 w-4 mr-2" />
                  Agendar
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Enviar Agora
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
