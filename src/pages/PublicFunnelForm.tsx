// Formulário público de um funil: /f/:slug
//
// Página aberta, sem login, com a identidade da loja. Não é um cartão
// flutuante: o banner, o logo e o nome da marca ocupam o topo, e o conteúdo
// respira a largura inteira nos layouts dividido e capa.

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Loader2, CheckCircle2, CalendarX, SearchX, AlertCircle, Clock,
  Construction, ArrowRight, ArrowLeft, ShieldCheck, Check, Info,
} from "lucide-react";
import {
  getPublicFunnel, submitFunnelForm, checkFunnelContact,
  type FormField, type FormStep, type PublicFunnel,
} from "@/services/funnelApi";
import { useTrackingPixels } from "@/hooks/useTrackingPixels";

/** Id de sessão por navegador, usado no limite anti-abuso. */
function getSessionId(): string {
  const KEY = 'notify-funnel-session';
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}

const RADIUS: Record<string, string> = { sharp: '4px', soft: '10px', round: '999px' };

export default function PublicFunnelForm() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [values, setValues] = useState<Record<string, string>>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  // Pausa curta ao trocar de etapa: da a sensacao de navegacao em vez de o
  // conteudo simplesmente piscar no lugar.
  const [navigating, setNavigating] = useState(false);
  const openedAt = useRef(Date.now());
  const navTimer = useRef<number>();

  // Aviso de já inscrito, calculado enquanto a pessoa digita o telefone
  const [jaInscrito, setJaInscrito] = useState<null | 'verificando' | 'novo' | 'inscrito'>(null);
  const checagemTimer = useRef<number>();

  // Nao deixa o timer da transicao rodar depois de a pagina sair
  useEffect(() => () => {
    window.clearTimeout(navTimer.current);
    window.clearTimeout(checagemTimer.current);
  }, []);

  const { data: funnel, isLoading, isError } = useQuery({
    queryKey: ['public-funnel', slug],
    queryFn: () => getPublicFunnel(slug),
    enabled: Boolean(slug),
    retry: 1,
  });

  const theme = funnel?.form_theme ?? {};
  const accent = theme.primary || funnel?.form_primary_color || '#2563eb';
  const pageBg = theme.background || '#f1f5f9';
  const surface = theme.surface || '#ffffff';
  const textColor = theme.text || '#0f172a';
  const mutedColor = theme.muted || '#64748b';
  const buttonText = theme.buttonText || '#ffffff';
  const radius = RADIUS[theme.radius ?? 'soft'];

  const { trackView, trackConversion } = useTrackingPixels(funnel?.tracking);

  // Dispara a visualização assim que o formulário aberto é confirmado
  useEffect(() => {
    if (funnel && !funnel.closed) trackView();
  }, [funnel, trackView]);

  // Memoizados para o useMemo de baixo não recalcular a cada render
  const steps = useMemo<FormStep[]>(
    () => (funnel?.form_steps?.length ? funnel.form_steps : []),
    [funnel?.form_steps],
  );
  const allFields = useMemo<FormField[]>(
    () => funnel?.form_fields ?? [],
    [funnel?.form_fields],
  );
  const multiStep = steps.length > 0;

  const currentFields = useMemo(() => {
    if (!multiStep) return allFields;
    const keys = steps[stepIndex]?.fields ?? [];
    return allFields.filter((f) => keys.includes(f.key));
  }, [multiStep, steps, stepIndex, allFields]);

  const isLastStep = !multiStep || stepIndex === steps.length - 1;

  // Conta etapas concluídas, não a atual: em 4 etapas, a primeira mostra 0%
  // e só o envio fecha em 100%. Prometer 25% antes de preencher é mentir.
  const progresso = multiStep
    ? Math.round((stepIndex / steps.length) * 100)
    : 0;

  /** Campos obrigatórios da etapa atual que ainda estão vazios. */
  const missingHere = currentFields.filter(
    (f) => f.required && !(values[f.key] ?? '').trim(),
  );

  /** Troca de etapa com a transicao curta. */
  const goToStep = (target: number) => {
    setError(null);
    setNavigating(true);
    navTimer.current = window.setTimeout(() => {
      setStepIndex(Math.max(0, Math.min(target, steps.length - 1)));
      setNavigating(false);
      // Volta ao topo do cartao, como num assistente de verdade
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 320);
  };

  /** O telemóvel está nesta etapa, e já pertence a alguém inscrito? */
  const travadoPorDuplicado =
    jaInscrito === 'inscrito'
    && currentFields.some((f) => f.type === 'tel');

  const goNext = () => {
    if (missingHere.length > 0) {
      setError(`Preencha: ${missingHere.map((f) => f.label).join(', ')}`);
      return;
    }
    // Deixar passar daqui seria levar a pessoa a preencher o resto para
    // descobrir no fim que já estava inscrita.
    if (travadoPorDuplicado) {
      setError('Este número já está inscrito. Use outro número ou feche a página.');
      return;
    }
    goToStep(stepIndex + 1);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!funnel) return;

    if (!isLastStep) { goNext(); return; }
    if (missingHere.length > 0) {
      setError(`Preencha: ${missingHere.map((f) => f.label).join(', ')}`);
      return;
    }
    if (travadoPorDuplicado) {
      setError('Este número já está inscrito. Use outro número ou feche a página.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await submitFunnelForm(slug, values, {
        sessionId: getSessionId(),
        website: honeypot,
        elapsedMs: Date.now() - openedAt.current,
      });
      trackConversion();
      setDone(true);
      setValues({});
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  /** Chave do campo de telefone deste formulário, se houver. */
  const chaveTelefone = allFields.find((f) => f.type === 'tel')?.key;
  const telefoneDigitado = chaveTelefone ? (values[chaveTelefone] ?? '') : '';

  // Pergunta ao servidor meio segundo depois da última tecla. Sem o atraso
  // seria um pedido por caractere, o que é desperdício e convida a abuso.
  useEffect(() => {
    window.clearTimeout(checagemTimer.current);

    const digitos = telefoneDigitado.replace(/\D/g, '');
    if (!slug || digitos.length < 8) {
      setJaInscrito(null);
      return;
    }

    setJaInscrito('verificando');
    checagemTimer.current = window.setTimeout(async () => {
      const r = await checkFunnelContact(slug, telefoneDigitado);
      if (!r.checked) return setJaInscrito(null);
      setJaInscrito(r.registered ? 'inscrito' : 'novo');
    }, 500);
  }, [telefoneDigitado, slug]);

  const renderField = (field: FormField) => {
    const id = `field-${field.key}`;
    const common = {
      id,
      value: values[field.key] ?? '',
      placeholder: field.placeholder,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setValues((prev) => ({ ...prev, [field.key]: e.target.value })),
      style: {
        borderRadius: radius,
        borderColor: '#e2e8f0',
        color: textColor,
        backgroundColor: '#fff',
      },
      className:
        'w-full px-3.5 py-2.5 border text-[15px] outline-none transition-shadow focus:ring-2',
    };

    return (
      <div key={field.key} className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium" style={{ color: textColor }}>
          {field.label}
          {field.required && <span style={{ color: accent }}> *</span>}
        </label>
        {field.type === 'textarea' ? (
          <textarea {...common} rows={3} />
        ) : (
          <input
            {...common}
            type={field.type === 'tel' ? 'tel' : field.type === 'email' ? 'email'
              : field.type === 'number' ? 'number' : 'text'}
            inputMode={field.type === 'tel' ? 'tel' : undefined}
            autoComplete={field.type === 'tel' ? 'tel' : field.type === 'email' ? 'email' : 'on'}
          />
        )}

        {/* Resposta em tempo real, debaixo do próprio campo */}
        {field.type === 'tel' && jaInscrito === 'inscrito' && (
          <div
            className="funnel-step flex items-start gap-2 border p-2.5"
            style={{ borderRadius: radius, backgroundColor: '#fffbeb', borderColor: '#fcd34d' }}
            role="alert"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#b45309' }} />
            <div className="text-[13px] leading-snug" style={{ color: '#78350f' }}>
              <strong className="block">Este número já está inscrito.</strong>
              Não precisa preencher de novo — já vamos falar consigo por aqui.
              Se não é o seu número, corrija acima.
            </div>
          </div>
        )}
        {field.type === 'tel' && jaInscrito === 'novo' && (
          <p
            className="funnel-step flex items-center gap-1.5 text-[13px]"
            style={{ color: '#15803d' }}
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            Número livre para inscrição.
          </p>
        )}
        {field.type === 'tel' && jaInscrito === 'verificando' && (
          <p className="flex items-center gap-1.5 text-[13px]" style={{ color: mutedColor }}>
            <Loader2 className="h-3 w-3 animate-spin" />
            A verificar…
          </p>
        )}
      </div>
    );
  };

  // ---- Estados de carregamento e erro -----------------------------------

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (isError || !funnel) {
    return (
      <StatusPage
        icon={SearchX}
        accent="#64748b"
        background="#f1f5f9"
        surface="#ffffff"
        title="Formulário não encontrado"
        text="Este link não existe ou foi desativado. Confirme o endereço com quem o enviou."
      />
    );
  }

  if (funnel.closed) {
    const states: Record<string, { icon: typeof CalendarX; title: string; text: string }> = {
      draft: {
        icon: Construction,
        title: 'Formulário ainda não publicado',
        text: 'Este funil está em rascunho. Quem o criou precisa abrir Automações e clicar em "Ativar".',
      },
      paused: {
        icon: Clock,
        title: 'Inscrições pausadas',
        text: 'Este formulário está temporariamente pausado. Tente novamente mais tarde.',
      },
      archived: {
        icon: CalendarX,
        title: 'Formulário arquivado',
        text: 'Está campanha foi encerrada e não aceita mais inscrições.',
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
    const info = states[funnel.state] ?? states.ended;
    return (
      <StatusPage
        icon={info.icon}
        accent={accent}
        background={pageBg}
        surface={surface}
        brand={funnel.form_brand}
        logoUrl={funnel.form_logo_url}
        title={info.title}
        text={info.text}
      />
    );
  }

  if (done) {
    return (
      <StatusPage
        icon={CheckCircle2}
        accent={accent}
        background={pageBg}
        surface={surface}
        brand={funnel.form_brand}
        logoUrl={funnel.form_logo_url}
        title={funnel.form_success_message || 'Inscrição recebida!'}
        text="Você pode fechar está página."
      />
    );
  }

  // ---- Cabeçalho da marca ------------------------------------------------

  const brandHeader = (
    <div className="space-y-3">
      {funnel.form_logo_url ? (
        <img
          src={funnel.form_logo_url}
          alt={funnel.form_brand ?? 'Logotipo'}
          className="h-14 object-contain"
        />
      ) : funnel.form_brand ? (
        // Sem logo, o nome da loja vira o elemento mais forte da página
        <h2
          className="text-3xl font-extrabold tracking-tight"
          style={{ color: accent }}
        >
          {funnel.form_brand}
        </h2>
      ) : null}

      <div className="space-y-2">
        <h1
          className="text-2xl sm:text-3xl font-bold leading-tight"
          style={{ color: textColor }}
        >
          {funnel.form_title}
        </h1>
        {funnel.form_description && (
          <p className="text-[15px] leading-relaxed" style={{ color: mutedColor }}>
            {funnel.form_description}
          </p>
        )}
      </div>
    </div>
  );

  const formBody = (
    <form onSubmit={handleSubmit} className="space-y-5">
      {multiStep && (
        <div className="space-y-4">
          {/* Quanto falta, em número: a trilha mostra a forma, a percentagem
              mostra o esforço. Junto, tira a ansiedade do formulário longo. */}
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: mutedColor }}>
                Etapa {stepIndex + 1} de {steps.length}
              </p>
              <p className="text-2xl font-bold leading-none" style={{ color: accent }}>
                {progresso}%
              </p>
            </div>
            <p className="text-[11px]" style={{ color: mutedColor }}>
              {steps.length - stepIndex - 1 === 0
                ? 'última etapa'
                : `faltam ${steps.length - stepIndex - 1}`}
            </p>
          </div>

          <div
            className="h-1.5 overflow-hidden rounded-full"
            style={{ backgroundColor: '#e2e8f0' }}
            role="progressbar"
            aria-valuenow={progresso}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{ width: `${progresso}%`, backgroundColor: accent }}
            />
          </div>

          {/* Trilha numerada: mostra onde esta, o que ja passou e o que falta */}
          <div className="flex items-center">
            {steps.map((step, i) => {
              const concluida = i < stepIndex;
              const atual = i === stepIndex;
              return (
                <div key={step.title ?? i} className="flex flex-1 items-center last:flex-none">
                  <button
                    type="button"
                    // Voltar e livre; avancar continua passando pela validacao
                    disabled={i > stepIndex || navigating}
                    onClick={() => i < stepIndex && goToStep(i)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold transition-all disabled:cursor-default"
                    style={{
                      borderColor: concluida || atual ? accent : '#e2e8f0',
                      backgroundColor: concluida ? accent : 'transparent',
                      color: concluida ? buttonText : atual ? accent : mutedColor,
                      transform: atual ? 'scale(1.1)' : 'none',
                    }}
                    aria-current={atual ? 'step' : undefined}
                    aria-label={step.title ?? `Etapa ${i + 1}`}
                  >
                    {concluida ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </button>
                  {i < steps.length - 1 && (
                    <span
                      className="mx-1.5 h-0.5 flex-1 rounded-full transition-all duration-300"
                      style={{ backgroundColor: concluida ? accent : '#e2e8f0' }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div>
            <h2 className="text-lg font-semibold leading-snug" style={{ color: textColor }}>
              {steps[stepIndex]?.title}
            </h2>
            {steps[stepIndex]?.description && (
              <p className="mt-0.5 text-sm" style={{ color: mutedColor }}>
                {steps[stepIndex].description}
              </p>
            )}
          </div>
        </div>
      )}

      {navigating ? (
        <div className="flex flex-col items-center justify-center gap-2 py-12">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: accent }} />
          <p className="text-xs" style={{ color: mutedColor }}>Um instante...</p>
        </div>
      ) : (
        // A key reinicia a animacao a cada etapa
        <div key={stepIndex} className="funnel-step space-y-4">
          {currentFields.map(renderField)}
        </div>
      )}

      {/* Campo isca: invisível para pessoas, preenchido por robôs */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        style={{ position: 'absolute', left: '-9999px', opacity: 0, height: 0 }}
      />

      {error && (
        <div
          className="flex items-start gap-2 p-3 border"
          style={{ borderRadius: radius, backgroundColor: '#fef2f2', borderColor: '#fecaca' }}
        >
          <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      <div className="flex gap-2">
        {multiStep && stepIndex > 0 && (
          <button
            type="button"
            disabled={navigating}
            onClick={() => goToStep(stepIndex - 1)}
            className="px-4 py-3 border font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
            style={{ borderRadius: radius, color: mutedColor, borderColor: '#e2e8f0' }}
            aria-label="Voltar"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || navigating || travadoPorDuplicado}
          className="flex-1 px-4 py-3 font-semibold text-[15px] flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: accent, color: buttonText, borderRadius: radius }}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {travadoPorDuplicado
            ? 'Número já inscrito'
            : isLastStep ? 'Enviar' : 'Continuar'}
          {!submitting && !isLastStep && <ArrowRight className="h-4 w-4" />}
        </button>
      </div>

      <p className="text-[11px] text-center leading-relaxed" style={{ color: mutedColor }}>
        Ao enviar, você concorda em receber mensagens SMS sobre está campanha.
        Seus dados são usados apenas para esse contato.
      </p>
    </form>
  );

  const footer = (
    <p
      className="text-center text-xs flex items-center justify-center gap-1.5"
      style={{ color: mutedColor }}
    >
      <ShieldCheck className="h-3.5 w-3.5" />
      Formulário seguro
    </p>
  );

  // ---- Layouts -----------------------------------------------------------

  if (funnel.form_layout === 'split') {
    return (
      <div className="min-h-screen lg:grid lg:grid-cols-2" style={{ backgroundColor: pageBg }}>
        <div
          className="relative hidden lg:flex flex-col justify-center p-12 overflow-hidden"
          style={{ backgroundColor: accent }}
        >
          {funnel.form_banner_url && (
            <img
              src={funnel.form_banner_url}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-25"
            />
          )}
          <div className="relative space-y-4 text-white max-w-md">
            {funnel.form_logo_url ? (
              <img src={funnel.form_logo_url} alt="" className="h-16 object-contain" />
            ) : funnel.form_brand ? (
              <h2 className="text-4xl font-extrabold">{funnel.form_brand}</h2>
            ) : null}
            <h1 className="text-3xl font-bold leading-tight">{funnel.form_title}</h1>
            {funnel.form_description && (
              <p className="text-lg opacity-90">{funnel.form_description}</p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center p-5 sm:p-10">
          <div className="w-full max-w-md space-y-5">
            <div className="lg:hidden">{brandHeader}</div>
            <div
              className="p-6 sm:p-8 shadow-sm"
              style={{ backgroundColor: surface, borderRadius: theme.radius === 'sharp' ? 4 : 16 }}
            >
              {formBody}
            </div>
            {footer}
          </div>
        </div>
      </div>
    );
  }

  if (funnel.form_layout === 'cover') {
    return (
      <div className="min-h-screen" style={{ backgroundColor: pageBg }}>
        <div className="relative h-56 sm:h-72 overflow-hidden" style={{ backgroundColor: accent }}>
          {funnel.form_banner_url && (
            <img
              src={funnel.form_banner_url}
              alt=""
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to bottom, rgba(0,0,0,0.15), rgba(0,0,0,0.5))' }}
          />
          <div className="relative h-full flex items-end p-6 sm:p-10">
            <div className="text-white space-y-2 max-w-3xl mx-auto w-full">
              {funnel.form_logo_url ? (
                <img src={funnel.form_logo_url} alt="" className="h-14 object-contain" />
              ) : funnel.form_brand ? (
                <h2 className="text-3xl font-extrabold drop-shadow">{funnel.form_brand}</h2>
              ) : null}
              <h1 className="text-2xl sm:text-4xl font-bold drop-shadow">{funnel.form_title}</h1>
            </div>
          </div>
        </div>

        <div className="max-w-2xl mx-auto px-5 -mt-10 pb-12 space-y-5">
          <div
            className="p-6 sm:p-8 shadow-lg"
            style={{ backgroundColor: surface, borderRadius: theme.radius === 'sharp' ? 4 : 16 }}
          >
            {funnel.form_description && (
              <p className="text-[15px] mb-5 leading-relaxed" style={{ color: mutedColor }}>
                {funnel.form_description}
              </p>
            )}
            {formBody}
          </div>
          {footer}
        </div>
      </div>
    );
  }

  // Clássico
  return (
    <div className="min-h-screen" style={{ backgroundColor: pageBg }}>
      {funnel.form_banner_url && (
        <div className="w-full h-40 sm:h-56 overflow-hidden">
          <img src={funnel.form_banner_url} alt="" className="w-full h-full object-cover" />
        </div>
      )}

      <div className="max-w-xl mx-auto px-5 py-8 sm:py-12 space-y-6">
        {brandHeader}
        <div
          className="p-6 sm:p-8 shadow-sm"
          style={{ backgroundColor: surface, borderRadius: theme.radius === 'sharp' ? 4 : 16 }}
        >
          {formBody}
        </div>
        {footer}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatusPage({
  icon: Icon, accent, background, surface, title, text, brand, logoUrl,
}: {
  icon: typeof CheckCircle2;
  accent: string;
  background: string;
  surface: string;
  title: string;
  text: string;
  brand?: string | null;
  logoUrl?: string | null;
}) {
  return (
    <div
      className="min-h-screen flex items-center justify-center p-5"
      style={{ backgroundColor: background }}
    >
      <div
        className="w-full max-w-md p-8 text-center space-y-4 shadow-sm"
        style={{ backgroundColor: surface, borderRadius: 16 }}
      >
        {logoUrl ? (
          <img src={logoUrl} alt="" className="h-12 mx-auto object-contain" />
        ) : brand ? (
          <p className="text-xl font-extrabold" style={{ color: accent }}>{brand}</p>
        ) : null}
        <Icon className="h-14 w-14 mx-auto" style={{ color: accent }} />
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600 leading-relaxed">{text}</p>
      </div>
    </div>
  );
}
