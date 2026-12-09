import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MessageSquare, Trash2, Search, BarChart3, TrendingUp, Clock,
  ChevronLeft, ChevronRight, XCircle, RefreshCw,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getMessageStats, getSMSMessagesFiltered, deleteSMSMessage,
} from "@/services/supabaseApi";

const PAGE_SIZE = 25;

const STATUS_LABELS: Record<string, string> = {
  queued: "Na fila",
  sent: "Enviada",
  delivered: "Entregue",
  undelivered: "Nao entregue",
  failed: "Falhou",
  scheduled: "Agendada",
  blocked: "Bloqueada",
};

const STATUS_STYLES: Record<string, string> = {
  delivered: "bg-green-100 text-green-800",
  sent: "bg-blue-100 text-blue-800",
  queued: "bg-yellow-100 text-yellow-800",
  scheduled: "bg-purple-100 text-purple-800",
  failed: "bg-red-100 text-red-800",
  undelivered: "bg-red-100 text-red-800",
  blocked: "bg-gray-200 text-gray-800",
};

export function MessagesList() {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [appliedFilters, setAppliedFilters] = useState({
    status: "all", startDate: "", endDate: "", search: "",
  });
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const { data: messagesData, isLoading, error, refetch } = useQuery({
    queryKey: ['messages', 'list', page, appliedFilters],
    queryFn: () => getSMSMessagesFiltered({ page, limit: PAGE_SIZE, ...appliedFilters }),
    refetchInterval: 30000,
  });

  const { data: stats, isLoading: loadingStats } = useQuery({
    queryKey: ['message-stats'],
    queryFn: () => getMessageStats(),
    refetchInterval: 30000,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSMSMessage,
    onSuccess: (ok) => {
      if (!ok) {
        toast.error("Nao foi possivel apagar a mensagem");
        return;
      }
      toast.success("Mensagem apagada");
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['message-stats'] });
    },
    onError: (err: Error) => toast.error(err.message || "Erro ao apagar mensagem"),
  });

  const applyFilters = () => {
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      toast.error("A data de inicio nao pode ser depois da data de fim");
      return;
    }
    setAppliedFilters({ status, startDate, endDate, search });
    setPage(0);
  };

  const clearFilters = () => {
    setStatus("all");
    setStartDate("");
    setEndDate("");
    setSearch("");
    setAppliedFilters({ status: "all", startDate: "", endDate: "", search: "" });
    setPage(0);
  };

  const messages = messagesData?.data ?? [];
  const total = messagesData?.count ?? 0;
  const totalPages = Math.max(Math.ceil(total / PAGE_SIZE), 1);
  const hasActiveFilters =
    appliedFilters.status !== "all" || appliedFilters.startDate ||
    appliedFilters.endDate || appliedFilters.search;

  const reportCards = [
    { title: "Total", value: stats?.total ?? 0, icon: MessageSquare, tone: "text-blue-500" },
    { title: "Entregues", value: stats?.delivered ?? 0, icon: TrendingUp, tone: "text-green-500", valueTone: "text-green-600" },
    { title: "Na fila / Enviadas", value: (stats?.queued ?? 0) + (stats?.sent ?? 0), icon: Clock, tone: "text-yellow-500", valueTone: "text-yellow-600" },
    { title: "Taxa de Entrega", value: `${stats?.deliveryRate ?? 0}%`, icon: BarChart3, tone: "text-purple-500", valueTone: "text-purple-600" },
  ];

  const distribution = [
    { label: "Entregues", value: stats?.delivered ?? 0, color: "bg-green-500" },
    { label: "Enviadas", value: stats?.sent ?? 0, color: "bg-blue-500" },
    { label: "Na fila", value: stats?.queued ?? 0, color: "bg-yellow-500" },
    { label: "Agendadas", value: stats?.scheduled ?? 0, color: "bg-purple-500" },
    { label: "Falharam", value: (stats?.failed ?? 0) + (stats?.undelivered ?? 0), color: "bg-red-500" },
    { label: "Bloqueadas", value: stats?.blocked ?? 0, color: "bg-gray-500" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Mensagens</h1>
          <p className="text-gray-600 mt-1">
            Historico e relatorios com o status real devolvido pela Twilio
          </p>
        </div>
        <Button variant="outline" onClick={() => refetch()} className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      <Tabs defaultValue="messages" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="messages">Lista de Mensagens</TabsTrigger>
          <TabsTrigger value="reports">Relatorios</TabsTrigger>
        </TabsList>

        <TabsContent value="reports" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {reportCards.map((card) => (
              <Card key={card.title} className="border-0 shadow-lg">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
                  <card.icon className={`h-4 w-4 ${card.tone}`} />
                </CardHeader>
                <CardContent>
                  <div className={`text-2xl font-bold ${card.valueTone ?? ''}`}>
                    {loadingStats ? '—' : card.value}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="border-0 shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-purple-600" />
                Distribuicao por Status
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2">
                {distribution.map((item) => {
                  const pct = (stats?.total ?? 0) > 0
                    ? (item.value / (stats!.total)) * 100
                    : 0;
                  return (
                    <div key={item.label} className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium">{item.label}</span>
                        <span className="text-sm text-gray-600">
                          {item.value} ({pct.toFixed(0)}%)
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2">
                        <div className={`${item.color} h-2 rounded-full transition-all`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-4">
                Total de segmentos consumidos: {stats?.segmentsTotal ?? 0}
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="messages" className="space-y-4">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Search className="h-5 w-5 text-blue-600" />
                Filtros
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-5 items-end">
                <div>
                  <Label htmlFor="filter-status" className="text-sm">Status</Label>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger id="filter-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos</SelectItem>
                      {Object.entries(STATUS_LABELS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="filter-start" className="text-sm">Data Inicio</Label>
                  <Input id="filter-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="filter-end" className="text-sm">Data Fim</Label>
                  <Input id="filter-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="filter-search" className="text-sm">Buscar</Label>
                  <Input
                    id="filter-search"
                    placeholder="Texto ou remetente"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyFilters()}
                  />
                </div>
                <div className="flex gap-2">
                  <Button onClick={applyFilters} className="flex-1">Aplicar</Button>
                  {hasActiveFilters && (
                    <Button variant="outline" onClick={clearFilters} title="Limpar filtros">
                      <XCircle className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-blue-600" />
                  {total.toLocaleString('pt-BR')} mensagem(ns)
                </span>
                {totalPages > 1 && (
                  <span className="text-sm font-normal text-gray-500">
                    Pagina {page + 1} de {totalPages}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {error ? (
                <div className="text-center py-8 text-red-600">
                  Erro ao carregar mensagens: {(error as Error).message}
                </div>
              ) : isLoading ? (
                <div className="text-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto" />
                  <p className="mt-2 text-gray-600">Carregando...</p>
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-40" />
                  <p>Nenhuma mensagem encontrada</p>
                  {hasActiveFilters && (
                    <Button variant="link" onClick={clearFilters}>Limpar filtros</Button>
                  )}
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Destinatario</TableHead>
                          <TableHead>Remetente</TableHead>
                          <TableHead className="min-w-[220px]">Mensagem</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Seg.</TableHead>
                          <TableHead>Data</TableHead>
                          <TableHead className="text-right">Acoes</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {messages.map((msg) => (
                          <TableRow key={msg.id}>
                            <TableCell className="font-medium whitespace-nowrap">
                              {msg.recipients?.[0] ?? '—'}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{msg.sender_name}</TableCell>
                            <TableCell>
                              <p className="max-w-xs truncate" title={msg.message_text}>
                                {msg.message_text}
                              </p>
                              {msg.error_message && (
                                <p className="text-xs text-red-600 max-w-xs truncate" title={msg.error_message}>
                                  {msg.error_message}
                                </p>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge className={STATUS_STYLES[msg.status] ?? 'bg-gray-100 text-gray-800'}>
                                {STATUS_LABELS[msg.status] ?? msg.status}
                              </Badge>
                            </TableCell>
                            <TableCell>{msg.segments ?? 1}</TableCell>
                            <TableCell className="whitespace-nowrap text-sm text-gray-600">
                              {new Date(msg.created_at).toLocaleString('pt-BR')}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setPendingDelete(msg.id)}
                                disabled={deleteMutation.isPending}
                              >
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => Math.max(p - 1, 0))}
                        disabled={page === 0}
                      >
                        <ChevronLeft className="h-4 w-4 mr-1" />
                        Anterior
                      </Button>
                      <span className="text-sm text-gray-600">
                        {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} de {total}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => p + 1)}
                        disabled={page + 1 >= totalPages}
                      >
                        Proxima
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar esta mensagem?</AlertDialogTitle>
            <AlertDialogDescription>
              O registo sai do historico e dos relatorios. A mensagem que ja saiu para a
              operadora nao e recolhida — isto apaga apenas o registo local.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) deleteMutation.mutate(pendingDelete);
                setPendingDelete(null);
              }}
            >
              Apagar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
