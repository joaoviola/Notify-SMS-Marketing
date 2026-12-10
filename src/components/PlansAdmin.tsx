// Administração comercial: catálogo de planos e análise dos pedidos de licença.

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Package, Plus, Pencil, Trash2, Loader2, CheckCircle2, XCircle,
  Clock, Coins, Inbox,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listPlans, upsertPlan, deletePlan, adminListLicenseRequests,
  reviewLicenseRequest, type Plan, type LicenseRequest,
} from "@/services/platformApi";

const FEATURE_CATALOG: Array<{ key: string; label: string }> = [
  { key: 'messages', label: 'Envio de mensagens' },
  { key: 'contacts', label: 'Contatos e grupos' },
  { key: 'scheduling', label: 'Agendamento' },
  { key: 'funnels', label: 'Automações e formulários' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'api', label: 'API de integração' },
  { key: 'priority_support', label: 'Suporte prioritário' },
];

const LIMIT_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'max_forms', label: 'Formulários' },
  { key: 'max_contacts', label: 'Contatos' },
  { key: 'max_senders', label: 'Remetentes' },
  { key: 'max_webhooks', label: 'Webhooks' },
  { key: 'max_api_keys', label: 'Chaves de API' },
];

const EMPTY_PLAN = {
  name: '', description: '', price: 0, currency: 'AOA',
  billing_period: 'mensal', included_credits: 0,
  limits: {} as Record<string, number>,
  features: [] as string[],
  is_active: true, is_public: true, sort_order: 0,
};

const STATUS_META: Record<string, { label: string; className: string }> = {
  pending: { label: 'Em análise', className: 'bg-yellow-100 text-yellow-800' },
  approved: { label: 'Aprovado', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Recusado', className: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelado', className: 'bg-slate-200 text-slate-700' },
};

export function PlansAdmin() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<typeof EMPTY_PLAN & { id?: string } | null>(null);
  const [toDelete, setToDelete] = useState<Plan | null>(null);
  const [reviewing, setReviewing] = useState<{ request: LicenseRequest; action: 'approved' | 'rejected' } | null>(null);
  const [reviewForm, setReviewForm] = useState({ credits: '', notes: '', expires: '' });

  const { data: plans = [], isLoading: loadingPlans } = useQuery({
    queryKey: ['plans'],
    queryFn: listPlans,
  });

  const { data: requests = [], isLoading: loadingRequests } = useQuery({
    queryKey: ['license-requests'],
    queryFn: adminListLicenseRequests,
    refetchInterval: 30000,
  });

  const saveMutation = useMutation({
    mutationFn: () => upsertPlan(editing as Parameters<typeof upsertPlan>[0]),
    onSuccess: () => {
      toast.success("Plano salvo.");
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: deletePlan,
    onSuccess: () => {
      toast.success("Plano removido.");
      setToDelete(null);
      queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reviewMutation = useMutation({
    mutationFn: () => reviewLicenseRequest({
      id: reviewing!.request.id,
      status: reviewing!.action,
      credits: reviewForm.credits ? Number(reviewForm.credits) : undefined,
      notes: reviewForm.notes.trim() || undefined,
      expiresAt: reviewForm.expires ? new Date(reviewForm.expires).toISOString() : null,
    }),
    onSuccess: (_, __) => {
      toast.success(
        reviewing?.action === 'approved'
          ? "Pedido aprovado e créditos liberados."
          : "Pedido recusado.",
      );
      setReviewing(null);
      setReviewForm({ credits: '', notes: '', expires: '' });
      queryClient.invalidateQueries({ queryKey: ['license-requests'] });
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pending = useMemo(() => requests.filter((r) => r.status === 'pending'), [requests]);

  const openReview = (request: LicenseRequest, action: 'approved' | 'rejected') => {
    setReviewing({ request, action });
    setReviewForm({
      credits: String(request.requested_credits ?? ''),
      notes: '',
      expires: '',
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Planos e Licenças</h1>
        <p className="text-gray-600 mt-1">
          Catálogo comercial e pedidos dos clientes
        </p>
      </div>

      <Tabs defaultValue="requests">
        <TabsList className="grid w-full grid-cols-2 max-w-sm">
          <TabsTrigger value="requests">
            Pedidos{pending.length > 0 && ` (${pending.length})`}
          </TabsTrigger>
          <TabsTrigger value="plans">Planos</TabsTrigger>
        </TabsList>

        {/* ---------------- Pedidos ---------------- */}
        <TabsContent value="requests" className="mt-5">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Inbox className="h-4 w-4 text-slate-500" />
                Pedidos de licença ({requests.length})
              </CardTitle>
              <CardDescription>
                Aprovar credita a conta do cliente na hora.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingRequests ? (
                <div className="py-10 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-400" />
                </div>
              ) : requests.length === 0 ? (
                <div className="py-12 text-center text-slate-500">
                  <Inbox className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  <p>Nenhum pedido recebido</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cliente</TableHead>
                        <TableHead>Pedido</TableHead>
                        <TableHead>Saldo atual</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Data</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {requests.map((request) => (
                        <TableRow key={request.id}>
                          <TableCell>
                            <p className="font-medium">{request.owner_name ?? '—'}</p>
                            <p className="text-xs text-slate-500">{request.owner_email}</p>
                            {request.contact_phone && (
                              <p className="text-xs text-slate-500">{request.contact_phone}</p>
                            )}
                          </TableCell>
                          <TableCell>
                            <p className="text-sm font-medium">
                              {request.plan_name ?? `${request.requested_credits?.toLocaleString('pt-BR')} créditos`}
                            </p>
                            {request.note && (
                              <p className="text-xs text-slate-500 max-w-[220px] truncate" title={request.note}>
                                {request.note}
                              </p>
                            )}
                            {request.granted_credits ? (
                              <p className="text-xs text-green-700">
                                concedido: +{request.granted_credits.toLocaleString('pt-BR')}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-sm">
                            {Number(request.owner_balance ?? 0).toLocaleString('pt-BR')}
                          </TableCell>
                          <TableCell>
                            <Badge className={STATUS_META[request.status]?.className}>
                              {STATUS_META[request.status]?.label ?? request.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                            {new Date(request.created_at).toLocaleDateString('pt-BR')}
                          </TableCell>
                          <TableCell className="text-right">
                            {request.status === 'pending' && (
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="sm" variant="outline" className="text-green-700"
                                  onClick={() => openReview(request, 'approved')}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                  Aprovar
                                </Button>
                                <Button
                                  size="sm" variant="outline" className="text-red-700"
                                  onClick={() => openReview(request, 'rejected')}
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------- Planos ---------------- */}
        <TabsContent value="plans" className="mt-5">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-slate-500" />
                  Planos ({plans.length})
                </span>
                <Button size="sm" onClick={() => setEditing({ ...EMPTY_PLAN })}>
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Novo plano
                </Button>
              </CardTitle>
              <CardDescription>
                Os planos públicos aparecem na tela "Meu Plano" dos clientes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingPlans ? (
                <div className="py-10 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-400" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Plano</TableHead>
                        <TableHead>Preço</TableHead>
                        <TableHead>Créditos</TableHead>
                        <TableHead>Recursos</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {plans.map((plan) => (
                        <TableRow key={plan.id} className={plan.is_active ? '' : 'opacity-50'}>
                          <TableCell>
                            <p className="font-medium">{plan.name}</p>
                            <p className="text-xs text-slate-500 max-w-[200px] truncate">
                              {plan.description}
                            </p>
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {plan.price.toLocaleString('pt-BR')} {plan.currency}
                            <span className="text-slate-400"> / {plan.billing_period}</span>
                          </TableCell>
                          <TableCell className="text-sm">
                            {plan.included_credits.toLocaleString('pt-BR')}
                          </TableCell>
                          <TableCell>
                            <span className="text-xs text-slate-500">
                              {plan.features.length} recurso(s)
                            </span>
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1 flex-wrap">
                              <Badge variant={plan.is_active ? 'default' : 'secondary'}>
                                {plan.is_active ? 'Ativo' : 'Inativo'}
                              </Badge>
                              {!plan.is_public && <Badge variant="outline">privado</Badge>}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm" variant="ghost"
                              onClick={() => setEditing({
                                id: plan.id,
                                name: plan.name,
                                description: plan.description ?? '',
                                price: plan.price,
                                currency: plan.currency,
                                billing_period: plan.billing_period,
                                included_credits: plan.included_credits,
                                limits: (plan.limits ?? {}) as Record<string, number>,
                                features: plan.features ?? [],
                                is_active: plan.is_active,
                                is_public: plan.is_public,
                                sort_order: plan.sort_order,
                              })}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setToDelete(plan)}>
                              <Trash2 className="h-4 w-4 text-red-500" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Editor de plano */}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? 'Editar plano' : 'Novo plano'}</DialogTitle>
            <DialogDescription>
              Os limites controlam o que o cliente pode criar na plataforma.
            </DialogDescription>
          </DialogHeader>

          {editing && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="plan-name">Nome</Label>
                  <Input
                    id="plan-name"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Profissional"
                  />
                </div>
                <div>
                  <Label htmlFor="plan-order">Ordem</Label>
                  <Input
                    id="plan-order"
                    type="number"
                    value={editing.sort_order}
                    onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="plan-desc">Descrição</Label>
                <Textarea
                  id="plan-desc"
                  rows={2}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <Label htmlFor="plan-price">Preço</Label>
                  <Input
                    id="plan-price"
                    type="number"
                    value={editing.price}
                    onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label htmlFor="plan-currency">Moeda</Label>
                  <Input
                    id="plan-currency"
                    value={editing.currency}
                    onChange={(e) => setEditing({ ...editing, currency: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Período</Label>
                  <Select
                    value={editing.billing_period}
                    onValueChange={(v) => setEditing({ ...editing, billing_period: v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['mensal', 'trimestral', 'semestral', 'anual', 'avulso'].map((p) => (
                        <SelectItem key={p} value={p}>{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="plan-credits">Créditos</Label>
                  <Input
                    id="plan-credits"
                    type="number"
                    value={editing.included_credits}
                    onChange={(e) => setEditing({ ...editing, included_credits: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <Label>Limites</Label>
                <div className="grid gap-2 sm:grid-cols-3 mt-1">
                  {LIMIT_FIELDS.map((field) => (
                    <div key={field.key}>
                      <Label className="text-xs text-slate-500">{field.label}</Label>
                      <Input
                        type="number"
                        min={0}
                        value={editing.limits[field.key] ?? ''}
                        onChange={(e) => setEditing({
                          ...editing,
                          limits: { ...editing.limits, [field.key]: Number(e.target.value) },
                        })}
                        placeholder="ilimitado"
                        className="h-9"
                      />
                    </div>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-1">Vazio ou 0 = sem limite.</p>
              </div>

              <div>
                <Label>Recursos liberados</Label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {FEATURE_CATALOG.map((feature) => {
                    const on = editing.features.includes(feature.key);
                    return (
                      <button
                        key={feature.key}
                        type="button"
                        onClick={() => setEditing({
                          ...editing,
                          features: on
                            ? editing.features.filter((f) => f !== feature.key)
                            : [...editing.features, feature.key],
                        })}
                        className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                          on
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {feature.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-4">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={editing.is_active}
                    onCheckedChange={(v) => setEditing({ ...editing, is_active: v })}
                  />
                  <Label className="cursor-pointer">Ativo</Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    checked={editing.is_public}
                    onCheckedChange={(v) => setEditing({ ...editing, is_public: v })}
                  />
                  <Label className="cursor-pointer">Visível aos clientes</Label>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button
              disabled={saveMutation.isPending || !editing?.name.trim()}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Salvar plano
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Análise do pedido */}
      <Dialog open={reviewing !== null} onOpenChange={(o) => !o && setReviewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewing?.action === 'approved' ? 'Aprovar pedido' : 'Recusar pedido'}
            </DialogTitle>
            <DialogDescription>
              {reviewing?.request.owner_name} — {reviewing?.request.plan_name
                ?? `${reviewing?.request.requested_credits?.toLocaleString('pt-BR')} créditos`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {reviewing?.action === 'approved' && (
              <>
                <Alert>
                  <Coins className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    Os créditos entram na conta do cliente imediatamente e ficam
                    registados no histórico financeiro.
                  </AlertDescription>
                </Alert>
                <div>
                  <Label htmlFor="review-credits">Créditos a conceder</Label>
                  <Input
                    id="review-credits"
                    type="number"
                    value={reviewForm.credits}
                    onChange={(e) => setReviewForm((p) => ({ ...p, credits: e.target.value }))}
                    placeholder="deixe vazio para usar os do plano"
                  />
                </div>
                <div>
                  <Label htmlFor="review-expires">Validade da licença (opcional)</Label>
                  <Input
                    id="review-expires"
                    type="date"
                    value={reviewForm.expires}
                    onChange={(e) => setReviewForm((p) => ({ ...p, expires: e.target.value }))}
                  />
                </div>
              </>
            )}
            <div>
              <Label htmlFor="review-notes">
                Nota para o cliente {reviewing?.action === 'rejected' && '(recomendada)'}
              </Label>
              <Textarea
                id="review-notes"
                rows={3}
                value={reviewForm.notes}
                onChange={(e) => setReviewForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder={reviewing?.action === 'approved'
                  ? 'Pagamento confirmado'
                  : 'Motivo da recusa'}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewing(null)}>Cancelar</Button>
            <Button disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate()}>
              {reviewMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o plano "{toDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Clientes que já têm este plano mantêm os créditos, mas a assinatura
              fica sem referência. Considere apenas desativá-lo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => toDelete && deleteMutation.mutate(toDelete.id)}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
