import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Send, Users, MessageSquare, Phone, Group, ShieldAlert,
  AlertTriangle, CheckCircle2, ExternalLink, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  sendSMS, getApprovedSenders, getCreditBalance, hasUsableProvider,
  SendSMSError, type UsableSender,
} from "@/services/smsApi";
import { checkMessageKeywords, getSystemSettings } from "@/services/adminApi";
import { getContactGroups, getContactsByGroup, type ContactGroup } from "@/services/supabaseApi";
import { useAuth } from "@/hooks/useAuth";

/** Segmentos SMS: GSM-7 cabe 160 chars; com acentos/emoji cai para 70 (UCS-2). */
function countSegments(text: string): number {
  if (!text) return 1;
  const gsm7 = /^[A-Za-z0-9@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà\n\r^{}\\[~\]|€]*$/;
  const isGsm7 = gsm7.test(text);
  const single = isGsm7 ? 160 : 70;
  const multi = isGsm7 ? 153 : 67;
  if (text.length <= single) return 1;
  return Math.ceil(text.length / multi);
}

export function SendSMS() {
  const [message, setMessage] = useState("");
  const [recipients, setRecipients] = useState("");
  const [sender, setSender] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [isScheduled, setIsScheduled] = useState(false);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [useManualRecipients, setUseManualRecipients] = useState(true);
  const [blockedWords, setBlockedWords] = useState<string[]>([]);
  const [warnWords, setWarnWords] = useState<string[]>([]);
  const [checkingMessage, setCheckingMessage] = useState(false);

  const queryClient = useQueryClient();
  const { profile } = useAuth();
  // Só o super admin configura o provedor; para os demais é "falar com o suporte"
  const isSuperAdmin = profile?.user_type === 'super_admin';

  const { data: approvedSenders = [], isLoading: loadingSenders } = useQuery({
    queryKey: ['approved-senders'],
    queryFn: getApprovedSenders,
  });

  const { data: settings } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSystemSettings,
  });

  const { data: providerReady } = useQuery({
    queryKey: ['provider-ready'],
    queryFn: hasUsableProvider,
  });

  const { data: balance = 0 } = useQuery({
    queryKey: ['credit-balance'],
    queryFn: () => getCreditBalance(),
  });

  const { data: contactGroups = [], isLoading: loadingGroups } = useQuery({
    queryKey: ['contact-groups'],
    queryFn: getContactGroups,
  });

  const { data: groupContacts = [] } = useQuery({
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
    enabled: selectedGroups.length > 0 && !useManualRecipients,
  });

  // Pre-seleciona o remetente padrao do tenant
  useEffect(() => {
    if (sender || approvedSenders.length === 0) return;
    const preferred = approvedSenders.find((s: UsableSender) => s.is_default) ?? approvedSenders[0];
    setSender(preferred.sender_name);
  }, [approvedSenders, sender]);

  // Valida a mensagem contra a lista do super admin enquanto o usuario escreve.
  // O bloqueio definitivo acontece no servidor; aqui e so para avisar antes.
  useEffect(() => {
    const text = message.trim();
    if (!text || settings?.keyword_blocking_enabled === false) {
      setBlockedWords([]);
      setWarnWords([]);
      return;
    }

    let cancelled = false;
    setCheckingMessage(true);
    const timer = setTimeout(async () => {
      const result = await checkMessageKeywords(text);
      if (cancelled) return;
      setBlockedWords(result.matched);
      setWarnWords(result.warnings);
      setCheckingMessage(false);
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setCheckingMessage(false);
    };
  }, [message, settings?.keyword_blocking_enabled]);

  const sendMutation = useMutation({
    mutationFn: sendSMS,
    onSuccess: (result) => {
      if (result.scheduled) {
        toast.success(`Agendado para ${result.total} destinatario(s).`);
      } else if (result.failed === 0) {
        toast.success(`Enviado para ${result.sent} destinatario(s).`);
      } else if (result.sent === 0) {
        toast.error(
          `Nenhuma mensagem saiu. Primeiro erro: ${result.results.find((r) => !r.ok)?.error ?? 'desconhecido'}`,
        );
      } else {
        toast.warning(`${result.sent} enviada(s), ${result.failed} falhou/falharam.`);
      }

      result.warnings.forEach((warning) => toast.warning(warning));

      if (result.sent > 0 || result.scheduled) {
        setMessage("");
        setRecipients("");
        setScheduledDate("");
        setIsScheduled(false);
        setSelectedGroups([]);
      }

      queryClient.invalidateQueries({ queryKey: ['credit-balance'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['message-stats'] });
      queryClient.invalidateQueries({ queryKey: ['scheduled-sms'] });
      queryClient.invalidateQueries({ queryKey: ['credit-logs'] });
    },
    onError: (error: Error) => {
      if (error instanceof SendSMSError) {
        if (error.code === 'blocked_keywords') {
          setBlockedWords(error.matched ?? []);
          toast.error(
            `Mensagem bloqueada. Termos proibidos: ${(error.matched ?? []).join(', ')}`,
            { duration: 8000 },
          );
          return;
        }
        toast.error(error.message, { duration: 7000 });
        return;
      }
      toast.error(error.message || "Erro ao enviar SMS");
    },
  });

  const segments = countSegments(message);
  const recipientList = useManualRecipients
    ? recipients.split(/[,;\n]/).map((r) => r.trim()).filter(Boolean)
    : groupContacts.map((c) => c.phone);
  const recipientCount = recipientList.length;
  const estimatedCost = recipientCount * segments;

  const selectedGroupsNames = useMemo(
    () => contactGroups
      .filter((group) => selectedGroups.includes(group.id))
      .map((group) => group.name)
      .join(', '),
    [contactGroups, selectedGroups],
  );

  const hasBlockedWords = blockedWords.length > 0;
  const noSenders = !loadingSenders && approvedSenders.length === 0;
  const creditsShort = settings?.enforce_credits && estimatedCost > balance;

  const canSend =
    !sendMutation.isPending &&
    !hasBlockedWords &&
    !noSenders &&
    !creditsShort &&
    message.trim().length > 0 &&
    sender.length > 0 &&
    recipientCount > 0 &&
    (!isScheduled || scheduledDate.length > 0);

  const handleSend = () => {
    if (!message.trim()) return toast.error("Digite a mensagem");
    if (!sender) return toast.error("Selecione um remetente aprovado");
    if (recipientCount === 0) {
      return toast.error(
        useManualRecipients
          ? "Digite pelo menos um número"
          : "Os grupos selecionados não possuem contatos",
      );
    }
    if (isScheduled && !scheduledDate) return toast.error("Escolha a data e hora do agendamento");

    if (isScheduled && new Date(scheduledDate).getTime() <= Date.now()) {
      return toast.error("A data de agendamento tem de estar no futuro");
    }

    sendMutation.mutate({
      message: message.trim(),
      sender_name: sender,
      recipients: recipientList,
      group_name: useManualRecipients ? null : selectedGroupsNames || null,
      scheduled_at: isScheduled && scheduledDate
        ? new Date(scheduledDate).toISOString()
        : null,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Enviar SMS</h1>
        <p className="text-gray-600 mt-1">Envio com validação de conteúdo e remetente</p>
      </div>

      {providerReady === false && (
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Envio não habilitado</AlertTitle>
          <AlertDescription>
            {isSuperAdmin
              ? 'Nenhuma credencial de provedor ativa. Configure em Configurações → Provedor.'
              : 'A sua conta ainda não está habilitada para enviar. Abra um chamado em Suporte.'}
          </AlertDescription>
        </Alert>
      )}

      {noSenders && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Nenhum remetente aprovado</AlertTitle>
          <AlertDescription>
            Voce ainda nao tem remetentes aprovados. Peca a aprovacao em{" "}
            <strong>Remetentes</strong> — so remetentes aprovados podem enviar mensagens.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-blue-600" />
                Composicao da Mensagem
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <Label htmlFor="sender">Remetente</Label>
                  <span className="text-xs text-gray-500">
                    {approvedSenders.length} aprovado(s)
                  </span>
                </div>
                <Select value={sender} onValueChange={setSender} disabled={loadingSenders || noSenders}>
                  <SelectTrigger id="sender">
                    <SelectValue placeholder={
                      loadingSenders ? "Carregando remetentes..."
                        : noSenders ? "Nenhum remetente aprovado"
                        : "Selecione um remetente aprovado"
                    } />
                  </SelectTrigger>
                  <SelectContent>
                    {approvedSenders.map((option: UsableSender) => (
                      <SelectItem key={option.id} value={option.sender_name}>
                        <span className="flex items-center gap-2">
                          {option.sender_name}
                          {option.phone_number && (
                            <span className="text-xs text-gray-500">({option.phone_number})</span>
                          )}
                          {option.is_default && <Badge variant="secondary" className="text-xs">padrão</Badge>}
                          {!option.owned && <Badge variant="outline" className="text-xs">do sistema</Badge>}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="message">Mensagem</Label>
                <Textarea
                  id="message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Digite sua mensagem aqui..."
                  rows={4}
                  className={`resize-none ${hasBlockedWords ? 'border-red-500 focus-visible:ring-red-500' : ''}`}
                />
                <div className="flex justify-between text-xs text-gray-500 mt-1">
                  <span>{message.length} caracteres</span>
                  <span className="flex items-center gap-2">
                    {checkingMessage && <Loader2 className="h-3 w-3 animate-spin" />}
                    {segments} segmento(s) SMS
                  </span>
                </div>
              </div>

              {hasBlockedWords && (
                <Alert variant="destructive">
                  <ShieldAlert className="h-4 w-4" />
                  <AlertTitle>Mensagem bloqueada pela politica do sistema</AlertTitle>
                  <AlertDescription>
                    <span>Remova os termos proibidos para continuar:</span>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {blockedWords.map((word) => (
                        <Badge key={word} variant="destructive">{word}</Badge>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              {!hasBlockedWords && warnWords.length > 0 && (
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Termos sob atenção</AlertTitle>
                  <AlertDescription>
                    <span>O envio e permitido, mas estes termos costumam reduzir a entrega:</span>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {warnWords.map((word) => (
                        <Badge key={word} variant="outline">{word}</Badge>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              <div className="space-y-3">
                <Label>Destinatarios</Label>
                <div className="flex items-center space-x-6">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="manual"
                      checked={useManualRecipients}
                      onCheckedChange={() => {
                        setUseManualRecipients(true);
                        setSelectedGroups([]);
                      }}
                    />
                    <Label htmlFor="manual" className="flex items-center gap-1 cursor-pointer">
                      <Phone className="h-4 w-4" />
                      Números Manuais
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="groups"
                      checked={!useManualRecipients}
                      onCheckedChange={() => {
                        setUseManualRecipients(false);
                        setRecipients("");
                      }}
                    />
                    <Label htmlFor="groups" className="flex items-center gap-1 cursor-pointer">
                      <Group className="h-4 w-4" />
                      Grupos de Contatos
                    </Label>
                  </div>
                </div>

                {useManualRecipients ? (
                  <>
                    <Textarea
                      id="recipients"
                      value={recipients}
                      onChange={(e) => setRecipients(e.target.value)}
                      placeholder="Números separados por virgula (ex: +5511999998888, 11988887777)"
                      rows={3}
                      className="resize-none"
                    />
                    <p className="text-xs text-gray-500">
                      Números sem código de país recebem +{settings?.default_country_code ?? '55'} automaticamente.
                    </p>
                  </>
                ) : (
                  <div className="space-y-3">
                    {loadingGroups ? (
                      <div className="text-center py-4 text-gray-500">Carregando grupos...</div>
                    ) : contactGroups.length === 0 ? (
                      <div className="text-center py-4 text-gray-500">
                        <Group className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p>Nenhum grupo encontrado</p>
                        <p className="text-sm">Crie grupos na seção "Contatos"</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto border rounded p-2">
                        {contactGroups.map((group: ContactGroup) => (
                          <div key={group.id} className="flex items-center space-x-2">
                            <Checkbox
                              id={`group-${group.id}`}
                              checked={selectedGroups.includes(group.id)}
                              onCheckedChange={(checked) =>
                                setSelectedGroups((prev) =>
                                  checked ? [...prev, group.id] : prev.filter((id) => id !== group.id),
                                )
                              }
                            />
                            <Label htmlFor={`group-${group.id}`} className="text-sm cursor-pointer">
                              {group.name}
                            </Label>
                          </div>
                        ))}
                      </div>
                    )}

                    {selectedGroups.length > 0 && (
                      <div className="text-sm text-gray-600">
                        <strong>Grupos:</strong> {selectedGroupsNames}
                        <br />
                        <strong>Contatos únicos:</strong> {groupContacts.length}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="schedule"
                  checked={isScheduled}
                  onCheckedChange={(checked) => setIsScheduled(!!checked)}
                />
                <Label htmlFor="schedule" className="cursor-pointer">Agendar envio</Label>
              </div>

              {isScheduled && (
                <div>
                  <Label htmlFor="scheduledDate">Data e Hora do Envio</Label>
                  <Input
                    id="scheduledDate"
                    type="datetime-local"
                    value={scheduledDate}
                    min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
                    onChange={(e) => setScheduledDate(e.target.value)}
                  />
                </div>
              )}

              <Button
                onClick={handleSend}
                disabled={!canSend}
                className="w-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white shadow-lg hover:shadow-xl transition-all duration-300"
                size="lg"
              >
                {sendMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                {sendMutation.isPending
                  ? "Processando..."
                  : isScheduled ? "Agendar SMS" : "Enviar SMS"}
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5 text-green-600" />
                Créditos
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-600">
                  {balance.toLocaleString('pt-BR')}
                </div>
                <p className="text-sm text-gray-600">
                  {settings?.enforce_credits
                    ? "créditos disponíveis"
                    : "controle de créditos desativado"}
                </p>
              </div>
              {creditsShort && (
                <p className="text-xs text-red-600 text-center mt-2">
                  Saldo insuficiente para este envio ({estimatedCost} necessarios).
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="text-sm">Resumo do Envio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Remetente:</span>
                <span className="font-medium">{sender || "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Destino:</span>
                <span className="font-medium">{useManualRecipients ? "Manual" : "Grupos"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Destinatarios:</span>
                <span className="font-medium">{recipientCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Segmentos / msg:</span>
                <span className="font-medium">{segments}</span>
              </div>
              <div className="pt-2 border-t flex justify-between font-medium">
                <span>Custo estimado:</span>
                <span className="text-blue-600">{estimatedCost.toLocaleString('pt-BR')} créditos</span>
              </div>
              <div className="pt-2 border-t space-y-1">
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  {hasBlockedWords
                    ? <ShieldAlert className="h-3 w-3 text-red-500" />
                    : <CheckCircle2 className="h-3 w-3 text-green-500" />}
                  Conteúdo {hasBlockedWords ? "bloqueado" : "aprovado"}
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  {noSenders
                    ? <ShieldAlert className="h-3 w-3 text-red-500" />
                    : <CheckCircle2 className="h-3 w-3 text-green-500" />}
                  Remetente {noSenders ? "pendente" : "aprovado"}
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  {providerReady
                    ? <CheckCircle2 className="h-3 w-3 text-green-500" />
                    : <ShieldAlert className="h-3 w-3 text-red-500" />}
                  Envio {providerReady ? "habilitado" : "não habilitado"}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-blue-50/60">
            <CardContent className="pt-6 text-xs text-blue-900 space-y-2">
              <p className="font-medium flex items-center gap-1">
                <ExternalLink className="h-3 w-3" /> Como funciona
              </p>
              <p>
                O envio passa pelo servidor: a mensagem e validada contra a lista de palavras
                proibidas, o remetente precisa estar aprovado e só depois a mensagem sai.
                O status de entrega aparece em Mensagens assim que a operadora confirma.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
