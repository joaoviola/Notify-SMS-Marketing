import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreditCard, TrendingDown, TrendingUp, RefreshCw, Info } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCreditLogs } from "@/services/supabaseApi";
import { getCreditBalance } from "@/services/smsApi";
import { getSystemSettings } from "@/services/adminApi";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function Credits() {
  const queryClient = useQueryClient();

  const { data: balance = 0, isLoading: loadingBalance } = useQuery({
    queryKey: ['credit-balance'],
    queryFn: () => getCreditBalance(),
    refetchInterval: 30000,
  });

  const { data: creditLogs = [], isLoading: loadingLogs } = useQuery({
    queryKey: ['credit-logs'],
    queryFn: getCreditLogs,
    refetchInterval: 30000,
  });

  const { data: settings } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSystemSettings,
  });

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  const sumSpent = (since: Date) => creditLogs
    .filter((log) => new Date(log.created_at) >= since && (log.change_amount ?? 0) < 0)
    .reduce((sum, log) => sum + Math.abs(log.change_amount ?? 0), 0);

  const todayUsage = sumSpent(startOfToday);
  const weekUsage = sumSpent(weekAgo);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['credit-balance'] });
    queryClient.invalidateQueries({ queryKey: ['credit-logs'] });
  };

  const cards = [
    {
      title: "Saldo Atual",
      value: balance,
      caption: "creditos disponiveis",
      icon: CreditCard,
      loading: loadingBalance,
      box: "from-blue-50 to-blue-100",
      titleTone: "text-blue-700",
      iconBg: "bg-blue-500",
      valueTone: "text-blue-900",
      captionTone: "text-blue-600",
    },
    {
      title: "Consumo Hoje",
      value: todayUsage,
      caption: "segmentos SMS",
      icon: TrendingDown,
      loading: loadingLogs,
      box: "from-orange-50 to-orange-100",
      titleTone: "text-orange-700",
      iconBg: "bg-orange-500",
      valueTone: "text-orange-900",
      captionTone: "text-orange-600",
    },
    {
      title: "Consumo 7 dias",
      value: weekUsage,
      caption: "segmentos SMS",
      icon: TrendingUp,
      loading: loadingLogs,
      box: "from-purple-50 to-purple-100",
      titleTone: "text-purple-700",
      iconBg: "bg-purple-500",
      valueTone: "text-purple-900",
      captionTone: "text-purple-600",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Creditos</h1>
          <p className="text-gray-600 mt-1">Saldo e historico de consumo do seu tenant</p>
        </div>
        <Button onClick={refresh} variant="outline" className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4" />
          Atualizar
        </Button>
      </div>

      {settings?.enforce_credits === false && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Controle de creditos desativado</AlertTitle>
          <AlertDescription>
            O super admin desativou a cobranca por creditos, portanto os envios nao
            consomem saldo. O historico abaixo continua registando os ajustes manuais.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        {cards.map((card) => (
          <Card key={card.title} className={`border-0 shadow-lg bg-gradient-to-br ${card.box}`}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className={`text-sm font-medium ${card.titleTone}`}>{card.title}</CardTitle>
              <div className={`p-2 rounded-lg ${card.iconBg}`}>
                <card.icon className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {card.loading ? (
                <Skeleton className="h-8 w-20" />
              ) : (
                <>
                  <div className={`text-3xl font-bold ${card.valueTone}`}>
                    {card.value.toLocaleString('pt-BR')}
                  </div>
                  <p className={`text-xs mt-1 ${card.captionTone}`}>{card.caption}</p>
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="border-0 shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-blue-600" />
            Historico de Creditos
            {loadingLogs && (
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600 ml-2" />
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingLogs ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
          ) : creditLogs.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <CreditCard className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p>Nenhuma movimentacao de creditos</p>
              <p className="text-sm mt-1">
                O super admin pode creditar o seu tenant na secao de Usuarios.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {creditLogs.map((log) => {
                const amount = log.change_amount ?? 0;
                return (
                  <div
                    key={log.id}
                    className="flex justify-between items-center p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {log.change_reason || 'Movimentacao de creditos'}
                      </p>
                      <p className="text-xs text-gray-500">
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`text-sm font-bold ${amount > 0 ? 'text-green-600' : 'text-red-600'}`}>
                        {amount > 0 ? '+' : ''}{amount.toLocaleString('pt-BR')}
                      </span>
                      <div className="text-xs text-gray-500">
                        Saldo: {Number(log.balance).toLocaleString('pt-BR')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
