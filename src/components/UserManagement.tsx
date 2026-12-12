import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  UserPlus, Users, Eye, EyeOff, Loader2, Coins, BadgeCheck,
  Clock, MessageSquare, RefreshCw, FileSearch,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createUser, updateUserStatus } from "@/services/supabaseApi";
import { adminAdjustCredits } from "@/services/smsApi";
import { getTenantOverview, type TenantOverview } from "@/services/adminApi";
import { useAuth } from "@/hooks/useAuth";
import { UserDetailDialog } from "./UserDetailDialog";

const TYPE_STYLES: Record<string, string> = {
  super_admin: 'bg-red-100 text-red-800',
  admin: 'bg-blue-100 text-blue-800',
  user: 'bg-gray-100 text-gray-800',
};

const TYPE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  user: 'Usuário',
};

const EMPTY_USER = {
  email: "",
  password: "",
  full_name: "",
  company_name: "",
  phone: "",
  user_type: "user" as "admin" | "user",
};

export function UserManagement() {
  const { profile } = useAuth();
  const isSuperAdmin = profile?.user_type === 'super_admin';
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [newUser, setNewUser] = useState(EMPTY_USER);
  const [creditTarget, setCreditTarget] = useState<TenantOverview | null>(null);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [creditForm, setCreditForm] = useState({ amount: "", reason: "" });

  const { data: tenants = [], isLoading, refetch } = useQuery({
    queryKey: ['tenant-overview'],
    queryFn: getTenantOverview,
    refetchInterval: 60000,
  });

  const createMutation = useMutation({
    mutationFn: () => createUser({
      email: newUser.email.trim(),
      password: newUser.password,
      full_name: newUser.full_name.trim(),
      company_name: newUser.company_name.trim() || undefined,
      phone: newUser.phone.trim() || undefined,
      user_type: newUser.user_type,
    }),
    onSuccess: () => {
      toast.success("Usuário criado com sucesso.");
      setCreateOpen(false);
      setNewUser(EMPTY_USER);
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
    },
    // Agora a mensagem real do Supabase chega ao usuario (email duplicado, senha curta...)
    onError: (error: Error) => toast.error(error.message || "Erro ao criar usuário"),
  });

  const statusMutation = useMutation({
    mutationFn: ({ userId, isActive }: { userId: string; isActive: boolean }) =>
      updateUserStatus(userId, isActive),
    onSuccess: (_, variables) => {
      toast.success(`Usuario ${variables.isActive ? 'ativado' : 'desativado'}.`);
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao atualizar status"),
  });

  const creditMutation = useMutation({
    mutationFn: () => adminAdjustCredits(
      creditTarget!.user_id,
      Number(creditForm.amount),
      creditForm.reason.trim() || undefined,
    ),
    onSuccess: (balance) => {
      toast.success(`Saldo atualizado: ${balance.toLocaleString('pt-BR')} creditos.`);
      setCreditTarget(null);
      setCreditForm({ amount: "", reason: "" });
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
      queryClient.invalidateQueries({ queryKey: ['credit-balance'] });
      queryClient.invalidateQueries({ queryKey: ['credit-logs'] });
    },
    onError: (error: Error) => toast.error(error.message || "Erro ao ajustar créditos"),
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (newUser.password.length < 6) {
      return toast.error("A senha precisa de pelo menos 6 caracteres");
    }
    createMutation.mutate();
  };

  const pendingTotal = tenants.reduce((sum, t) => sum + t.pending_senders, 0);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Gestao de Usuários</h1>
          <p className="text-gray-600 mt-1">
            Tenants do sistema, créditos e estado dos remetentes
          </p>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="marca-botao">
                <UserPlus className="h-4 w-4 mr-2" />
                Criar Usuário
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Criar Novo Usuário</DialogTitle>
                <DialogDescription>
                  O usuário recebe um tenant próprio, isolado dos demais.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="password">Senha</Label>
                  <Input
                    id="password"
                    type="password"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    required
                    minLength={6}
                  />
                </div>
                <div>
                  <Label htmlFor="full_name">Nome Completo</Label>
                  <Input
                    id="full_name"
                    value={newUser.full_name}
                    onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="company_name">Empresa (opcional)</Label>
                  <Input
                    id="company_name"
                    value={newUser.company_name}
                    onChange={(e) => setNewUser({ ...newUser, company_name: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="phone">Telefone (opcional)</Label>
                  <Input
                    id="phone"
                    value={newUser.phone}
                    onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="user_type">Tipo de Usuário</Label>
                  <Select
                    value={newUser.user_type}
                    onValueChange={(value: "admin" | "user") =>
                      setNewUser({ ...newUser, user_type: value })
                    }
                  >
                    <SelectTrigger id="user_type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">Usuário</SelectItem>
                      {isSuperAdmin && <SelectItem value="admin">Admin</SelectItem>}
                    </SelectContent>
                  </Select>
                  {!isSuperAdmin && (
                    <p className="text-xs text-gray-500 mt-1">
                      Apenas o super admin pode criar outros admins.
                    </p>
                  )}
                </div>
                <Button
                  type="submit"
                  className="w-full marca-botao"
                  disabled={createMutation.isPending}
                >
                  {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Criar Usuário
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-0 shadow">
          <CardContent className="pt-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Tenants</p>
              <p className="text-2xl font-bold">{tenants.length}</p>
            </div>
            <Users className="h-5 w-5 text-gray-400" />
          </CardContent>
        </Card>
        <Card className="border-0 shadow">
          <CardContent className="pt-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Remetentes pendentes</p>
              <p className="text-2xl font-bold">{pendingTotal}</p>
            </div>
            <Clock className="h-5 w-5 text-gray-400" />
          </CardContent>
        </Card>
        <Card className="border-0 shadow">
          <CardContent className="pt-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Créditos distribuidos</p>
              <p className="text-2xl font-bold">
                {tenants.reduce((sum, t) => sum + Number(t.credit_balance), 0).toLocaleString('pt-BR')}
              </p>
            </div>
            <Coins className="h-5 w-5 text-gray-400" />
          </CardContent>
        </Card>
      </div>

      {/* Lista e ficha lado a lado: analisar uma carteira é saltar de um
          cliente para o outro, e um pop-up obrigava a fechar antes de abrir
          o seguinte, escondendo a própria lista. */}
      <div className={detailUserId ? 'grid gap-4 items-start xl:grid-cols-[minmax(0,1fr)_34rem]' : ''}>
      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 marca-cor" />
            Lista de Usuários
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-10">
              <Loader2 className="h-8 w-8 animate-spin mx-auto marca-cor" />
              <p className="mt-2 text-gray-600">Carregando usuários...</p>
            </div>
          ) : tenants.length === 0 ? (
            <div className="text-center py-10">
              <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">Nenhum usuário encontrado</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Créditos</TableHead>
                    <TableHead>Remetentes</TableHead>
                    <TableHead>Enviadas</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {tenants.map((tenant) => (
                    <TableRow key={tenant.user_id}>
                      <TableCell>
                        <p className="font-medium">{tenant.full_name ?? '—'}</p>
                        {tenant.company_name && (
                          <p className="text-xs text-gray-500">{tenant.company_name}</p>
                        )}
                        {tenant.phone && (
                          <p className="text-xs text-gray-500">{tenant.phone}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={TYPE_STYLES[tenant.user_type]}>
                          {TYPE_LABELS[tenant.user_type]}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">
                        {Number(tenant.credit_balance).toLocaleString('pt-BR')}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2 text-sm">
                          <span className="flex items-center gap-1 text-green-700">
                            <BadgeCheck className="h-3 w-3" />
                            {tenant.approved_senders}
                          </span>
                          {tenant.pending_senders > 0 && (
                            <span className="flex items-center gap-1 text-yellow-700">
                              <Clock className="h-3 w-3" />
                              {tenant.pending_senders}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1 text-sm">
                          <MessageSquare className="h-3 w-3 text-gray-400" />
                          {tenant.messages_sent}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={tenant.is_active ? "default" : "secondary"}>
                          {tenant.is_active ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailUserId(tenant.user_id)}
                          >
                            <FileSearch className="h-3 w-3 mr-1" />
                            Ficha
                          </Button>
                          {isSuperAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setCreditTarget(tenant);
                                setCreditForm({ amount: "", reason: "" });
                              }}
                            >
                              <Coins className="h-3 w-3 mr-1" />
                              Créditos
                            </Button>
                          )}
                          {tenant.user_type !== 'super_admin' && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={statusMutation.isPending}
                              onClick={() => statusMutation.mutate({
                                userId: tenant.user_id,
                                isActive: !tenant.is_active,
                              })}
                            >
                              {tenant.is_active ? (
                                <><EyeOff className="h-3 w-3 mr-1" />Desativar</>
                              ) : (
                                <><Eye className="h-3 w-3 mr-1" />Ativar</>
                              )}
                            </Button>
                          )}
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


        {detailUserId && (
          <UserDetailDialog
            userId={detailUserId}
            onOpenChange={(open) => !open && setDetailUserId(null)}
            onToggleStatus={(userId, isActive) => statusMutation.mutate({ userId, isActive })}
            togglePending={statusMutation.isPending}
          />
        )}
      </div>

      <Dialog open={creditTarget !== null} onOpenChange={(open) => !open && setCreditTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustar créditos</DialogTitle>
            <DialogDescription>
              {creditTarget?.full_name} — saldo atual{' '}
              {Number(creditTarget?.credit_balance ?? 0).toLocaleString('pt-BR')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="credit-amount">Valor</Label>
              <Input
                id="credit-amount"
                type="number"
                value={creditForm.amount}
                onChange={(e) => setCreditForm((p) => ({ ...p, amount: e.target.value }))}
                placeholder="1000"
              />
              <p className="text-xs text-gray-500 mt-1">
                Use um valor negativo para debitar (ex: -500).
              </p>
            </div>
            <div className="flex gap-2">
              {[500, 1000, 5000].map((value) => (
                <Button
                  key={value}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreditForm((p) => ({ ...p, amount: String(value) }))}
                >
                  +{value.toLocaleString('pt-BR')}
                </Button>
              ))}
            </div>
            <div>
              <Label htmlFor="credit-reason">Motivo (opcional)</Label>
              <Input
                id="credit-reason"
                value={creditForm.reason}
                onChange={(e) => setCreditForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Recarga contratada"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreditTarget(null)}>Cancelar</Button>
            <Button
              disabled={creditMutation.isPending}
              onClick={() => {
                const amount = Number(creditForm.amount);
                if (!creditForm.amount || Number.isNaN(amount) || amount === 0) {
                  return toast.error("Informe um valor diferente de zero");
                }
                creditMutation.mutate();
              }}
            >
              {creditMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Aplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
