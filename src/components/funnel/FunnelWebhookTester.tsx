// Painel de teste do webhook do funil.
//
// Serve para ver, antes de publicar, o que a ferramenta externa está mandando:
// o usuário aponta o webhook de lá para cá, clica em "Escutar" e cada payload
// que chega vira uma lista de variáveis prontas para usar nas mensagens. Quem
// não quer esperar o disparo real cola um JSON de exemplo.

import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Webhook, Copy, RefreshCw, Radio, Loader2, Info, FlaskConical, KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  getFunnelWebhookUrl, getFunnelVariables, recordFunnelSamplePayload,
  rotateFunnelWebhookToken, type Funnel,
} from "@/services/funnelApi";

/** Exemplo neutro, só para o usuário ver o formato esperado. */
const EXEMPLO = JSON.stringify(
  {
    nome: 'Ana Cardoso',
    telefone: '+244923000111',
    email: 'ana@exemplo.ao',
    pedido: { numero: 'A-1042', valor: 18500 },
  },
  null, 2,
);

const TIPOS: Record<string, string> = {
  string: 'texto',
  number: 'número',
  boolean: 'sim/não',
  null: 'vazio',
};

interface FunnelWebhookTesterProps {
  funnel: Funnel;
}

export function FunnelWebhookTester({ funnel }: FunnelWebhookTesterProps) {
  const queryClient = useQueryClient();
  const [escutando, setEscutando] = useState(false);
  const [exemplo, setExemplo] = useState('');
  const contagemInicial = useRef<number | null>(null);

  const webhookUrl = getFunnelWebhookUrl(funnel.webhook_token);

  const { data: variaveis = [], isFetching, refetch } = useQuery({
    queryKey: ['funnel-variables', funnel.id],
    queryFn: () => getFunnelVariables(funnel.id),
    // Enquanto está escutando, busca de 3 em 3 segundos
    refetchInterval: escutando ? 3000 : false,
  });

  // Avisa quando chega algo novo e encerra a escuta
  useEffect(() => {
    if (!escutando) {
      contagemInicial.current = null;
      return;
    }
    if (contagemInicial.current === null) {
      contagemInicial.current = variaveis.length;
      return;
    }
    if (variaveis.length > contagemInicial.current) {
      setEscutando(false);
      toast.success(`Recebido! ${variaveis.length} variáveis descobertas.`);
    }
  }, [escutando, variaveis.length]);

  const exemploMutation = useMutation({
    mutationFn: async () => {
      let payload: unknown;
      try {
        payload = JSON.parse(exemplo);
      } catch {
        throw new Error('Esse texto não é um JSON válido. Confira as chaves e as vírgulas.');
      }
      if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
        throw new Error('Envie um objeto JSON, como no exemplo.');
      }
      await recordFunnelSamplePayload(funnel.id, payload as Record<string, unknown>);
    },
    onSuccess: () => {
      toast.success("Exemplo registrado. Variáveis atualizadas.");
      setExemplo('');
      queryClient.invalidateQueries({ queryKey: ['funnel-variables', funnel.id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rotateMutation = useMutation({
    mutationFn: () => rotateFunnelWebhookToken(funnel.id),
    onSuccess: () => {
      toast.success("Novo endereço gerado. Atualize a integração na outra ferramenta.");
      queryClient.invalidateQueries({ queryKey: ['funnels'] });
      queryClient.invalidateQueries({ queryKey: ['funnel', funnel.id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const copiar = (texto: string, rotulo: string) => {
    navigator.clipboard.writeText(texto);
    toast.success(`${rotulo} copiado.`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Webhook className="h-4 w-4 text-purple-600" />
            Endereço do webhook
          </CardTitle>
          <CardDescription>
            Cole este endereço na sua outra ferramenta. Cada lead que ela enviar
            entra nesta automação.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {webhookUrl ? (
            <>
              <div className="flex gap-2">
                <Input readOnly value={webhookUrl} className="font-mono text-xs" />
                <Button variant="outline" size="icon" onClick={() => copiar(webhookUrl, 'Endereço')}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-gray-600"
                disabled={rotateMutation.isPending}
                onClick={() => rotateMutation.mutate()}
              >
                {rotateMutation.isPending
                  ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  : <KeyRound className="h-3.5 w-3.5 mr-1.5" />}
                Gerar novo endereço
              </Button>
            </>
          ) : (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription className="text-xs">
                Salve o funil uma vez para o endereço ser gerado.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-blue-600" />
            Testar a conexão
          </CardTitle>
          <CardDescription>
            Veja em tempo real o que o sistema está recebendo. Não é preciso
            mapear campo por campo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={escutando ? 'default' : 'outline'}
              size="sm"
              disabled={!webhookUrl}
              onClick={() => setEscutando((v) => !v)}
            >
              {escutando
                ? <Radio className="h-4 w-4 mr-2 animate-pulse" />
                : <Radio className="h-4 w-4 mr-2" />}
              {escutando ? 'Escutando…' : 'Escutar o webhook'}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
              Atualizar
            </Button>
          </div>

          {escutando && (
            <Alert className="border-blue-200 bg-blue-50">
              <Radio className="h-4 w-4 text-blue-600 animate-pulse" />
              <AlertDescription className="text-xs text-blue-800">
                Aguardando um envio. Dispare um teste na outra ferramenta — assim
                que chegar, as variáveis aparecem aqui.
              </AlertDescription>
            </Alert>
          )}

          <div>
            <Label className="text-sm">Variáveis descobertas</Label>
            {variaveis.length === 0 ? (
              <p className="mt-1.5 rounded-lg border border-dashed p-4 text-center text-xs text-gray-500">
                Nada recebido ainda. Escute o webhook ou cole um exemplo abaixo.
              </p>
            ) : (
              <div className="mt-1.5 space-y-1.5">
                {variaveis.map((item) => (
                  <button
                    key={item.variable}
                    type="button"
                    onClick={() => copiar(`{{${item.variable}}}`, `{{${item.variable}}}`)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:border-blue-400 hover:bg-blue-50"
                    title="Clique para copiar"
                  >
                    <span className="min-w-0">
                      <code className="text-xs font-semibold text-blue-700">
                        {`{{${item.variable}}}`}
                      </code>
                      <span className="block truncate text-xs text-gray-500">
                        {item.sample_value ?? '—'}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px]">
                        {TIPOS[item.value_type] ?? item.value_type}
                      </Badge>
                      <span className="text-[10px] text-gray-400">
                        {item.occurrences}×
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <Label htmlFor="payload-exemplo" className="text-sm">
              Ou cole um JSON de exemplo
            </Label>
            <p className="text-xs text-gray-500">
              Útil para montar as mensagens antes de ligar a integração de verdade.
            </p>
            <Textarea
              id="payload-exemplo"
              rows={6}
              value={exemplo}
              onChange={(e) => setExemplo(e.target.value)}
              placeholder={EXEMPLO}
              className="mt-1.5 font-mono text-xs"
            />
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                disabled={!exemplo.trim() || exemploMutation.isPending}
                onClick={() => exemploMutation.mutate()}
              >
                {exemploMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Ler variáveis do exemplo
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setExemplo(EXEMPLO)}>
                Usar o modelo
              </Button>
            </div>
          </div>

          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription className="text-xs">
              Aceita <strong>qualquer formato JSON</strong>. O sistema acha sozinho
              o nome, o telefone e o e-mail — inclusive aninhados, como{' '}
              <code>cliente.telemovel</code>. As demais chaves viram variáveis que
              você usa no texto da mensagem.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}
