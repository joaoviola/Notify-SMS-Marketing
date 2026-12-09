import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Settings as SettingsIcon, Save, Key, ShieldCheck, Loader2,
  CheckCircle2, AlertTriangle, Globe, Copy, ScrollText, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getUserProfile, updateUserProfile } from "@/services/supabaseApi";
import {
  getProviderConfig, saveProviderConfig, type ProviderScope,
} from "@/services/smsApi";
import {
  getSystemSettings, updateSystemSettings, getPersonalDataSummary,
  getMyDeletionRequest, requestDataDeletion, cancelDataDeletion,
} from "@/services/adminApi";
import { useAuth } from "@/hooks/useAuth";
import { SUPABASE_URL } from "@/integrations/supabase/client";

interface TwilioFormState {
  account_sid: string;
  auth_token: string;
  messaging_service_sid: string;
  default_from: string;
  is_active: boolean;
}

const EMPTY_TWILIO: TwilioFormState = {
  account_sid: "",
  auth_token: "",
  messaging_service_sid: "",
  default_from: "",
  is_active: true,
};

function TwilioCard({ scope, title, description }: {
  scope: ProviderScope;
  title: string;
  description: string;
}) {
  const [form, setForm] = useState<TwilioFormState>(EMPTY_TWILIO);
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ['provider-config', scope],
    queryFn: () => getProviderConfig(scope),
  });

  useEffect(() => {
    if (!config?.configured) return;
    setForm({
      account_sid: config.account_sid ?? "",
      auth_token: "",
      messaging_service_sid: config.messaging_service_sid ?? "",
      default_from: config.default_from ?? "",
      is_active: config.is_active ?? true,
    });
  }, [config]);

  const saveMutation = useMutation({
    mutationFn: () => saveProviderConfig({
      account_sid: form.account_sid.trim(),
      auth_token: form.auth_token.trim() || undefined,
      messaging_service_sid: form.messaging_service_sid.trim(),
      default_from: form.default_from.trim(),
      scope,
      is_active: form.is_active,
    }),
    onSuccess: () => {
      toast.success("Credenciais Twilio salvas.");
      setForm((prev) => ({ ...prev, auth_token: "" }));
      queryClient.invalidateQueries({ queryKey: ['provider-config', scope] });
      queryClient.invalidateQueries({ queryKey: ['provider-ready'] });
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao salvar credenciais"),
  });

  const handleSave = () => {
    if (!form.account_sid.trim()) return toast.error("Informe o Account SID");
    if (!form.account_sid.trim().startsWith("AC")) {
      return toast.error("O Account SID da Twilio comeca por 'AC'");
    }
    if (!config?.has_token && !form.auth_token.trim()) {
      return toast.error("Informe o Auth Token na primeira configuracao");
    }
    if (!form.messaging_service_sid.trim() && !form.default_from.trim()) {
      return toast.error("Informe um numero remetente padrao ou um Messaging Service SID");
    }
    saveMutation.mutate();
  };

  return (
    <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Key className="h-5 w-5 text-green-600" />
            {title}
          </span>
          {config?.configured ? (
            <Badge className="bg-green-100 text-green-800">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Configurado
            </Badge>
          ) : (
            <Badge variant="outline">Nao configurado</Badge>
          )}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="py-6 text-center">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
          </div>
        ) : (
          <>
            <div>
              <Label htmlFor={`sid-${scope}`}>Account SID</Label>
              <Input
                id={`sid-${scope}`}
                value={form.account_sid}
                onChange={(e) => setForm((p) => ({ ...p, account_sid: e.target.value }))}
                placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                autoComplete="off"
              />
            </div>

            <div>
              <Label htmlFor={`token-${scope}`}>Auth Token</Label>
              <Input
                id={`token-${scope}`}
                type="password"
                value={form.auth_token}
                onChange={(e) => setForm((p) => ({ ...p, auth_token: e.target.value }))}
                placeholder={config?.has_token ? "•••••••• (deixe vazio para manter)" : "Seu Auth Token"}
                autoComplete="new-password"
              />
              <p className="text-xs text-gray-500 mt-1">
                O token fica apenas no servidor e nunca e devolvido ao navegador.
              </p>
            </div>

            <div>
              <Label htmlFor={`from-${scope}`}>Numero remetente padrao</Label>
              <Input
                id={`from-${scope}`}
                value={form.default_from}
                onChange={(e) => setForm((p) => ({ ...p, default_from: e.target.value }))}
                placeholder="+15017122661"
              />
              <p className="text-xs text-gray-500 mt-1">
                Usado quando o remetente aprovado nao tem numero proprio associado.
              </p>
            </div>

            <div>
              <Label htmlFor={`msid-${scope}`}>Messaging Service SID (opcional)</Label>
              <Input
                id={`msid-${scope}`}
                value={form.messaging_service_sid}
                onChange={(e) => setForm((p) => ({ ...p, messaging_service_sid: e.target.value }))}
                placeholder="MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label htmlFor={`active-${scope}`} className="cursor-pointer">Credencial ativa</Label>
                <p className="text-xs text-gray-500">Desative para suspender envios por esta conta.</p>
              </div>
              <Switch
                id={`active-${scope}`}
                checked={form.is_active}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, is_active: checked }))}
              />
            </div>

            <Button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              className="w-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600"
            >
              {saveMutation.isPending
                ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                : <Save className="h-4 w-4 mr-2" />}
              Salvar credenciais
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SystemSettingsCard() {
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSystemSettings,
  });

  const [countryCode, setCountryCode] = useState("");

  useEffect(() => {
    if (settings?.default_country_code) setCountryCode(settings.default_country_code);
  }, [settings?.default_country_code]);

  const updateMutation = useMutation({
    mutationFn: updateSystemSettings,
    onSuccess: () => {
      toast.success("Configuracoes do sistema atualizadas.");
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao atualizar configuracoes"),
  });

  const toggles = [
    {
      key: 'keyword_blocking_enabled' as const,
      label: 'Bloqueio por palavras-chave',
      hint: 'Valida toda mensagem contra a lista de palavras proibidas antes de enviar.',
    },
    {
      key: 'require_sender_approval' as const,
      label: 'Exigir remetente aprovado',
      hint: 'Somente remetentes com aprovacao explicita podem enviar mensagens.',
    },
    {
      key: 'enforce_credits' as const,
      label: 'Cobrar creditos por envio',
      hint: 'Debita o saldo do tenant a cada segmento enviado, com estorno em caso de falha.',
    },
  ];

  return (
    <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-purple-600" />
          Politicas Globais do Sistema
        </CardTitle>
        <CardDescription>
          Valem para todos os tenants. Apenas o super admin altera.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="py-6 text-center">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
          </div>
        ) : (
          <>
            {toggles.map((toggle) => (
              <div key={toggle.key} className="flex items-center justify-between rounded-lg border p-3 gap-4">
                <div className="min-w-0">
                  <Label htmlFor={toggle.key} className="cursor-pointer">{toggle.label}</Label>
                  <p className="text-xs text-gray-500">{toggle.hint}</p>
                </div>
                <Switch
                  id={toggle.key}
                  checked={settings?.[toggle.key] ?? false}
                  disabled={updateMutation.isPending}
                  onCheckedChange={(checked) =>
                    updateMutation.mutate({ [toggle.key]: checked })
                  }
                />
              </div>
            ))}

            <div className="rounded-lg border p-3 space-y-2">
              <Label htmlFor="country-code" className="flex items-center gap-1">
                <Globe className="h-4 w-4" />
                Codigo de pais padrao
              </Label>
              <p className="text-xs text-gray-500">
                Numeros digitados sem o indicativo recebem este prefixo (55 = Brasil,
                351 = Portugal, 244 = Angola).
              </p>
              <div className="flex gap-2">
                <Input
                  id="country-code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="55"
                  className="w-28"
                />
                <Button
                  variant="outline"
                  disabled={
                    updateMutation.isPending ||
                    !countryCode ||
                    countryCode === settings?.default_country_code
                  }
                  onClick={() => updateMutation.mutate({ default_country_code: countryCode })}
                >
                  Salvar
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function WebhookInfoCard() {
  const statusUrl = `${SUPABASE_URL}/functions/v1/twilio-status`;

  return (
    <Card className="border-0 shadow-lg bg-blue-50/60">
      <CardHeader>
        <CardTitle className="text-base text-blue-900">
          Status de entrega (webhook da Twilio)
        </CardTitle>
        <CardDescription className="text-blue-800">
          Configure este URL no seu Messaging Service da Twilio para que o status real
          de cada mensagem (entregue, falhou) apareca em Mensagens.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex gap-2">
          <Input readOnly value={statusUrl} className="font-mono text-xs bg-white" />
          <Button
            variant="outline"
            size="icon"
            onClick={() => {
              navigator.clipboard.writeText(statusUrl);
              toast.success("URL copiado");
            }}
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
        {/27\.0\.0\.1|localhost/.test(statusUrl) && (
          <Alert className="mt-3">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Ambiente local</AlertTitle>
            <AlertDescription>
              A Twilio nao consegue alcancar enderecos locais. O status de entrega so sera
              atualizado automaticamente depois de publicar o projeto.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

// Direito do titular: pedir a exclusao total dos seus dados.
// O pedido vai para o painel "Solicitacoes LGPD" do super admin.
function PrivacyCard() {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");

  const { data: summary } = useQuery({
    queryKey: ['personal-data-summary'],
    queryFn: () => getPersonalDataSummary(),
  });

  const { data: request, isLoading } = useQuery({
    queryKey: ['my-deletion-request'],
    queryFn: getMyDeletionRequest,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['my-deletion-request'] });
    queryClient.invalidateQueries({ queryKey: ['deletion-requests'] });
  };

  const requestMutation = useMutation({
    mutationFn: () => requestDataDeletion(reason.trim() || undefined),
    onSuccess: () => {
      toast.success("Pedido registrado. O administrador vai analisar.");
      setReason("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancelMutation = useMutation({
    mutationFn: cancelDataDeletion,
    onSuccess: () => { toast.success("Pedido cancelado."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const openRequest = request && ['pending', 'approved'].includes(request.status);
  const dataRows = Object.entries(summary ?? {}).filter(([key]) => key !== 'user_id');

  return (
    <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScrollText className="h-5 w-5 text-purple-600" />
          Privacidade e dados (LGPD)
        </CardTitle>
        <CardDescription>
          Veja o que guardamos sobre voce e peca a exclusao a qualquer momento.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label>Dados guardados nesta conta</Label>
          <div className="grid gap-2 sm:grid-cols-2 mt-2">
            {dataRows.map(([key, value]) => (
              <div key={key} className="flex justify-between p-2 rounded bg-gray-50 text-sm">
                <span className="text-gray-600 capitalize">{key.replace(/_/g, ' ')}</span>
                <span className="font-medium">{String(value)}</span>
              </div>
            ))}
          </div>
        </div>

        {isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
        ) : openRequest ? (
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Pedido de exclusao em andamento</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>
                Status:{' '}
                <strong>
                  {request.status === 'pending'
                    ? 'aguardando analise'
                    : 'aprovado, aguardando execucao'}
                </strong>
                , desde {new Date(request.requested_at).toLocaleString('pt-BR')}.
              </p>
              {request.status === 'pending' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => cancelMutation.mutate()}
                  disabled={cancelMutation.isPending}
                >
                  Cancelar pedido
                </Button>
              )}
            </AlertDescription>
          </Alert>
        ) : request?.status === 'completed' ? (
          <Alert>
            <CheckCircle2 className="h-4 w-4" />
            <AlertTitle>Dados ja removidos</AlertTitle>
            <AlertDescription>
              A exclusao foi executada em{' '}
              {request.completed_at
                ? new Date(request.completed_at).toLocaleString('pt-BR')
                : '-'}
              .
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {request?.status === 'rejected' && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Pedido anterior rejeitado</AlertTitle>
                <AlertDescription>
                  {request.review_notes ?? 'Sem justificativa registrada.'}
                </AlertDescription>
              </Alert>
            )}
            <div>
              <Label htmlFor="lgpd-reason">Motivo (opcional)</Label>
              <Input
                id="lgpd-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex: encerramento da operacao"
              />
            </div>
            <Button
              variant="destructive"
              className="w-full"
              disabled={requestMutation.isPending}
              onClick={() => requestMutation.mutate()}
            >
              {requestMutation.isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4 mr-2" />
              )}
              Solicitar exclusao total dos meus dados
            </Button>
            <p className="text-xs text-gray-500">
              O pedido e analisado por um administrador antes de ser executado. O historico
              de creditos e anonimizado, nao apagado, para manter a auditoria financeira.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function Settings() {
  const { profile: authProfile, refetchProfile } = useAuth();
  const isSuperAdmin = authProfile?.user_type === 'super_admin';
  const queryClient = useQueryClient();

  const { data: profile, isLoading } = useQuery({
    queryKey: ['user-profile'],
    queryFn: getUserProfile,
  });

  const [form, setForm] = useState({ full_name: "", company_name: "", phone: "" });

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name ?? "",
      company_name: profile.company_name ?? "",
      phone: profile.phone ?? "",
    });
  }, [profile]);

  const saveProfileMutation = useMutation({
    mutationFn: () => updateUserProfile(form),
    onSuccess: () => {
      toast.success("Perfil atualizado.");
      queryClient.invalidateQueries({ queryKey: ['user-profile'] });
      refetchProfile();
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao salvar perfil"),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Configuracoes</h1>
          <p className="text-gray-600 mt-1">Perfil, provedor de SMS e politicas do sistema</p>
        </div>
        <div className="text-center py-12">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" />
          <p className="mt-2 text-gray-600">Carregando configuracoes...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Configuracoes</h1>
        <p className="text-gray-600 mt-1">Perfil, provedor de SMS e politicas do sistema</p>
      </div>

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className={`grid w-full ${isSuperAdmin ? 'grid-cols-4' : 'grid-cols-3'}`}>
          <TabsTrigger value="profile">Perfil</TabsTrigger>
          <TabsTrigger value="provider">Twilio</TabsTrigger>
          <TabsTrigger value="privacy">Privacidade</TabsTrigger>
          {isSuperAdmin && <TabsTrigger value="system">Sistema</TabsTrigger>}
        </TabsList>

        <TabsContent value="profile" className="mt-6">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm max-w-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <SettingsIcon className="h-5 w-5 text-blue-600" />
                Informacoes Pessoais
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="fullName">Nome Completo</Label>
                <Input
                  id="fullName"
                  value={form.full_name}
                  onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
                  placeholder="Seu nome completo"
                />
              </div>
              <div>
                <Label htmlFor="companyName">Nome da Empresa</Label>
                <Input
                  id="companyName"
                  value={form.company_name}
                  onChange={(e) => setForm((p) => ({ ...p, company_name: e.target.value }))}
                  placeholder="Nome da sua empresa"
                />
              </div>
              <div>
                <Label htmlFor="phone">Telefone</Label>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+5511999998888"
                />
              </div>
              <div className="rounded-lg bg-gray-50 p-3 text-sm">
                <span className="text-gray-600">Tipo de conta: </span>
                <Badge variant="secondary">
                  {profile?.user_type === 'super_admin' ? 'Super Admin'
                    : profile?.user_type === 'admin' ? 'Admin' : 'Usuario'}
                </Badge>
              </div>
              <Button
                onClick={() => saveProfileMutation.mutate()}
                disabled={saveProfileMutation.isPending}
                className="w-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600"
              >
                {saveProfileMutation.isPending
                  ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  : <Save className="h-4 w-4 mr-2" />}
                Salvar Perfil
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="provider" className="mt-6 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <TwilioCard
              scope="self"
              title="Twilio da minha conta"
              description="Credenciais usadas para os seus envios. Tem prioridade sobre a credencial global."
            />
            {isSuperAdmin && (
              <TwilioCard
                scope="global"
                title="Twilio global do sistema"
                description="Usada por qualquer tenant que nao tenha credencial propria configurada."
              />
            )}
          </div>
          <WebhookInfoCard />
        </TabsContent>

        <TabsContent value="privacy" className="mt-6">
          <div className="max-w-2xl">
            <PrivacyCard />
          </div>
        </TabsContent>

        {isSuperAdmin && (
          <TabsContent value="system" className="mt-6">
            <div className="max-w-2xl">
              <SystemSettingsCard />
            </div>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
