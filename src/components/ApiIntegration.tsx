// Integração por API: chaves do inquilino e documentação.
//
// A documentação fala só do nosso serviço — nenhuma menção ao provedor que
// entrega as mensagens por baixo.

import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  KeyRound, Plus, Copy, Check, Trash2, Loader2, Code2, ShieldAlert, BookOpen, Users,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  listApiKeys, createApiKey, revokeApiKey, getApiBaseUrl, type ApiKey, listAllApiKeys, type AdminApiKey,
} from "@/services/platformApi";
import { useBrand } from "@/hooks/useBrand";

function CodeBlock({ code, language = 'bash' }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="relative group">
      <pre className="bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
      <Button
        size="icon"
        variant="ghost"
        className="absolute top-2 right-2 h-7 w-7 text-slate-400 hover:text-white hover:bg-slate-700"
        onClick={() => {
          navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
      <span className="sr-only">{language}</span>
    </div>
  );
}

function Endpoint({ method, path, children }: {
  method: 'GET' | 'POST';
  path: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
        <Badge className={method === 'GET' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}>
          {method}
        </Badge>
        <code className="text-sm font-mono text-slate-700">{path}</code>
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </div>
  );
}

/**
 * Quem ativou a API, visto pela administração.
 *
 * Sem isto o super admin não sabia que clientes integraram, nem conseguia
 * apoiar quem estava a implementar. Mostra o estado e o uso — nunca a
 * chave: a tabela guarda só o resumo criptográfico dela.
 */
function ChavesDosClientes() {
  const { data: chaves = [], isLoading } = useQuery<AdminApiKey[]>({
    queryKey: ['admin-api-keys'],
    queryFn: listAllApiKeys,
  });

  const ativas = chaves.filter((c) => c.ativa).length;
  const clientes = new Set(chaves.map((c) => c.user_id)).size;

  const quando = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }) : 'nunca usada';

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex flex-wrap items-center gap-2">
          <Users className="h-4 w-4 marca-cor" />
          Clientes que ativaram a API
          <span className="ml-auto text-sm font-normal text-gray-500">
            {clientes} cliente(s) · {ativas} chave(s) ativa(s)
          </span>
        </CardTitle>
        <CardDescription>
          Só a administração vê esta lista. A chave em si nunca aparece —
          guardamos apenas um resumo criptográfico dela.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-8 text-center">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-gray-400" />
          </div>
        ) : chaves.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500">
            Nenhum cliente ativou a API ainda.
          </p>
        ) : (
          <div className="space-y-1.5">
            {chaves.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-2.5"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-gray-900">
                    {c.dono}
                    {c.empresa && (
                      <span className="font-normal text-gray-500">· {c.empresa}</span>
                    )}
                    {!c.ativa && <Badge variant="secondary">revogada</Badge>}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {c.nome} · <code className="font-mono">{c.prefixo}…</code>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs text-gray-700">{quando(c.ultimo_uso)}</p>
                  <p className="text-[11px] text-gray-400">
                    {c.mensagens_api.toLocaleString('pt-BR')} mensagem(ns) na conta
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ApiIntegration() {
  const { can } = useBrand();
  const ehAdministracao = can('tenants.view');

  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useState<ApiKey | null>(null);
  const [copied, setCopied] = useState(false);

  const base = getApiBaseUrl();

  const { data: keys = [], isLoading } = useQuery({
    queryKey: ['api-keys'],
    queryFn: listApiKeys,
  });

  const createMutation = useMutation({
    mutationFn: () => createApiKey(newName.trim()),
    onSuccess: (result) => {
      setFreshKey(result.key);
      setCreateOpen(false);
      setNewName('');
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const revokeMutation = useMutation({
    mutationFn: revokeApiKey,
    onSuccess: () => {
      toast.success("Chave revogada.");
      setToRevoke(null);
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const activeKeys = keys.filter((k) => k.is_active);

  return (
    <div className="space-y-6">
      {ehAdministracao && <ChavesDosClientes />}

      <div>
        <h1 className="text-3xl font-bold text-gray-900">Integração</h1>
        <p className="text-gray-600 mt-1">
          Envie mensagens a partir dos seus próprios sistemas
        </p>
      </div>

      <Tabs defaultValue="keys">
        <TabsList className="grid w-full grid-cols-2 max-w-sm">
          <TabsTrigger value="keys">Chaves</TabsTrigger>
          <TabsTrigger value="docs">Documentação</TabsTrigger>
        </TabsList>

        {/* ---------------- Chaves ---------------- */}
        <TabsContent value="keys" className="mt-5 space-y-4">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-slate-500" />
                  Chaves de API ({activeKeys.length})
                </span>
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Nova chave
                </Button>
              </CardTitle>
              <CardDescription>
                Cada chave age em nome da sua conta: usa os seus créditos e só os
                seus remetentes aprovados.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="py-8 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-400" />
                </div>
              ) : keys.length === 0 ? (
                <div className="py-10 text-center text-slate-500">
                  <KeyRound className="h-9 w-9 mx-auto mb-2 opacity-30" />
                  <p>Nenhuma chave criada</p>
                  <p className="text-sm mt-1">
                    Crie a primeira para integrar o seu sistema.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nome</TableHead>
                        <TableHead>Chave</TableHead>
                        <TableHead>Chamadas</TableHead>
                        <TableHead>Último uso</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {keys.map((key) => (
                        <TableRow key={key.id} className={key.is_active ? '' : 'opacity-50'}>
                          <TableCell className="font-medium">{key.name}</TableCell>
                          <TableCell>
                            <code className="text-xs font-mono text-slate-500">
                              {key.key_prefix}••••••••
                            </code>
                          </TableCell>
                          <TableCell className="text-sm">{key.request_count}</TableCell>
                          <TableCell className="text-sm text-slate-500 whitespace-nowrap">
                            {key.last_used_at
                              ? new Date(key.last_used_at).toLocaleString('pt-BR')
                              : 'nunca'}
                          </TableCell>
                          <TableCell>
                            <Badge variant={key.is_active ? 'default' : 'secondary'}>
                              {key.is_active ? 'Ativa' : 'Revogada'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {key.is_active && (
                              <Button size="sm" variant="ghost" onClick={() => setToRevoke(key)}>
                                <Trash2 className="h-4 w-4 text-red-500" />
                              </Button>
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

          <Alert>
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle>Guarde a chave em segurança</AlertTitle>
            <AlertDescription>
              A chave aparece uma única vez, no momento da criação — guardamos
              apenas um resumo criptográfico dela. Nunca a coloque no código do
              seu site: use-a apenas no servidor.
            </AlertDescription>
          </Alert>
        </TabsContent>

        {/* ---------------- Documentação ---------------- */}
        <TabsContent value="docs" className="mt-5 space-y-5">
          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-slate-500" />
                Começando
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label className="text-sm">Endereço base</Label>
                <div className="flex gap-2 mt-1">
                  <Input readOnly value={base} className="font-mono text-xs" />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => {
                      navigator.clipboard.writeText(base);
                      toast.success("Endereço copiado");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div>
                <Label className="text-sm">Autenticação</Label>
                <p className="text-sm text-slate-600 mt-1 mb-2">
                  Envie a sua chave no cabeçalho de todas as chamadas.
                </p>
                <CodeBlock code={'Authorization: Bearer nsk_sua_chave_aqui'} />
              </div>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Code2 className="h-4 w-4 text-slate-500" />
                Endpoints
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Endpoint method="POST" path="/messages">
                <p className="text-sm text-slate-600">
                  Envia uma mensagem. Aceita um destinatário ou uma lista de até 500.
                </p>
                <CodeBlock code={`curl -X POST "${base}/messages" \\
  -H "Authorization: Bearer nsk_sua_chave_aqui" \\
  -H "Content-Type: application/json" \\
  -d '{
    "to": "+244923000000",
    "from": "MinhaLoja",
    "text": "Ola! A sua encomenda saiu para entrega."
  }'`} />
                <div className="text-sm space-y-1.5">
                  <p className="font-medium text-slate-700">Campos</p>
                  <ul className="text-slate-600 space-y-1">
                    <li><code className="text-xs bg-slate-100 px-1 rounded">to</code> — número ou lista de números (obrigatório)</li>
                    <li><code className="text-xs bg-slate-100 px-1 rounded">text</code> — conteúdo da mensagem (obrigatório)</li>
                    <li><code className="text-xs bg-slate-100 px-1 rounded">from</code> — remetente aprovado. Omitido, usa o seu padrão</li>
                    <li><code className="text-xs bg-slate-100 px-1 rounded">scheduled_at</code> — data ISO para agendar o envio</li>
                  </ul>
                </div>
                <CodeBlock language="json" code={`{
  "batch_id": "7f3c...",
  "accepted": 1,
  "failed": 0,
  "segments": 1,
  "credits_charged": 1,
  "balance": 499,
  "results": [{ "to": "+244923000000", "status": "queued" }]
}`} />
              </Endpoint>

              <Endpoint method="GET" path="/messages/:id">
                <p className="text-sm text-slate-600">
                  Consulta o estado de uma mensagem.
                </p>
                <CodeBlock code={`curl "${base}/messages/<id>" \\
  -H "Authorization: Bearer nsk_sua_chave_aqui"`} />
              </Endpoint>

              <Endpoint method="GET" path="/senders">
                <p className="text-sm text-slate-600">
                  Lista os remetentes aprovados na sua conta.
                </p>
                <CodeBlock code={`curl "${base}/senders" \\
  -H "Authorization: Bearer nsk_sua_chave_aqui"`} />
              </Endpoint>

              <Endpoint method="GET" path="/balance">
                <p className="text-sm text-slate-600">
                  Consulta o saldo de créditos.
                </p>
                <CodeBlock code={`curl "${base}/balance" \\
  -H "Authorization: Bearer nsk_sua_chave_aqui"`} />
              </Endpoint>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Códigos de resposta</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">Código</TableHead>
                    <TableHead>Significado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    ['200', 'Mensagem aceita para envio'],
                    ['400', 'Campos obrigatórios em falta ou inválidos'],
                    ['401', 'Chave ausente, inválida ou revogada'],
                    ['402', 'Créditos insuficientes'],
                    ['403', 'Remetente não aprovado ou conta desativada'],
                    ['422', 'Conteúdo recusado pela política de mensagens'],
                    ['429', 'Limite de chamadas atingido'],
                  ].map(([code, meaning]) => (
                    <TableRow key={code}>
                      <TableCell><code className="text-xs">{code}</code></TableCell>
                      <TableCell className="text-sm text-slate-600">{meaning}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="border-0 shadow-lg bg-white/80 backdrop-blur-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Exemplo em Node.js</CardTitle>
            </CardHeader>
            <CardContent>
              <CodeBlock language="javascript" code={`const resposta = await fetch("${base}/messages", {
  method: "POST",
  headers: {
    "Authorization": \`Bearer \${process.env.NOTIFY_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    to: ["+244923000000", "+244924000000"],
    text: "Promocao válida até amanha!",
  }),
});

const dados = await resposta.json();
console.log(dados.accepted, "mensagem(ns) aceita(s)");`} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Criar chave */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova chave de API</DialogTitle>
            <DialogDescription>
              Dê um nome que lembre onde a chave vai ser usada.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="key-name">Nome</Label>
            <Input
              id="key-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Loja online, ERP, site..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button
              disabled={createMutation.isPending || !newName.trim()}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Criar chave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Chave recém-criada */}
      <Dialog open={freshKey !== null} onOpenChange={(o) => !o && setFreshKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chave criada</DialogTitle>
            <DialogDescription>
              Copie agora. Por segurança, ela não será mostrada outra vez.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={freshKey ?? ''} className="font-mono text-xs" />
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                navigator.clipboard.writeText(freshKey ?? '');
                setCopied(true);
                toast.success("Chave copiada");
              }}
            >
              {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => { setFreshKey(null); setCopied(false); }}>
              Guardei a chave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={toRevoke !== null} onOpenChange={(o) => !o && setToRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar "{toRevoke?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Qualquer sistema que use está chave para de enviar imediatamente.
              Não é possível reativá-la.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => toRevoke && revokeMutation.mutate(toRevoke.id)}>
              Revogar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
