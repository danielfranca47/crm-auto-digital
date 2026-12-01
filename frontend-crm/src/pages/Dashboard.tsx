import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatInTimeZone } from "date-fns-tz";
import { AlertCircle, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import { SpyAgentObservationWidget } from "@/components/agente/SpyAgentObservationWidget";
import { AgentOverview } from "@/components/dashboard/AgentOverview";
import { AgentSetup } from "@/components/dashboard/AgentSetup";
import { AttentionList } from "@/components/dashboard/AttentionList";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { LeadsByStage } from "@/components/dashboard/LeadsByStage";
import { TodayAgenda } from "@/components/dashboard/TodayAgenda";
import { LeadCardDialog } from "@/components/LeadCardDialog";
import { ScheduleAppointmentDialog } from "@/components/ScheduleAppointmentDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLeads } from "@/contexts/LeadsContext";
import { useTheme } from "@/contexts/ThemeContext";
import { retryServerErrors, useAgentStatus } from "@/hooks/useAgentStatus";
import { useAppointments } from "@/hooks/useAppointments";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { useNotifications } from "@/hooks/useNotifications";
import { useToast } from "@/hooks/use-toast";
import { agentSetup, agentStatus, groupNotifications, summarizeLeads } from "@/lib/dashboardMetrics";
import { getBusinessDayBounds, toBusinessTimezoneDate } from "@/lib/timezone";
import { api, type SpyAgentSession } from "@/services/api";
import type { Lead } from "@/types/crm";

/** Hora atual, atualizada a cada minuto: marca o próximo compromisso e vira o dia com a página aberta. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const intervalId = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(intervalId);
  }, []);
  return now;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const Dashboard = () => {
  const now = useNow();
  const { theme, toggleTheme } = useTheme();
  const businessTimezone = useBusinessTimezone();
  const { toast } = useToast();
  const { columns, archivedColumns, prospectionColumns, leadsError, reloadAllLeads, updateLead, deleteLead } =
    useLeads();
  // Data fixada ao abrir: uma data nova a cada render reiniciaria o formulário a meio do preenchimento.
  const [newAppointmentDate, setNewAppointmentDate] = useState<Date | null>(null);
  const openNewAppointment = () => setNewAppointmentDate(toBusinessTimezoneDate(new Date(), businessTimezone));

  // ── Leads ──
  const leadsLoaded = columns.length > 0;
  const leadsLoading = !leadsLoaded && !leadsError;
  const summary = useMemo(() => summarizeLeads(columns, archivedColumns, now), [columns, archivedColumns, now]);
  const leadsById = useMemo(() => {
    const leads = [...columns, ...archivedColumns, ...prospectionColumns].flatMap((column) => column.leads as Lead[]);
    return new Map(leads.map((lead) => [lead.id, lead]));
  }, [columns, archivedColumns, prospectionColumns]);

  // Cópia do lead ao abrir, como no Kanban: o objeto do contexto muda a cada polling.
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const canOpenLead = (leadId: string) => leadsById.has(leadId);
  const openLead = (leadId: string) => {
    leadOpenerRef.current = document.activeElement as HTMLElement | null;
    setSelectedLead(leadsById.get(leadId) ?? null);
  };
  // O diálogo não tem um DialogTrigger, por isso o Radix não devolve o foco a quem o abriu.
  const leadOpenerRef = useRef<HTMLElement | null>(null);
  const closeLead = () => {
    setSelectedLead(null);
    setTimeout(() => leadOpenerRef.current?.isConnected && leadOpenerRef.current.focus(), 0);
  };

  const handleUpdateLead = (leadId: string, updates: Partial<Lead>) => {
    updateLead(leadId, updates);
    setSelectedLead((lead) => (lead?.id === leadId ? { ...lead, ...updates } : lead));
  };

  const handleDeleteLead = async (leadId: string) => {
    try {
      await deleteLead(leadId);
      setSelectedLead(null);
      toast({ title: "Lead excluído" });
    } catch (error) {
      toast({
        title: "Erro ao excluir lead",
        description: error instanceof Error ? error.message : "Não foi possível excluir o lead.",
        variant: "destructive",
      });
    }
  };

  // ── Agente ──
  const profileQuery = useQuery({
    queryKey: ["ai-profile-me"],
    queryFn: () => api.core.getAiProfileMe(),
    retry: retryServerErrors,
  });
  const configQuery = useQuery({
    queryKey: ["agent-config"],
    queryFn: () => api.agente.getConfig(),
    retry: retryServerErrors,
  });
  const setupGroups = useMemo(
    () => (profileQuery.data && configQuery.data ? agentSetup(profileQuery.data, configQuery.data) : []),
    [profileQuery.data, configQuery.data]
  );
  const { whatsapp, replies } = useAgentStatus();

  const { data: spySession } = useQuery<SpyAgentSession | null>({
    queryKey: ["spy-agent-session"],
    queryFn: () => api.spyAgent.getSession(),
    staleTime: 60_000,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "observing" || status === "analyzing" ? 30_000 : false;
    },
  });
  const showSpyWidget = !!spySession && ["observing", "analyzing", "completed"].includes(spySession.status);

  // ── Avisos ──
  const {
    notifications,
    isPending: notificationsLoading,
    isError,
    refetch: refetchNotifications,
    markManyRead,
  } = useNotifications();
  // Com avisos já carregados, uma falha do polling não apaga a lista.
  const notificationsError = isError && notifications.length === 0;
  const attentionItems = useMemo(() => groupNotifications(notifications, leadsById), [notifications, leadsById]);

  const markSeen = async (notificationIds: number[]) => {
    try {
      await markManyRead(notificationIds);
      return true;
    } catch {
      toast({ title: "Não foi possível marcar como visto", description: "Tente de novo.", variant: "destructive" });
      return false;
    }
  };

  // ── Agenda ──
  const businessDay = formatInTimeZone(now, businessTimezone, "yyyy-MM-dd");
  const todayRange = useMemo(() => {
    const { start, end } = getBusinessDayBounds(toBusinessTimezoneDate(new Date(), businessTimezone), businessTimezone);
    return { start: start.toISOString(), end: end.toISOString() };
    // businessDay: recalcula os limites quando o dia vira no fuso do negócio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessDay, businessTimezone]);
  const appointmentsQuery = useAppointments(todayRange);
  const todayAppointments = useMemo(() => {
    const today = toBusinessTimezoneDate(now, businessTimezone);
    return (appointmentsQuery.data ?? []).filter((appointment) => {
      if (appointment.status === "canceled") return false;
      // Leads do Playground não vêm na lista de leads; sem a lista não dá para os separar.
      const belongsToLead = !appointment.leadId || !leadsLoaded || leadsById.has(String(appointment.leadId));
      return belongsToLead && isSameDay(toBusinessTimezoneDate(appointment.startTime, businessTimezone), today);
    });
  }, [appointmentsQuery.data, leadsById, leadsLoaded, businessTimezone, now]);
  const appointmentsLoading = appointmentsQuery.isPending || leadsLoading;
  const appointmentsError = appointmentsQuery.isError && !appointmentsQuery.data;

  const leadFigure = (value: number) => (leadsLoaded ? value : null);
  const themeLabel = theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro";

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {capitalize(formatInTimeZone(now, businessTimezone, "EEEE, d 'de' MMMM", { locale: ptBR }))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={openNewAppointment}>
            <Plus />
            Novo compromisso
          </Button>
          <Button
            onClick={toggleTheme}
            variant="outline"
            size="sm"
            className={quietButtonClass}
            title={themeLabel}
            aria-label={themeLabel}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
        </div>
      </header>

      {leadsError && (
        <Alert variant="destructive" className="text-foreground">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>
            {leadsLoaded ? "Os leads podem estar desatualizados" : "Não foi possível carregar os leads"}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{leadsError}</span>
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={() => reloadAllLeads()}>
              <RefreshCw />
              Tentar de novo
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {showSpyWidget && <SpyAgentObservationWidget session={spySession} />}

      <AgentOverview
        name={profileQuery.data?.name ?? null}
        brandName={profileQuery.data?.brand_name ?? null}
        profileLoading={profileQuery.isPending}
        status={agentStatus(whatsapp, replies)}
        statusLoading={whatsapp === "loading" || replies === "loading"}
        figures={[
          { label: "Leads em andamento", value: leadFigure(summary.inProgress), loading: leadsLoading },
          { label: "Novos nos últimos 7 dias", value: leadFigure(summary.newLast7Days), loading: leadsLoading },
          { label: "Clientes", value: leadFigure(summary.clients), loading: leadsLoading },
          {
            label: "Compromissos hoje",
            value: appointmentsError ? null : todayAppointments.length,
            loading: appointmentsLoading && !appointmentsError,
          },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-5">
        <AttentionList
          className="xl:col-span-3"
          items={attentionItems}
          loading={notificationsLoading}
          error={notificationsError}
          onRetry={() => refetchNotifications()}
          canOpenLead={canOpenLead}
          onOpenLead={openLead}
          onMarkSeen={markSeen}
        />
        <TodayAgenda
          className="xl:col-span-2"
          appointments={todayAppointments}
          now={now}
          loading={appointmentsLoading && !appointmentsError}
          error={appointmentsError}
          onRetry={() => appointmentsQuery.refetch()}
          onNewAppointment={openNewAppointment}
          canOpenLead={canOpenLead}
          onOpenLead={openLead}
        />
        <LeadsByStage
          className="xl:col-span-3"
          summary={summary}
          loading={leadsLoading}
          error={!leadsLoaded && !!leadsError}
        />
        <AgentSetup
          className="xl:col-span-2"
          groups={setupGroups}
          loading={profileQuery.isPending || configQuery.isPending}
          error={setupGroups.length === 0 && (profileQuery.isError || configQuery.isError)}
          onRetry={() => {
            profileQuery.refetch();
            configQuery.refetch();
          }}
        />
      </div>

      <LeadCardDialog
        lead={selectedLead}
        isOpen={selectedLead !== null}
        onClose={closeLead}
        onUpdateLead={handleUpdateLead}
        onDeleteLead={handleDeleteLead}
      />

      <ScheduleAppointmentDialog
        open={newAppointmentDate !== null}
        onOpenChange={(open) => !open && setNewAppointmentDate(null)}
        initialDate={newAppointmentDate ?? undefined}
        onSuccess={() => appointmentsQuery.refetch()}
      />
    </div>
  );
};

export default Dashboard;
