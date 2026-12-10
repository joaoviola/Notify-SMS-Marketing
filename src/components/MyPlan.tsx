// "Meu Plano" — o que o inquilino vê no lugar de qualquer configuração de
// provedor. Mostra saldo, plano ativo, consumo dos limites e o formulário de
// pedido de crédito, que se monta a partir dos planos criados pelo super admin.

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Coins, Check, Clock, Loader2, Sparkles, Send, CircleCheck,
  CircleX, Rocket, Info, LifeBuoy,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listPlans, getMyPlan, requestLicense, getMyLicenseRequests,
  cancelLicenseRequest, type Plan,
} from "@/services/platformApi";

const STATUS_META: Record<string, { label: string; className: string }> = {
  pending: { label: "Em análise", className: "bg-yellow-100 text-yellow-800" },
  approved: { label: "Aprovado", className: "bg-green-100 text-green-800" },
  rejected: { label: "Recusado", className: "bg-red-100 text-red-800" },
  cancelled: { label: "Cancelado", className: "bg-gray-200 text-gray-700" },
};

const LIMIT_LABELS: Record<string, string> = {
  max_forms: 'Formulários',
  max_contacts: 'Contatos',
  max_senders: 'Remetentes',
  max_webhooks: 'Webhooks',
  max_api_keys: 'Chaves de API',
};

const USAGE_KEY: Record<string, keyof MyPlanUsage> = {
  max_forms: 'forms',
  max_contacts: 'contacts',
  max_senders: 'senders',
  max_webhooks: 'webhooks',
  max_api_keys: 'api_keys',
};

type MyPlanUsage = {
  forms: number; contacts: number; senders: number;
  webhooks: number; api_keys: number;
};

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency', currency, maximumFractionDigits: 0,
  }).format(value);
}

export function MyPlan() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Plan | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [form, setForm] = useState({ credits: '', phone: '', note: '' });

  const { data: plans = [], isLoading: loadingPlans } = useQuery({
    queryKey: ['plans'],
    queryFn: listPlans,
  });

  const { data: myPlan, isLoading: loadingPlan } = useQuery({
    queryKey: ['my-plan'],
    queryFn: getMyPlan,
    refetchInterval: 60000,
  });

  const { data: requests = [] } = useQuery({
    queryKey: ['my-license-requests'],
    queryFn: getMyLicenseRequests,
    refetchInterval: 30000,
  });

  const pending = requests.find((r) => r.status === 'pending');

  const requestMutation = useMutation({
    mutationFn: (input: { planId?: string | null; credits?: number | null }) =>
      requestLicense({
        planId: input.planId ?? null,
        credits: input.credits ?? null,
        phone: form.phone.trim() || undefined,
        note: form.note.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Pedido enviado. Você recebe a confirmação em breve.");
      setSelected(null);
      setCustomOpen(false);
      setForm({ credits: '', phone: '', note: '' });
      queryClient.invalidateQueries({ queryKey: ['my-license-requests'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancelMutation = useMutation({
    mutationFn: cancelLicenseRequest,
    onSuccess: () => {
      toast.success("Pedido cancelado.");
      queryClient.invalidateQueries({ queryKey: ['my-license-requests'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const publicPlans = useMemo(
    () => plans.filter((p) => p.is_active && p.is_public),
    [plans],
  );

  const limitRows = useMemo(() => {
    if (!myPlan?.limits) return [];
    return Object.entries(myPlan.limits)
      .filter(([, max]) => typeof max === 'number' && max > 0)
      .map(([key, max]) => {
        const usageKey = USAGE_KEY[key];
        const used = usageKey ? myPlan.usage[usageKey] ?? 0 : 0;
        return {
          key,
          label: LIMIT_LABELS[key] ?? key,
          used,
          max: max as number,
          pct: Math.min((used / (max as number)) * 100, 100),
        };
      });
  }, [myPlan]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Meu Plano</h1>
        <p className="text-gray-600 mt-1">
          Saldo, limites e pedidos de crédito
        </p>
      </div>

      {/* Resumo */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Créditos disponíveis</p>
              <Coins className="h-4 w-4 text-slate-400" />
            </div>
            <p className="text-3xl font-semibold text-slate-900 mt-1">
              {loadingPlan ? '—' : (myPlan?.balance ?? 0).toLocaleString('pt-BR')}
            </p>
            <p className="text-xs text-slate-500 mt-1">1 crédito = 1 mensagem</p>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm md:col-span-2">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">Plano atual</p>
              <Sparkles className="h-4 w-4 text-slate-400" />
            </div>
            {loadingPlan ? (
              <p className="text-2xl font-semibold text-slate-900 mt-1">—</p>
            ) : myPlan?.has_plan ? (
              <>
                <p className="text-2xl font-semibold text-slate-900 mt-1">
                  {myPlan.plan_name}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {myPlan.expires_at
                    ? `Válido até ${new Date(myPlan.expires_at).toLocaleDateString('pt-BR')}`
                    : 'Sem data de expiração'}
                </p>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold text-slate-900 mt-1">Sem plano</p>
                <p className="text-xs text-slate-500 mt-1">
                  Escolha um plano abaixo para liberar mais recursos.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Consumo dos limites */}
      {limitRows.length > 0 && (
        <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Uso do plano</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {limitRows.map((row) => (
              <div key={row.key} className="space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">{row.label}</span>
                  <span className={row.pct >= 90 ? 'text-red-600 font-medium' : 'text-slate-500'}>
                    {row.used} / {row.max}
                  </span>
                </div>
                <Progress value={row.pct} className="h-1.5" />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Pedido em aberto */}
      {pending && (
        <Alert>
          <Clock className="h-4 w-4" />
          <AlertTitle>Pedido em análise</AlertTitle>
          <AlertDescription className="flex items-center justify-between gap-4 flex-wrap">
            <span>
              {pending.plan_name
                ? `Plano ${pending.plan_name}`
                : `${pending.requested_credits?.toLocaleString('pt-BR')} créditos`}
              {' · '}
              enviado em {new Date(pending.created_at).toLocaleString('pt-BR')}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => cancelMutation.mutate(pending.id)}
              disabled={cancelMutation.isPending}
            >
              Cancelar pedido
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Catálogo */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 mb-3">Planos disponíveis</h2>
        {loadingPlans ? (
          <div className="py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-slate-400" />
          </div>
        ) : publicPlans.length === 0 ? (
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardContent className="py-10 text-center text-slate-500">
              <Info className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p>Nenhum plano publicado no momento.</p>
              <p className="text-sm mt-1">Peça créditos avulsos abaixo ou fale com o suporte.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {publicPlans.map((plan) => {
              const atual = myPlan?.plan_slug === plan.slug;
              return (
                <Card
                  key={plan.id}
                  className={`border-slate-200 shadow-none transition-all ${
                    atual ? 'ring-2 ring-blue-500' : 'hover:border-slate-300'
                  }`}
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center justify-between text-base">
                      {plan.name}
                      {atual && <Badge className="bg-blue-100 text-blue-800">atual</Badge>}
                    </CardTitle>
                    <CardDescription>{plan.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div>
                      <span className="text-3xl font-bold text-gray-900">
                        {formatMoney(plan.price, plan.currency)}
                      </span>
                      <span className="text-sm text-slate-500"> / {plan.billing_period}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-700">
                      {plan.included_credits.toLocaleString('pt-BR')} créditos inclusos
                    </p>
                    <ul className="space-y-1.5 text-sm text-slate-600">
                      {Object.entries(plan.limits)
                        .filter(([, v]) => typeof v === 'number' && v > 0)
                        .map(([key, value]) => (
                          <li key={key} className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 text-green-600 shrink-0" />
                            {(value as number).toLocaleString('pt-BR')} {LIMIT_LABELS[key]?.toLowerCase() ?? key}
                          </li>
                        ))}
                    </ul>
                    <Button
                      className="w-full"
                      variant={atual ? 'outline' : 'default'}
                      disabled={Boolean(pending)}
                      onClick={() => setSelected(plan)}
                    >
                      {atual ? 'Renovar' : 'Solicitar'}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Crédito avulso */}
      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Rocket className="h-4 w-4 text-slate-500" />
            Precisa só de mais créditos?
          </CardTitle>
          <CardDescription>
            Peça uma recarga avulsa sem trocar de plano.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" disabled={Boolean(pending)} onClick={() => setCustomOpen(true)}>
            <Send className="h-4 w-4 mr-2" />
            Pedir créditos avulsos
          </Button>
        </CardContent>
      </Card>

      {/* Histórico */}
      {requests.length > 0 && (
        <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Histórico de pedidos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {requests.map((request) => (
              <div
                key={request.id}
                className="flex items-start justify-between gap-4 p-3 rounded-lg border border-slate-200 flex-wrap"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">
                    {request.plan_name ?? `${request.requested_credits?.toLocaleString('pt-BR')} créditos`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(request.created_at).toLocaleString('pt-BR')}
                  </p>
                  {request.review_notes && (
                    <p className="text-xs text-slate-600 mt-1">{request.review_notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {request.granted_credits ? (
                    <span className="text-xs text-green-700 font-medium">
                      +{request.granted_credits.toLocaleString('pt-BR')}
                    </span>
                  ) : null}
                  <Badge className={STATUS_META[request.status]?.className}>
                    {STATUS_META[request.status]?.label ?? request.status}
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Diálogo: plano */}
      <Dialog open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Solicitar o plano {selected?.name}</DialogTitle>
            <DialogDescription>
              O pedido vai para análise. Assim que aprovado, os créditos entram
              automaticamente na sua conta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
              <p className="flex justify-between">
                <span className="text-slate-600">Valor</span>
                <strong>{selected && formatMoney(selected.price, selected.currency)} / {selected?.billing_period}</strong>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-600">Créditos inclusos</span>
                <strong>{selected?.included_credits.toLocaleString('pt-BR')}</strong>
              </p>
            </div>
            <div>
              <Label htmlFor="plan-phone">Telefone para contato</Label>
              <Input
                id="plan-phone"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+244 923 000 000"
              />
            </div>
            <div>
              <Label htmlFor="plan-note">Observação (opcional)</Label>
              <Textarea
                id="plan-note"
                rows={3}
                value={form.note}
                onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                placeholder="Alguma informação útil para quem vai analisar"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancelar</Button>
            <Button
              disabled={requestMutation.isPending}
              onClick={() => requestMutation.mutate({ planId: selected?.id })}
            >
              {requestMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Enviar pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo: créditos avulsos */}
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pedir créditos avulsos</DialogTitle>
            <DialogDescription>
              Informe quantas mensagens você precisa enviar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="credits-amount">Quantidade de créditos</Label>
              <Input
                id="credits-amount"
                type="number"
                min={1}
                value={form.credits}
                onChange={(e) => setForm((p) => ({ ...p, credits: e.target.value }))}
                placeholder="1000"
              />
              <div className="flex gap-2 mt-2">
                {[500, 1000, 5000, 10000].map((amount) => (
                  <Button
                    key={amount}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setForm((p) => ({ ...p, credits: String(amount) }))}
                  >
                    {amount.toLocaleString('pt-BR')}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <Label htmlFor="credits-phone">Telefone para contato</Label>
              <Input
                id="credits-phone"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="+244 923 000 000"
              />
            </div>
            <div>
              <Label htmlFor="credits-note">Observação (opcional)</Label>
              <Textarea
                id="credits-note"
                rows={2}
                value={form.note}
                onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCustomOpen(false)}>Cancelar</Button>
            <Button
              disabled={requestMutation.isPending}
              onClick={() => {
                const credits = Number(form.credits);
                if (!credits || credits <= 0) {
                  toast.error("Informe uma quantidade de créditos");
                  return;
                }
                requestMutation.mutate({ credits });
              }}
            >
              {requestMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Enviar pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
