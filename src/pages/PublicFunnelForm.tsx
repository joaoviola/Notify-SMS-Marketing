// Formulário público de um funil: /f/:slug
//
// Página aberta, sem login. Quem preenche vira contato no grupo do funil
// e entra na automação.

import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import {
  Loader2, CheckCircle2, CalendarX, SearchX, AlertCircle, Clock, Construction,
} from "lucide-react";
import { getPublicFunnel, submitFunnelForm, type FormField } from "@/services/funnelApi";

export default function PublicFunnelForm() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: funnel, isLoading, isError } = useQuery({
    queryKey: ['public-funnel', slug],
    queryFn: () => getPublicFunnel(slug),
    enabled: Boolean(slug),
    retry: 1,
  });

  const accent = funnel?.form_primary_color || '#2563eb';

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!funnel) return;

    setError(null);
    setSubmitting(true);
    try {
      const result = await submitFunnelForm(slug, values);
      setDone(true);
      if (result.message) {
        // guarda a mensagem personalizada do dono do funil
        setValues({});
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderField = (field: FormField) => {
    const common = {
      id: `field-${field.key}`,
      value: values[field.key] ?? '',
      required: field.required,
      placeholder: field.placeholder,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setValues((prev) => ({ ...prev, [field.key]: e.target.value })),
    };

    return (
      <div key={field.key}>
        <Label htmlFor={common.id}>
          {field.label}
          {field.required && <span style={{ color: accent }}> *</span>}
        </Label>
        {field.type === 'textarea' ? (
          <Textarea {...common} rows={3} />
        ) : (
          <Input
            {...common}
            type={field.type === 'tel' ? 'tel' : field.type === 'email' ? 'email'
              : field.type === 'number' ? 'number' : 'text'}
            inputMode={field.type === 'tel' ? 'tel' : undefined}
          />
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (isError || !funnel) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <SearchX className="h-12 w-12 mx-auto text-slate-400" />
            <h1 className="text-xl font-bold text-slate-900">Formulário não encontrado</h1>
            <p className="text-sm text-slate-600">
              Este link não existe ou foi desativado. Confirme o endereço com quem o enviou.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (funnel.closed) {
    // Cada motivo tem a sua mensagem: "não publicado" é bem diferente de
    // "encerrado", e o dono precisa saber qual é o caso ao testar o link.
    const closedStates: Record<string, { icon: typeof CalendarX; title: string; text: string }> = {
      draft: {
        icon: Construction,
        title: 'Formulário ainda não publicado',
        text: 'Este funil está em rascunho. Quem o criou precisa abrir Automações e clicar em "Ativar" para começar a receber inscrições.',
      },
      paused: {
        icon: Clock,
        title: 'Inscrições pausadas',
        text: 'Este formulário está temporariamente pausado. Tente novamente mais tarde.',
      },
      archived: {
        icon: CalendarX,
        title: 'Formulário arquivado',
        text: 'Esta campanha foi encerrada e não aceita mais inscrições.',
      },
      not_started: {
        icon: Clock,
        title: 'As inscrições ainda não começaram',
        text: funnel.starts_at
          ? `Abrem em ${new Date(funnel.starts_at).toLocaleString('pt-BR')}.`
          : 'Volte em breve.',
      },
      ended: {
        icon: CalendarX,
        title: 'Inscrições encerradas',
        text: 'O prazo desta campanha terminou.',
      },
    };

    const info = closedStates[funnel.state] ?? closedStates.ended;
    const Icon = info.icon;

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <Icon className="h-12 w-12 mx-auto" style={{ color: accent }} />
            {funnel.form_brand && (
              <p className="text-sm font-medium" style={{ color: accent }}>
                {funnel.form_brand}
              </p>
            )}
            <h1 className="text-xl font-bold text-slate-900">{info.title}</h1>
            <p className="text-sm text-slate-600">{info.text}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md border-0 shadow-lg">
          <CardContent className="pt-10 pb-10 text-center space-y-3">
            <CheckCircle2 className="h-14 w-14 mx-auto" style={{ color: accent }} />
            <h1 className="text-xl font-bold text-slate-900">
              {funnel.form_success_message || 'Inscrição recebida!'}
            </h1>
            <p className="text-sm text-slate-600">
              Você pode fechar esta página.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md space-y-4">
        <Card className="border-0 shadow-xl overflow-hidden">
          <div className="h-2" style={{ backgroundColor: accent }} />
          <CardContent className="pt-6 space-y-5">
            <div className="space-y-2">
              {funnel.form_brand && (
                <span
                  className="inline-block px-2.5 py-1 rounded-full text-xs font-semibold text-white"
                  style={{ backgroundColor: accent }}
                >
                  {funnel.form_brand}
                </span>
              )}
              <h1 className="text-2xl font-bold text-slate-900">{funnel.form_title}</h1>
              {funnel.form_description && (
                <p className="text-sm text-slate-600">{funnel.form_description}</p>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {(funnel.form_fields ?? []).map(renderField)}

              {error && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200">
                  <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}

              <Button
                type="submit"
                className="w-full text-white hover:opacity-90"
                style={{ backgroundColor: accent }}
                disabled={submitting}
              >
                {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Enviar
              </Button>

              <p className="text-[11px] text-slate-500 text-center">
                Ao enviar, você concorda em receber mensagens SMS sobre esta campanha.
                Seus dados são usados apenas para esse contato.
              </p>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-slate-400">
          Formulário seguro · Notify
        </p>
      </div>
    </div>
  );
}
