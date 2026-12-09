// Bloqueio de mensagens por palavras-chave negativas.
// Exclusivo do super admin: a lista nao e legivel por outros perfis (RLS),
// que so recebem o resultado da validacao via RPC check_message_keywords.

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  ShieldAlert, Plus, Trash2, Pencil, Search, Loader2, FlaskConical,
  CheckCircle2, AlertTriangle, Upload, ShieldOff, History,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getBlockedKeywords, createBlockedKeyword, updateBlockedKeyword,
  deleteBlockedKeyword, bulkCreateBlockedKeywords, checkMessageKeywords,
  getBlockedMessageLogs, getSystemSettings, updateSystemSettings,
  type BlockedKeyword, type KeywordMatchType, type KeywordSeverity,
} from "@/services/adminApi";

const MATCH_LABELS: Record<KeywordMatchType, string> = {
  contains: "Contem",
  word: "Palavra exata",
  regex: "Expressao regular",
};

const MATCH_HINTS: Record<KeywordMatchType, string> = {
  contains: "Bloqueia se o termo aparecer em qualquer parte do texto. Bom para frases.",
  word: "Bloqueia apenas a palavra inteira — 'aposta' nao pega 'apostila'.",
  regex: "Para padroes avancados. Use com cuidado: um padrao amplo bloqueia tudo.",
};

const EMPTY_FORM = {
  keyword: "",
  match_type: "word" as KeywordMatchType,
  severity: "block" as KeywordSeverity,
  category: "",
  notes: "",
  is_active: true,
};

function KeywordDialog({
  open, onOpenChange, editing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: BlockedKeyword | null;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY_FORM);

  // Carrega os dados do item em edicao a cada abertura do dialogo
  useEffect(() => {
    if (!open) return;
    setForm(editing ? {
      keyword: editing.keyword,
      match_type: editing.match_type,
      severity: editing.severity,
      category: editing.category ?? "",
      notes: editing.notes ?? "",
      is_active: editing.is_active,
    } : EMPTY_FORM);
  }, [open, editing]);

  const saveMutation = useMutation({
    mutationFn: () => editing
      ? updateBlockedKeyword(editing.id, form)
      : createBlockedKeyword(form),
    onSuccess: () => {
      toast.success(editing ? "Palavra atualizada." : "Palavra adicionada a lista.");
      queryClient.invalidateQueries({ queryKey: ['blocked-keywords'] });
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Editar palavra bloqueada" : "Nova palavra bloqueada"}</DialogTitle>
          <DialogDescription>
            Mensagens que correspondam a este termo serao recusadas pelo servidor.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="kw-keyword">Termo</Label>
            <Input
              id="kw-keyword"
              value={form.keyword}
              onChange={(e) => setForm((p) => ({ ...p, keyword: e.target.value }))}
              placeholder="golpe"
            />
            <p className="text-xs text-gray-500 mt-1">
              Acentos e maiusculas sao ignorados na comparacao.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="kw-match">Tipo de correspondencia</Label>
              <Select
                value={form.match_type}
                onValueChange={(v) => setForm((p) => ({ ...p, match_type: v as KeywordMatchType }))}
              >
                <SelectTrigger id="kw-match"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(MATCH_LABELS) as KeywordMatchType[]).map((type) => (
                    <SelectItem key={type} value={type}>{MATCH_LABELS[type]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 mt-1">{MATCH_HINTS[form.match_type]}</p>
            </div>
            <div>
              <Label htmlFor="kw-severity">Severidade</Label>
              <Select
                value={form.severity}
                onValueChange={(v) => setForm((p) => ({ ...p, severity: v as KeywordSeverity }))}
              >
                <SelectTrigger id="kw-severity"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="block">Bloquear envio</SelectItem>
                  <SelectItem value="warn">Apenas avisar</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 mt-1">
                {form.severity === 'block'
                  ? 'A mensagem e recusada e registada na auditoria.'
                  : 'O envio continua, mas o usuario ve um aviso.'}
              </p>
            </div>
          </div>

          <div>
            <Label htmlFor="kw-category">Categoria (opcional)</Label>
            <Input
              id="kw-category"
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
              placeholder="fraude, spam, ofensivo..."
            />
          </div>

          <div>
            <Label htmlFor="kw-notes">Observacao (opcional)</Label>
            <Textarea
              id="kw-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Por que este termo esta na lista"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label htmlFor="kw-active" className="cursor-pointer">Regra ativa</Label>
              <p className="text-xs text-gray-500">Regras inativas nao sao avaliadas.</p>
            </div>
            <Switch
              id="kw-active"
              checked={form.is_active}
              onCheckedChange={(checked) => setForm((p) => ({ ...p, is_active: checked }))}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            disabled={saveMutation.isPending}
            onClick={() => {
              if (!form.keyword.trim()) return toast.error("Informe o termo");
              if (form.match_type === 'regex') {
                try {
                  new RegExp(form.keyword);
                } catch {
                  return toast.error("Expressao regular invalida");
                }
              }
              saveMutation.mutate();
            }}
          >
            {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [matchType, setMatchType] = useState<KeywordMatchType>('word');
  const [severity, setSeverity] = useState<KeywordSeverity>('block');
  const [category, setCategory] = useState("");

  const importMutation = useMutation({
    mutationFn: () => bulkCreateBlockedKeywords(
      text.split('\n'),
      { match_type: matchType, severity, category },
    ),
    onSuccess: (count) => {
      toast.success(
        count === 0
          ? "Nenhuma palavra nova: todas ja estavam na lista."
          : `${count} palavra(s) adicionada(s).`,
      );
      setText("");
      queryClient.invalidateQueries({ queryKey: ['blocked-keywords'] });
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const lineCount = text.split('\n').map((l) => l.trim()).filter(Boolean).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Importar lista de palavras</DialogTitle>
          <DialogDescription>
            Uma palavra ou frase por linha. Duplicadas sao ignoradas.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Textarea
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"golpe\nfraude\ndinheiro facil"}
            className="font-mono text-sm"
          />
          <p className="text-xs text-gray-500">{lineCount} termo(s) detectado(s)</p>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Label>Correspondencia</Label>
              <Select value={matchType} onValueChange={(v) => setMatchType(v as KeywordMatchType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(MATCH_LABELS) as KeywordMatchType[]).map((type) => (
                    <SelectItem key={type} value={type}>{MATCH_LABELS[type]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Severidade</Label>
              <Select value={severity} onValueChange={(v) => setSeverity(v as KeywordSeverity)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="block">Bloquear</SelectItem>
                  <SelectItem value="warn">Avisar</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Categoria</Label>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="spam" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={importMutation.isPending || lineCount === 0} onClick={() => importMutation.mutate()}>
            {importMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Importar {lineCount > 0 && `(${lineCount})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TesterCard() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkMessageKeywords>> | null>(null);
  const [testing, setTesting] = useState(false);

  const runTest = async () => {
    if (!text.trim()) return toast.error("Digite uma mensagem para testar");
    setTesting(true);
    try {
      setResult(await checkMessageKeywords(text));
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FlaskConical className="h-4 w-4 text-blue-600" />
          Testar uma mensagem
        </CardTitle>
        <CardDescription>
          Roda a mesma validacao que o servidor aplica no envio.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Cole aqui o texto de uma campanha..."
        />
        <Button onClick={runTest} disabled={testing} variant="outline" className="w-full">
          {testing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Search className="h-4 w-4 mr-2" />}
          Validar
        </Button>

        {result && (
          result.blocked ? (
            <Alert variant="destructive">
              <ShieldAlert className="h-4 w-4" />
              <AlertTitle>Seria bloqueada</AlertTitle>
              <AlertDescription>
                <div className="flex flex-wrap gap-1 mt-2">
                  {result.matched.map((w) => <Badge key={w} variant="destructive">{w}</Badge>)}
                </div>
              </AlertDescription>
            </Alert>
          ) : result.warned ? (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Passa com aviso</AlertTitle>
              <AlertDescription>
                <div className="flex flex-wrap gap-1 mt-2">
                  {result.warnings.map((w) => <Badge key={w} variant="outline">{w}</Badge>)}
                </div>
              </AlertDescription>
            </Alert>
          ) : (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <AlertTitle>Mensagem aprovada</AlertTitle>
              <AlertDescription>Nenhum termo da lista foi encontrado.</AlertDescription>
            </Alert>
          )
        )}
      </CardContent>
    </Card>
  );
}

function AuditTab() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['blocked-logs'],
    queryFn: () => getBlockedMessageLogs(200),
    refetchInterval: 60000,
  });

  return (
    <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="h-5 w-5 text-red-600" />
          Mensagens barradas ({logs.length})
        </CardTitle>
        <CardDescription>
          Toda tentativa de envio recusada pela lista fica registada aqui.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-gray-500">
            <CheckCircle2 className="h-10 w-10 mx-auto mb-2 opacity-40" />
            <p>Nenhuma mensagem foi bloqueada ate agora</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[260px]">Mensagem</TableHead>
                  <TableHead>Termos</TableHead>
                  <TableHead>Remetente</TableHead>
                  <TableHead>Destinatarios</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Quando</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell>
                      <p className="max-w-sm truncate" title={log.message_text}>
                        {log.message_text}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {log.matched_keywords.map((w) => (
                          <Badge key={w} variant="destructive" className="text-xs">{w}</Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{log.sender_name ?? '—'}</TableCell>
                    <TableCell className="text-sm">{log.recipients_count}</TableCell>
                    <TableCell className="text-xs text-gray-500">{log.origin}</TableCell>
                    <TableCell className="text-sm text-gray-600 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('pt-BR')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function BlockedKeywords() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<'all' | KeywordSeverity>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<BlockedKeyword | null>(null);
  const [pendingDelete, setPendingDelete] = useState<BlockedKeyword | null>(null);

  const { data: keywords = [], isLoading, error } = useQuery({
    queryKey: ['blocked-keywords'],
    queryFn: getBlockedKeywords,
  });

  const { data: settings } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSystemSettings,
  });

  const toggleBlockingMutation = useMutation({
    mutationFn: (enabled: boolean) => updateSystemSettings({ keyword_blocking_enabled: enabled }),
    onSuccess: (_, enabled) => {
      toast.success(enabled ? "Bloqueio ativado." : "Bloqueio desativado.");
      queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateBlockedKeyword(id, { is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['blocked-keywords'] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBlockedKeyword(id),
    onSuccess: () => {
      toast.success("Palavra removida da lista.");
      queryClient.invalidateQueries({ queryKey: ['blocked-keywords'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const filtered = useMemo(() => keywords.filter((kw) => {
    const matchesSearch = !search.trim() ||
      kw.keyword.toLowerCase().includes(search.toLowerCase()) ||
      (kw.category ?? '').toLowerCase().includes(search.toLowerCase());
    const matchesSeverity = severityFilter === 'all' || kw.severity === severityFilter;
    return matchesSearch && matchesSeverity;
  }), [keywords, search, severityFilter]);

  const stats = useMemo(() => ({
    total: keywords.length,
    active: keywords.filter((k) => k.is_active).length,
    blocking: keywords.filter((k) => k.severity === 'block' && k.is_active).length,
    warning: keywords.filter((k) => k.severity === 'warn' && k.is_active).length,
  }), [keywords]);

  if (error) {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-bold text-gray-900">Palavras Bloqueadas</h1>
        <Alert variant="destructive">
          <ShieldAlert className="h-4 w-4" />
          <AlertTitle>Acesso restrito</AlertTitle>
          <AlertDescription>
            Esta lista e visivel apenas para o super admin. ({(error as Error).message})
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Palavras Bloqueadas</h1>
          <p className="text-gray-600 mt-1">
            Qualquer mensagem do sistema que contenha estes termos e recusada no envio
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBulkOpen(true)}>
            <Upload className="h-4 w-4 mr-2" />
            Importar lista
          </Button>
          <Button
            onClick={() => { setEditing(null); setDialogOpen(true); }}
            className="bg-gradient-to-r from-red-500 to-orange-500 hover:from-red-600 hover:to-orange-600"
          >
            <Plus className="h-4 w-4 mr-2" />
            Nova palavra
          </Button>
        </div>
      </div>

      {settings?.keyword_blocking_enabled === false && (
        <Alert variant="destructive">
          <ShieldOff className="h-4 w-4" />
          <AlertTitle>Bloqueio desativado globalmente</AlertTitle>
          <AlertDescription className="flex items-center justify-between gap-4 flex-wrap">
            <span>
              As regras abaixo nao estao a ser aplicadas. Nenhuma mensagem sera barrada
              enquanto isto estiver desligado.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => toggleBlockingMutation.mutate(true)}
              disabled={toggleBlockingMutation.isPending}
            >
              Reativar agora
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        {[
          { label: "Regras cadastradas", value: stats.total },
          { label: "Regras ativas", value: stats.active },
          { label: "Bloqueiam o envio", value: stats.blocking },
          { label: "Apenas avisam", value: stats.warning },
        ].map((card) => (
          <Card key={card.label} className="border-0 shadow">
            <CardContent className="pt-6">
              <p className="text-sm text-gray-600">{card.label}</p>
              <p className="text-2xl font-bold">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="list" className="w-full">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="list">Lista de palavras</TabsTrigger>
          <TabsTrigger value="audit">Auditoria</TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="mt-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-4 flex-wrap">
                    <span className="flex items-center gap-2">
                      <ShieldAlert className="h-5 w-5 text-red-600" />
                      {filtered.length} de {keywords.length} regra(s)
                    </span>
                    <div className="flex gap-2">
                      <Input
                        placeholder="Buscar termo ou categoria"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-48"
                      />
                      <Select value={severityFilter} onValueChange={(v) => setSeverityFilter(v as typeof severityFilter)}>
                        <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todas</SelectItem>
                          <SelectItem value="block">Bloqueiam</SelectItem>
                          <SelectItem value="warn">Avisam</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {isLoading ? (
                    <div className="py-10 text-center">
                      <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
                    </div>
                  ) : filtered.length === 0 ? (
                    <div className="py-10 text-center text-gray-500">
                      <ShieldAlert className="h-10 w-10 mx-auto mb-2 opacity-40" />
                      <p>Nenhuma regra encontrada</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Termo</TableHead>
                            <TableHead>Correspondencia</TableHead>
                            <TableHead>Severidade</TableHead>
                            <TableHead>Categoria</TableHead>
                            <TableHead>Ativa</TableHead>
                            <TableHead className="text-right">Acoes</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filtered.map((kw) => (
                            <TableRow key={kw.id} className={kw.is_active ? '' : 'opacity-50'}>
                              <TableCell className="font-medium">
                                {kw.keyword}
                                {kw.notes && (
                                  <p className="text-xs text-gray-500 max-w-xs truncate" title={kw.notes}>
                                    {kw.notes}
                                  </p>
                                )}
                              </TableCell>
                              <TableCell className="text-sm whitespace-nowrap">
                                {MATCH_LABELS[kw.match_type]}
                              </TableCell>
                              <TableCell>
                                <Badge className={
                                  kw.severity === 'block'
                                    ? 'bg-red-100 text-red-800'
                                    : 'bg-yellow-100 text-yellow-800'
                                }>
                                  {kw.severity === 'block' ? 'Bloqueia' : 'Avisa'}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-sm text-gray-600">
                                {kw.category ?? '—'}
                              </TableCell>
                              <TableCell>
                                <Switch
                                  checked={kw.is_active}
                                  disabled={toggleActiveMutation.isPending}
                                  onCheckedChange={(checked) =>
                                    toggleActiveMutation.mutate({ id: kw.id, is_active: checked })
                                  }
                                />
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => { setEditing(kw); setDialogOpen(true); }}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => setPendingDelete(kw)}>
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
            </div>

            <div className="space-y-6">
              <TesterCard />
              <Card className="border-0 shadow-lg bg-blue-50/60">
                <CardContent className="pt-6 text-xs text-blue-900 space-y-2">
                  <p className="font-medium">Como a validacao funciona</p>
                  <ul className="list-disc list-inside space-y-1">
                    <li>Acentos e maiusculas sao ignorados: "fraúde" casa com "fraude".</li>
                    <li>
                      Tentativas de fuga por separadores sao detectadas: "g-o-l-p-e"
                      tambem bloqueia.
                    </li>
                    <li>
                      A validacao corre no servidor em todo envio — manual, agendado ou
                      por webhook. Nao ha como contornar pelo navegador.
                    </li>
                    <li>Esta lista nao e visivel para usuarios comuns.</li>
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="audit" className="mt-6">
          <AuditTab />
        </TabsContent>
      </Tabs>

      <KeywordDialog open={dialogOpen} onOpenChange={setDialogOpen} editing={editing} />
      <BulkImportDialog open={bulkOpen} onOpenChange={setBulkOpen} />

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover "{pendingDelete?.keyword}" da lista?</AlertDialogTitle>
            <AlertDialogDescription>
              Mensagens com este termo voltam a ser aceitas. Para desativar temporariamente,
              use o interruptor "Ativa" em vez de remover.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
