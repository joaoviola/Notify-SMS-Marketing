// Construtor do formulário público: identidade da marca, campos, etapas,
// rastreamento, proteção anti-abuso e o link com QR code.

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Copy, Download, Plus, Trash2, QrCode, ExternalLink, Loader2, Save, Info,
  Upload, Image as ImageIcon, Palette, LayoutTemplate, Layers, ShieldCheck,
  BarChart3, GripVertical, ChevronUp, ChevronDown, X,
} from "lucide-react";
import { toast } from "sonner";
import {
  getFunnelFormUrl, uploadFunnelAsset, deleteFunnelAsset,
  type FormField, type FormStep, type FormTheme, type Funnel, type FormLayout,
} from "@/services/funnelApi";
import { generateBrandedQr } from "@/lib/brandedQr";
import { FunnelWebhookTester } from "@/components/funnel/FunnelWebhookTester";

const FIELD_TYPES: Array<{ value: FormField['type']; label: string }> = [
  { value: 'text', label: 'Texto' },
  { value: 'tel', label: 'Telefone' },
  { value: 'email', label: 'E-mail' },
  { value: 'number', label: 'Número' },
  { value: 'textarea', label: 'Texto longo' },
];

const LAYOUTS: Array<{ value: FormLayout; label: string; hint: string }> = [
  { value: 'classic', label: 'Clássico', hint: 'Cartão centrado, com banner no topo' },
  { value: 'split', label: 'Dividido', hint: 'Marca de um lado, formulário do outro' },
  { value: 'cover', label: 'Capa', hint: 'Banner ocupando a tela, formulário sobreposto' },
];

const PALETTES: Array<{ name: string; theme: FormTheme }> = [
  { name: 'Azul', theme: { primary: '#2563eb', background: '#eff6ff', surface: '#ffffff', text: '#0f172a', muted: '#64748b', buttonText: '#ffffff', radius: 'soft' } },
  { name: 'Verde', theme: { primary: '#16a34a', background: '#f0fdf4', surface: '#ffffff', text: '#14532d', muted: '#4b7a5c', buttonText: '#ffffff', radius: 'soft' } },
  { name: 'Roxo', theme: { primary: '#7c3aed', background: '#faf5ff', surface: '#ffffff', text: '#2e1065', muted: '#6b5b8a', buttonText: '#ffffff', radius: 'round' } },
  { name: 'Laranja', theme: { primary: '#ea580c', background: '#fff7ed', surface: '#ffffff', text: '#431407', muted: '#8a6552', buttonText: '#ffffff', radius: 'soft' } },
  { name: 'Rosa', theme: { primary: '#db2777', background: '#fdf2f8', surface: '#ffffff', text: '#500724', muted: '#8a5a72', buttonText: '#ffffff', radius: 'round' } },
  { name: 'Turquesa', theme: { primary: '#0d9488', background: '#f0fdfa', surface: '#ffffff', text: '#134e4a', muted: '#5b8a86', buttonText: '#ffffff', radius: 'soft' } },
  { name: 'Vinho', theme: { primary: '#be123c', background: '#fff1f2', surface: '#ffffff', text: '#4c0519', muted: '#8a5a63', buttonText: '#ffffff', radius: 'sharp' } },
  { name: 'Dourado', theme: { primary: '#ca8a04', background: '#fefce8', surface: '#ffffff', text: '#422006', muted: '#857449', buttonText: '#ffffff', radius: 'soft' } },
  { name: 'Grafite', theme: { primary: '#111827', background: '#f8fafc', surface: '#ffffff', text: '#111827', muted: '#6b7280', buttonText: '#ffffff', radius: 'sharp' } },
  { name: 'Noite', theme: { primary: '#60a5fa', background: '#0b1120', surface: '#172033', text: '#e2e8f0', muted: '#94a3b8', buttonText: '#0b1120', radius: 'soft' } },
  { name: 'Carvão', theme: { primary: '#f59e0b', background: '#18181b', surface: '#27272a', text: '#fafafa', muted: '#a1a1aa', buttonText: '#18181b', radius: 'round' } },
  { name: 'Esmeralda escura', theme: { primary: '#34d399', background: '#052e2b', surface: '#0b3b37', text: '#ecfdf5', muted: '#86d9c4', buttonText: '#052e2b', radius: 'soft' } },
];

/** Compara o tema atual com uma paleta, para destacar a que está em uso. */
const mesmaPaleta = (theme: FormTheme, palette: FormTheme) =>
  (['primary', 'background', 'surface', 'text', 'muted', 'buttonText'] as const)
    .every((key) => (theme[key] ?? '').toLowerCase() === (palette[key] ?? '').toLowerCase());

const PHONE_KEYS = ['telefone', 'phone', 'celular', 'whatsapp'];

interface FunnelFormBuilderProps {
  funnel: Funnel;
  onSave: (updates: Partial<Funnel>) => void;
  saving?: boolean;
}

export function FunnelFormBuilder({ funnel, onSave, saving }: FunnelFormBuilderProps) {
  const [form, setForm] = useState({
    form_title: funnel.form_title ?? funnel.name,
    form_brand: funnel.form_brand ?? '',
    form_description: funnel.form_description ?? '',
    form_success_message: funnel.form_success_message ?? '',
    form_layout: funnel.form_layout ?? 'classic',
  });
  const [theme, setTheme] = useState<FormTheme>({
    primary: funnel.form_primary_color ?? '#2563eb',
    background: '#f1f5f9',
    surface: '#ffffff',
    text: '#0f172a',
    muted: '#64748b',
    buttonText: '#ffffff',
    radius: 'soft',
    ...(funnel.form_theme ?? {}),
  });
  const [fields, setFields] = useState<FormField[]>(funnel.form_fields ?? []);
  const [steps, setSteps] = useState<FormStep[]>(funnel.form_steps ?? []);
  const [logoUrl, setLogoUrl] = useState(funnel.form_logo_url ?? '');
  const [bannerUrl, setBannerUrl] = useState(funnel.form_banner_url ?? '');
  const [tracking, setTracking] = useState(funnel.tracking ?? {});
  const [limits, setLimits] = useState({
    max: funnel.max_submissions_per_session ?? 3,
    window: funnel.submission_window_minutes ?? 60,
  });
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [uploading, setUploading] = useState<'logo' | 'banner' | null>(null);

  const logoInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);

  const formUrl = getFunnelFormUrl(funnel.slug);

  // Regenera o QR quando o link, a cor ou o logo mudam
  useEffect(() => {
    let cancelled = false;
    generateBrandedQr(formUrl, {
      size: 512,
      foreground: theme.text ?? '#0f172a',
      logoUrl: logoUrl || null,
    })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [formUrl, theme.text, logoUrl]);

  const handleUpload = async (kind: 'logo' | 'banner', file: File) => {
    setUploading(kind);
    try {
      const url = await uploadFunnelAsset(funnel.id, kind, file);
      if (kind === 'logo') setLogoUrl(url); else setBannerUrl(url);
      toast.success(`${kind === 'logo' ? 'Logo' : 'Banner'} enviado.`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setUploading(null);
    }
  };

  /** Tira a imagem do formulário e apaga o ficheiro, para não deixar lixo. */
  const removerAsset = async (kind: 'logo' | 'banner') => {
    const url = kind === 'logo' ? logoUrl : bannerUrl;
    if (kind === 'logo') setLogoUrl(''); else setBannerUrl('');
    if (url) {
      try {
        await deleteFunnelAsset(url);
      } catch {
        // O ficheiro órfão não impede nada; segue sem avisar.
      }
    }
  };

  const updateField = (index: number, patch: Partial<FormField>) =>
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));

  const addField = () =>
    setFields((prev) => [...prev, {
      key: `campo_${prev.length + 1}`, label: 'Novo campo', type: 'text', required: false,
    }]);

  const removeField = (index: number) => {
    const field = fields[index];
    if (PHONE_KEYS.includes(field.key)) {
      toast.error("O campo de telefone é obrigatório para a automação funcionar.");
      return;
    }
    setFields((prev) => prev.filter((_, i) => i !== index));
    // Tira o campo das etapas também, senão ficaria órfão
    setSteps((prev) => prev.map((s) => ({
      ...s, fields: s.fields.filter((k) => k !== field.key),
    })));
  };

  const moveField = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  // ---- Etapas ------------------------------------------------------------

  const unassigned = useMemo(() => {
    const assigned = new Set(steps.flatMap((s) => s.fields));
    return fields.filter((f) => !assigned.has(f.key));
  }, [fields, steps]);

  const addStep = () => setSteps((prev) => [...prev, {
    id: `step-${Date.now()}`,
    title: `Etapa ${prev.length + 1}`,
    description: '',
    fields: [],
  }]);

  const updateStep = (index: number, patch: Partial<FormStep>) =>
    setSteps((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  const removeStep = (index: number) =>
    setSteps((prev) => prev.filter((_, i) => i !== index));

  const toggleFieldInStep = (stepIndex: number, key: string) => {
    setSteps((prev) => prev.map((s, i) => {
      if (i !== stepIndex) {
        // Um campo só pode viver numa etapa
        return { ...s, fields: s.fields.filter((k) => k !== key) };
      }
      return s.fields.includes(key)
        ? { ...s, fields: s.fields.filter((k) => k !== key) }
        : { ...s, fields: [...s.fields, key] };
    }));
  };

  /** Divide os campos em duas etapas automaticamente. */
  const autoSplit = () => {
    if (fields.length < 2) {
      toast.error("Adicione pelo menos dois campos para dividir em etapas.");
      return;
    }
    const half = Math.ceil(fields.length / 2);
    setSteps([
      { id: 'step-1', title: 'Seus dados', description: 'Comece por aqui', fields: fields.slice(0, half).map((f) => f.key) },
      { id: 'step-2', title: 'Quase lá', description: 'Falta pouco', fields: fields.slice(half).map((f) => f.key) },
    ]);
    toast.success("Etapas criadas. Ajuste os títulos como quiser.");
  };

  const handleSave = () => {
    const keys = fields.map((f) => f.key.trim()).filter(Boolean);
    if (keys.length !== new Set(keys).size) {
      toast.error("Há campos com o mesmo identificador.");
      return;
    }
    if (!fields.some((f) => PHONE_KEYS.includes(f.key.trim().toLowerCase()))) {
      toast.error("Inclua um campo de telefone (chave: telefone).");
      return;
    }
    if (steps.length > 0 && unassigned.length > 0) {
      toast.error(
        `${unassigned.length} campo(s) fora de qualquer etapa: ${unassigned.map((f) => f.label).join(', ')}`,
      );
      return;
    }
    if (steps.some((s) => s.fields.length === 0)) {
      toast.error("Há uma etapa sem campos.");
      return;
    }

    onSave({
      ...form,
      form_layout: form.form_layout as FormLayout,
      form_primary_color: theme.primary ?? '#2563eb',
      form_theme: theme,
      form_fields: fields.map((f) => ({ ...f, key: f.key.trim() })),
      form_steps: steps,
      form_logo_url: logoUrl || null,
      form_banner_url: bannerUrl || null,
      tracking,
      max_submissions_per_session: Number(limits.max) || 0,
      submission_window_minutes: Number(limits.window) || 60,
    });
  };

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `qrcode-${funnel.slug}.png`;
    link.click();
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado`);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
          Salvar formulário
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Tabs defaultValue="brand">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="brand">Marca</TabsTrigger>
            <TabsTrigger value="fields">Campos</TabsTrigger>
            <TabsTrigger value="steps">Etapas</TabsTrigger>
            <TabsTrigger value="tracking">Rastreio</TabsTrigger>
            <TabsTrigger value="share">Partilhar</TabsTrigger>
          </TabsList>

          {/* ---------------- Marca ---------------- */}
          <TabsContent value="brand" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-blue-600" />
                  Logo e banner
                </CardTitle>
                <CardDescription>
                  É o que dá cara de loja ao formulário. PNG ou JPG, até 2 MB.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label className="text-sm">Logotipo</Label>
                  <div className="mt-1 border-2 border-dashed rounded-lg p-3 text-center bg-gray-50">
                    {logoUrl ? (
                      <div className="space-y-2">
                        <img src={logoUrl} alt="Logotipo" className="h-16 mx-auto object-contain" />
                        <div className="flex gap-1 justify-center">
                          <Button size="sm" variant="outline" onClick={() => logoInput.current?.click()}>
                            Trocar
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => removerAsset('logo')}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => logoInput.current?.click()}
                        disabled={uploading === 'logo'}
                      >
                        {uploading === 'logo'
                          ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          : <Upload className="h-4 w-4 mr-2" />}
                        Enviar logo
                      </Button>
                    )}
                  </div>
                  <input
                    ref={logoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUpload('logo', file);
                      e.target.value = '';
                    }}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Também aparece no centro do QR code.
                  </p>
                </div>

                <div>
                  <Label className="text-sm">Banner</Label>
                  <div className="mt-1 border-2 border-dashed rounded-lg p-3 text-center bg-gray-50">
                    {bannerUrl ? (
                      <div className="space-y-2">
                        <img src={bannerUrl} alt="Banner" className="h-16 w-full object-cover rounded" />
                        <div className="flex gap-1 justify-center">
                          <Button size="sm" variant="outline" onClick={() => bannerInput.current?.click()}>
                            Trocar
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => removerAsset('banner')}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => bannerInput.current?.click()}
                        disabled={uploading === 'banner'}
                      >
                        {uploading === 'banner'
                          ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          : <Upload className="h-4 w-4 mr-2" />}
                        Enviar banner
                      </Button>
                    )}
                  </div>
                  <input
                    ref={bannerInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUpload('banner', file);
                      // Zera para permitir reenviar o mesmo ficheiro
                      e.target.value = '';
                    }}
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Ideal 1200×400. Aparece no topo do formulário.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <LayoutTemplate className="h-4 w-4 text-purple-600" />
                  Layout e textos
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Layout</Label>
                  <div className="grid gap-2 sm:grid-cols-3 mt-1">
                    {LAYOUTS.map((layout) => (
                      <button
                        key={layout.value}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, form_layout: layout.value }))}
                        className={`text-left p-2.5 rounded-lg border-2 transition-all ${
                          form.form_layout === layout.value
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <p className="text-sm font-medium">{layout.label}</p>
                        <p className="text-[11px] text-gray-500">{layout.hint}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="form-brand">Nome da loja</Label>
                    <Input
                      id="form-brand"
                      value={form.form_brand}
                      onChange={(e) => setForm((p) => ({ ...p, form_brand: e.target.value }))}
                      placeholder="Minha Loja"
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Aparece em destaque no topo quando não há logo.
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="form-title">Título da campanha</Label>
                    <Input
                      id="form-title"
                      value={form.form_title}
                      onChange={(e) => setForm((p) => ({ ...p, form_title: e.target.value }))}
                      placeholder="Participe do sorteio"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="form-desc">Descrição</Label>
                  <Textarea
                    id="form-desc"
                    rows={2}
                    value={form.form_description}
                    onChange={(e) => setForm((p) => ({ ...p, form_description: e.target.value }))}
                    placeholder="Preencha os dados e concorra a um prêmio."
                  />
                </div>

                <div>
                  <Label htmlFor="form-success">Mensagem após o envio</Label>
                  <Input
                    id="form-success"
                    value={form.form_success_message}
                    onChange={(e) => setForm((p) => ({ ...p, form_success_message: e.target.value }))}
                    placeholder="Pronto! Em instantes você recebe uma mensagem."
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Palette className="h-4 w-4 text-pink-600" />
                  Cores
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="text-sm">Paletas prontas</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1.5">
                    {PALETTES.map((palette) => {
                      const ativa = mesmaPaleta(theme, palette.theme);
                      return (
                        <button
                          key={palette.name}
                          type="button"
                          onClick={() => setTheme(palette.theme)}
                          className={`rounded-lg border p-2 text-left transition-all ${
                            ativa
                              ? 'border-blue-600 ring-2 ring-blue-200'
                              : 'border-gray-200 hover:border-gray-400'
                          }`}
                        >
                          <span className="flex gap-1">
                            {([
                              palette.theme.primary,
                              palette.theme.background,
                              palette.theme.surface,
                              palette.theme.text,
                            ]).map((cor, i) => (
                              <span
                                key={i}
                                className="h-5 flex-1 rounded border border-black/10"
                                style={{ backgroundColor: cor }}
                              />
                            ))}
                          </span>
                          <span className="mt-1.5 block text-xs font-medium text-gray-700">
                            {palette.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {([
                    { key: 'primary', label: 'Cor principal' },
                    { key: 'background', label: 'Fundo da página' },
                    { key: 'surface', label: 'Fundo do cartão' },
                    { key: 'text', label: 'Texto' },
                    { key: 'muted', label: 'Texto secundário' },
                    { key: 'buttonText', label: 'Texto do botão' },
                  ] as const).map((item) => (
                    <div key={item.key}>
                      <Label className="text-xs">{item.label}</Label>
                      <div className="flex gap-1.5">
                        <Input
                          type="color"
                          value={theme[item.key] ?? '#ffffff'}
                          onChange={(e) => setTheme((p) => ({ ...p, [item.key]: e.target.value }))}
                          className="w-12 p-1 h-9"
                        />
                        <Input
                          value={theme[item.key] ?? ''}
                          onChange={(e) => setTheme((p) => ({ ...p, [item.key]: e.target.value }))}
                          className="font-mono text-xs h-9"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <Label className="text-xs">Cantos</Label>
                  <Select
                    value={theme.radius ?? 'soft'}
                    onValueChange={(v) => setTheme((p) => ({ ...p, radius: v as FormTheme['radius'] }))}
                  >
                    <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sharp">Retos</SelectItem>
                      <SelectItem value="soft">Suaves</SelectItem>
                      <SelectItem value="round">Arredondados</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------- Campos ---------------- */}
          <TabsContent value="fields" className="mt-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center justify-between">
                  <span>Campos do formulário</span>
                  <Button size="sm" variant="outline" onClick={addField}>
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    Campo
                  </Button>
                </CardTitle>
                <CardDescription>
                  A chave é a variável usada nas mensagens: {"{nome}"}, {"{telefone}"}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {fields.map((field, index) => (
                  <div key={index} className="flex items-end gap-2 p-2.5 rounded-lg border bg-white">
                    <div className="flex flex-col gap-0.5 pb-1.5">
                      <button
                        type="button"
                        onClick={() => moveField(index, -1)}
                        disabled={index === 0}
                        className="text-gray-400 hover:text-gray-700 disabled:opacity-30"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveField(index, 1)}
                        disabled={index === fields.length - 1}
                        className="text-gray-400 hover:text-gray-700 disabled:opacity-30"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex-1 min-w-[90px]">
                      <Label className="text-xs">Chave</Label>
                      <Input
                        value={field.key}
                        onChange={(e) => updateField(index, { key: e.target.value })}
                        className="font-mono text-xs h-8"
                      />
                    </div>
                    <div className="flex-1 min-w-[90px]">
                      <Label className="text-xs">Rótulo</Label>
                      <Input
                        value={field.label}
                        onChange={(e) => updateField(index, { label: e.target.value })}
                        className="text-xs h-8"
                      />
                    </div>
                    <div className="w-28">
                      <Label className="text-xs">Tipo</Label>
                      <Select
                        value={field.type}
                        onValueChange={(v) => updateField(index, { type: v as FormField['type'] })}
                      >
                        <SelectTrigger className="text-xs h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {FIELD_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center gap-1.5 pb-1.5">
                      <Switch
                        checked={field.required ?? false}
                        onCheckedChange={(checked) => updateField(index, { required: checked })}
                      />
                      <span className="text-xs text-gray-600">obrig.</span>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => removeField(index)} className="mb-0.5">
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                ))}

                {fields.length === 0 && (
                  <p className="text-sm text-gray-500 text-center py-4">
                    Nenhum campo. Adicione pelo menos nome e telefone.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------- Etapas ---------------- */}
          <TabsContent value="steps" className="mt-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-indigo-600" />
                    Etapas
                  </span>
                  <div className="flex gap-2">
                    {steps.length === 0 && (
                      <Button size="sm" variant="outline" onClick={autoSplit}>
                        Dividir automaticamente
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={addStep}>
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Etapa
                    </Button>
                  </div>
                </CardTitle>
                <CardDescription>
                  Sem etapas, todos os campos aparecem de uma vez. Com etapas, o
                  formulário vira multi-step com barra de progresso — converte melhor
                  quando há muitos campos.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {steps.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-6">
                    Formulário de página única. Crie etapas para dividi-lo.
                  </p>
                ) : (
                  <>
                    {steps.map((step, index) => (
                      <div key={step.id} className="p-3 rounded-lg border space-y-2.5 bg-white">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">{index + 1}</Badge>
                          <Input
                            value={step.title}
                            onChange={(e) => updateStep(index, { title: e.target.value })}
                            placeholder="Título da etapa"
                            className="h-8 text-sm font-medium"
                          />
                          <Button variant="ghost" size="icon" onClick={() => removeStep(index)}>
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        </div>
                        <Input
                          value={step.description ?? ''}
                          onChange={(e) => updateStep(index, { description: e.target.value })}
                          placeholder="Descrição (opcional)"
                          className="h-8 text-xs"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {fields.map((field) => {
                            const active = step.fields.includes(field.key);
                            return (
                              <button
                                key={field.key}
                                type="button"
                                onClick={() => toggleFieldInStep(index, field.key)}
                                className={`px-2 py-1 rounded text-xs border transition-colors ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'
                                }`}
                              >
                                {field.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    {unassigned.length > 0 && (
                      <Alert variant="destructive">
                        <Info className="h-4 w-4" />
                        <AlertTitle>Campos fora das etapas</AlertTitle>
                        <AlertDescription>
                          {unassigned.map((f) => f.label).join(', ')} não aparecem em
                          nenhuma etapa e ficariam invisíveis no formulário.
                        </AlertDescription>
                      </Alert>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------- Rastreio ---------------- */}
          <TabsContent value="tracking" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-green-600" />
                  Pixels de rastreamento
                </CardTitle>
                <CardDescription>
                  Mede as suas campanhas. Dispara visualização ao abrir e conversão
                  ao enviar o formulário.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {([
                  { key: 'meta_pixel_id', label: 'Meta (Facebook) Pixel ID', placeholder: '1234567890' },
                  { key: 'ga_measurement_id', label: 'Google Analytics 4', placeholder: 'G-XXXXXXX' },
                  { key: 'gtm_id', label: 'Google Tag Manager', placeholder: 'GTM-XXXXXX' },
                  { key: 'tiktok_pixel_id', label: 'TikTok Pixel ID', placeholder: 'CXXXXXXXXXXXX' },
                ] as const).map((item) => (
                  <div key={item.key}>
                    <Label htmlFor={item.key} className="text-sm">{item.label}</Label>
                    <Input
                      id={item.key}
                      value={(tracking as Record<string, string>)[item.key] ?? ''}
                      onChange={(e) => setTracking((p) => ({ ...p, [item.key]: e.target.value }))}
                      placeholder={item.placeholder}
                      className="font-mono text-sm"
                    />
                  </div>
                ))}

                <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t">
                  <div>
                    <Label htmlFor="view-event" className="text-sm">Evento de visualização</Label>
                    <Input
                      id="view-event"
                      value={tracking.view_event ?? ''}
                      onChange={(e) => setTracking((p) => ({ ...p, view_event: e.target.value }))}
                      placeholder="ViewContent"
                    />
                  </div>
                  <div>
                    <Label htmlFor="conv-event" className="text-sm">Evento de conversão</Label>
                    <Input
                      id="conv-event"
                      value={tracking.conversion_event ?? ''}
                      onChange={(e) => setTracking((p) => ({ ...p, conversion_event: e.target.value }))}
                      placeholder="Lead"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-600" />
                  Proteção contra abuso
                </CardTitle>
                <CardDescription>
                  Formulário público é alvo fácil. Estes limites valem por sessão e por IP.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="limit-max" className="text-sm">Máximo de inscrições</Label>
                    <Input
                      id="limit-max"
                      type="number"
                      min={0}
                      value={limits.max}
                      onChange={(e) => setLimits((p) => ({ ...p, max: Number(e.target.value) }))}
                    />
                    <p className="text-xs text-gray-500 mt-1">0 desativa o limite.</p>
                  </div>
                  <div>
                    <Label htmlFor="limit-window" className="text-sm">Janela (minutos)</Label>
                    <Input
                      id="limit-window"
                      type="number"
                      min={1}
                      value={limits.window}
                      onChange={(e) => setLimits((p) => ({ ...p, window: Number(e.target.value) }))}
                    />
                  </div>
                </div>
                <Alert>
                  <ShieldCheck className="h-4 w-4" />
                  <AlertDescription className="text-xs">
                    Além deste limite, o formulário já bloqueia envios instantâneos
                    (robôs) e tem um campo isca invisível. O IP é guardado em hash,
                    nunca em claro.
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------- Partilhar ---------------- */}
          <TabsContent value="share" className="mt-4 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Link do formulário</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {funnel.status !== 'active' && (
                  <Alert>
                    <Info className="h-4 w-4" />
                    <AlertTitle>Funil não está ativo</AlertTitle>
                    <AlertDescription>
                      O formulário só aceita inscrições com o funil <strong>ativo</strong>.
                    </AlertDescription>
                  </Alert>
                )}
                <div className="flex gap-2">
                  <Input readOnly value={formUrl} className="text-xs font-mono" />
                  <Button variant="outline" size="icon" onClick={() => copy(formUrl, 'Link')}>
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="icon" onClick={() => window.open(formUrl, '_blank', 'noopener')}>
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Endereço, escuta em tempo real e variáveis descobertas */}
            <FunnelWebhookTester funnel={funnel} />

          </TabsContent>
        </Tabs>

        {/* ---------------- Lateral: QR e prévia ---------------- */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <QrCode className="h-4 w-4 text-purple-600" />
                QR code
              </CardTitle>
              <CardDescription>
                {logoUrl ? 'Com o seu logo no centro.' : 'Envie um logo para aparecer no centro.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {qrDataUrl ? (
                <>
                  <div className="flex justify-center p-3 bg-white rounded-lg border">
                    <img src={qrDataUrl} alt={`QR code de ${funnel.name}`} className="w-44 h-44" />
                  </div>
                  <Button variant="outline" className="w-full" onClick={downloadQr}>
                    <Download className="h-4 w-4 mr-2" />
                    Baixar QR code
                  </Button>
                </>
              ) : (
                <div className="py-10 text-center">
                  <Loader2 className="h-6 w-6 animate-spin mx-auto text-gray-400" />
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Prévia</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                className="rounded-lg overflow-hidden border"
                style={{ backgroundColor: theme.background }}
              >
                {bannerUrl && (
                  <img src={bannerUrl} alt="" className="w-full h-20 object-cover" />
                )}
                <div className="p-4 m-3 rounded-lg space-y-2.5" style={{ backgroundColor: theme.surface }}>
                  {logoUrl ? (
                    <img src={logoUrl} alt="" className="h-9 object-contain" />
                  ) : form.form_brand ? (
                    <p className="text-lg font-extrabold" style={{ color: theme.primary }}>
                      {form.form_brand}
                    </p>
                  ) : null}

                  <h3 className="text-base font-bold" style={{ color: theme.text }}>
                    {form.form_title || funnel.name}
                  </h3>
                  {form.form_description && (
                    <p className="text-xs" style={{ color: theme.muted }}>
                      {form.form_description}
                    </p>
                  )}

                  {steps.length > 0 && (
                    <div className="flex gap-1 pt-1">
                      {steps.map((s, i) => (
                        <div
                          key={s.id}
                          className="h-1 flex-1 rounded-full"
                          style={{ backgroundColor: i === 0 ? theme.primary : '#e5e7eb' }}
                        />
                      ))}
                    </div>
                  )}

                  {(steps.length > 0
                    ? fields.filter((f) => steps[0]?.fields.includes(f.key))
                    : fields
                  ).slice(0, 4).map((field) => (
                    <div key={field.key}>
                      <p className="text-[11px] mb-0.5" style={{ color: theme.text }}>
                        {field.label}{field.required && ' *'}
                      </p>
                      <div
                        className="h-7 border"
                        style={{
                          borderRadius: theme.radius === 'sharp' ? 2 : theme.radius === 'round' ? 999 : 6,
                          backgroundColor: theme.background,
                        }}
                      />
                    </div>
                  ))}

                  <div
                    className="h-8 flex items-center justify-center text-xs font-semibold"
                    style={{
                      backgroundColor: theme.primary,
                      color: theme.buttonText,
                      borderRadius: theme.radius === 'sharp' ? 2 : theme.radius === 'round' ? 999 : 6,
                    }}
                  >
                    {steps.length > 0 ? 'Continuar' : 'Enviar'}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
