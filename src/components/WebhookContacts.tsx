
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Webhook, User, Search, Download, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getContacts, getContactGroups, getContactsByGroup } from "@/services/supabaseApi";
import { getWebhookTypeNames } from "@/services/webhookApi";

export function WebhookContacts() {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<'all' | string>('all');

  const { data: contacts, isLoading: loadingContacts } = useQuery({
    queryKey: ['webhook-contacts'],
    queryFn: getContacts,
    refetchInterval: 30000,
  });

  const { data: contactGroups, isLoading: loadingGroups } = useQuery({
    queryKey: ['contact-groups'],
    queryFn: getContactGroups,
    refetchInterval: 30000,
  });

  // Filtrar contatos criados via webhook
  const webhookContacts = contacts?.filter(contact => 
    contact.webhook_event_type || contact.webhook_data
  ) || [];

  // Agrupar contatos por tipo de webhook
  const contactsByType = webhookContacts.reduce((acc, contact) => {
    const type = contact.webhook_event_type || 'unknown';
    if (!acc[type]) acc[type] = [];
    acc[type].push(contact);
    return acc;
  }, {} as Record<string, typeof contacts>);

  // Grupos automáticos de webhook
  const webhookGroups = contactGroups?.filter(group => 
    group.name.includes('Compra') || 
    group.name.includes('Carrinho') || 
    group.name.includes('Pagamento') || 
    group.name.includes('Cadastro')
  ) || [];

  const filteredContacts = webhookContacts.filter(contact => {
    const matchesSearch = contact.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         contact.phone.includes(searchTerm) ||
                         contact.email?.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (filterType === 'all') return matchesSearch;
    return matchesSearch && contact.webhook_event_type === filterType;
  });

  const exportContacts = () => {
    const csvData = filteredContacts.map(contact => 
      `${contact.name},${contact.phone},${contact.email || ''},${contact.webhook_event_type || ''},${new Date(contact.created_at).toLocaleDateString('pt-BR')}`
    ).join('\n');
    
    const blob = new Blob([`Nome,Telefone,Email,Tipo de Evento,Data\n${csvData}`], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'contatos-webhook.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const webhookTypeNames = getWebhookTypeNames();

  if (loadingContacts || loadingGroups) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-2">Carregando contatos...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Contatos via Webhook</h1>
          <p className="text-gray-600 mt-1">Contatos organizados automaticamente por grupos de eventos</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportContacts}>
            <Download className="h-4 w-4 mr-2" />
            Exportar CSV
          </Button>
        </div>
      </div>

      <div className="flex gap-4 items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
          <Input
            placeholder="Buscar contatos..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant={filterType === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilterType('all')}
          >
            Todos ({webhookContacts.length})
          </Button>
          {Object.entries(contactsByType).map(([type, contacts]) => (
            <Button
              key={type}
              variant={filterType === type ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType(type)}
            >
              {webhookTypeNames[type] || type} ({contacts.length})
            </Button>
          ))}
        </div>
      </div>

      <Tabs defaultValue="contacts" className="w-full">
        <TabsList>
          <TabsTrigger value="contacts">Contatos</TabsTrigger>
          <TabsTrigger value="groups">Grupos Automáticos</TabsTrigger>
        </TabsList>
        
        <TabsContent value="contacts" className="space-y-4">
          {filteredContacts.length === 0 ? (
            <Card className="border-0 shadow-lg">
              <CardContent className="p-8 text-center">
                <Webhook className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhum contato encontrado</h3>
                <p className="text-gray-600">
                  Contatos criados via webhook aparecerão aqui automaticamente.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {filteredContacts.map((contact) => (
                <Card key={contact.id} className="border-0 shadow-lg hover:shadow-xl transition-shadow">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-gradient-to-r from-blue-500 to-purple-500">
                          <User className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <div className="font-semibold">{contact.name}</div>
                          <div className="text-sm text-gray-500 font-normal">
                            {contact.phone}
                          </div>
                        </div>
                      </CardTitle>
                      <div className="flex gap-2">
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                          Via Webhook
                        </Badge>
                        {contact.webhook_event_type && (
                          <Badge variant="secondary">
                            {webhookTypeNames[contact.webhook_event_type] || contact.webhook_event_type}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium text-gray-700">Email:</span>
                        <p className="text-gray-600">{contact.email || 'Não informado'}</p>
                      </div>
                      <div>
                        <span className="font-medium text-gray-700">Criado em:</span>
                        <p className="text-gray-600">
                          {new Date(contact.created_at).toLocaleString('pt-BR')}
                        </p>
                      </div>
                    </div>
                    {contact.webhook_data && (
                      <div className="mt-4">
                        <span className="font-medium text-gray-700">Dados do Evento:</span>
                        <div className="bg-gray-50 p-3 rounded mt-1">
                          <pre className="text-xs text-gray-600 whitespace-pre-wrap">
                            {JSON.stringify(contact.webhook_data, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="groups" className="space-y-4">
          {webhookGroups.length === 0 ? (
            <Card className="border-0 shadow-lg">
              <CardContent className="p-8 text-center">
                <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhum grupo automático encontrado</h3>
                <p className="text-gray-600">
                  Grupos serão criados automaticamente quando webhooks forem acionados.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {webhookGroups.map((group) => (
                <Card key={group.id} className="border-0 shadow-lg hover:shadow-xl transition-shadow">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-gradient-to-r from-green-500 to-blue-500">
                        <Users className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <div className="font-semibold">{group.name}</div>
                        <div className="text-sm text-gray-500 font-normal">
                          {group.description}
                        </div>
                      </div>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-sm">
                      <span className="font-medium text-gray-700">Criado em:</span>
                      <p className="text-gray-600">
                        {new Date(group.created_at).toLocaleString('pt-BR')}
                      </p>
                    </div>
                    <Badge variant="outline" className="mt-2 bg-blue-50 text-blue-700 border-blue-200">
                      Grupo Automático
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Card className="border-0 shadow-lg bg-blue-50">
        <CardContent className="p-6">
          <div className="flex items-start gap-3">
            <Webhook className="h-6 w-6 text-blue-600 mt-1" />
            <div>
              <h3 className="font-medium text-blue-900 mb-2">Sistema de Contatos e Grupos Automáticos:</h3>
              <ul className="text-sm text-blue-800 space-y-1">
                <li>• <strong>Criação Automática:</strong> Contatos são criados automaticamente via webhook</li>
                <li>• <strong>Grupos Dinâmicos:</strong> Organizados por tipo de evento (compras, carrinho, etc.)</li>
                <li>• <strong>Dados Completos:</strong> Inclui metadados do evento para análise</li>
                <li>• <strong>Filtros Inteligentes:</strong> Visualize por tipo de evento ou busque especificamente</li>
                <li>• <strong>Exportação:</strong> Exporte dados em CSV para análise externa</li>
                <li>• <strong>Tempo Real:</strong> Atualizações automáticas a cada 30 segundos</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
