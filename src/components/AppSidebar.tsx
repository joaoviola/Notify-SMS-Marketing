import {
  BarChart3, MessageSquare, Users, Send, Settings, CreditCard, UserCog,
  Webhook, Contact, Calendar, Bell, BadgeCheck, ShieldAlert, Workflow,
  ScrollText, Package, LifeBuoy, Plug, Wallet, Users2,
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
  /** Quando definido, o item só aparece com esta permissão. */
  permission?: string;
}

// Operação do dia a dia, igual para todos
const operationItems: MenuItem[] = [
  { title: "Dashboard", icon: BarChart3, id: "dashboard" },
  { title: "Enviar SMS", icon: Send, id: "send-sms" },
  { title: "Mensagens", icon: MessageSquare, id: "messages" },
  { title: "Mensagens Agendadas", icon: Calendar, id: "scheduled-messages" },
  { title: "Notificações", icon: Bell, id: "notifications" },
  { title: "Automações", icon: Workflow, id: "funnels" },
  { title: "Contatos", icon: Users, id: "contacts" },
  { title: "Remetentes", icon: BadgeCheck, id: "senders" },
  { title: "Webhooks", icon: Webhook, id: "webhooks" },
  { title: "Contatos Webhook", icon: Contact, id: "webhook-contacts" },
];

// Conta do inquilino. O super admin não consome créditos nem pede licença.
const accountItems: MenuItem[] = [
  { title: "Meu Plano", icon: Wallet, id: "my-plan" },
  { title: "Créditos", icon: CreditCard, id: "credits" },
  { title: "Integração", icon: Plug, id: "api" },
];

const adminItems: MenuItem[] = [
  { title: "Clientes", icon: UserCog, id: "users", permission: "tenants.view" },
  { title: "Planos e Licenças", icon: Package, id: "plans", permission: "licenses.view" },
  { title: "Suporte", icon: LifeBuoy, id: "support-admin", permission: "support.view" },
  { title: "Palavras Bloqueadas", icon: ShieldAlert, id: "blocked-keywords", permission: "keywords.manage" },
  { title: "Equipe", icon: Users2, id: "team", permission: "*" },
  { title: "Solicitações LGPD", icon: ScrollText, id: "lgpd-requests", permission: "*" },
];

interface AppSidebarProps {
  activeSection?: string;
  onSectionChange?: (section: string) => void;
  isSuperAdmin?: boolean;
  isStaff?: boolean;
  can?: (permission: string) => boolean;
  brandName?: string;
  brandSlogan?: string;
  brandLogoUrl?: string | null;
}

export function AppSidebar({
  activeSection = "dashboard",
  onSectionChange,
  isSuperAdmin = false,
  isStaff = false,
  can = () => false,
  brandName = "Notify",
  brandSlogan = "SMS Marketing",
  brandLogoUrl = null,
}: AppSidebarProps) {
  // Equipe da plataforma não compra licença; inquilino compra
  // A equipe não compra licença nem gasta crédito próprio, por isso não vê
  // Meu Plano nem Créditos. A Integração é outra coisa: o super admin
  // precisa dela para acompanhar quem ativou a API e apoiar quem integra.
  const contaItems = isStaff
    ? (isSuperAdmin
        ? [{ title: "Integração", icon: Plug, id: "api" }]
        : [])
    : [...accountItems, { title: "Suporte", icon: LifeBuoy, id: "support" }];

  const gestaoItems = adminItems.filter((item) =>
    item.permission === '*' ? isSuperAdmin : can(item.permission ?? ''),
  );

  const systemItems: MenuItem[] = [
    { title: "Configurações", icon: Settings, id: "settings" },
  ];

  const renderGroup = (label: string, items: MenuItem[]) => (
    <SidebarGroup key={label}>
      <SidebarGroupLabel className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map((item) => (
            <SidebarMenuItem key={item.id}>
              <SidebarMenuButton
                onClick={() => onSectionChange?.(item.id)}
                isActive={activeSection === item.id}
                // Recolhido só o ícone aparece; o tooltip devolve o rótulo
                tooltip={item.title}
                className={`w-full justify-start gap-3 rounded-lg px-3 py-2 transition-all ${
                  activeSection === item.id
                    ? "marca-degrade-solida shadow-md"
                    : "text-gray-700 hover:bg-blue-50"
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
    // collapsible="icon" mantém a barra de ícones ao recolher. Com o padrão
    // "offcanvas" a barra inteira saía da tela e o menu sumia.
    <Sidebar collapsible="icon" className="border-r bg-white/90 backdrop-blur-sm">
      {/* Recolhido, a barra tem 48px: o bloco do logo encolhe para 32px e o
          padding cai, senão o quadrado transborda e a borda corta o ícone. */}
      <SidebarHeader className="h-16 justify-center border-b px-3 group-data-[collapsible=icon]:px-2">
        <div className="flex items-center gap-2.5 overflow-hidden group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0">
          {brandLogoUrl ? (
            <img
              src={brandLogoUrl}
              alt={brandName}
              className="h-9 w-9 shrink-0 rounded-xl object-contain"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl marca-degrade-solida">
              <MessageSquare className="h-[18px] w-[18px] text-white" />
            </div>
          )}
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <h2 className="truncate marca-texto-degrade text-base font-bold">
              {brandName}
            </h2>
            <p className="truncate text-[11px] text-muted-foreground">{brandSlogan}</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {renderGroup("PRINCIPAL", operationItems)}
        {contaItems.length > 0 && renderGroup("CONTA", contaItems)}
        {gestaoItems.length > 0 && renderGroup("ADMINISTRAÇÃO", gestaoItems)}
        {renderGroup("SISTEMA", systemItems)}
      </SidebarContent>
    </Sidebar>
  );
}
