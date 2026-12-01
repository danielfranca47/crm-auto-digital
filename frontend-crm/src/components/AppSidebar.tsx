import {
  BarChart3,
  Users,
  Search,
  FileSearch,
  Bot,
  LogOut,
  UserCircle,
  CreditCard,
  Gauge,
  Sparkles,
  MessageSquareDot,
  FlaskConical,
  Eye,
  CalendarDays,
  Users2,
  Info,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type SidebarLink = {
  title: string;
  url: string;
  icon: LucideIcon;
  description?: string;
};

const items: SidebarLink[] = [
  { title: "Dashboard", url: "/dashboard", icon: BarChart3 },
  {
    title: "CRM Comercial",
    url: "/",
    icon: Users,
    description:
      "Veja todos os seus contatos organizados por etapa da venda, do primeiro contato até virar cliente. Arraste os cartões para mudar de etapa.",
  },
  {
    title: "Agenda",
    url: "/agenda",
    icon: CalendarDays,
    description:
      "Seus compromissos por mês, semana ou dia. Se conectar o Google Calendar, os eventos dele também aparecem aqui.",
  },
  {
    title: "Follow-ups",
    url: "/follow-ups",
    icon: MessageSquareDot,
    description:
      "Mensagens programadas para retomar a conversa com quem parou de responder. Você pode editar, pausar ou encerrar cada uma.",
  },
  {
    title: "Prospecção",
    url: "/prospeccao",
    icon: Search,
    description:
      "Comece a conversa com novos contatos por e-mail, WhatsApp ou ligação, um a um ou vários de uma vez.",
  },
  {
    title: "Assistente IA",
    url: "/assistente-ia",
    icon: Bot,
    description:
      "Envie uma planilha de contatos e transforme cada linha em um cartão do CRM. A IA também pode escrever as mensagens para você.",
  },
  {
    title: "Pesquisa",
    url: "/pesquisa",
    icon: FileSearch,
    description:
      "Histórico das empresas abordadas pelo app Gerador de Leads: quem recebeu mensagem, quem falhou e quem está na fila.",
  },
  {
    title: "Playground IA",
    url: "/playground",
    icon: FlaskConical,
    description:
      "Converse com o seu agente como se fosse um cliente e veja como ele responde. É só um teste: nenhum cliente recebe mensagem.",
  },
];

const accountItems: SidebarLink[] = [
  {
    title: "Identidade do Agente",
    url: "/ai-profile",
    icon: Sparkles,
    description:
      "Configure o seu agente: quem ele é, como fala, o que vende, o que pergunta e o que precisa saber.",
  },
  { title: "Minha conta", url: "/minha-conta", icon: UserCircle },
  { title: "Uso do plano", url: "/uso-do-plano", icon: Gauge },
  { title: "Assinatura", url: "/assinatura", icon: CreditCard },
];

const SPY_AGENT_DESCRIPTION =
  "Observa suas conversas reais no WhatsApp por alguns dias e depois sugere como configurar o seu agente.";
const MONITORING_DESCRIPTION =
  "Acompanhe as conversas de WhatsApp da sua equipe e veja quem está sem resposta. Aqui a IA só observa, nunca responde.";

const keepTooltipOpen = (event: React.SyntheticEvent) => event.preventDefault();

/** Ícone de info ao lado do link: fica fora dele para não mudar de página ao ser tocado. */
function InfoHint({ title, description }: { title: string; description: string }) {
  const { isMobile } = useSidebar();

  const trigger = (
    <SidebarMenuAction
      type="button"
      aria-label={`O que é ${title}?`}
      className="text-muted-foreground hover:text-primary focus-visible:text-primary [&>svg]:size-3.5"
    >
      <Info />
    </SidebarMenuAction>
  );

  // O tooltip do Radix não abre ao toque, por isso no telemóvel a explicação usa um popover.
  if (isMobile) {
    return (
      <Popover>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent side="bottom" align="end" collisionPadding={12} className="w-64 p-3 text-sm">
          {description}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild onPointerDown={keepTooltipOpen} onClick={keepTooltipOpen}>
        {trigger}
      </TooltipTrigger>
      <TooltipPrimitive.Portal>
        <TooltipContent
          side="right"
          collisionPadding={12}
          onPointerDownOutside={(event) => event.preventDefault()}
          className="max-w-64 leading-relaxed"
        >
          {description}
        </TooltipContent>
      </TooltipPrimitive.Portal>
    </Tooltip>
  );
}

export function AppSidebar() {
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const { data: spySession } = useQuery({
    queryKey: ["spy-agent-session"],
    queryFn: () => api.spyAgent.getSession(),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const spyStatus = (spySession as any)?.status;
  const spyDaysRemaining = (spySession as any)?.days_remaining;

  const spyBadge =
    spyStatus === "completed"
      ? { label: "Novo", className: "bg-green-500 text-white" }
      : spyStatus === "observing" && spyDaysRemaining != null
      ? { label: `${spyDaysRemaining}d`, className: "bg-blue-500 text-white" }
      : spyStatus === "analyzing"
      ? { label: "...", className: "bg-primary text-primary-foreground" }
      : null;

  const { setOpenMobile } = useSidebar();
  const closeMobileMenu = () => setOpenMobile(false);

  const { pathname } = useLocation();
  const currentPath = pathname.replace(/\/+$/, "") || "/";

  // As classes vão em texto no botão: com `asChild`, uma função em `className` não é executada.
  const buttonProps = (title: string, url?: string) => {
    const isActive = url === currentPath;
    return {
      isActive,
      tooltip: title,
      className: isActive ? "bg-muted text-primary" : "hover:bg-muted/50",
    };
  };

  async function onLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await api.auth.logout();
    } catch {
      // mesmo se falhar, seguimos para tela de login
    } finally {
      navigate("/login", { replace: true });
      setLoggingOut(false);
    }
  }

  return (
    <Sidebar collapsible="icon">
      {/* No telemóvel o painel fica sem fundo: o `bg-sidebar` do componente não tem token definido. */}
      <SidebarContent className="bg-background">
        <SidebarGroup>
          <SidebarGroupLabel>Navegação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild {...buttonProps(item.title, item.url)}>
                    <NavLink to={item.url} end onClick={closeMobileMenu}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </NavLink>
                  </SidebarMenuButton>
                  {item.description && <InfoHint title={item.title} description={item.description} />}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Automação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild {...buttonProps("Agente Espião", "/spy-agent")}>
                  <NavLink to="/spy-agent" end onClick={closeMobileMenu}>
                    <Eye className="h-4 w-4" />
                    <span className="flex-1">Agente Espião</span>
                    {spyBadge && (
                      <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${spyBadge.className}`}>
                        {spyBadge.label}
                      </span>
                    )}
                  </NavLink>
                </SidebarMenuButton>
                <InfoHint title="Agente Espião" description={SPY_AGENT_DESCRIPTION} />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild {...buttonProps("Monitoramento", "/monitoramento")}>
                  <NavLink to="/monitoramento" end onClick={closeMobileMenu}>
                    <Users2 className="h-4 w-4" />
                    <span className="flex-1">Monitoramento</span>
                  </NavLink>
                </SidebarMenuButton>
                <InfoHint title="Monitoramento" description={MONITORING_DESCRIPTION} />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Conta</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {accountItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild {...buttonProps(item.title, item.url)}>
                    <NavLink to={item.url} end onClick={closeMobileMenu}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </NavLink>
                  </SidebarMenuButton>
                  {item.description && <InfoHint title={item.title} description={item.description} />}
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <SidebarMenuButton onClick={onLogout} disabled={loggingOut} {...buttonProps("Sair")}>
                  <LogOut className="h-4 w-4" />
                  <span>{loggingOut ? "Saindo..." : "Sair"}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
