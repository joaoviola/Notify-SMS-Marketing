// Configuração do formulário público do funil: marca, campos, link e QR code.

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Copy, Download, Plus, Trash2, QrCode, ExternalLink, Loader2, Save, Info,
} from "lucide-react";
import { toast } from "sonner";
import {
  getFunnelFormUrl, type FormField, type Funnel,
} from "@/services/funnelApi";

const FIELD_TYPES: Array<{ value: FormField['type']; label: string }> = [
  { value: 'text', label: 'Texto' },
  { value: 'tel', label: 'Telefone' },
  { value: 'email', label: 'E-mail' },
  { value: 'number', label: 'Número' },
  { value: 'textarea', label: 'Texto longo' },
];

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
    form_primary_color: funnel.form_primary_color ?? '#2563eb',
  });
  const [fields, setFields] = useState<FormField[]>(funnel.form_fields ?? []);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const formUrl = getFunnelFormUrl(funnel.slug);

  useEffect(() => {
    QRCode.toDataURL(formUrl, { width: 320, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [formUrl]);

  const updateField = (index: number, patch: Partial<FormField>) => {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };

  const addField = () => {
    setFields((prev) => [
      ...prev,
      { key: `campo_${prev.length + 1}`, label: 'Novo campo', type: 'text', required: false },
    ]);
  };

  const removeField = (index: number) => {
    const field = fields[index];
    // Sem telefone não há SMS a enviar: o funil deixaria de funcionar
    if (['telefone', 'phone', 'celular', 'whatsapp'].includes(field.key)) {
      toast.error("O campo de telefone é obrigatório para a automação funcionar.");
      return;
    }
    setFields((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    const keys = fields.map((f) => f.key.trim()).filter(Boolean);
    if (keys.length !== new Set(keys).size) {
      toast.error("Há campos com o mesmo identificador.");
      return;
    }
    const hasPhone = fields.some((f) =>
      ['telefone', 'phone', 'celular', 'whatsapp'].includes(f.key.trim().toLowerCase()),
    );
    if (!hasPhone) {
      toast.error("Inclua um campo de telefone (chave: telefone).");
      return;
    }

    onSave({
      ...form,
      form_fields: fields.map((f) => ({ ...f, key: f.key.trim() })),
    });
  };

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `qrcode-${funnel.slug}.png`;
    link.click();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2 space-y-6">
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Identidade do formulário</CardTitle>
            <CardDescription>
              É o que a pessoa vê ao abrir o link. Use o nome da sua marca.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="form-brand">Marca</Label>
                <Input
                  id="form-brand"
                  value={form.form_brand}
                  onChange={(e) => setForm((p) => ({ ...p, form_brand: e.target.value }))}
                  placeholder="Minha Loja"
                />
              </div>
              <div>
                <Label htmlFor="form-color">Cor principal</Label>
                <div className="flex gap-2">
                  <Input
                    id="form-color"
                    type="color"
                    value={form.form_primary_color}
                    onChange={(e) => setForm((p) => ({ ...p, form_primary_color: e.target.value }))}
                    className="w-16 p-1 h-10"
                  />
                  <Input
                    value={form.form_primary_color}
                    onChange={(e) => setForm((p) => ({ ...p, form_primary_color: e.target.value }))}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="form-title">Título</Label>
              <Input
                id="form-title"
                value={form.form_title}
                onChange={(e) => setForm((p) => ({ ...p, form_title: e.target.value }))}
                placeholder="Participe do sorteio"
              />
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

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>Campos do formulário</span>
              <Button size="sm" variant="outline" onClick={addField}>
                <Plus className="h-3 w-3 mr-1" />
                Campo
              </Button>
            </CardTitle>
            <CardDescription>
              A chave é o nome da variável que você usa nas mensagens: {"{nome}"}, {"{telefone}"}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {fields.map((field, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_130px_90px_40px] items-end p-3 rounded-lg border">
                <div>
                  <Label className="text-xs">Chave</Label>
                  <Input
                    value={field.key}
                    onChange={(e) => updateField(index, { key: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Rótulo</Label>
                  <Input
                    value={field.label}
                    onChange={(e) => updateField(index, { label: e.target.value })}
                    className="text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Tipo</Label>
                  <Select
                    value={field.type}
                    onValueChange={(v) => updateField(index, { type: v as FormField['type'] })}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FIELD_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Switch
                    checked={field.required ?? false}
                    onCheckedChange={(checked) => updateField(index, { required: checked })}
                  />
                  <span className="text-xs text-gray-600">obrig.</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeField(index)}
                  className="mb-1"
                >
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            ))}

            {fields.length === 0 && (
              <p className="text-sm text-gray-500 text-center py-4">
                Nenhum campo. Adicione pelo menos nome e telefone.
              </p>
            )}

            <Button onClick={handleSave} disabled={saving} className="w-full">
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Salvar formulário
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <QrCode className="h-4 w-4 text-purple-600" />
              Link e QR code
            </CardTitle>
            <CardDescription>Partilhe para começar a captar contatos.</CardDescription>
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
              <Button
                variant="outline"
                size="icon"
                onClick={() => {
                  navigator.clipboard.writeText(formUrl);
                  toast.success("Link copiado");
                }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>

            <Button
              variant="outline"
              className="w-full"
              onClick={() => window.open(formUrl, '_blank', 'noopener')}
            >
              <ExternalLink className="h-4 w-4 mr-2" />
              Abrir formulário
            </Button>

            {qrDataUrl && (
              <>
                <div className="flex justify-center p-3 bg-white rounded-lg border">
                  <img src={qrDataUrl} alt={`QR code do formulário ${funnel.name}`} className="w-40 h-40" />
                </div>
                <Button variant="outline" className="w-full" onClick={downloadQr}>
                  <Download className="h-4 w-4 mr-2" />
                  Baixar QR code
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm bg-gray-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Prévia</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg bg-white border p-4 space-y-3">
              {form.form_brand && (
                <Badge style={{ backgroundColor: form.form_primary_color }} className="text-white">
                  {form.form_brand}
                </Badge>
              )}
              <h3 className="font-bold">{form.form_title || funnel.name}</h3>
              {form.form_description && (
                <p className="text-xs text-gray-600">{form.form_description}</p>
              )}
              {fields.map((field, i) => (
                <div key={i}>
                  <Label className="text-xs">
                    {field.label}{field.required && ' *'}
                  </Label>
                  <div className="h-8 rounded border bg-gray-50" />
                </div>
              ))}
              <div
                className="h-9 rounded text-white text-xs flex items-center justify-center font-medium"
                style={{ backgroundColor: form.form_primary_color }}
              >
                Enviar
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
