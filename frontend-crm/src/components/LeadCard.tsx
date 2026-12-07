import { Lead, KanbanColumn } from "../types/crm";
import { MessageCircle, Calendar, Repeat, Zap } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { LeadActionsMenu } from "./LeadActionsMenu";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { formatAppointmentLabel, formatLastUpdate, isBusinessToday } from "@/lib/leadCardDates";
import { isStopNotification, notificationLabel } from "@/lib/notificationLabels";
import { leadDisplayName } from "@/utils/leadDisplayName";
import { formatLeadOriginLabel } from "@/lib/lead-origin";
import type { SalesFlowPhaseId } from "@/types/agente";
import { SALES_FLOW_PHASE_ID_LABELS, SALES_FLOW_PHASE_COLORS } from "@/types/agente";

// Mapeia lead.category (estado persistido no Kanban) para o phase_id do Fluxo de Venda —
// espelha _ROUTE_TO_PHASE_ID em backend-executors/app/services/decision_engine.py.
const CATEGORY_TO_PHASE_ID: Record<string, SalesFlowPhaseId> = {
  "qualification":    "p1",
  "apresentation":    "p2",
  "pre-agendamento":  "p3a",
  "pre_agendamento":  "p3a",
  "agendamento":      "p3b",
  "follow-up":        "p4",
  "follow_up":        "p4",
  "closing":          "p5",
};

// Barra de etapas do Fluxo de Venda — concluídas vêm de leads.phases_triggered (ou da posição
// na sequência) e a atual de lead.category. Só aparece quando o lead está numa etapa do agente.
function SalesFlowProgress({ lead, phaseSequence }: { lead: Lead; phaseSequence: SalesFlowPhaseId[] }) {
  const currentPhaseId = CATEGORY_TO_PHASE_ID[lead.category];
  const currentIndex = currentPhaseId ? phaseSequence.indexOf(currentPhaseId) : -1;
  if (currentIndex < 0) return null;

  const triggered = new Set(lead.phasesTriggered ?? []);

  return (
    <div className="space-y-1" title={`Etapa atual: ${SALES_FLOW_PHASE_ID_LABELS[currentPhaseId]}`}>
      <div className="flex gap-1" aria-hidden="true">
        {phaseSequence.map((phaseId, i) => {
          const isCurrent = i === currentIndex;
          const isDone = triggered.has(phaseId) || i < currentIndex;
          return (
            <span
              key={phaseId}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                !isCurrent && (isDone ? "bg-muted-foreground" : "bg-border")
              )}
              style={isCurrent ? { backgroundColor: SALES_FLOW_PHASE_COLORS[phaseId] } : undefined}
            />
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Etapa {currentIndex + 1} de {phaseSequence.length}
        <span className="sr-only">: {SALES_FLOW_PHASE_ID_LABELS[currentPhaseId]}</span>
      </p>
    </div>
  );
}

const FOLLOWUP_VARIANT_LABELS: Record<string, string> = {
  cart_recovery: "Carrinho",
  hybrid_scheduler: "Híbrido",
  sdr_scheduler: "SDR",
};

// O cartão inteiro é arrastável (rato, toque e teclado): os controlos dentro dele não o podem iniciar.
const stopCardEvent = (e: React.SyntheticEvent) => e.stopPropagation();
const isolateFromDrag = {
  onPointerDown: stopCardEvent,
  onMouseDown: stopCardEvent,
  onTouchStart: stopCardEvent,
  onKeyDown: stopCardEvent,
};

interface LeadCardProps {
  lead: Lead;
  columns: KanbanColumn[];
  archivedColumns: KanbanColumn[];
  onMoveLead: (leadId: string, newCategory: string) => void;
  onArchiveLead: (leadId: string, archiveCategory: string) => void;
  onScheduleMeeting: (leadId: string) => void;
  onRescheduleMeeting: (lead: Lead) => void;
  onCancelMeeting: (lead: Lead) => void;
  onOpenCard: (leadId: string) => void;
  onDeleteLead: (leadId: string) => Promise<void>;
  notificationTypes?: string[];
  /** Abre o cartão na conversa e dá os avisos desse tipo como vistos. */
  onOpenAlert: (leadId: string, type: string) => void;
  businessTimezone: string;
  phaseSequence?: SalesFlowPhaseId[];
}

export function LeadCard({
  lead,
  columns,
  archivedColumns,
  onMoveLead,
  onArchiveLead,
  onScheduleMeeting,
  onRescheduleMeeting,
  onCancelMeeting,
  onOpenCard,
  onDeleteLead,
  notificationTypes = [],
  onOpenAlert,
  businessTimezone,
  phaseSequence = [],
}: LeadCardProps) {
  const navigate = useNavigate();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: lead.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
  };

  const handleNotificationClick = (e: React.MouseEvent, type: string) => {
    e.stopPropagation();
    if (type === "followup_paused_by_reply") {
      navigate(`/follow-ups?leadId=${lead.id}`);
      return;
    }
    onOpenAlert(lead.id, type);
  };

  const nextActionDate = lead.nextScheduledAction?.date;
  const isNextActionToday = !!nextActionDate && isBusinessToday(nextActionDate, businessTimezone);
  const followup = lead.category === "follow-up" ? lead.followup_contract : null;

  const handleWhatsAppClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const phoneNumber = lead.phone.replace(/\D/g, '');
    const message = `Olá ${lead.contactName}, tudo bem? Entrando em contato pelo CRM.`;
    window.open(`https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`, '_blank');
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => !isDragging && onOpenCard(lead.id)}
      className="lead-card relative p-4 mb-3 space-y-3 cursor-grab active:cursor-grabbing hover:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0 space-y-1">
          <h4
            className="font-semibold text-foreground text-base leading-snug line-clamp-2 [overflow-wrap:anywhere]"
            title={leadDisplayName(lead)}
          >
            {leadDisplayName(lead)}
          </h4>
          {lead.collabMonitorInstanceId && (
            <span
              title="Lead vindo do WhatsApp monitorado de um colaborador — sem IA respondendo"
              className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 border border-sky-500/40"
            >
              Monitorado
            </span>
          )}
        </div>
        <div className="flex items-center shrink-0" onKeyDown={stopCardEvent}>
          <button
            type="button"
            onClick={handleWhatsAppClick}
            {...isolateFromDrag}
            className="text-success hover:text-success/80 transition-colors p-2 hover:bg-success/10 rounded"
            title="Enviar WhatsApp"
            aria-label="Enviar WhatsApp"
          >
            <MessageCircle className="w-4 h-4" />
          </button>
          <LeadActionsMenu
            lead={lead}
            columns={columns}
            archivedColumns={archivedColumns}
            onMoveLead={onMoveLead}
            onArchiveLead={onArchiveLead}
            onScheduleMeeting={onScheduleMeeting}
            onRescheduleMeeting={onRescheduleMeeting}
            onCancelMeeting={onCancelMeeting}
            onOpenCard={onOpenCard}
            onDeleteLead={onDeleteLead}
          />
        </div>
      </div>

      {(notificationTypes.length > 0 || nextActionDate || followup) && (
        <div className="space-y-1.5 text-sm">
          {notificationTypes.map((type) => (
            <button
              key={type}
              type="button"
              onClick={(e) => handleNotificationClick(e, type)}
              {...isolateFromDrag}
              className={cn(
                "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-medium text-foreground transition-colors",
                isStopNotification(type) ? "bg-destructive/20 hover:bg-destructive/30" : "bg-warning/20 hover:bg-warning/30"
              )}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              {notificationLabel(type)}
            </button>
          ))}

          {nextActionDate && (
            <p
              className={cn(
                "flex items-center gap-2",
                isNextActionToday ? "font-medium text-foreground" : "text-muted-foreground"
              )}
            >
              <Calendar className={cn("w-3.5 h-3.5 shrink-0", isNextActionToday && "text-primary")} />
              Compromisso {formatAppointmentLabel(nextActionDate, businessTimezone)}
            </p>
          )}

          {followup && (
            <p
              className="flex items-center gap-2 text-muted-foreground"
              title={FOLLOWUP_VARIANT_LABELS[followup.followup_variant]}
            >
              <Repeat className="w-3.5 h-3.5 shrink-0" />
              Follow-up: {Number(followup.attempts ?? 0)} de {Number(followup.max_attempts ?? 3)} enviados
            </p>
          )}
        </div>
      )}

      <SalesFlowProgress lead={lead} phaseSequence={phaseSequence} />

      {lead.observations && (
        <p className="text-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{lead.observations}</p>
      )}

      <div className="space-y-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
        <p className="tabular-nums">{lead.phone}</p>
        <div className="flex flex-wrap justify-between gap-x-3">
          <span>{formatLeadOriginLabel(lead.origin)}</span>
          <span>Atualizado {formatLastUpdate(lead.lastMovement)}</span>
        </div>
      </div>
    </div>
  );
}
