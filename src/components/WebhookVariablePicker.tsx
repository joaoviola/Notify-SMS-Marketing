// Painel de variáveis do webhook.
//
// Mostra as variáveis que a plataforma terceira realmente envia, descobertas
// a partir dos payloads já recebidos. Clicar numa variável a insere no texto
// da mensagem, e o preview aplica os valores reais do último payload.

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Braces, RadioTower, Loader2, Copy, Check, FileJson,
  Inbox, Sparkles, ClipboardPaste,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getWebhookVariables, getLastWebhookPayload, recordSamplePayload,
  renderWithVariables, generateWebhookUrl,
} from "@/services/webhookApi";

interface WebhookVariablePickerProps {
  templateId: string | null;
  /** Texto atual da mensagem, para montar o preview. */
  messageTemplate: string;
  /** Chamado ao clicar numa variável, com o texto já com a variável inserida. */
  onInsert: (nextTemplate: string) => void;
}

// Variáveis que o sistema sempre oferece, mesmo sem payload capturado
const BUILT_IN = [
  { variable: 'nome', hint: 'nome do contato' },
  { variable: 'telefone', hint: 'telefone do contato' },
  { variable: 'email', hint: 'e-mail do contato' },
  { variable: 'produto', hint: 'atalho para produto/product' },
  { variable: 'valor', hint: 'atalho para valor/value' },
];

export function WebhookVariablePicker({
  templateId, messageTemplate, onInsert,
}: WebhookVariablePickerProps) {
  const queryClient = useQueryClient();
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [sampleJson, setSampleJson] = useState("");
  const lastPayloadIdRef = useRef<string | null>(null);

  const { data: variables = [], isLoading } = useQuery({
    queryKey: ['webhook-variables', templateId],
    queryFn: () => getWebhookVariables(templateId!),
    enabled: !!templateId,
    // Durante a escuta, consulta rápido para o payload aparecer assim que chega
    refetchInterval: listening ? 2000 : false,
  });

  const { data: lastPayload } = useQuery({
    queryKey: ['webhook-last-payload', templateId],
    queryFn: () => getLastWebhookPayload(templateId!),
    enabled: !!templateId,
    refetchInterval: listening ? 2000 : false,
  });

  // Avisa quando um payload novo chega durante a escuta
  useEffect(() => {
    if (!lastPayload) return;
    if (lastPayloadIdRef.current === null) {
      lastPayloadIdRef.current = lastPayload.id;
      return;
    }
    if (lastPayload.id !== lastPayloadIdRef.current) {
      lastPayloadIdRef.current = lastPayload.id;
      if (listening) {
        toast.success("Payload recebido! As variáveis foram atualizadas.");
        setListening(false);
      }
    }
  }, [lastPayload, listening]);

  const insert = (variable: string) => {
    const token = `{${variable}}`;
    onInsert(messageTemplate ? `${messageTemplate}${token}` : token);
    setCopied(variable);
    setTimeout(() => setCopied(null), 1200);
  };

  const handlePasteSample = async () => {
    if (!templateId) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(sampleJson);
    } catch {
      toast.error("JSON inválido. Cole o corpo exatamente como a plataforma envia.");
      return;
    }
    try {
      await recordSamplePayload(templateId, parsed);
      toast.success("Exemplo registrado. As variáveis já estão disponíveis.");
      setSampleJson("");
      queryClient.invalidateQueries({ queryKey: ['webhook-variables', templateId] });
      queryClient.invalidateQueries({ queryKey: ['webhook-last-payload', templateId] });
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  if (!templateId) {
    return (
      <Alert>
        <Braces className="h-4 w-4" />
        <AlertTitle>Variáveis aparecem depois de salvar</AlertTitle>
        <AlertDescription>
          Salve o template primeiro. Depois, dispare um evento da sua plataforma
          (ou cole um exemplo) e as variáveis reais aparecem aqui para você usar
          no texto da mensagem.
        </AlertDescription>
      </Alert>
    );
  }

  const preview = lastPayload?.payload
    ? renderWithVariables(messageTemplate, lastPayload.payload)
    : null;

  return (
    <Card className="border-blue-200">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2">
            <Braces className="h-4 w-4 text-blue-600" />
            Variáveis disponíveis
          </span>
          <Button
            type="button"
            size="sm"
            variant={listening ? "default" : "outline"}
            onClick={() => setListening((v) => !v)}
          >
            {listening ? (
              <><RadioTower className="h-3 w-3 mr-1 animate-pulse" />Escutando...</>
            ) : (
              <><RadioTower className="h-3 w-3 mr-1" />Capturar da plataforma</>
            )}
          </Button>
        </CardTitle>
        <CardDescription>
          Clique numa variável para inseri-la na mensagem.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {listening && (
          <Alert className="mb-3">
            <Loader2 className="h-4 w-4 animate-spin" />
            <AlertTitle>Aguardando um evento</AlertTitle>
            <AlertDescription className="space-y-1">
              <p>Dispare um evento de teste na sua plataforma apontando para:</p>
              <code className="block text-xs bg-white p-2 rounded border break-all">
                {generateWebhookUrl(templateId)}
              </code>
              <p className="text-xs">
                Assim que o payload chegar, as variáveis aparecem aqui automaticamente.
              </p>
            </AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="vars">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="vars">Variáveis</TabsTrigger>
            <TabsTrigger value="payload">Payload</TabsTrigger>
            <TabsTrigger value="sample">Colar exemplo</TabsTrigger>
          </TabsList>

          <TabsContent value="vars" className="mt-3 space-y-3">
            <div>
              <Label className="text-xs text-gray-500">Do sistema</Label>
              <div className="flex flex-wrap gap-1 mt-1">
                {BUILT_IN.map((item) => (
                  <Button
                    key={item.variable}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs font-mono"
                    title={item.hint}
                    onClick={() => insert(item.variable)}
                  >
                    {copied === item.variable
                      ? <Check className="h-3 w-3 mr-1 text-green-600" />
                      : <Copy className="h-3 w-3 mr-1" />}
                    {`{${item.variable}}`}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <Label className="text-xs text-gray-500">
                Da sua plataforma {variables.length > 0 && `(${variables.length})`}
              </Label>
              {isLoading ? (
                <div className="py-4 text-center">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto text-gray-400" />
                </div>
              ) : variables.length === 0 ? (
                <div className="py-4 text-center text-sm text-gray-500 border rounded mt-1">
                  <Inbox className="h-6 w-6 mx-auto mb-1 opacity-40" />
                  <p>Nenhum payload recebido ainda</p>
                  <p className="text-xs">
                    Use "Capturar da plataforma" ou cole um exemplo na aba ao lado.
                  </p>
                </div>
              ) : (
                <div className="space-y-1 mt-1 max-h-56 overflow-y-auto">
                  {variables.map((v) => (
                    <button
                      key={v.variable}
                      type="button"
                      onClick={() => insert(v.variable)}
                      className="w-full flex items-center justify-between gap-2 p-2 rounded border hover:bg-blue-50 text-left transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {copied === v.variable
                          ? <Check className="h-3 w-3 text-green-600 shrink-0" />
                          : <Copy className="h-3 w-3 text-gray-400 shrink-0" />}
                        <code className="text-xs font-mono text-blue-700 truncate">
                          {`{${v.variable}}`}
                        </code>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-gray-500 max-w-[140px] truncate">
                          {v.sample_value ?? '—'}
                        </span>
                        <Badge variant="outline" className="text-[10px]">{v.value_type}</Badge>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {preview !== null && messageTemplate && (
              <div>
                <Label className="text-xs text-gray-500 flex items-center gap-1">
                  <Sparkles className="h-3 w-3" />
                  Preview com os dados reais
                </Label>
                <p className="text-sm bg-green-50 border border-green-200 p-2 rounded mt-1">
                  {preview || <span className="text-gray-400">(vazio)</span>}
                </p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="payload" className="mt-3">
            {lastPayload ? (
              <div className="space-y-2">
                <p className="text-xs text-gray-500">
                  Recebido em {new Date(lastPayload.received_at).toLocaleString('pt-BR')}
                  {lastPayload.source && ` · ${lastPayload.source.slice(0, 40)}`}
                </p>
                <pre className="text-xs bg-gray-900 text-gray-100 p-3 rounded overflow-auto max-h-64">
                  {JSON.stringify(lastPayload.payload, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="py-6 text-center text-sm text-gray-500">
                <FileJson className="h-6 w-6 mx-auto mb-1 opacity-40" />
                <p>Nenhum payload capturado</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="sample" className="mt-3 space-y-2">
            <Label htmlFor="sample-json" className="text-xs">
              Cole o corpo JSON que a plataforma envia
            </Label>
            <Textarea
              id="sample-json"
              rows={6}
              value={sampleJson}
              onChange={(e) => setSampleJson(e.target.value)}
              placeholder={'{\n  "cliente": { "nome": "Ana", "telefone": "923000111" },\n  "produto": "Curso",\n  "valor": "99,90"\n}'}
              className="font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handlePasteSample}
              disabled={!sampleJson.trim()}
            >
              <ClipboardPaste className="h-4 w-4 mr-2" />
              Registrar exemplo e extrair variáveis
            </Button>
            <p className="text-xs text-gray-500">
              Útil para montar a mensagem antes de ligar a plataforma. O exemplo entra
              na mesma lista dos payloads reais.
            </p>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
