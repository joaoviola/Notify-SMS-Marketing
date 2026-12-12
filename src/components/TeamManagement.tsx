// Equipe interna: quem trabalha no sistema e o que cada um pode fazer.
//
// Só o super admin abre esta tela. Dar uma função já libera o conjunto de
// permissões daquela função; a lista detalhada existe para quem precisa de
// um recorte diferente (um comercial que também responde chamados, etc.).

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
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
  UserRoundPlus, KeyRound, Smartphone, Mail, History, LogIn, Send,
  Coins, BadgeCheck, MessageSquare, RefreshCw, X,
} from "lucide-react";
import { toast } from "sonner";
import {
  listStaff, listStaffCandidates, setStaffRole, createStaffMember, listStaffActivity,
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

/** Ícone por tipo de ação, para o olho achar o que procura. */
const ICONE_ACAO: Record<string, typeof LogIn> = {
  'Entrou no sistema': LogIn,
  'Enviou mensagem': Send,
  'Criou remetente': BadgeCheck,
  'Recebeu crédito': Coins,
  'Gastou crédito': Coins,
  'Respondeu no suporte': MessageSquare,
};

/**
 * O que a equipe andou a fazer.
 *
 * Entradas, envios com o remetente usado, remetentes criados, movimentos
 * de crédito e respostas no suporte — numa linha do tempo só, porque
 * auditar em cinco telas diferentes ninguém faz.
 */
function RastoDaEquipe({ membros }: { membros: StaffMember[] }) {
  const [filtro, setFiltro] = useState<string>('todos');
  const [dias, setDias] = useState(30);

  const { data: eventos = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['staff-activity', filtro, dias],
    queryFn: () => listStaffActivity(filtro === 'todos' ? undefined : filtro, dias),
  });

  const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex flex-wrap items-center gap-2">
          <History className="h-4 w-4 marca-cor" />
          Rasto da equipe
          <span className="text-sm font-normal text-gray-500">{eventos.length} registo(s)</span>
          <Button
            variant="ghost" size="sm" className="ml-auto h-7"
            onClick={() => refetch()} disabled={isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </CardTitle>
        <CardDescription>
          Quem entrou e quando, o que enviou e com que remetente, o que criou.
          Só você vê isto.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Select value={filtro} onValueChange={setFiltro}>
            <SelectTrigger className="h-8 w-56 text-xs">
              <SelectValue placeholder="Toda a equipe" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Toda a equipe</SelectItem>
              {membros.map((m) => (
                <SelectItem key={m.user_id} value={m.user_id}>
                  {m.full_name ?? 'Sem nome'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex gap-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDias(d)}
                className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                  dias === d ? 'marca-botao' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {d} dias
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="py-8 text-center">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-gray-400" />
          </div>
        ) : eventos.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            Nada registado neste período.
          </p>
        ) : (
          <div className="max-h-[26rem] space-y-1 overflow-y-auto pr-1">
            {eventos.map((e, i) => {
              const Icone = ICONE_ACAO[e.acao] ?? History;
              return (
                <div
                  key={`${e.quando}-${i}`}
                  className="flex items-start gap-2.5 rounded-lg border p-2"
                >
                  <Icone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs">
                      <strong className="text-gray-900">{e.ator}</strong>
                      <span className="text-gray-400"> · {e.funcao} · </span>
                      <span className="text-gray-700">{e.acao}</span>
                    </p>
                    {e.detalhe && (
                      <p className="truncate text-[11px] text-gray-500">{e.detalhe}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[11px] text-gray-500">{quando(e.quando)}</p>
                    {e.remetente && e.remetente !== '—' && (
                      <p className="text-[10px] text-gray-400">via {e.remetente}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Ficha de atividade de um membro.
 *
 * O rasto geral mostra a linha do tempo de todos misturada, útil para o dia
 * a dia. Aqui é a conta de uma pessoa só: o que fez, quantas vezes, com que
 * remetentes, e a lista completa — não os últimos dez.
 */
function FichaDoMembro({
  membro, onFechar,
}: { membro: StaffMember; onFechar: () => void }) {
  const [dias, setDias] = useState(90);

  const { data: eventos = [], isLoading } = useQuery({
    queryKey: ['staff-activity', membro.user_id, dias],
    queryFn: () => listStaffActivity(membro.user_id, dias),
  });

  // Conta por tipo de ação, para o resumo de cima
  const resumo = useMemo(() => {
    const mapa = new Map<string, number>();
    eventos.forEach((e) => mapa.set(e.acao, (mapa.get(e.acao) ?? 0) + 1));
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [eventos]);

  const remetentesUsados = useMemo(() => {
    const mapa = new Map<string, number>();
    eventos
      .filter((e) => e.remetente && e.remetente !== '—')
      .forEach((e) => mapa.set(e.remetente!, (mapa.get(e.remetente!) ?? 0) + 1));
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [eventos]);

  const ultimaEntrada = eventos.find((e) => e.acao === 'Entrou no sistema');

  const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });

  return (
    <Card className="flex h-[calc(100vh-13rem)] min-h-[30rem] flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-2 border-b p-4">
        <div className="min-w-0">
          <h2 className="truncate font-semibold text-gray-900">
            {membro.full_name ?? 'Sem nome'}
          </h2>
          <p className="text-xs text-gray-500">
            {membro.user_type === 'super_admin'
              ? 'Administração'
              : membro.staff_role ? STAFF_ROLE_LABELS[membro.staff_role] : 'Equipe'}
            {ultimaEntrada && ` · última entrada ${quando(ultimaEntrada.quando)}`}
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onFechar} title="Fechar">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex gap-1">
          {[7, 30, 90, 365].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDias(d)}
              className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                dias === d ? 'marca-botao' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {d === 365 ? '1 ano' : `${d} dias`}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="py-10 text-center">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-gray-400" />
          </div>
        ) : (
          <>
            {/* Quanto de cada coisa */}
            <div className="grid grid-cols-2 gap-2">
              {resumo.length === 0 ? (
                <p className="col-span-2 py-6 text-center text-sm text-gray-500">
                  Nada registado neste período.
                </p>
              ) : resumo.map(([acao, n]) => {
                const Icone = ICONE_ACAO[acao] ?? History;
                return (
                  <div key={acao} className="flex items-center gap-2 rounded-lg border p-2.5">
                    <Icone className="h-4 w-4 shrink-0 marca-cor" />
                    <div className="min-w-0">
                      <p className="text-lg font-semibold leading-none text-gray-900">{n}</p>
                      <p className="truncate text-[11px] text-gray-500">{acao}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Com que remetentes andou a enviar */}
            {remetentesUsados.length > 0 && (
              <div>
                <Label className="text-xs">Remetentes usados</Label>
                <div className="mt-1 flex flex-wrap gap-1">
                  {remetentesUsados.map(([nome, n]) => (
                    <span
                      key={nome}
                      className="rounded border bg-gray-50 px-2 py-0.5 text-[11px] text-gray-700"
                    >
                      {nome} <strong>{n}×</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Tudo, não um resumo */}
            {eventos.length > 0 && (
              <div>
                <Label className="text-xs">
                  Tudo o que fez ({eventos.length} registo{eventos.length === 1 ? '' : 's'})
                </Label>
                <div className="mt-1 space-y-1">
                  {eventos.map((e, i) => {
                    const Icone = ICONE_ACAO[e.acao] ?? History;
                    return (
                      <div
                        key={`${e.quando}-${i}`}
                        className="flex items-start gap-2 rounded border p-2"
                      >
                        <Icone className="mt-0.5 h-3 w-3 shrink-0 text-gray-400" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-medium text-gray-800">{e.acao}</p>
                          {e.detalhe && (
                            <p className="break-words text-[11px] text-gray-500">{e.detalhe}</p>
                          )}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[10px] text-gray-500">{quando(e.quando)}</p>
                          {e.remetente && e.remetente !== '—' && (
                            <p className="text-[10px] text-gray-400">via {e.remetente}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

export function TeamManagement() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const [fichaDe, setFichaDe] = useState<StaffMember | null>(null);

  // Estado do diálogo, comum a convidar e a editar
  const [targetId, setTargetId] = useState('');
  const [role, setRole] = useState<StaffRole>('suporte');
  const [perms, setPerms] = useState<string[]>([]);

  // Criar a conta do zero, em vez de promover uma que já existe
  const [criarOpen, setCriarOpen] = useState(false);
  const [novo, setNovo] = useState({
    full_name: '', email: '', password: '', phone: '',
    role: 'suporte' as StaffRole,
  });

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

  const criarMutation = useMutation({
    mutationFn: () => createStaffMember({
      ...novo,
      permissions: DEFAULT_ROLE_PERMISSIONS[novo.role],
    }),
    onSuccess: (r) => {
      toast.success(
        r.avisado
          ? `${novo.full_name} criado. Avisamos por SMS.`
          : `${novo.full_name} criado.${r.avisoErro ? ' O SMS de aviso não saiu.' : ''}`,
      );
      if (r.avisoErro) {
        toast.warning(`Aviso por SMS: ${r.avisoErro}`, { duration: 8000 });
      }
      setCriarOpen(false);
      setNovo({ full_name: '', email: '', password: '', phone: '', role: 'suporte' });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  /** Senha razoável, para quem não quer inventar uma. */
  const sugerirSenha = () => {
    const bloco = () => Math.random().toString(36).slice(2, 6);
    setNovo((p) => ({ ...p, password: `${bloco()}-${bloco()}-${bloco()}` }));
  };

  const podeCriar =
    novo.full_name.trim().length > 2
    && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(novo.email.trim())
    && novo.password.length >= 8;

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
        <div className="flex flex-wrap gap-2">
          <Button className="marca-botao" onClick={() => setCriarOpen(true)}>
            <UserRoundPlus className="h-4 w-4 mr-2" />
            Criar equipe
          </Button>
          <Button variant="outline" onClick={abrirConvite}>
            <UserPlus className="h-4 w-4 mr-2" />
            Dar acesso a conta existente
          </Button>
        </div>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          <strong>Criar equipe</strong> abre a conta do zero: você define e-mail e
          senha, e a pessoa é avisada por SMS. <strong>Dar acesso</strong> serve
          para promover alguém que já tem conta de cliente.
        </AlertDescription>
      </Alert>

      {/* Lista e ficha lado a lado, como nos clientes */}
      <div className={fichaDe ? 'grid gap-4 items-start xl:grid-cols-[minmax(0,1fr)_32rem]' : ''}>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Users className="h-4 w-4 marca-cor" />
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

                    <div className="flex shrink-0 gap-1">
                      {isSuper && (
                        <Button size="sm" variant="outline" onClick={() => setFichaDe(member)}>
                          <History className="mr-1.5 h-3.5 w-3.5" />
                          Atividade
                        </Button>
                      )}
                    </div>
                    {!isSuper && (
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="outline" onClick={() => setFichaDe(member)}>
                          <History className="mr-1.5 h-3.5 w-3.5" />
                          Atividade
                        </Button>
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

        {fichaDe && (
          <FichaDoMembro membro={fichaDe} onFechar={() => setFichaDe(null)} />
        )}
      </div>

      <RastoDaEquipe membros={staff} />

      {/* ----------------------- Criar equipe ----------------------- */}
      <Dialog open={criarOpen} onOpenChange={setCriarOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Criar membro de equipe</DialogTitle>
            <DialogDescription>
              A conta é criada agora, com a senha que você definir. A pessoa
              recebe um SMS com o endereço de acesso.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="eq-nome">Nome completo</Label>
              <Input
                id="eq-nome"
                value={novo.full_name}
                onChange={(e) => setNovo((p) => ({ ...p, full_name: e.target.value }))}
                placeholder="Maria Cardoso"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="eq-email" className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 marca-cor" />
                  E-mail de acesso
                </Label>
                <Input
                  id="eq-email"
                  type="email"
                  autoComplete="off"
                  value={novo.email}
                  onChange={(e) => setNovo((p) => ({ ...p, email: e.target.value }))}
                  placeholder="maria@empresa.ao"
                />
              </div>
              <div>
                <Label htmlFor="eq-tel" className="flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 marca-cor" />
                  Telemóvel
                </Label>
                <Input
                  id="eq-tel"
                  value={novo.phone}
                  onChange={(e) => setNovo((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+244 9xx xxx xxx"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="eq-senha" className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 marca-cor" />
                  Senha
                </Label>
                <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={sugerirSenha}>
                  Sugerir
                </Button>
              </div>
              <Input
                id="eq-senha"
                autoComplete="new-password"
                value={novo.password}
                onChange={(e) => setNovo((p) => ({ ...p, password: e.target.value }))}
                placeholder="Pelo menos 8 caracteres"
              />
              <p className="mt-1 text-xs text-gray-500">
                Fica visível aqui de propósito: é você que a entrega. A pessoa
                pode trocá-la depois em Configurações.
              </p>
            </div>

            <div>
              <Label htmlFor="eq-funcao">Função</Label>
              <Select
                value={novo.role}
                onValueChange={(v) => setNovo((p) => ({ ...p, role: v as StaffRole }))}
              >
                <SelectTrigger id="eq-funcao"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STAFF_ROLE_LABELS) as StaffRole[]).map((r) => (
                    <SelectItem key={r} value={r}>{STAFF_ROLE_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-gray-500">{ROLE_HINT[novo.role]}</p>
            </div>

            <div className="rounded-lg border bg-gray-50 p-2.5">
              <p className="text-xs font-medium text-gray-700">Começa podendo:</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {DEFAULT_ROLE_PERMISSIONS[novo.role].map((k) => (
                  <span key={k} className="rounded bg-white border px-1.5 py-0.5 text-[11px] text-gray-600">
                    {PERMISSION_LABELS[k] ?? k}
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-gray-500">
                Depois de criado, ajuste item a item em Permissões.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCriarOpen(false)}>Cancelar</Button>
            <Button
              className="marca-botao"
              disabled={!podeCriar || criarMutation.isPending}
              onClick={() => criarMutation.mutate()}
            >
              {criarMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Criar e avisar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                  <ShieldCheck className="h-3.5 w-3.5 marca-cor" />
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
