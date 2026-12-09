// Contatos captados pelo formulário do funil.
//
// Responde à pergunta prática: "onde estão as pessoas que se inscreveram e
// como uso essa lista para disparar algo?". Mostra a lista, exporta CSV e
// leva direto para Enviar SMS ou Notificações já com o grupo em mente.

import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Users, Download, Search, Send, Bell, Trash2, Loader2, RefreshCw,
  FolderOpen, Copy,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listFunnelContacts, buildContactsCsv, type Funnel,
} from "@/services/funnelApi";
import { deleteContactsBulk } from "@/services/supabaseApi";

/** Leva o usuário a outra seção do painel. O Index escuta este evento. */
function navigateTo(section: string) {
  window.dispatchEvent(new CustomEvent('notify:navigate', { detail: section }));
}

export function FunnelContacts({ funnel }: { funnel: Funnel }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: contacts = [], isLoading, refetch } = useQuery({
    queryKey: ['funnel-contacts', funnel.contact_group_id],
    queryFn: () => listFunnelContacts(funnel.contact_group_id),
    refetchInterval: 30000,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteContactsBulk,
    onSuccess: (count) => {
      toast.success(`${count} contato(s) removido(s).`);
      setSelectedIds([]);
      setConfirmDelete(false);
      queryClient.invalidateQueries({ queryKey: ['funnel-contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return contacts;
    return contacts.filter((c) =>
      c.name.toLowerCase().includes(term)
      || c.phone.includes(term)
      || (c.email ?? '').toLowerCase().includes(term),
    );
  }, [contacts, search]);

  const extraColumns = useMemo(
    () => (funnel.form_fields ?? [])
      .map((f) => f.key)
      .filter((k) => !['nome', 'name', 'telefone', 'phone', 'email'].includes(k)),
    [funnel.form_fields],
  );

  const downloadCsv = () => {
    const csv = buildContactsCsv(contacts, funnel.form_fields ?? []);
    // BOM para o Excel abrir os acentos corretamente
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `contatos-${funnel.slug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${contacts.length} contato(s) exportado(s).`);
  };

  return (
    <div className="space-y-6">
      <Alert>
        <FolderOpen className="h-4 w-4" />
        <AlertTitle className="flex items-center gap-2 flex-wrap">
          Grupo de contatos: <Badge variant="secondary">{funnel.name}</Badge>
        </AlertTitle>
        <AlertDescription className="space-y-3">
          <p>
            Todo mundo que preenche este formulário entra neste grupo. Ele aparece
            normalmente em <strong>Enviar SMS</strong>, <strong>Notificações</strong> e
            <strong> Contatos</strong> — use para disparar qualquer campanha, não só a
            automação deste funil.
          </p>
          <div className="flex gap-2 flex-wrap">
            <Button size="sm" variant="outline" onClick={() => navigateTo('send-sms')}>
              <Send className="h-3.5 w-3.5 mr-1.5" />
              Enviar SMS para este grupo
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigateTo('notifications')}>
              <Bell className="h-3.5 w-3.5 mr-1.5" />
              Criar notificação
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigateTo('contacts')}>
              <Users className="h-3.5 w-3.5 mr-1.5" />
              Gerenciar contatos
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                navigator.clipboard.writeText(funnel.name);
                toast.success("Nome do grupo copiado");
              }}
            >
              <Copy className="h-3.5 w-3.5 mr-1.5" />
              Copiar nome
            </Button>
          </div>
        </AlertDescription>
      </Alert>

      <Card className="border-gray-200">
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-3 flex-wrap text-base">
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600" />
              {contacts.length} contato(s) captado(s)
              {selectedIds.length > 0 && (
                <span className="text-sm font-normal text-blue-600">
                  · {selectedIds.length} selecionado(s)
                </span>
              )}
            </span>
            <div className="flex gap-2">
              {selectedIds.length > 0 && (
                <Button size="sm" variant="destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Excluir {selectedIds.length}
                </Button>
              )}
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-gray-400" />
                <Input
                  placeholder="Buscar"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-7 h-9 w-44"
                />
              </div>
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={downloadCsv}
                disabled={contacts.length === 0}
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Exportar CSV
              </Button>
            </div>
          </CardTitle>
          <CardDescription>
            Lista viva do grupo: quem você remover aqui sai do grupo e das campanhas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-10 text-center">
              <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-gray-500">
              <Users className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p>{contacts.length === 0 ? 'Nenhum contato captado ainda' : 'Nenhum resultado para a busca'}</p>
              {contacts.length === 0 && (
                <p className="text-sm mt-1">
                  Partilhe o link do formulário na aba <strong>Formulário</strong> para começar.
                </p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        aria-label="Selecionar todos"
                        checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                        onCheckedChange={(checked) =>
                          setSelectedIds(checked ? filtered.map((c) => c.id) : [])
                        }
                      />
                    </TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead>Telefone</TableHead>
                    <TableHead>Email</TableHead>
                    {extraColumns.map((col) => (
                      <TableHead key={col} className="capitalize">{col}</TableHead>
                    ))}
                    <TableHead>Cadastro</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((contact) => (
                    <TableRow
                      key={contact.id}
                      data-state={selectedIds.includes(contact.id) ? "selected" : undefined}
                    >
                      <TableCell>
                        <Checkbox
                          aria-label={`Selecionar ${contact.name}`}
                          checked={selectedIds.includes(contact.id)}
                          onCheckedChange={(checked) =>
                            setSelectedIds((prev) =>
                              checked
                                ? [...prev, contact.id]
                                : prev.filter((id) => id !== contact.id),
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className="font-medium">{contact.name}</TableCell>
                      <TableCell className="font-mono text-sm">{contact.phone}</TableCell>
                      <TableCell className="text-sm text-gray-600">
                        {contact.email ?? '—'}
                      </TableCell>
                      {extraColumns.map((col) => (
                        <TableCell key={col} className="text-sm">
                          {String(contact.data?.[col] ?? '—')}
                        </TableCell>
                      ))}
                      <TableCell className="text-xs text-gray-500 whitespace-nowrap">
                        {new Date(contact.created_at).toLocaleString('pt-BR')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {selectedIds.length} contato(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              Os contatos saem deste grupo e de todos os outros em que estiverem.
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate(selectedIds)}
              disabled={deleteMutation.isPending}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
