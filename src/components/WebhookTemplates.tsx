import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Webhook, ShoppingCart, ShoppingBag, Edit, Trash2, Plus, Copy, TestTube, AlertCircle, Users, CreditCard, FileText, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getApprovedSenders } from "@/services/smsApi";
import { WebhookVariablePicker } from "./WebhookVariablePicker";
import { 
  getWebhookTemplates, 
  createWebhookTemplate, 
  updateWebhookTemplate, 
  deleteWebhookTemplate,
  triggerWebhook,
  renderWithVariables,
  getLastWebhookPayload,
  generateWebhookUrl,
  getWebhookTypeNames,
  type WebhookTemplate 
} from "@/services/webhookApi";

type WebhookType = 'purchase' | 'abandoned_cart' | 'purchase_started' | 'express_payment' | 'reference_payment' | 'pending_purchase' | 'new_registration';

export function WebhookTemplates() {
  const [selectedTemplate, setSelectedTemplate] = useState<WebhookTemplate | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [isTestingWebhook, setIsTestingWebhook] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const queryClient = useQueryClient();
  
  const [editForm, setEditForm] = useState({
    name: '',
    type: 'purchase' as WebhookType,
    webhook_url: '',
    message_template: '',
    sender_name: '',
    is_active: false
  });

  // Buscar remetentes aprovados da API Ombala
  const { data: approvedSenders, isLoading: loadingSenders } = useQuery({
    queryKey: ['approved-senders'],
    queryFn: getApprovedSenders,
  });

  // Buscar templates do banco de dados
  const { data: templates = [], isLoading: loadingTemplates, refetch } = useQuery({
    queryKey: ['webhook-templates'],
    queryFn: getWebhookTemplates,
  });

  // Mutations para templates
  const createTemplateMutation = useMutation({
    mutationFn: createWebhookTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhook-templates'] });
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-groups'] });
      toast.success("Template criado com sucesso! Grupo automático será criado no primeiro evento.");
      setShowCreateDialog(false);
    },
    onError: () => {
      toast.error("Erro ao criar template");
    }
  });

  const updateTemplateMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: Partial<WebhookTemplate> }) => 
      updateWebhookTemplate(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhook-templates'] });
      toast.success("Template atualizado com sucesso!");
      setShowEditDialog(false);
    },
    onError: () => {
      toast.error("Erro ao atualizar template");
    }
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: deleteWebhookTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['webhook-templates'] });
      toast.success("Template removido com sucesso!");
    },
    onError: () => {
      toast.error("Erro ao remover template");
    }
  });

  const resetForm = () => {
    setEditForm({
      name: '',
      type: 'purchase',
      webhook_url: '',
      message_template: '',
      sender_name: approvedSenders?.[0]?.sender_name || '',
      is_active: false
    });
  };

  const handleEdit = (template: WebhookTemplate) => {
    setSelectedTemplate(template);
    setEditForm({
      name: template.name,
      type: template.type,
      webhook_url: template.webhook_url,
      message_template: template.message_template,
      sender_name: template.sender_name,
      is_active: template.is_active
    });
    setShowEditDialog(true);
  };

  const handleCreate = () => {
    resetForm();
    setSelectedTemplate(null);
    setEditForm(prev => ({
      ...prev,
      webhook_url: generateWebhookUrl('new-template'),
      sender_name: approvedSenders?.[0]?.sender_name || ''
    }));
    setShowCreateDialog(true);
  };

  const handleSave = () => {
    if (!editForm.name.trim() || !editForm.message_template.trim() || !editForm.sender_name.trim()) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }

    const finalForm = {
      ...editForm,
      webhook_url: generateWebhookUrl(selectedTemplate?.id || 'new')
    };

    if (selectedTemplate) {
      updateTemplateMutation.mutate({ id: selectedTemplate.id, updates: finalForm });
    } else {
      createTemplateMutation.mutate(finalForm);
    }
    
    setSelectedTemplate(null);
  };

  const handleDelete = (templateId: string) => {
    deleteTemplateMutation.mutate(templateId);
  };

  const toggleActive = (templateId: string) => {
    const template = templates.find(t => t.id === templateId);
    if (template) {
      updateTemplateMutation.mutate({ 
        id: templateId, 
        updates: { is_active: !template.is_active } 
      });
    }
  };

  const testWebhook = async (template: WebhookTemplate) => {
    if (!testPhone.trim()) {
      toast.error("Informe um numero de teste para receber o SMS");
      return;
    }

    setIsTestingWebhook(template.id);

    try {
      const result = await triggerWebhook(
        template.id,
        {
          tipo: template.type,
          produto: "Produto Exemplo",
          valor: "99,90",
          timestamp: new Date().toISOString(),
        },
        {
          name: "Cliente Teste",
          phone: testPhone.trim(),
          email: "teste@exemplo.com",
        },
      );

      refetch();
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      queryClient.invalidateQueries({ queryKey: ['webhook-contacts'] });
      queryClient.invalidateQueries({ queryKey: ['contact-groups'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['message-stats'] });

      if (result.success) {
        toast.success(
          `Webhook executado. Contato no grupo "${result.group_name}" e SMS ${result.sms_status ?? 'enviado'}.`,
        );
        result.warnings?.forEach((warning) => toast.warning(warning));
        return;
      }

      // O contacto pode ter sido gravado mesmo quando o SMS falha
      if (result.contact_saved) {
        toast.warning(
          `Contato registado, mas o SMS nao saiu: ${result.error ?? 'erro desconhecido'}`,
          { duration: 8000 },
        );
      } else {
        toast.error(`Falha no teste: ${result.error ?? 'erro desconhecido'}`, { duration: 8000 });
      }
    } catch (error) {
      console.error("Erro ao testar webhook:", error);
      toast.error(`Erro ao executar teste: ${(error as Error).message}`);
    } finally {
      setIsTestingWebhook(null);
    }
  };

  const copyWebhookUrl = (template: WebhookTemplate) => {
    const webhookUrl = generateWebhookUrl(template.id);
    navigator.clipboard.writeText(webhookUrl);
    toast.success("📋 URL do webhook copiada!");
  };

  const previewMessage = (template: string) => {
    return template
      .replace(/{nome}/g, "João Silva")
      .replace(/{produto}/g, "Smartphone XYZ")
      .replace(/{valor}/g, "R$ 1.299,90")
      .replace(/{email}/g, "joao@email.com");
  };

  const getTemplateIcon = (type: string) => {
    const icons = {
      'purchase': ShoppingBag,
      'abandoned_cart': ShoppingCart,
      'purchase_started': FileText,
      'express_payment': CreditCard,
      'reference_payment': CreditCard,
      'pending_purchase': FileText,
      'new_registration': UserPlus
    };
    return icons[type as keyof typeof icons] || Webhook;
  };

  const getTemplateColor = (type: string) => {
    const colors = {
      'purchase': 'from-green-500 to-green-600',
      'abandoned_cart': 'from-orange-500 to-orange-600',
      'purchase_started': 'from-blue-500 to-blue-600',
      'express_payment': 'from-purple-500 to-purple-600',
      'reference_payment': 'from-indigo-500 to-indigo-600',
      'pending_purchase': 'from-yellow-500 to-yellow-600',
      'new_registration': 'from-pink-500 to-pink-600'
    };
    return colors[type as keyof typeof colors] || 'from-gray-500 to-gray-600';
  };

  const webhookTypeNames = getWebhookTypeNames();

  // Campo de mensagem + painel de variaveis reais da plataforma terceira.
  // templateId e null na criacao: o painel entao orienta a salvar primeiro.
  const renderMessageField = (inputId: string, templateId: string | null) => (
    <div className="space-y-3">
      <div>
        <Label htmlFor={inputId}>Template da Mensagem</Label>
        <Textarea
          id={inputId}
          value={editForm.message_template}
          onChange={(e) => setEditForm({ ...editForm, message_template: e.target.value })}
          placeholder="Sua mensagem com variáveis {nome}, {produto}, {valor}"
          rows={4}
        />
        <p className="text-xs text-gray-500 mt-1">
          Aceita variáveis aninhadas da sua plataforma, como {"{cliente.nome}"}.
        </p>
      </div>

      <WebhookVariablePicker
        templateId={templateId}
        messageTemplate={editForm.message_template}
        onInsert={(next) => setEditForm({ ...editForm, message_template: next })}
      />
    </div>
  );

  const renderSenderField = (inputId: string) => (
    <div>
      <Label htmlFor={inputId}>Remetente</Label>
      {approvedSenders && approvedSenders.length > 0 ? (
        <Select value={editForm.sender_name} onValueChange={(value) => setEditForm({...editForm, sender_name: value})}>
          <SelectTrigger id={inputId}>
            <SelectValue placeholder="Selecione um remetente" />
          </SelectTrigger>
          <SelectContent>
            {approvedSenders.map((sender) => (
              <SelectItem key={sender.id} value={sender.sender_name}>
                {sender.sender_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={inputId}
          value={editForm.sender_name}
          onChange={(e) => setEditForm({...editForm, sender_name: e.target.value})}
          placeholder="Nome do remetente (ex: NotifySMS)"
        />
      )}
    </div>
  );

  if (loadingSenders || loadingTemplates) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-2">Carregando...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Templates de Webhook</h1>
          <p className="text-gray-600 mt-1">Configure notificações automáticas via webhook com grupos dinâmicos</p>
        </div>
        <Button onClick={handleCreate} className="bg-gradient-to-r from-blue-500 to-purple-500">
          <Plus className="h-4 w-4 mr-2" />
          Novo Template
        </Button>
      </div>

      {!approvedSenders || approvedSenders.length === 0 && (
        <Card className="border-yellow-200 bg-yellow-50">
          <CardContent className="p-4">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-yellow-600" />
              <p className="text-yellow-800">
                Nenhum remetente aprovado encontrado. Configure remetentes na API Ombala primeiro.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {templates.map((template) => {
          const Icon = getTemplateIcon(template.type);
          return (
            <Card key={template.id} className="border-0 shadow-lg hover:shadow-xl transition-shadow">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <div className={`p-2 rounded-lg bg-gradient-to-r ${getTemplateColor(template.type)}`}>
                      <Icon className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <div className="font-semibold">{template.name}</div>
                      <div className="text-sm text-gray-500 font-normal">
                        {webhookTypeNames[template.type]}
                      </div>
                    </div>
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={template.is_active}
                      onCheckedChange={() => toggleActive(template.id)}
                    />
                    <Badge variant={template.is_active ? "default" : "secondary"}>
                      {template.is_active ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <Label className="text-xs font-medium text-gray-500">Sucessos:</Label>
                    <p className="text-green-600 font-semibold">{template.success_count}</p>
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-gray-500">Erros:</Label>
                    <p className="text-red-600 font-semibold">{template.error_count}</p>
                  </div>
                </div>

                {template.last_triggered && (
                  <div>
                    <Label className="text-xs font-medium text-gray-500">Último disparo:</Label>
                    <p className="text-xs text-gray-600">
                      {new Date(template.last_triggered).toLocaleString('pt-BR')}
                    </p>
                  </div>
                )}
                
                <div>
                  <Label className="text-sm font-medium">Remetente SMS:</Label>
                  <p className="text-sm text-gray-600 bg-blue-50 px-2 py-1 rounded border">
                    📱 {template.sender_name}
                  </p>
                </div>
                
                <div>
                  <Label className="text-sm font-medium">Preview da Mensagem SMS:</Label>
                  <p className="text-sm text-gray-600 bg-gray-50 p-3 rounded border">
                    {previewMessage(template.message_template)}
                  </p>
                </div>

                <div>
                  <Label className="text-sm font-medium">URL do Webhook (POST):</Label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={generateWebhookUrl(template.id)}
                      readOnly
                      className="text-xs bg-gray-50 font-mono"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyWebhookUrl(template)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="mt-2 p-2 bg-blue-50 rounded text-xs">
                    <strong>Exemplo de uso:</strong><br/>
                    POST {generateWebhookUrl(template.id)}<br/>
                    Body: {JSON.stringify({
                      template_id: template.id,
                      event_data: { produto: "Nome do Produto", valor: "R$ 100,00" },
                      contact: { name: "Nome do Cliente", phone: "+55XXXXXXXXXXX", email: "cliente@email.com" }
                    }, null, 2)}
                  </div>
                </div>

                <div>
                  <Label className="text-sm font-medium">Numero para o teste:</Label>
                  <Input
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="+5511999998888"
                    className="mt-1"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    O teste executa o fluxo real: cria o contato no grupo e envia um SMS
                    de verdade pela Twilio para este numero.
                  </p>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleEdit(template)}
                    className="flex-1"
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    Editar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => testWebhook(template)}
                    disabled={isTestingWebhook === template.id}
                    className="flex-1"
                  >
                    {isTestingWebhook === template.id ? (
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
                    ) : (
                      <TestTube className="h-4 w-4 mr-2" />
                    )}
                    Testar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDelete(template.id)}
                    className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Card de ajuda atualizado */}
      <Card className="border-0 shadow-lg bg-gradient-to-r from-blue-50 to-green-50">
        <CardContent className="p-6">
          <div className="flex items-start gap-3">
            <Webhook className="h-6 w-6 text-blue-600 mt-1" />
            <div>
              <h3 className="font-medium text-blue-900 mb-2">🚀 Sistema de Funil de Vendas Automático:</h3>
              <ul className="text-sm text-blue-800 space-y-1">
                <li>• <strong>URLs Reais:</strong> Use as URLs geradas para integração com sistemas externos</li>
                <li>• <strong>SMS Automático:</strong> Mensagens são enviadas automaticamente via Ombala API</li>
                <li>• <strong>Grupos Dinâmicos:</strong> Contatos organizados automaticamente por tipo de evento</li>
                <li>• <strong>Funil Inteligente:</strong> Cada evento dispara a mensagem personalizada configurada</li>
                <li>• <strong>Método POST:</strong> Configure sua aplicação para enviar requisições POST</li>
                <li>• <strong>Eventos Suportados:</strong> Compras, carrinho abandonado, pagamentos, cadastros</li>
                <li>• <strong>Dados Necessários:</strong> template_id, event_data, contact (name, phone, email)</li>
                <li>• <strong>Tempo Real:</strong> Processamento imediato e envio instantâneo de SMS</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Dialog para editar template */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="edit-name">Nome do Template</Label>
              <Input
                id="edit-name"
                value={editForm.name}
                onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                placeholder="Nome do template"
              />
            </div>

            <div>
              <Label htmlFor="edit-type">Tipo de Evento</Label>
              <Select value={editForm.type} onValueChange={(value: WebhookType) => setEditForm({...editForm, type: value})}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(webhookTypeNames).map(([key, name]) => (
                    <SelectItem key={key} value={key}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {renderSenderField("edit-sender")}

            {renderMessageField("edit-message", selectedTemplate?.id ?? null)}

            <div className="bg-gray-50 p-3 rounded">
              <Label className="text-sm font-medium">Preview:</Label>
              <p className="text-sm text-gray-700 mt-1">
                {previewMessage(editForm.message_template)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Switch
                checked={editForm.is_active}
                onCheckedChange={(checked) => setEditForm({...editForm, is_active: checked})}
              />
              <Label>Template ativo</Label>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleSave} className="flex-1">
                Salvar Alterações
              </Button>
              <Button variant="outline" onClick={() => setShowEditDialog(false)} className="flex-1">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog para criar template */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Criar Novo Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="create-name">Nome do Template</Label>
              <Input
                id="create-name"
                value={editForm.name}
                onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                placeholder="Nome do template"
              />
            </div>

            <div>
              <Label htmlFor="create-type">Tipo de Evento</Label>
              <Select value={editForm.type} onValueChange={(value: WebhookType) => setEditForm({...editForm, type: value})}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(webhookTypeNames).map(([key, name]) => (
                    <SelectItem key={key} value={key}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {renderSenderField("create-sender")}

            {renderMessageField("create-message", null)}

            <div className="bg-gray-50 p-3 rounded">
              <Label className="text-sm font-medium">Preview:</Label>
              <p className="text-sm text-gray-700 mt-1">
                {previewMessage(editForm.message_template)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Switch
                checked={editForm.is_active}
                onCheckedChange={(checked) => setEditForm({...editForm, is_active: checked})}
              />
              <Label>Template ativo</Label>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleSave} className="flex-1">
                Criar Template
              </Button>
              <Button variant="outline" onClick={() => setShowCreateDialog(false)} className="flex-1">
                Cancelar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
