// Painel de solicitações de exclusão de dados (LGPD), exclusivo do super admin.
//
// Fluxo: o titular pede em Configurações → o super admin aprova ou rejeita →
// ao executar, os dados pessoais do tenant são apagados e fica registrado um
// relatório do que saiu, como prova de atendimento do pedido.

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  ScrollText, ShieldAlert, CheckCircle2, XCircle, Trash2, Loader2,
  RefreshCw, Clock, FileCheck,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listDeletionRequests, reviewDeletionRequest,
  type DeletionRequest, type DeletionStatus,
} from "@/services/adminApi";

const STATUS_META: Record<DeletionStatus, { label: string; className: string }> = {
  pending: { label: "Aguardando análise", className: "bg-yellow-100 text-yellow-800" },
  approved: { label: "Aprovado, aguardando execução", className: "bg-blue-100 text-blue-800" },
  rejected: { label: "Rejeitado", className: "bg-gray-200 text-gray-800" },
  completed: { label: "Executado", className: "bg-green-100 text-green-800" },
};

export function LgpdRequests() {
  const queryClient = useQueryClient();
  const [acting, setActing] = useState<{ request: DeletionRequest; action: 'approved' | 'rejected' | 'completed' } | null>(null);
  const [notes, setNotes] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const { data: requests = [], isLoading, error, refetch } = useQuery({
    queryKey: ['deletion-requests'],
    queryFn: listDeletionRequests,
    refetchInterval: 60000,
  });

  const reviewMutation = useMutation({
    mutationFn: (p: { id: string; status: 'approved' | 'rejected' | 'completed'; notes?: string }) =>
      reviewDeletionRequest(p.id, p.status, p.notes),
    onSuccess: (_, variables) => {
      toast.success(
        variables.status === 'completed'
          ? "Dados pessoais apagados. O relatório ficou registrado."
          : `Pedido marcado como: ${STATUS_META[variables.status].label}.`,
      );
      setActing(null);
      setNotes("");
      setConfirmText("");
      queryClient.invalidateQueries({ queryKey: ['deletion-requests'] });
      queryClient.invalidateQueries({ queryKey: ['tenant-overview'] });
      queryClient.invalidateQueries({ queryKey: ['user-detail'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const counts = useMemo(() => ({
    pending: requests.filter((r) => r.status === 'pending').length,
    approved: requests.filter((r) => r.status === 'approved').length,
    completed: requests.filter((r) => r.status === 'completed').length,
  }), [requests]);

  const open = (request: DeletionRequest, action: 'approved' | 'rejected' | 'completed') => {
    setActing({ request, action });
    setNotes(request.review_notes ?? "");
    setConfirmText("");
  };

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-gray-900">Solicitações LGPD</h1>
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Acesso restrito</AlertTitle>
          <AlertDescription>
            Esta área é visível apenas para o super admin. ({(error as Error).message})
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const isExecution = acting?.action === 'completed';

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Solicitações LGPD</h1>
          <p className="text-gray-600 mt-1">
            Pedidos de exclusão total de dados feitos pelos titulares
          </p>
        </div>
        <Button variant="outline" onClick={() => refetch()} className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      <Alert>
        <FileCheck className="h-4 w-4" />
        <AlertTitle>O que a execução apaga</AlertTitle>
        <AlertDescription>
          Contatos, grupos, mensagens, notificações, webhooks, remetentes, credenciais e
          registros de bloqueio do titular. O histórico de créditos é <strong>anonimizado</strong>,
          não apagado, para manter a auditoria financeira. O perfil fica sem dados pessoais
          e a conta é desativada.
        </AlertDescription>
      </Alert>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          { label: "Aguardando análise", value: counts.pending, icon: Clock },
          { label: "Aprovados, a executar", value: counts.approved, icon: CheckCircle2 },
          { label: "Executados", value: counts.completed, icon: FileCheck },
        ].map((card) => (
          <Card key={card.label} className="border-0 shadow">
            <CardContent className="pt-6 flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600">{card.label}</p>
                <p className="text-2xl font-bold">{card.value}</p>
              </div>
              <card.icon className="h-5 w-5 text-gray-400" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-purple-600" />
            Pedidos ({requests.length})
          </CardTitle>
          <CardDescription>
            Pedidos pendentes aparecem primeiro.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" /></div>
          ) : requests.length === 0 ? (
            <div className="py-10 text-center text-gray-500">
              <CheckCircle2 className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p>Nenhum pedido de exclusão até agora</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Titular</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Solicitado</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell>
                        <p className="font-medium">{request.owner_name ?? '—'}</p>
                        <p className="text-xs text-gray-500">{request.owner_email}</p>
                        {request.owner_company && (
                          <p className="text-xs text-gray-500">{request.owner_company}</p>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="text-sm truncate" title={request.reason ?? ''}>
                          {request.reason ?? <span className="text-gray-400">não informado</span>}
                        </p>
                        {request.review_notes && (
                          <p className="text-xs text-gray-500 truncate" title={request.review_notes}>
                            Nota: {request.review_notes}
                          </p>
                        )}
                        {request.deletion_report && (
                          <p className="text-xs text-green-700">
                            {Object.entries(request.deletion_report)
                              .filter(([k, v]) => k !== 'user_id' && Number(v) > 0)
                              .map(([k, v]) => `${v} ${k}`)
                              .join(' · ') || 'nenhum dado a apagar'}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge className={STATUS_META[request.status].className}>
                          {STATUS_META[request.status].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-gray-600 whitespace-nowrap">
                        {new Date(request.requested_at).toLocaleString('pt-BR')}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1 flex-wrap">
                          {request.status === 'pending' && (
                            <>
                              <Button size="sm" variant="outline" className="text-blue-700"
                                onClick={() => open(request, 'approved')}>
                                <CheckCircle2 className="h-3 w-3 mr-1" />Aprovar
                              </Button>
                              <Button size="sm" variant="outline" className="text-gray-700"
                                onClick={() => open(request, 'rejected')}>
                                <XCircle className="h-3 w-3 mr-1" />Rejeitar
                              </Button>
                            </>
                          )}
                          {request.status === 'approved' && (
                            <Button size="sm" variant="destructive"
                              onClick={() => open(request, 'completed')}>
                              <Trash2 className="h-3 w-3 mr-1" />Executar exclusão
                            </Button>
                          )}
                          {request.status === 'completed' && request.completed_at && (
                            <span className="text-xs text-gray-500">
                              {new Date(request.completed_at).toLocaleDateString('pt-BR')}
                            </span>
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

      <Dialog open={acting !== null} onOpenChange={(o) => !o && setActing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {acting?.action === 'approved' ? 'Aprovar pedido de exclusão'
                : acting?.action === 'rejected' ? 'Rejeitar pedido'
                : 'Executar exclusão definitiva'}
            </DialogTitle>
            <DialogDescription>
              {acting?.request.owner_name} — {acting?.request.owner_email}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {isExecution && (
              <Alert variant="destructive">
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Ação irreversível</AlertTitle>
                <AlertDescription>
                  Os dados pessoais deste titular serão apagados agora e não podem ser
                  recuperados. Digite <strong>EXCLUIR</strong> para confirmar.
                </AlertDescription>
              </Alert>
            )}

            {isExecution && (
              <div>
                <Label htmlFor="confirm-text">Confirmação</Label>
                <Textarea
                  id="confirm-text"
                  rows={1}
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="EXCLUIR"
                  className="font-mono"
                />
              </div>
            )}

            <div>
              <Label htmlFor="lgpd-notes">Nota do responsável</Label>
              <Textarea
                id="lgpd-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  acting?.action === 'rejected'
                    ? 'Ex: conta com contrato ativo, pedido revisto em 30 dias'
                    : 'Ex: identidade do titular confirmada por e-mail'
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setActing(null)}>Cancelar</Button>
            <Button
              variant={isExecution ? "destructive" : "default"}
              disabled={
                reviewMutation.isPending ||
                (isExecution && confirmText.trim().toUpperCase() !== 'EXCLUIR')
              }
              onClick={() => {
                if (!acting) return;
                reviewMutation.mutate({
                  id: acting.request.id,
                  status: acting.action,
                  notes: notes.trim() || undefined,
                });
              }}
            >
              {reviewMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isExecution ? 'Apagar dados' : 'Confirmar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
