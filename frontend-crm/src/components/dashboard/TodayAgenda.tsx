import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { AppointmentTimeLabel } from "@/components/AppointmentTimeLabel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import { browserTimezone, useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { appointmentMoments, type AppointmentMoment } from "@/lib/dashboardMetrics";
import { cn } from "@/lib/utils";
import type { Appointment } from "@/types/crm";

const VISIBLE_APPOINTMENTS = 5;

const TYPE_LABELS: Record<Appointment["type"], string> = {
  meeting: "Reunião",
  call: "Ligação",
  "follow-up": "Follow-up",
  presentation: "Apresentação",
};

const OUTCOME_LABELS: Record<NonNullable<Appointment["outcome"]>, string> = {
  completed: "Concluído",
  no_show: "Não compareceu",
  rescheduled: "Remarcado",
};

function describe(appointment: Appointment): { name: string; detail: string } {
  const person = appointment.leadName || appointment.leadCompany;
  const type = appointment.source === "google" ? "Google Calendar" : TYPE_LABELS[appointment.type] ?? "Compromisso";
  if (!person) return { name: appointment.title, detail: type };
  const showTitle = appointment.title && appointment.title !== type && appointment.title !== person;
  return { name: person, detail: showTitle ? appointment.title : type };
}

function StateLabel({ appointment, moment }: { appointment: Appointment; moment: AppointmentMoment }) {
  const outcome =
    (appointment.outcome && OUTCOME_LABELS[appointment.outcome]) ||
    (appointment.status === "completed" ? OUTCOME_LABELS.completed : null);
  if (outcome) return <span className="shrink-0 text-muted-foreground">{outcome}</span>;
  if (moment === "now") return <Badge className="shrink-0">Agora</Badge>;
  if (moment === "next") return <Badge variant="outline" className="shrink-0">Próximo</Badge>;
  return null;
}

interface TodayAgendaProps {
  appointments: Appointment[];
  now: Date;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onNewAppointment: () => void;
  canOpenLead: (leadId: string) => boolean;
  onOpenLead: (leadId: string) => void;
  className?: string;
}

export function TodayAgenda({
  appointments,
  now,
  loading,
  error,
  onRetry,
  onNewAppointment,
  canOpenLead,
  onOpenLead,
  className,
}: TodayAgendaProps) {
  // Com dois fusos a hora ocupa a linha inteira, por isso o nome passa para baixo.
  const showsTwoTimezones = useBusinessTimezone() !== browserTimezone;
  const entries = appointmentMoments(appointments, now);
  // Dia cheio: mostra o que ainda falta, não o que já passou.
  const firstPending = entries.findIndex(({ moment }) => moment !== "past");
  const start =
    entries.length > VISIBLE_APPOINTMENTS
      ? Math.min(firstPending === -1 ? entries.length : firstPending, entries.length - VISIBLE_APPOINTMENTS)
      : 0;
  const visible = entries.slice(start, start + VISIBLE_APPOINTMENTS);
  const hidden = entries.length - visible.length;

  return (
    <DashboardSection
      title="Agenda de hoje"
      action={
        <Button variant="outline" size="sm" className={quietButtonClass} asChild>
          <Link to="/agenda">Ver agenda</Link>
        </Button>
      }
      className={className}
    >
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : error ? (
        <SectionMessage
          action={
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={onRetry}>
              <RefreshCw />
              Tentar de novo
            </Button>
          }
        >
          Não foi possível carregar os compromissos de hoje.
        </SectionMessage>
      ) : entries.length === 0 ? (
        <SectionMessage
          action={
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={onNewAppointment}>
              Marcar compromisso
            </Button>
          }
        >
          Nenhum compromisso para hoje.
        </SectionMessage>
      ) : (
        <>
          <ol className="divide-y divide-border">
            {visible.map(({ appointment, moment }) => {
              const { name, detail } = describe(appointment);
              const { leadId } = appointment;
              const namePosition = showsTwoTimezones ? "block" : "ml-3";
              return (
                <li key={appointment.id} className="flex items-baseline justify-between gap-3 py-3 text-sm first:pt-1">
                  <div className={cn("min-w-0", moment === "past" && "text-muted-foreground")}>
                    <p className="font-medium [overflow-wrap:anywhere]">
                      <AppointmentTimeLabel startTime={appointment.startTime} className="tabular-nums" />
                      {leadId && canOpenLead(leadId) ? (
                        <button
                          type="button"
                          onClick={() => onOpenLead(leadId)}
                          className={cn(
                            namePosition,
                            "rounded-sm text-left underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          )}
                        >
                          {name}
                        </button>
                      ) : (
                        <span className={namePosition}>{name}</span>
                      )}
                    </p>
                    <p className="text-muted-foreground [overflow-wrap:anywhere]">{detail}</p>
                  </div>
                  <StateLabel appointment={appointment} moment={moment} />
                </li>
              );
            })}
          </ol>
          {hidden > 0 && (
            <p className="pt-2 text-sm text-muted-foreground">
              {hidden === 1 ? "Mais 1 compromisso na agenda." : `Mais ${hidden} compromissos na agenda.`}
            </p>
          )}
        </>
      )}
    </DashboardSection>
  );
}
