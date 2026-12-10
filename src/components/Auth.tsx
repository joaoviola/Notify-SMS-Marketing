// Entrada no sistema, em duas colunas: a marca de um lado, o formulário do
// outro. Em telas pequenas as colunas empilham e o painel da marca encolhe
// para apenas o cabeçalho.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MessageSquare, Mail, Lock, ArrowLeft, Loader2, CheckCircle2,
  Send, BarChart3, Workflow, ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useBrand } from "@/hooks/useBrand";
import { toast } from "sonner";

const DESTAQUES = [
  { icon: Send, title: 'Disparos em massa', hint: 'Campanhas para listas inteiras em poucos cliques' },
  { icon: Workflow, title: 'Automação multietapa', hint: 'Funis que continuam rodando sem você estar online' },
  { icon: BarChart3, title: 'Relatórios de entrega', hint: 'Acompanhe entregue, falha e consumo de créditos' },
  { icon: ShieldCheck, title: 'Remetentes aprovados', hint: 'Identidade da sua marca em cada mensagem' },
];

export function Auth() {
  const { brand } = useBrand();

  const [isLoading, setIsLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  /** Remove resíduos de sessões anteriores antes de entrar. */
  const cleanupAuthState = () => {
    localStorage.removeItem('supabase.auth.token');
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('supabase.auth.') || key.includes('sb-')) {
        localStorage.removeItem(key);
      }
    });
    Object.keys(sessionStorage || {}).forEach((key) => {
      if (key.startsWith('supabase.auth.') || key.includes('sb-')) {
        sessionStorage.removeItem(key);
      }
    });
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      cleanupAuthState();

      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch {
        // Sessão já estava encerrada; segue o login.
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;

      if (data.user) {
        toast.success("Login realizado com sucesso!");
        // Recarrega para o app subir com a sessão limpa
        window.location.href = "/";
      }
    } catch (error) {
      toast.error((error as Error).message || "Erro ao entrar. Verifique suas credenciais.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;

      setResetEmailSent(true);
      toast.success("E-mail de recuperação enviado. Verifique sua caixa de entrada.");
    } catch (error) {
      toast.error((error as Error).message || "Erro ao enviar o e-mail de recuperação");
    } finally {
      setIsLoading(false);
    }
  };

  const resetForm = () => {
    setShowForgotPassword(false);
    setResetEmailSent(false);
    setPassword("");
  };

  const primaria = brand.brand_primary_color ?? '#2563eb';
  const acento = brand.brand_accent_color ?? '#7c3aed';

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* ------------------------- Coluna da marca ------------------------- */}
      <div
        className="relative flex flex-col justify-between overflow-hidden px-8 py-10 text-white lg:px-12 lg:py-14"
        style={{ backgroundImage: `linear-gradient(135deg, ${primaria}, ${acento})` }}
      >
        {/* Círculos decorativos, só enfeite */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-white/10" />

        <div className="relative flex items-center gap-3">
          {brand.brand_logo_url ? (
            <img
              src={brand.brand_logo_url}
              alt={brand.brand_name}
              className="h-12 w-12 rounded-xl bg-white/90 object-contain p-1.5"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
              <MessageSquare className="h-6 w-6" />
            </div>
          )}
          <div>
            <p className="text-xl font-bold leading-tight">{brand.brand_name}</p>
            <p className="text-sm text-white/80">{brand.brand_slogan}</p>
          </div>
        </div>

        <div className="relative my-10 hidden lg:block">
          <h2 className="max-w-md text-3xl font-bold leading-snug">
            Sua mensagem no bolso de cada cliente.
          </h2>
          <p className="mt-3 max-w-md text-white/80">
            Plataforma de SMS marketing para equipes que precisam falar com muita
            gente sem perder o controle do que foi enviado.
          </p>

          <ul className="mt-8 space-y-4">
            {DESTAQUES.map((item) => (
              <li key={item.title} className="flex gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <item.icon className="h-4.5 w-4.5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{item.title}</span>
                  <span className="block text-sm text-white/75">{item.hint}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/70">
          © {new Date().getFullYear()} {brand.brand_name}. Todos os direitos reservados.
        </p>
      </div>

      {/* ----------------------- Coluna do formulário ---------------------- */}
      <div className="flex items-center justify-center px-6 py-12 lg:px-16">
        <div className="w-full max-w-sm">
          {showForgotPassword ? (
            <>
              <h1 className="text-2xl font-bold text-gray-900">Recuperar senha</h1>
              <p className="mt-1.5 text-sm text-gray-600">
                Informe o e-mail da conta e enviamos o link de redefinição.
              </p>

              {resetEmailSent ? (
                <div className="mt-8 space-y-4">
                  <div className="flex gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                    <div className="text-sm">
                      <p className="font-medium text-green-800">E-mail enviado</p>
                      <p className="mt-1 text-green-700">
                        Verifique sua caixa de entrada e siga as instruções para
                        definir uma nova senha.
                      </p>
                    </div>
                  </div>
                  <Button onClick={resetForm} variant="outline" className="w-full">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Voltar ao login
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword} className="mt-8 space-y-4">
                  <div>
                    <Label htmlFor="reset-email">E-mail</Label>
                    <div className="relative mt-1">
                      <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                      <Input
                        id="reset-email"
                        type="email"
                        placeholder="seu@email.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        className="pl-10"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    style={{ backgroundColor: primaria }}
                    disabled={isLoading}
                  >
                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {isLoading ? "Enviando..." : "Enviar link de recuperação"}
                  </Button>
                  <Button type="button" onClick={resetForm} variant="ghost" className="w-full">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Voltar ao login
                  </Button>
                </form>
              )}
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-gray-900">Entrar na conta</h1>
              <p className="mt-1.5 text-sm text-gray-600">
                Use o e-mail e a senha que o administrador cadastrou para você.
              </p>

              <form onSubmit={handleSignIn} className="mt-8 space-y-4">
                <div>
                  <Label htmlFor="signin-email">E-mail</Label>
                  <div className="relative mt-1">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="signin-email"
                      type="email"
                      placeholder="seu@email.com"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="pl-10"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="signin-password">Senha</Label>
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-xs font-medium text-gray-500 hover:text-gray-900"
                    >
                      Esqueceu a senha?
                    </button>
                  </div>
                  <div className="relative mt-1">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="signin-password"
                      type="password"
                      placeholder="Sua senha"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="pl-10"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  style={{ backgroundColor: primaria }}
                  disabled={isLoading}
                >
                  {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isLoading ? "Entrando..." : "Entrar"}
                </Button>
              </form>

              <p className="mt-8 rounded-lg bg-gray-50 p-4 text-xs leading-relaxed text-gray-600">
                <strong className="text-gray-800">Acesso restrito.</strong>{' '}
                As contas são criadas pela administração.
                {brand.support_email
                  ? <> Precisa de acesso? Escreva para <strong>{brand.support_email}</strong>.</>
                  : ' Fale com o administrador do sistema para obter acesso.'}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
