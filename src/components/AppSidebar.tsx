import {
  BarChart3, MessageSquare, Users, Send, Settings, CreditCard, UserCog,
  Webhook, Contact, Calendar, Bell, BadgeCheck, ShieldAlert, Workflow, ScrollText,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
} from "@/components/ui/sidebar";

interface MenuItem {
  title: string;
  icon: typeof BarChart3;
  id: string;
}

const baseMenuItems: MenuItem[] = [
  { title: "Dashboard", icon: BarChart3, id: "dashboard" },
  { title: "Enviar SMS", icon: Send, id: "send-sms" },
  { title: "Mensagens", icon: MessageSquare, id: "messages" },
  { title: "Mensagens Agendadas", icon: Calendar, id: "scheduled-messages" },
  { title: "Notificações", icon: Bell, id: "notifications" },
  { title: "Automações", icon: Workflow, id: "funnels" },
  { title: "Remetentes", icon: BadgeCheck, id: "senders" },
  { title: "Contatos", icon: Users, id: "contacts" },
  { title: "Webhooks", icon: Webhook, id: "webhooks" },
  { title: "Contatos Webhook", icon: Contact, id: "webhook-contacts" },
];

// O super admin define os creditos dos tenants; ele proprio nao consome saldo.
const creditsMenuItem: MenuItem = { title: "Créditos", icon: CreditCard, id: "credits" };

const adminMenuItems: MenuItem[] = [
  { title: "Usuários", icon: UserCog, id: "users" },
];

// Exclusivo do super admin
const superAdminMenuItems: MenuItem[] = [
  { title: "Palavras Bloqueadas", icon: ShieldAlert, id: "blocked-keywords" },
  { title: "Solicitações LGPD", icon: ScrollText, id: "lgpd-requests" },
];

const settingsMenuItems: MenuItem[] = [
  { title: "Configurações", icon: Settings, id: "settings" },
];

interface AppSidebarProps {
  activeSection?: string;
  onSectionChange?: (section: string) => void;
  showUserManagement?: boolean;
  isSuperAdmin?: boolean;
}

export function AppSidebar({
  activeSection = "dashboard",
  onSectionChange,
  showUserManagement = false,
  isSuperAdmin = false,
}: AppSidebarProps) {
  const mainItems = isSuperAdmin ? baseMenuItems : [...baseMenuItems, creditsMenuItem];

  const adminItems = [
    ...(showUserManagement ? adminMenuItems : []),
    ...(isSuperAdmin ? superAdminMenuItems : []),
  ];

  const renderGroup = (label: string, items: MenuItem[]) => (
    <SidebarGroup>
      <SidebarGroupLabel className="text-xs font-semibold text-muted-foreground px-3 py-2">
        {label}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.id}>
              <SidebarMenuButton
                onClick={() => onSectionChange?.(item.id)}
                isActive={activeSection === item.id}
                // Com o sidebar recolhido so o icone aparece; o tooltip devolve o rotulo
                tooltip={item.title}
                className={`w-full justify-start gap-3 px-3 py-2 rounded-lg transition-all ${
                  activeSection === item.id
                    ? "bg-gradient-to-r from-blue-500 to-purple-500 text-white shadow-md hover:from-blue-500 hover:to-purple-500 hover:text-white"
                    : "hover:bg-blue-50 text-gray-700"
                }`}
              >
                <item.icon className="h-4 w-4" />
                <span className="font-medium">{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );

  return (
    // collapsible="icon" mantem a barra de icones visivel ao recolher.
    // Com o padrao "offcanvas" a barra inteira saia da tela e o menu sumia.
    <Sidebar collapsible="icon" className="border-r bg-white/90 backdrop-blur-sm">
      <SidebarHeader className="p-4 border-b">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 shrink-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-xl flex items-center justify-center">
            <MessageSquare className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <h2 className="text-lg font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent truncate">
              Notify
            </h2>
            <p className="text-xs text-muted-foreground truncate">SMS Marketing</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {renderGroup("PRINCIPAL", mainItems)}
        {adminItems.length > 0 && renderGroup("ADMINISTRAÇÃO", adminItems)}
        {renderGroup("SISTEMA", settingsMenuItems)}
      </SidebarContent>
    </Sidebar>
  );
}
