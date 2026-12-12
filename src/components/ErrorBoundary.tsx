// Rede de proteção contra a tela branca.
//
// Sem isto, qualquer erro durante o render desmonta a árvore inteira do React
// e a página fica em branco, sem nenhuma pista do que houve. O usuário acha
// que é cache ou queda do servidor; na verdade é um componente que estourou.
//
// Aqui o erro fica contido: o resto do painel continua de pé, a pessoa vê o
// que aconteceu e consegue voltar sem recarregar tudo.

import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, RotateCcw, ChevronDown } from "lucide-react";

interface Props {
  children: ReactNode;
  /** Nome da área, para a mensagem dizer onde foi. */
  area?: string;
  /** Muda este valor para o boundary se recuperar sozinho (ex.: trocar de tela). */
  resetKey?: unknown;
}

interface State {
  error: Error | null;
  info: ErrorInfo | null;
  detalhesAbertos: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null, detalhesAbertos: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Fica no console para investigação; o usuário vê a versão curta.
    console.error(`Erro em ${this.props.area ?? 'uma área do painel'}:`, error, info);
    this.setState({ info });
  }

  componentDidUpdate(anterior: Props) {
    // Trocou de tela: tenta de novo em vez de manter o erro preso
    if (this.state.error && anterior.resetKey !== this.props.resetKey) {
      this.setState({ error: null, info: null, detalhesAbertos: false });
    }
  }

  private tentarNovamente = () =>
    this.setState({ error: null, info: null, detalhesAbertos: false });

  render() {
    const { error, info, detalhesAbertos } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-[18rem] items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-xl border bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-100">
            <AlertTriangle className="h-5 w-5 text-amber-700" />
          </div>

          <h2 className="mt-3 font-semibold text-gray-900">
            Esta parte do painel não carregou
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {this.props.area
              ? <>Houve um erro em <strong>{this.props.area}</strong>. O resto do painel continua funcionando.</>
              : <>Houve um erro ao desenhar esta tela. O resto do painel continua funcionando.</>}
          </p>

          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={this.tentarNovamente} className="marca-botao">
              <RotateCcw className="mr-2 h-4 w-4" />
              Tentar de novo
            </Button>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Recarregar a página
            </Button>
          </div>

          <button
            type="button"
            onClick={() => this.setState({ detalhesAbertos: !detalhesAbertos })}
            className="mx-auto mt-4 flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
          >
            <ChevronDown className={`h-3 w-3 transition-transform ${detalhesAbertos ? 'rotate-180' : ''}`} />
            Detalhes técnicos
          </button>

          {detalhesAbertos && (
            <pre className="mt-2 max-h-48 overflow-auto rounded bg-gray-50 p-3 text-left text-[11px] leading-relaxed text-gray-700">
              {error.message}
              {info?.componentStack ? `\n${info.componentStack}` : ''}
            </pre>
          )}
        </div>
      </div>
    );
  }
}
