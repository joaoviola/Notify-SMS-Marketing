
import { useEffect, useState } from "react";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";
import { Dashboard } from "@/components/Dashboard";
import { SendSMS } from "@/components/SendSMS";
import { MessagesList } from "@/components/MessagesList";
import { ContactsManagement } from "@/components/ContactsManagement";
import { WebhookTemplates } from "@/components/WebhookTemplates";
import { WebhookContacts } from "@/components/WebhookContacts";
import { ScheduledMessages } from "@/components/ScheduledMessages";
import { Notifications } from "@/components/Notifications";
import { Credits } from "@/components/Credits";
import { Settings } from "@/components/Settings";
import { UserManagement } from "@/components/UserManagement";
import { SenderManagement } from "@/components/SenderManagement";
import { BlockedKeywords } from "@/components/BlockedKeywords";
import { LgpdRequests } from "@/components/LgpdRequests";
import { FunnelManagement } from "@/components/FunnelManagement";
import { useAuth } from "@/hooks/useAuth";

const Index = () => {
  const { user, profile, isLoading, signOut } = useAuth();
  const [activeSection, setActiveSection] = useState("dashboard");

  // Telas internas pedem navegação por evento (ex.: o funil mandando o usuário
  // para Enviar SMS). Evita passar callbacks por toda a árvore.
  useEffect(() => {
    const handler = (event: Event) => {
      const section = (event as CustomEvent<string>).detail;
      if (typeof section === 'string') setActiveSection(section);
    };
    window.addEventListener('notify:navigate', handler);
    return () => window.removeEventListener('notify:navigate', handler);
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-2">Carregando...</span>
      </div>
    );
  }

  if (!user) {
    return <div>Redirecionando...</div>;
  }

  const renderActiveSection = () => {
    switch (activeSection) {
      case "dashboard":
        return <Dashboard />;
      case "send-sms":
        return <SendSMS />;
      case "messages":
        return <MessagesList />;
      case "scheduled-messages":
        return <ScheduledMessages />;
      case "notifications":
        return <Notifications />;
      case "funnels":
        return <FunnelManagement />;
      case "senders":
        return <SenderManagement />;
      case "contacts":
        return <ContactsManagement />;
      case "webhooks":
        return <WebhookTemplates />;
      case "webhook-contacts":
        return <WebhookContacts />;
      case "credits":
        return <Credits />;
      case "settings":
        return <Settings />;
      case "users":
        return <UserManagement />;
      case "blocked-keywords":
        return <BlockedKeywords />;
      case "lgpd-requests":
        return <LgpdRequests />;
      default:
        return <Dashboard />;
    }
  };

  const getSectionTitle = () => {
    switch (activeSection) {
      case "dashboard": return "Dashboard";
      case "send-sms": return "Enviar SMS";
      case "messages": return "Mensagens";
      case "scheduled-messages": return "Mensagens Agendadas";
      case "notifications": return "Notificações";
      case "funnels": return "Automações";
      case "senders": return "Remetentes";
      case "contacts": return "Contatos";
      case "webhooks": return "Webhooks";
      case "webhook-contacts": return "Contatos Webhook";
      case "credits": return "Créditos";
      case "settings": return "Configurações";
      case "users": return "Gestão de Usuários";
      case "blocked-keywords": return "Palavras Bloqueadas";
      case "lgpd-requests": return "Solicitações LGPD";
      default: return "Dashboard";
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-gradient-to-br from-blue-50 via-white to-purple-50">
        <AppSidebar 
          activeSection={activeSection}
          onSectionChange={setActiveSection}
          showUserManagement={profile?.user_type === 'super_admin' || profile?.user_type === 'admin'}
          isSuperAdmin={profile?.user_type === 'super_admin'}
        />
        <SidebarInset className="flex-1">
          <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-white/90 backdrop-blur-sm px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 h-4" />
            <div className="flex items-center gap-2 flex-1">
              <h2 className="text-lg font-semibold text-gray-900">
                {getSectionTitle()}
              </h2>
              <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" title="Online" />
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <span className="text-sm text-gray-600">
                  {profile?.full_name || 'Usuário'}
                </span>
                {profile?.user_type && (
                  <div className="text-xs text-gray-500">
                    {profile.user_type === 'super_admin' ? 'Super Admin' : 
                     profile.user_type === 'admin' ? 'Admin' : 'Usuário'}
                  </div>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={signOut}>
                <LogOut className="h-4 w-4 mr-2" />
                Sair
              </Button>
            </div>
          </header>
          <main className="flex-1 p-6 overflow-auto">
            {renderActiveSection()}
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
};

export default Index;
