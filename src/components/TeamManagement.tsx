// Equipe interna: quem trabalha no sistema e o que cada um pode fazer.
//
// Só o super admin abre esta tela. Dar uma função já libera o conjunto de
// permissões daquela função; a lista detalhada existe para quem precisa de
// um recorte diferente (um comercial que também responde chamados, etc.).

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Users, UserPlus, ShieldCheck, Loader2, Settings2, Crown, Info, UserMinus,
} from "lucide-react";
import { toast } from "sonner";
import {
  listStaff, listStaffCandidates, setStaffRole,
  STAFF_ROLE_LABELS, PERMISSION_GROUPS, DEFAULT_ROLE_PERMISSIONS,
  type StaffMember, type StaffRole,
} from "@/services/platformApi";

const ROLE_HINT: Record<StaffRole, string> = {
  comercial: 'Prospecta, cadastra clientes e aprova pedidos de licença.',
  gestor: 'Cuida da carteira: clientes, remetentes, licenças e chamados.',
  suporte: 'Atende chamados e consulta a conta do cliente.',
  operacoes: 'Aprova remetentes e cuida das palavras bloqueadas.',
};

const ROLE_BADGE: Record<StaffRole, string> = {
  comercial: 'bg-emerald-100 text-emerald-800',
  gestor: 'bg-blue-100 text-blue-800',
  suporte: 'bg-purple-100 text-purple-800',
  operacoes: 'bg-amber-100 text-amber-800',
};

/** Nome legível de uma permissão, para listar o que o membro recebeu. */
const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])),
);

export function TeamManagement() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<StaffMember | null>(null);

  // Estado do diálogo, comum a convidar e a editar
  const [targetId, setTargetId] = useState('');
  const [role, setRole] = useState<StaffRole>('suporte');
  const [perms, setPerms] = useState<string[]>([]);

  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['staff'],
    queryFn: listStaff,
  });

  const { data: candidates = [] } = useQuery({
    queryKey: ['staff-candidates'],
    queryFn: listStaffCandidates,
    enabled: adding,
  });

  const saveMutation = useMutation({
    mutationFn: () => setStaffRole(targetId, role, perms),
    onSuccess: () => {
      toast.success("Função e permissões salvas.");
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      queryClient.invalidateQueries({ queryKey: ['staff-candidates'] });
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
      fecharDialogo();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => setStaffRole(userId, null, []),
    onSuccess: () => {
      toast.success("Acesso de equipe removido. A conta voltou a ser cliente comum.");
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      queryClient.invalidateQueries({ queryKey: ['staff-candidates'] });
      setRemoving(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const fecharDialogo = () => {
    setEditing(null);
    setAdding(false);
    setTargetId('');
    setPerms([]);
  };

  const abrirConvite = () => {
    setRole('suporte');
    setPerms(DEFAULT_ROLE_PERMISSIONS.suporte);
    setTargetId('');
    setAdding(true);
  };

  const abrirEdicao = (member: StaffMember) => {
    const funcao = member.staff_role ?? 'suporte';
    setRole(funcao);
    setPerms(
      member.permissions.length > 0
        ? member.permissions
        : DEFAULT_ROLE_PERMISSIONS[funcao],
    );
    setTargetId(member.user_id);
    setEditing(member);
  };

  /** Trocar a função repõe o conjunto padrão dela. */
  const trocarFuncao = (nova: StaffRole) => {
    setRole(nova);
    setPerms(DEFAULT_ROLE_PERMISSIONS[nova]);
  };

  const alternarPermissao = (key: string) =>
    setPerms((atual) =>
      atual.includes(key) ? atual.filter((k) => k !== key) : [...atual, key],
    );

  const dialogoAberto = adding || editing !== null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Equipe</h2>
          <p className="text-sm text-gray-600">
            Quem trabalha no sistema e o que cada pessoa pode acessar.
          </p>
        </div>
        <Button onClick={abrirConvite}>
          <UserPlus className="h-4 w-4 mr-2" />
          Dar acesso de equipe
        </Button>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          O acesso é dado a uma conta que já existe. Cadastre a pessoa em{' '}
          <strong>Clientes</strong> e depois promova aqui — assim ela entra com o
          e-mail e a senha dela.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" />
            Membros
            <span className="ml-auto text-sm font-normal text-gray-500">
              {staff.length}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-gray-400" />
            </div>
          ) : staff.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">
              Ainda só você. Promova alguém para dividir o trabalho.
            </p>
          ) : (
            <div className="space-y-2">
              {staff.map((member) => {
                const isSuper = member.user_type === 'super_admin';
                const efetivas = member.permissions.length > 0
                  ? member.permissions
                  : member.staff_role
                    ? DEFAULT_ROLE_PERMISSIONS[member.staff_role]
                    : [];
                return (
                  <div
                    key={member.user_id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-gray-900">
                          {member.full_name ?? 'Sem nome'}
                        </span>
                        {isSuper ? (
                          <Badge className="bg-slate-900 text-white">
                            <Crown className="mr-1 h-3 w-3" />
                            Super Admin
                          </Badge>
                        ) : member.staff_role ? (
                          <Badge className={ROLE_BADGE[member.staff_role]}>
                            {STAFF_ROLE_LABELS[member.staff_role]}
                          </Badge>
                        ) : null}
                        {!member.is_active && (
                          <Badge variant="secondary">Conta inativa</Badge>
                        )}
                        {member.open_tickets > 0 && (
                          <Badge variant="outline" className="text-xs">
                            {member.open_tickets} chamado(s) em mão
                          </Badge>
                        )}
                      </div>

                      {isSuper ? (
                        <p className="mt-1 text-xs text-gray-500">
                          Acesso total a tudo. Não há o que limitar.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {efetivas.map((key) => (
                            <span
                              key={key}
                              className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600"
                            >
                              {PERMISSION_LABELS[key] ?? key}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {!isSuper && (
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="outline" onClick={() => abrirEdicao(member)}>
                          <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                          Permissões
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setRemoving(member)}>
                          <UserMinus className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* --------------------- Convidar ou editar --------------------- */}
      <Dialog open={dialogoAberto} onOpenChange={(o) => !o && fecharDialogo()}>
        <DialogContent className="flex max-h-[85vh] max-w-lg flex-col">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? `Permissões de ${editing.full_name ?? 'membro'}`
                : 'Dar acesso de equipe'}
            </DialogTitle>
            <DialogDescription>
              A função já define um conjunto. Ajuste item a item se precisar.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {!editing && (
              <div>
                <Label htmlFor="team-target">Conta</Label>
                <Select value={targetId} onValueChange={setTargetId}>
                  <SelectTrigger id="team-target">
                    <SelectValue placeholder="Escolha a conta" />
                  </SelectTrigger>
                  <SelectContent>
                    {candidates.length === 0 ? (
                      <div className="px-2 py-3 text-xs text-gray-500">
                        Nenhuma conta disponível. Cadastre em Clientes primeiro.
                      </div>
                    ) : candidates.map((c) => (
                      <SelectItem key={c.user_id} value={c.user_id}>
                        {c.full_name ?? 'Sem nome'}
                        {c.company_name ? ` — ${c.company_name}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label htmlFor="team-role">Função</Label>
              <Select value={role} onValueChange={(v) => trocarFuncao(v as StaffRole)}>
                <SelectTrigger id="team-role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STAFF_ROLE_LABELS) as StaffRole[]).map((r) => (
                    <SelectItem key={r} value={r}>{STAFF_ROLE_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-gray-500">{ROLE_HINT[role]}</p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                  Acesso por recurso
                </Label>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setPerms(DEFAULT_ROLE_PERMISSIONS[role])}
                >
                  Repor o padrão
                </Button>
              </div>

              <div className="mt-2 space-y-3">
                {PERMISSION_GROUPS.map((grupo) => (
                  <div key={grupo.group} className="rounded-lg border p-3">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {grupo.group}
                    </p>
                    <div className="space-y-2">
                      {grupo.items.map((item) => (
                        <label
                          key={item.key}
                          className="flex cursor-pointer items-center gap-2 text-sm"
                        >
                          <Checkbox
                            checked={perms.includes(item.key)}
                            onCheckedChange={() => alternarPermissao(item.key)}
                          />
                          {item.label}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={fecharDialogo}>Cancelar</Button>
            <Button
              disabled={saveMutation.isPending || !targetId}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --------------------- Remover do time --------------------- */}
      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover acesso de equipe?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.full_name ?? 'A pessoa'} perde as permissões internas e
              volta a ser cliente comum. A conta e os dados continuam no sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => removing && removeMutation.mutate(removing.user_id)}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
