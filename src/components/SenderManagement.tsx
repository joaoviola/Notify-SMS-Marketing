// Gestao e controle de remetentes.
//
// A tela muda conforme o papel:
//   * Usuario comum  -> ve os seus remetentes e solicita novos.
//   * Admin/Super    -> cria remetentes e atribui a um tenant, aprova pedidos
//                       e define o remetente padrao do sistema. Nao "solicita".

import { useMemo, useState } from "react";
import { createOwnSender } from "@/services/platformApi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  BadgeCheck, Clock, XCircle, Plus, Trash2, Star, Loader2, Info,
  ShieldCheck, Ban, RefreshCw, Globe, UserCheck,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getMySenders, requestSender, deleteSender, setDefaultSender,
  adminListSenders, adminReviewSender, adminCreateSender, setSystemDefaultSender,
  type SenderStatus, type UserSender, type AdminSenderRow,
} from "@/services/smsApi";
import { getTenantOverview } from "@/services/adminApi";
import { useAuth } from "@/hooks/useAuth";

const STATUS_META: Record<SenderStatus, { label: string; className: string; icon: typeof Clock }> = {
  pending: { label: "Aguardando aprovação", className: "bg-yellow-100 text-yellow-800", icon: Clock },
  approved: { label: "Aprovado", className: "bg-green-100 text-green-800", icon: BadgeCheck },
  rejected: { label: "Rejeitado", className: "bg-red-100 text-red-800", icon: XCircle },
  suspended: { label: "Suspenso", className: "bg-gray-200 text-gray-800", icon: Ban },
};

function StatusBadge({ status }: { status: SenderStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.pending;
  const Icon = meta.icon;
  return (
    <Badge className={meta.className}>
      <Icon className="h-3 w-3 mr-1" />
      {meta.label}
    </Badge>
  );
}

// ---------------------------------------------------------------------------
// Visão do usuário comum: solicitar e acompanhar
// ---------------------------------------------------------------------------

function UserSenderView() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ sender_name: "", phone_number: "", justification: "" });
  const [pendingDelete, setPendingDelete] = useState<UserSender | null>(null);

  const { data: senders = [], isLoading } = useQuery({
    queryKey: ['my-senders'],
    queryFn: getMySenders,
    refetchInterval: 60000,
  });

  const invalidate = () => {
    ['my-senders', 'approved-senders', 'admin-senders'].forEach((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }));
  };

  const requestMutation = useMutation({
    mutationFn: () => requestSender(
      form.sender_name.trim(),
      form.phone_number.trim() || undefined,
      form.justification.trim() || undefined,
    ),
    onSuccess: (sender) => {
      toast.success(`Pedido enviado. "${sender.sender_name}" aguarda aprovação.`);
      setForm({ sender_name: "", phone_number: "", justification: "" });
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao solicitar remetente"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSender(id),
    onSuccess: () => { toast.success("Remetente removido."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => setDefaultSender(id),
    onSuccess: () => { toast.success("Remetente padrão atualizado."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const approvedCount = senders.filter((s) => s.status === 'approved').length;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm lg:col-span-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4 marca-cor" />
            Solicitar Remetente
          </CardTitle>
          <CardDescription>
            O pedido fica pendente até um administrador aprovar.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="sender-name">Nome do remetente</Label>
            <Input
              id="sender-name"
              value={form.sender_name}
              onChange={(e) => setForm((p) => ({ ...p, sender_name: e.target.value }))}
              placeholder="MinhaLoja"
              maxLength={40}
            />
            <p className="text-xs text-gray-500 mt-1">
              Remetente alfanumérico: até 11 caracteres. Para nomes maiores, associe um número.
            </p>
          </div>
          <div>
            <Label htmlFor="sender-phone">Número (opcional)</Label>
            <Input
              id="sender-phone"
              value={form.phone_number}
              onChange={(e) => setForm((p) => ({ ...p, phone_number: e.target.value }))}
              placeholder="+244923000000"
            />
          </div>
          <div>
            <Label htmlFor="sender-justification">Justificativa (opcional)</Label>
            <Textarea
              id="sender-justification"
              rows={3}
              value={form.justification}
              onChange={(e) => setForm((p) => ({ ...p, justification: e.target.value }))}
              placeholder="Para que serão usadas as mensagens deste remetente?"
            />
          </div>
          <Button
            onClick={() => {
              const name = form.sender_name.trim();
              if (!name) return toast.error("Informe o nome do remetente");
              if (!form.phone_number.trim() && name.length > 11) {
                return toast.error("Remetente alfanumérico aceita no máximo 11 caracteres");
              }
              requestMutation.mutate();
            }}
            disabled={requestMutation.isPending}
            className="w-full marca-botao"
          >
            {requestMutation.isPending
              ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              : <Plus className="h-4 w-4 mr-2" />}
            Solicitar
          </Button>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center justify-between text-base">
            <span>Meus Remetentes</span>
            <span className="text-sm font-normal text-gray-500">
              {approvedCount} aprovado(s) de {senders.length}
            </span>
          </CardTitle>
          <CardDescription>
            O histórico fica como relatório da conta, incluindo pedidos recusados.
            Para remover um remetente, fale com o suporte.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" /></div>
          ) : senders.length === 0 ? (
            <div className="py-10 text-center text-gray-500">
              <BadgeCheck className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p>Nenhum remetente cadastrado</p>
              <p className="text-sm">Solicite o primeiro no formulário ao lado.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {senders.map((sender) => (
                <div key={sender.id} className="flex items-start justify-between gap-4 p-3 rounded-lg border bg-white flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium">{sender.sender_name}</span>
                      {sender.is_default && (
                        <Badge variant="secondary" className="text-xs">
                          <Star className="h-3 w-3 mr-1" />padrão
                        </Badge>
                      )}
                      <StatusBadge status={sender.status} />
                    </div>
                    {sender.phone_number && <p className="text-sm text-gray-600 mt-1">{sender.phone_number}</p>}
                    {sender.review_notes && (
                      <p className="text-xs text-red-600 mt-1">Nota do revisor: {sender.review_notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {sender.status === 'approved' && !sender.is_default && (
                      <Button size="sm" variant="outline" onClick={() => defaultMutation.mutate(sender.id)}>
                        <Star className="h-3 w-3 mr-1" />Tornar padrão
                      </Button>
                    )}

                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover "{pendingDelete?.sender_name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              O remetente deixa de estar disponível para novos envios. As mensagens já
              enviadas com ele permanecem no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
              setPendingDelete(null);
            }}>Remover</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Visão administrativa: criar, atribuir, aprovar e definir padrão do sistema
// ---------------------------------------------------------------------------

function AdminSenderView({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'all' | SenderStatus>('all');
  const [reviewing, setReviewing] = useState<{ sender: AdminSenderRow; action: SenderStatus } | null>(null);
  const [reviewForm, setReviewForm] = useState({ notes: "", phone: "" });
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ user_id: "", sender_name: "", phone_number: "", notes: "" });
  const [pendingDelete, setPendingDelete] = useState<AdminSenderRow | null>(null);

  const { data: senders = [], isLoading, refetch } = useQuery({
    queryKey: ['admin-senders'],
    queryFn: adminListSenders,
    refetchInterval: 60000,
  });

  const { data: tenants = [] } = useQuery({
    queryKey: ['tenant-overview'],
    queryFn: getTenantOverview,
  });

  const invalidate = () => {
    ['admin-senders', 'my-senders', 'approved-senders', 'tenant-overview'].forEach((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }));
  };

  const createMutation = useMutation({
    // Sem dono externo, o remetente nasce em nome da própria administração
    mutationFn: async () => {
      if (createForm.user_id === '__proprio__') {
        await createOwnSender({
          sender_name: createForm.sender_name.trim(),
          phone_number: createForm.phone_number.trim() || undefined,
          notes: createForm.notes.trim() || undefined,
        });
        return { sender_name: createForm.sender_name.trim() };
      }
      return adminCreateSender(
        createForm.user_id,
        createForm.sender_name.trim(),
        createForm.phone_number.trim() || undefined,
        'approved',
        createForm.notes.trim() || undefined,
      );
    },
    onSuccess: (sender) => {
      toast.success(`Remetente "${sender.sender_name}" criado e aprovado.`);
      setCreateOpen(false);
      setCreateForm({ user_id: "", sender_name: "", phone_number: "", notes: "" });
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao criar remetente"),
  });

  const reviewMutation = useMutation({
    mutationFn: (p: { id: string; status: SenderStatus; notes?: string; phone?: string }) =>
      adminReviewSender(p.id, p.status, p.notes, p.phone),
    onSuccess: (_, variables) => {
      toast.success(`Remetente marcado como: ${STATUS_META[variables.status].label}.`);
      setReviewing(null);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const systemDefaultMutation = useMutation({
    mutationFn: (p: { id: string; enabled: boolean }) => setSystemDefaultSender(p.id, p.enabled),
    onSuccess: (_, variables) => {
      toast.success(variables.enabled
        ? "Remetente definido como padrão do sistema. Todos os tenants podem usá-lo."
        : "Remetente deixou de ser o padrão do sistema.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSender(id),
    onSuccess: () => { toast.success("Remetente removido."); invalidate(); },
    onError: (error: Error) => toast.error(error.message),
  });

  const filtered = useMemo(
    () => statusFilter === 'all' ? senders : senders.filter((s) => s.status === statusFilter),
    [senders, statusFilter],
  );

  const counts = useMemo(() => ({
    pending: senders.filter((s) => s.status === 'pending').length,
    approved: senders.filter((s) => s.status === 'approved').length,
    rejected: senders.filter((s) => s.status === 'rejected').length,
    suspended: senders.filter((s) => s.status === 'suspended').length,
  }), [senders]);

  const systemDefault = senders.find((s) => s.is_system_default);

  const openReview = (sender: AdminSenderRow, action: SenderStatus) => {
    setReviewing({ sender, action });
    setReviewForm({ notes: sender.review_notes ?? "", phone: sender.phone_number ?? "" });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <Alert className="flex-1 min-w-[280px]">
          <Globe className="h-4 w-4" />
          <AlertTitle>Remetente padrão do sistema</AlertTitle>
          <AlertDescription>
            {systemDefault ? (
              <>
                <strong>{systemDefault.sender_name}</strong>
                {systemDefault.phone_number && ` (${systemDefault.phone_number})`} está
                disponível para todos os tenants, inclusive os que não têm remetente próprio.
              </>
            ) : (
              "Nenhum definido. Marque um remetente aprovado como padrão para que qualquer tenant possa enviar sem ter o seu próprio."
            )}
          </AlertDescription>
        </Alert>
        <Button
            variant="outline"
            onClick={() => { setCreateForm((p) => ({ ...p, user_id: '__proprio__' })); setCreateOpen(true); }}
          >
            <UserCheck className="h-4 w-4 mr-2" />
            Criar para mim
          </Button>
          <Button
          onClick={() => setCreateOpen(true)}
          className="marca-botao"
        >
          <Plus className="h-4 w-4 mr-2" />
          Criar e atribuir remetente
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        {(['pending', 'approved', 'rejected', 'suspended'] as SenderStatus[]).map((status) => {
          const meta = STATUS_META[status];
          const Icon = meta.icon;
          return (
            <Card
              key={status}
              className={`border-0 shadow cursor-pointer transition-all ${
                statusFilter === status ? 'ring-2 ring-blue-500' : 'hover:shadow-md'
              }`}
              onClick={() => setStatusFilter(statusFilter === status ? 'all' : status)}
            >
              <CardContent className="pt-6 flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">{meta.label}</p>
                  <p className="text-2xl font-bold">{counts[status]}</p>
                </div>
                <Icon className="h-5 w-5 text-gray-400" />
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-4 flex-wrap">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 marca-cor" />
              Remetentes do sistema
            </span>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  {(Object.keys(STATUS_META) as SenderStatus[]).map((status) => (
                    <SelectItem key={status} value={status}>{STATUS_META[status].label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon" onClick={() => refetch()}>
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-gray-500">
              <BadgeCheck className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p>Nenhum remetente com este filtro</p>
              <Button variant="link" onClick={() => setCreateOpen(true)}>Criar o primeiro</Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Remetente</TableHead>
                    <TableHead>Tenant</TableHead>
                    <TableHead>Número</TableHead>
                    <TableHead>Status</TableHead>
                    {isSuperAdmin && <TableHead>Padrão do sistema</TableHead>}
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((sender) => (
                    <TableRow key={sender.id}>
                      <TableCell>
                        <p className="font-medium">{sender.sender_name}</p>
                        {sender.justification && (
                          <p className="text-xs text-gray-500 max-w-xs truncate" title={sender.justification}>
                            {sender.justification}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <p className="text-sm">{sender.owner_name ?? '—'}</p>
                        <p className="text-xs text-gray-500">{sender.owner_company ?? ''}</p>
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {sender.phone_number ?? <span className="text-gray-400">alfanumérico</span>}
                      </TableCell>
                      <TableCell><StatusBadge status={sender.status} /></TableCell>
                      {isSuperAdmin && (
                        <TableCell>
                          <Button
                            size="sm"
                            variant={sender.is_system_default ? "default" : "outline"}
                            disabled={sender.status !== 'approved' || systemDefaultMutation.isPending}
                            onClick={() => systemDefaultMutation.mutate({
                              id: sender.id,
                              enabled: !sender.is_system_default,
                            })}
                          >
                            <Globe className="h-3 w-3 mr-1" />
                            {sender.is_system_default ? 'Padrão' : 'Definir'}
                          </Button>
                        </TableCell>
                      )}
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1 flex-wrap">
                          {sender.status !== 'approved' && (
                            <Button size="sm" variant="outline" className="text-green-700"
                              onClick={() => openReview(sender, 'approved')}>
                              <BadgeCheck className="h-3 w-3 mr-1" />Aprovar
                            </Button>
                          )}
                          {sender.status !== 'rejected' && (
                            <Button size="sm" variant="outline" className="text-red-700"
                              onClick={() => openReview(sender, 'rejected')}>
                              <XCircle className="h-3 w-3 mr-1" />Rejeitar
                            </Button>
                          )}
                          {sender.status === 'approved' && (
                            <Button size="sm" variant="outline" onClick={() => openReview(sender, 'suspended')}>
                              <Ban className="h-3 w-3 mr-1" />Suspender
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => setPendingDelete(sender)}>
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Criar e atribuir */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {createForm.user_id === '__proprio__'
                ? 'Criar remetente para uso próprio'
                : 'Criar remetente e atribuir'}
            </DialogTitle>
            <DialogDescription>
              O remetente já entra aprovado. Escolha o cliente que vai usá-lo, ou
              deixe em <strong>uso próprio</strong> para ficar só com você.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="create-tenant">Atribuir a</Label>
              <Select
                value={createForm.user_id}
                onValueChange={(v) => setCreateForm((p) => ({ ...p, user_id: v }))}
              >
                <SelectTrigger id="create-tenant">
                  <SelectValue placeholder="Selecione o usuário" />
                </SelectTrigger>
                <SelectContent>
                  {/* Sem dono externo: o remetente fica para os envios da
                      própria administração, sem virar padrão de ninguém. */}
                  <SelectItem value="__proprio__">
                    Uso próprio da administração
                  </SelectItem>
                  {tenants.map((t) => (
                    <SelectItem key={t.user_id} value={t.user_id}>
                      {t.full_name ?? 'Sem nome'}
                      {t.company_name ? ` — ${t.company_name}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="create-sender-name">Nome do remetente</Label>
              <Input
                id="create-sender-name"
                value={createForm.sender_name}
                onChange={(e) => setCreateForm((p) => ({ ...p, sender_name: e.target.value }))}
                placeholder="MinhaLoja"
              />
            </div>
            <div>
              <Label htmlFor="create-sender-phone">Número de envio (opcional)</Label>
              <Input
                id="create-sender-phone"
                value={createForm.phone_number}
                onChange={(e) => setCreateForm((p) => ({ ...p, phone_number: e.target.value }))}
                placeholder="+244923000000"
              />
              <p className="text-xs text-gray-500 mt-1">
                Sem número, o nome é usado como remetente alfanumérico, o que exige
                registo prévio na operadora em vários países.
              </p>
            </div>
            <div>
              <Label htmlFor="create-sender-notes">Observação (opcional)</Label>
              <Input
                id="create-sender-notes"
                value={createForm.notes}
                onChange={(e) => setCreateForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Criado pelo administrador"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button
              disabled={createMutation.isPending}
              onClick={() => {
                if (!createForm.user_id) return toast.error("Escolha o usuário de destino");
                if (!createForm.sender_name.trim()) return toast.error("Informe o nome do remetente");
                createMutation.mutate();
              }}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Criar e aprovar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revisar */}
      <Dialog open={reviewing !== null} onOpenChange={(o) => !o && setReviewing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewing?.action === 'approved' ? 'Aprovar remetente'
                : reviewing?.action === 'rejected' ? 'Rejeitar remetente'
                : 'Suspender remetente'}
            </DialogTitle>
            <DialogDescription>
              {reviewing?.sender.sender_name} — {reviewing?.sender.owner_name ?? 'tenant'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {reviewing?.action === 'approved' && (
              <div>
                <Label htmlFor="review-phone">Número de envio associado (opcional)</Label>
                <Input
                  id="review-phone"
                  value={reviewForm.phone}
                  onChange={(e) => setReviewForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+244923000000"
                />
              </div>
            )}
            <div>
              <Label htmlFor="review-notes">
                Nota para o tenant {reviewing?.action !== 'approved' && '(recomendada)'}
              </Label>
              <Textarea
                id="review-notes"
                rows={3}
                value={reviewForm.notes}
                onChange={(e) => setReviewForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewing(null)}>Cancelar</Button>
            <Button
              disabled={reviewMutation.isPending}
              onClick={() => {
                if (!reviewing) return;
                reviewMutation.mutate({
                  id: reviewing.sender.id,
                  status: reviewing.action,
                  notes: reviewForm.notes.trim() || undefined,
                  phone: reviewForm.phone.trim() || undefined,
                });
              }}
            >
              {reviewMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover "{pendingDelete?.sender_name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              O tenant {pendingDelete?.owner_name} perde este remetente. Mensagens já
              enviadas com ele permanecem no histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
              setPendingDelete(null);
            }}>Remover</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function SenderManagement() {
  const { profile } = useAuth();
  const isSuperAdmin = profile?.user_type === 'super_admin';
  const isAdmin = profile?.user_type === 'admin';
  const canManage = isSuperAdmin || isAdmin;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Remetentes</h1>
        <p className="text-gray-600 mt-1">
          {canManage
            ? "Crie remetentes, atribua a usuários e defina o padrão do sistema"
            : "Solicite remetentes e acompanhe o estado da aprovação"}
        </p>
      </div>

      {!canManage && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como funciona</AlertTitle>
          <AlertDescription>
            Nenhuma mensagem sai com um remetente que não esteja aprovado. O pedido entra
            como pendente e um administrador aprova. A validação também acontece no
            servidor, no momento do envio.
          </AlertDescription>
        </Alert>
      )}

      {canManage ? <AdminSenderView isSuperAdmin={isSuperAdmin} /> : <UserSenderView />}
    </div>
  );
}
