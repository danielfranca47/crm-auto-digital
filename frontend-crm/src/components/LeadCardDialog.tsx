import { Lead, LeadStatus, Appointment } from "../types/crm";
import { QualificationField } from "../types/agente";
import { LEAD_DIRECTION_OPTIONS, formatLeadOriginLabel } from "@/lib/lead-origin";
import { AlertTriangle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Textarea } from "./ui/textarea";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ScheduleAppointmentDialog } from "./ScheduleAppointmentDialog";
import { AppointmentTimeLabel } from "./AppointmentTimeLabel";
import { LeadConversation } from "./LeadConversation";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { ARCHIVED_COLUMNS, KANBAN_COLUMNS } from "@/data/mockData";
import { useLeadAppointments, useCancelAppointment } from "@/hooks/useAppointments";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { useToast } from "@/hooks/use-toast";
import { useLeads } from "@/contexts/LeadsContext";
import { formatAppointmentLabel, formatLastUpdate, parseUtcTimestamp } from "@/lib/leadCardDates";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { api, FollowUpContract, BackfillTurn } from "@/services/api";

interface LeadCardDialogProps {
  lead: Lead | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateLead?: (leadId: string, updates: Partial<Lead>) => void;
  onDeleteLead?: (leadId: string) => Promise<void>;
  /** Mostra a conversa no topo (cartão aberto a partir de um aviso). */
  showConversation?: boolean;
}

// ─── Textos e cores ───────────────────────────────────────────

/** Nome e cor da etapa: os mesmos das colunas do Kanban. */
const STAGE_LOOKUP = new Map<string, { label: string; color: string }>(
  [...KANBAN_COLUMNS, ...ARCHIVED_COLUMNS].map((column) => [column.id, { label: column.title, color: column.color }])
);

/** Etapas que não são colunas do Kanban (só existem na página Prospecção). */
const STAGE_FALLBACK: Partial<Record<LeadStatus, string>> = {
  "in-progress": "Em andamento",
};

function stageOf(category: string): { label: string; color: string } {
  return (
    STAGE_LOOKUP.get(category) ?? {
      label: STAGE_FALLBACK[category as LeadStatus] ?? category,
      color: "#64748b",
    }
  );
}

/** Data e hora dos compromissos, no fuso do negócio (AppointmentTimeLabel). */
const APPOINTMENT_TIME_FORMAT = "dd/MM/yyyy 'às' HH:mm";

const appointmentTypeLabels = {
  meeting: "Reunião",
  call: "Ligação",
  "follow-up": "Follow-up",
  presentation: "Apresentação",
} as const;

type DotTone = "success" | "warning" | "destructive" | "primary" | "info" | "muted";

const DOT_TONE_CLASSES: Record<DotTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  primary: "bg-primary",
  info: "bg-info",
  muted: "bg-muted-foreground",
};

/** Com resultado registado, o selo mostra só o resultado: marcar falta também grava o estado "concluído". */
const appointmentOutcomeChips = {
  completed: { label: "Realizado", tone: "success" },
  no_show: { label: "Não compareceu", tone: "destructive" },
  rescheduled: { label: "Reagendado", tone: "primary" },
} as const;

/** Compromissos que já passaram e ainda não têm resultado. */
const pastStatusChips = {
  pending: { label: "Sem resultado", tone: "warning" },
  completed: { label: "Concluído", tone: "success" },
  canceled: { label: "Cancelado", tone: "muted" },
} as const;

// Estados que o backend grava (services/followup_state.py); "done" e "cancelled" são de contratos antigos.
const FOLLOWUP_STATUS_CHIPS: Record<string, { label: string; tone: DotTone }> = {
  active: { label: "Ativo", tone: "success" },
  paused: { label: "Pausado", tone: "warning" },
  manually_paused: { label: "Pausado por você", tone: "warning" },
  closed: { label: "Encerrado", tone: "muted" },
  done: { label: "Concluído", tone: "info" },
  cancelled: { label: "Cancelado", tone: "muted" },
};

// Mesmas palavras da página Follow-ups (lib/followups.ts).
const FOLLOWUP_VARIANT_LABELS: Record<string, string> = {
  cart_recovery: "Carrinho abandonado",
  client_checkin: "Check-in de cliente",
};

const STOP_REASON_LABELS: Record<string, string> = {
  inbound_reply:        "Lead respondeu",
  max_attempts_reached: "Todas as mensagens foram enviadas",
  manual_cancel:        "Cancelado por você",
  deal_closed:          "Negócio fechado",
  explicit_rejection:   "Lead recusou ou foi desqualificado",
  handoff_human:        "Bot desligado neste lead",
};

const MESSAGE_CHANNEL_LABELS: Record<string, string> = {
  email: "E-mail",
  instagram: "Instagram",
  call: "Ligação",
};

// O `hover` padrão das variantes ghost/outline usa o verde do tema escuro.
const destructiveGhostClass = "text-destructive hover:bg-destructive/10 hover:text-destructive";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// ─── Peças de apresentação ────────────────────────────────────

/** Selo de estado: a cor fica só no ponto, o texto mantém o contraste nos dois temas. */
function DotChip({ tone, color, children }: { tone?: DotTone; color?: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-foreground">
      <span
        aria-hidden="true"
        className={cn("h-2 w-2 shrink-0 rounded-full", tone && DOT_TONE_CLASSES[tone])}
        style={color ? { backgroundColor: color } : undefined}
      />
      {children}
    </span>
  );
}

function SectionTitle({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-base font-semibold leading-tight">{title}</h3>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

/** Campo da ficha em leitura: rótulo pequeno por cima do valor. */
function ViewField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function EmptyValue({ children = "Não informado" }: { children?: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

/** Linha "rótulo: valor"; o `dl` que a contém define as duas colunas. */
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function FollowUpContractSummary({ contract, timeZone }: { contract: FollowUpContract; timeZone: string }) {
  // "Apenas registrar" fica parado desde o início: não é uma pausa e nada é enviado.
  const registerOnly = contract.status === "manually_paused" && contract.stop_reason === "register_only";
  const status: { label: string; tone: DotTone } = registerOnly
    ? { label: "Só registrado", tone: "muted" }
    : FOLLOWUP_STATUS_CHIPS[contract.status] ?? { label: contract.status, tone: "muted" };
  const variantLabel = contract.followup_variant ? FOLLOWUP_VARIANT_LABELS[contract.followup_variant] : undefined;

  // As datas do contrato vêm em UTC sem fuso: a mesma leitura da página Follow-ups.
  const when = (iso: string | null | undefined) =>
    iso ? capitalize(formatAppointmentLabel(parseUtcTimestamp(iso), timeZone)) : null;

  const lastSent = when(contract.last_followup_at);
  const next = contract.status === "active" ? when(contract.next_followup_at) : null;
  const stopReason =
    contract.stop_reason && !registerOnly
      ? STOP_REASON_LABELS[contract.stop_reason] ?? contract.stop_reason
      : null;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <DotChip tone={status.tone}>{status.label}</DotChip>
        {variantLabel && <span className="text-muted-foreground">{variantLabel}</span>}
        <span className="flex items-center gap-2">
          {contract.attempts} de {contract.max_attempts} mensagens enviadas
          <span className="flex gap-1" aria-hidden="true">
            {Array.from({ length: contract.max_attempts }).map((_, i) => (
              <span
                key={i}
                className={cn("h-1.5 w-4 rounded-full", i < contract.attempts ? "bg-primary" : "bg-border")}
              />
            ))}
          </span>
        </span>
      </div>

      {(lastSent || next || stopReason) && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          {lastSent && <InfoRow label="Última enviada">{lastSent}</InfoRow>}
          {next && <InfoRow label="Próxima">{next}</InfoRow>}
          {stopReason && <InfoRow label="Motivo da parada">{stopReason}</InfoRow>}
        </dl>
      )}

      {contract.operator_note && (
        <div className="space-y-0.5">
          <p className="text-muted-foreground">Sua observação</p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{contract.operator_note}</p>
        </div>
      )}
    </div>
  );
}

/** Wrapper sem hooks — evita o erro de Hooks. */
export function LeadCardDialog({
  lead,
  isOpen,
  onClose,
  onUpdateLead,
  onDeleteLead,
  showConversation,
}: LeadCardDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {isOpen && lead ? (
        <LeadCardDialogBody
          lead={lead}
          isOpen={isOpen}
          onClose={onClose}
          onUpdateLead={onUpdateLead}
          onDeleteLead={onDeleteLead}
          showConversation={showConversation}
        />
      ) : null}
    </Dialog>
  );
}

/** Body com os hooks — só é montado quando isOpen && lead. */
function LeadCardDialogBody({
  lead,
  onClose,
  onUpdateLead,
  onDeleteLead,
  showConversation,
}: LeadCardDialogProps & { lead: Lead }) {
  const navigate = useNavigate();
  const [isEditing, setIsEditing] = useState(false);
  const [editedLead, setEditedLead] = useState<Lead | null>(null);
  const { toast } = useToast();

  // Contexto + fallback no-op
  const leadsCtx = useLeads();
  const setLeadNextAction =
    ((leadsCtx as any)?.setLeadNextAction as ((leadId: string, next?: any) => void) | undefined) ??
    (() => {});

  const cancelAppointment = useCancelAppointment();
  const businessTimezone = useBusinessTimezone();
  const [isScheduleDialogOpen, setIsScheduleDialogOpen] = useState(false);
  const [appointmentToEdit, setAppointmentToEdit] = useState<Appointment | null>(null);
  const [rescheduleOutcomeId, setRescheduleOutcomeId] = useState<string | null>(null);
  const [showDisableModal, setShowDisableModal] = useState(false);
  const [showReactivateWarningModal, setShowReactivateWarningModal] = useState(false);
  const [disableAware, setDisableAware] = useState(false);
  const [reactivateAware, setReactivateAware] = useState(false);
  const [showOptOutModal, setShowOptOutModal] = useState(false);
  const [optOutAware, setOptOutAware] = useState(false);
  const queryClient = useQueryClient();
  const [qualifFields, setQualifFields] = useState<Record<string, string>>({});
  const [aiQualFields, setAiQualFields] = useState<QualificationField[]>([]);
  const [isEditingQualif, setIsEditingQualif] = useState(false);
  const [editingQualif, setEditingQualif] = useState<Record<string, string>>({});
  const [hasExistingMessages, setHasExistingMessages] = useState<boolean | null>(null);
  const [backfillTurns, setBackfillTurns] = useState<BackfillTurn[]>([
    { sender: "lead", body: "" },
    { sender: "me", body: "" },
  ]);
  const [isSavingBackfill, setIsSavingBackfill] = useState(false);
  // Área que rola: ao começar a editar, volta ao topo, onde estão os campos.
  const bodyRef = useRef<HTMLDivElement>(null);

  // Carrega compromissos do lead (rota: GET /leads/{id}/appointments)
  const leadId = lead?.id;

  const {
    data: appointments = [],
    isLoading: isLoadingAppointments,
    isError: appointmentsError,
    refetch: refetchAppointments,
  } = useLeadAppointments(leadId, { enabled: !!leadId });

  // Refetch ao abrir
  useEffect(() => {
    refetchAppointments();
  }, [refetchAppointments]);

  // Carga dos critérios de qualificação e campos do AI Profile
  // + polling leve: reflete campos capturados pelo bot em segundo plano sem precisar
  // fechar/reabrir o dialog. Pausa enquanto o usuário está editando manualmente (evita
  // trocar o "salvo" por baixo dele no meio de uma edição).
  useEffect(() => {
    if (!lead?.id) return;

    const loadQualification = () => {
      if (isEditingQualif) return;
      void Promise.all([
        api.getLeadQualificationFields(Number(lead.id)),
        api.core.getAiProfileMe(),
      ]).then(([qRes, profileRes]) => {
        setQualifFields((qRes as any)?.fields ?? {});
        setAiQualFields((profileRes as any)?.qualification_fields ?? []);
      });
    };

    loadQualification();
    const intervalId = setInterval(loadQualification, 15_000);
    return () => clearInterval(intervalId);
    // isEditingQualif nas deps é proposital: recria o efeito (e o closure de
    // loadQualification) sempre que a edição começa/termina, evitando que o guard acima
    // fique preso num valor antigo de isEditingQualif dentro do setInterval.
  }, [lead?.id, isEditingQualif]);

  // Detecta se o lead já tem mensagens reais (habilita/oculta o backfill manual)
  useEffect(() => {
    if (!lead?.id) return;
    let cancelled = false;
    api.assistenteIA.mensagens(Number(lead.id), true).then((res) => {
      if (!cancelled) setHasExistingMessages((res.messages?.length ?? 0) > 0);
    }).catch(() => {
      if (!cancelled) setHasExistingMessages(null);
    });
    return () => {
      cancelled = true;
    };
  }, [lead?.id]);

  // Pedido de paragem em vigor: vale mesmo que outro caminho tenha voltado a ligar o bot
  const { data: optOut } = useQuery({
    queryKey: ["lead-opt-out", leadId],
    queryFn: () => api.getLeadOptOut(leadId!),
    enabled: !!leadId,
    refetchInterval: 15_000,
  });
  const isOptedOut = !!optOut?.opted_out;

  // Mensagens WhatsApp para histórico de follow-up
  const { data: messagesData } = useQuery({
    queryKey: ["lead-messages", leadId],
    queryFn: () => api.assistenteIA.mensagens(leadId!, false),
    enabled: !!leadId && !!lead.followup_contract,
    staleTime: 60_000,
  });

  const asDate = (iso: string) => new Date(iso);
  const isActiveStatus = (s?: string | null) =>
    ["pending"].includes(String(s));

  // Itens futuros **não cancelados**
  const upcomingAppointments = useMemo(() => {
    const nowTs = Date.now();

    return appointments
      .filter((a) => {
        if (a.status === "canceled") return false;
        if (!isActiveStatus(a.status)) return false; // só "pending"
        const ts = new Date(a.startTime).getTime();
        return Number.isFinite(ts) && ts >= nowTs;
      })
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [appointments]);

  const nextMeetingAppointment = useMemo(() => {
    const nowTs = Date.now();
    return (
      appointments
        .filter((appointment) => {
          const isMeetingType = ["meeting", "presentation"].includes(String(appointment.type));
          const normalizedStatus = String(appointment.status) === "scheduled" ? "pending" : String(appointment.status);
          const startsAt = new Date(appointment.startTime).getTime();
          return isMeetingType && normalizedStatus === "pending" && Number.isFinite(startsAt) && startsAt >= nowTs;
        })
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0] ?? null
    );
  }, [appointments]);

  // Itens passados **não cancelados**
  const pastAppointments = useMemo(() => {
    const nowTs = Date.now();

    return appointments
      .filter((a) => {
        if (a.status === "canceled") return false;
        const ts = new Date(a.startTime).getTime();
        return Number.isFinite(ts) && ts < nowTs;
      })
      .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
  }, [appointments]);

    useEffect(() => {
      setEditedLead({ ...lead });
    }, [lead]);

  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat("pt-PT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: businessTimezone,
    }).format(date);

  const handleSave = () => {
    if (editedLead && onUpdateLead) {
      onUpdateLead(lead.id, editedLead);
      setIsEditing(false);
    }
  };

  const handleDeleteLead = async () => {
    if (!onDeleteLead) return;
    const confirmed = window.confirm(
      "Tem certeza? Isso apagará histórico e compromissos deste lead."
    );
    if (!confirmed) return;
    await onDeleteLead(lead.id);
    onClose();
  };

  const handleCancel = () => {
    setEditedLead({ ...lead });
    setIsEditing(false);
  };

  const openScheduleDialog = (appointment?: Appointment | null) => {
    setAppointmentToEdit(appointment ?? null);
    setIsScheduleDialogOpen(true);
  };

  const handleRescheduleOutcome = (appointment: Appointment) => {
    setRescheduleOutcomeId(appointment.id);
    openScheduleDialog(appointment);
  };

  const handleCancelAppointmentAction = async (appointment: Appointment) => {
    try {
      await cancelAppointment.mutateAsync({ id: appointment.id, leadId: lead.id });
      setLeadNextAction(lead.id, undefined);
      setEditedLead((prev) => (prev ? { ...prev, nextScheduledAction: undefined } : prev));
      onUpdateLead?.(lead.id, { nextScheduledAction: undefined } as Partial<Lead>);
      toast({ title: "Compromisso cancelado" });
      refetchAppointments();
    } catch (error: any) {
      toast({
        title: "Erro ao cancelar compromisso",
        description: error?.message ?? "Não foi possível cancelar o compromisso.",
        variant: "destructive",
      });
    }
  };

  const handleAppointmentSuccess = (appointment: Appointment) => {
    const nextAction = {
      id: appointment.id,
      date: new Date(appointment.startTime),
      description: appointment.title,
      type: appointment.type,
    };

    setLeadNextAction(lead.id, nextAction);
    setEditedLead((prev) => (prev ? { ...prev, nextScheduledAction: nextAction } : prev));
    onUpdateLead?.(lead.id, { nextScheduledAction: nextAction } as Partial<Lead>);
    setIsScheduleDialogOpen(false);
    setAppointmentToEdit(null);
    refetchAppointments();

    if (rescheduleOutcomeId && appointment.id === rescheduleOutcomeId) {
      api.appointments
        .setOutcome(appointment.id, {
          outcome: "rescheduled",
          reschedule_start_at: appointment.startTime,
          reschedule_end_at: appointment.endTime ?? null,
          reactivate_bot: true,
        })
        .then(() => {
          setEditedLead((prev) => (prev ? { ...prev, bot_disabled: false } : prev));
          onUpdateLead?.(lead.id, { bot_disabled: false } as Partial<Lead>);
          toast({ title: "Compromisso reagendado" });
          refetchAppointments();
        })
        .catch((error: any) => {
          toast({
            title: "Erro ao reagendar compromisso",
            description: error?.message ?? "Não foi possível reagendar o compromisso.",
            variant: "destructive",
          });
        })
        .finally(() => {
          setRescheduleOutcomeId(null);
        });
    }
  };

  const handleDisableBot = async () => {
    try {
      await api.setLeadBotDisabled(lead.id, { disabled: true, reason: "manual_disable" });
      setEditedLead((prev) =>
        prev ? { ...prev, bot_disabled: true, bot_disabled_reason: "manual_disable" } : prev
      );
      onUpdateLead?.(lead.id, {
        bot_disabled: true,
        bot_disabled_reason: "manual_disable",
      } as Partial<Lead>);
      toast({ title: "Bot desativado para este lead" });
    } catch (error: any) {
      toast({
        title: "Erro ao desativar bot",
        description: error?.message ?? "Não foi possível desativar o bot.",
        variant: "destructive",
      });
    } finally {
      setShowDisableModal(false);
      setDisableAware(false);
    }
  };

  const handleReactivateClick = async () => {
    try {
      // Consulta na hora do clique: o pedido de paragem pode ter acabado de chegar
      const status = await api.getLeadOptOut(lead.id);
      if (status.opted_out) {
        queryClient.setQueryData(["lead-opt-out", leadId], status);
        setShowOptOutModal(true);
        return;
      }
    } catch (error: any) {
      toast({
        title: "Erro ao reativar bot",
        description: error?.message ?? "Não foi possível reativar o bot.",
        variant: "destructive",
      });
      return;
    }
    if (currentLead.bot_disabled_reason === "manual_disable") {
      setShowReactivateWarningModal(true);
      return;
    }
    await reactivateBot();
  };

  const reactivateBot = async (revokeOptOut = false) => {
    try {
      await api.setLeadBotDisabled(lead.id, {
        disabled: false,
        reason: "manual_reactivate",
        revoke_opt_out: revokeOptOut,
      });
      if (revokeOptOut) {
        queryClient.setQueryData(["lead-opt-out", leadId], { opted_out: false, since: null });
      }
      void queryClient.invalidateQueries({ queryKey: ["lead-opt-out", leadId] });
      void queryClient.invalidateQueries({ queryKey: ["notifications-unread"] });
      setEditedLead((prev) =>
        prev ? { ...prev, bot_disabled: false, bot_disabled_reason: null } : prev
      );
      onUpdateLead?.(lead.id, {
        bot_disabled: false,
        bot_disabled_reason: null,
      } as Partial<Lead>);
      toast({ title: "Bot reativado" });
    } catch (error: any) {
      toast({
        title: "Erro ao reativar bot",
        description: error?.message ?? "Não foi possível reativar o bot.",
        variant: "destructive",
      });
    } finally {
      setShowReactivateWarningModal(false);
      setReactivateAware(false);
      setShowOptOutModal(false);
      setOptOutAware(false);
    }
  };

  const currentLead = isEditing ? editedLead! : lead;
  const botPauseReason = useMemo(() => {
    if (isOptedOut) return "Pediu para não receber mensagens";
    if (!currentLead?.bot_disabled) return null;
    if (nextMeetingAppointment) return "Reunião agendada";
    const rawReason = (currentLead.bot_disabled_reason || "").trim();
    // O pedido já foi anulado noutro cartão do mesmo número
    if (rawReason === "opt_out") return "Pediu para não receber mensagens";
    if (rawReason === "handoff_requested") return "Passado para uma pessoa";
    if (rawReason === "meeting_scheduled") return "Reunião agendada";
    if (rawReason === "category_closing") return "Lead em Fechamento: você assume a conversa";
    if (rawReason === "category_checkin_closed") return "Check-in do cliente encerrado";
    if (rawReason === "category_disqualified") return "Desqualificado";
    if (rawReason === "category_prospect_refused") return "Prospecção recusada";
    if (rawReason === "manual_disable") return "Desativado manualmente";
    if (rawReason === "global_pause") return "Pausado pelo botão geral";
    if (rawReason) return rawReason;
    if (currentLead.category === "closing") return "Lead em Fechamento: você assume a conversa";
    return "Motivo indisponível";
  }, [
    currentLead?.bot_disabled,
    currentLead?.bot_disabled_reason,
    currentLead?.category,
    nextMeetingAppointment,
    isOptedOut,
  ]);

  const nextScheduledAppointment = useMemo(() => {
    const appointmentId = currentLead.nextScheduledAction?.id;
    if (!appointmentId) return null;

    const appt = appointments.find(a => a.id === appointmentId) ?? null;
    // se o compromisso foi cancelado, não consideramos como "próxima ação"
    return appt && appt.status !== "canceled" ? appt : null;
  }, [appointments, currentLead.nextScheduledAction?.id]);

  const qualifPendingCount = useMemo(() => {
    const required = aiQualFields.filter(f => f.mode === "required").map(f => f.key);
    return required.filter(k => !qualifFields[k]?.trim()).length;
  }, [aiQualFields, qualifFields]);

  const handleSaveQualification = async () => {
    try {
      await api.patchLeadQualificationFields(Number(lead!.id), editingQualif);
      setQualifFields(editingQualif);
      setIsEditingQualif(false);
      toast({ title: "Qualificação atualizada" });
    } catch (error: any) {
      toast({ title: "Erro ao salvar qualificação", description: error?.message, variant: "destructive" });
    }
  };

  const addBackfillTurn = () => {
    setBackfillTurns((prev) => [...prev, { sender: "lead", body: "" }]);
  };

  const removeBackfillTurn = (index: number) => {
    setBackfillTurns((prev) => prev.filter((_, i) => i !== index));
  };

  const updateBackfillTurn = (index: number, patch: Partial<BackfillTurn>) => {
    setBackfillTurns((prev) => prev.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  };

  const handleSaveBackfill = async () => {
    const turns = backfillTurns
      .map((t) => ({ sender: t.sender, body: t.body.trim() }))
      .filter((t) => t.body.length > 0);
    if (turns.length === 0) {
      toast({ title: "Adicione pelo menos um turno com texto", variant: "destructive" });
      return;
    }
    setIsSavingBackfill(true);
    try {
      await api.backfillLeadInteractions(Number(lead!.id), turns);
      toast({ title: "Interação passada registrada" });
      setHasExistingMessages(true);
      setBackfillTurns([{ sender: "lead", body: "" }, { sender: "me", body: "" }]);
    } catch (error: any) {
      toast({
        title: "Erro ao registrar interação passada",
        description: error?.message ?? "Não foi possível salvar o histórico.",
        variant: "destructive",
      });
    } finally {
      setIsSavingBackfill(false);
    }
  };

  const handleSetOutcome = async (
    appointment: Appointment,
    outcome: "completed" | "no_show"
  ) => {
    const note = window.prompt("Observação (opcional):") ?? undefined;
    try {
      await api.appointments.setOutcome(appointment.id, {
        outcome,
        note,
        reactivate_bot: true,
      });
      setEditedLead((prev) => (prev ? { ...prev, bot_disabled: false } : prev));
      onUpdateLead?.(lead.id, { bot_disabled: false } as Partial<Lead>);
      toast({ title: "Resultado registrado" });
      refetchAppointments();
    } catch (error: any) {
      toast({
        title: "Erro ao registrar resultado",
        description: error?.message ?? "Não foi possível registrar o resultado.",
        variant: "destructive",
      });
    }
  };

  // ─── Apresentação ───────────────────────────────────────────

  const stage = stageOf(currentLead.category);
  const companyName = (currentLead.companyName ?? "").trim();
  const contactName = (currentLead.contactName ?? "").trim();
  const title = companyName || contactName || "Lead sem nome";
  const subtitle = companyName ? contactName : "";

  // filtro extra de segurança p/ nunca exibir cancelados nos próximos
  const now = new Date();
  const visibleUpcoming = upcomingAppointments.filter(
    (a) => a.status !== "canceled" && new Date(a.startTime) >= now
  );
  // A próxima ação só ganha caixa própria quando não aparece já nos próximos
  // (por exemplo, se a data já passou): assim os botões dela nunca se perdem.
  const showNextActionBox =
    !!nextScheduledAppointment && !visibleUpcoming.some((a) => a.id === nextScheduledAppointment.id);
  const hasAnyAppointment = upcomingAppointments.length > 0 || pastAppointments.length > 0;
  const hasRequiredQualif = aiQualFields.some((f) => f.mode === "required");

  const startEditing = () => {
    setIsEditing(true);
    bodyRef.current?.scrollTo({ top: 0 });
  };

  // overflow-clip, e não hidden: a caixa do modal nunca rola (só o corpo), nem com Ctrl+F ou um leitor de ecrã.
  return (
    <DialogContent
      aria-describedby={undefined}
      className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-5xl flex-col gap-0 overflow-clip rounded-lg p-0"
    >
      <DialogHeader className="space-y-1 border-b border-border px-6 pb-4 pr-12 pt-5 text-left">
        <DialogTitle className="text-xl font-semibold leading-snug [overflow-wrap:anywhere]">{title}</DialogTitle>
        {subtitle && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <DotChip color={stage.color}>
            <span className="sr-only">Etapa: </span>
            {stage.label}
          </DotChip>
          {currentLead.collabMonitorInstanceId && currentLead.category !== "monitoring" && (
            <span
              title="Lead vindo do WhatsApp monitorado de um colaborador — sem IA respondendo"
              className="inline-flex items-center rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
            >
              Monitorado
            </span>
          )}
        </div>
      </DialogHeader>

      {/* relative: os textos sr-only ficam presos a esta área que rola, e não à caixa do modal. */}
      <div ref={bodyRef} className="custom-scrollbar relative min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {/* Bot: o estado e o botão que o muda */}
        {currentLead.bot_disabled || isOptedOut ? (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/60 bg-warning/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-semibold">
                  {currentLead.bot_disabled ? "Bot pausado para este lead" : "Envios automáticos bloqueados"}
                </p>
                <p>Motivo: {botPauseReason}</p>
                {isOptedOut && <p>Nenhuma mensagem automática sai para este número.</p>}
                {nextMeetingAppointment && (
                  <p>
                    Reunião:{" "}
                    <AppointmentTimeLabel
                      startTime={nextMeetingAppointment.startTime}
                      formatStr={APPOINTMENT_TIME_FORMAT}
                    />
                  </p>
                )}
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className={cn("shrink-0 self-start sm:self-center", quietButtonClass)}
              onClick={() => void handleReactivateClick()}
            >
              Reativar bot
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 gap-3">
              <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-success" />
              <div className="min-w-0 space-y-0.5 text-sm">
                <p className="font-semibold">Bot ativo para este lead</p>
                <p className="text-muted-foreground">Desative se quiser conversar você mesmo com este lead.</p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className={cn("shrink-0 self-start sm:self-center", quietButtonClass)}
              onClick={() => setShowDisableModal(true)}
            >
              Desativar bot
            </Button>
          </div>
        )}

        {showConversation && (
          <div className="mt-6">
            <LeadConversation leadId={lead.id} />
          </div>
        )}

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
          {/* Coluna principal: o que está a acontecer */}
          <div className="min-w-0 space-y-8">
            <section className="space-y-4">
              <SectionTitle
                title="Agenda"
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    className={quietButtonClass}
                    onClick={() => openScheduleDialog()}
                  >
                    <Plus />
                    Novo compromisso
                  </Button>
                }
              />

              {isLoadingAppointments ? (
                <p className="text-sm text-muted-foreground">Carregando compromissos...</p>
              ) : appointmentsError ? (
                <div className="flex flex-col items-start gap-3 text-sm">
                  <p className="text-destructive">Não foi possível carregar os compromissos.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className={quietButtonClass}
                    onClick={() => refetchAppointments()}
                  >
                    <RefreshCw />
                    Tentar de novo
                  </Button>
                </div>
              ) : (
                <div className="space-y-5">
                  {showNextActionBox && nextScheduledAppointment && (
                    <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-4">
                      <div className="space-y-1 text-sm">
                        <h4 className="font-semibold">Próxima ação agendada</h4>
                        <p className="font-medium">
                          <AppointmentTimeLabel
                            startTime={nextScheduledAppointment.startTime}
                            formatStr={APPOINTMENT_TIME_FORMAT}
                          />
                        </p>
                        <p className="text-muted-foreground [overflow-wrap:anywhere]">
                          {nextScheduledAppointment.title}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className={quietButtonClass}
                          onClick={() => handleRescheduleOutcome(nextScheduledAppointment)}
                        >
                          Reagendar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={destructiveGhostClass}
                          onClick={() => handleCancelAppointmentAction(nextScheduledAppointment)}
                        >
                          Cancelar compromisso
                        </Button>
                      </div>
                    </div>
                  )}

                  {visibleUpcoming.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold">Próximos</h4>
                      <ul className="space-y-2">
                        {visibleUpcoming.map((appointment, index) => {
                          const outcomeChip = appointment.outcome
                            ? appointmentOutcomeChips[appointment.outcome]
                            : null;
                          return (
                            <li
                              key={appointment.id}
                              className={cn(
                                "space-y-3 rounded-lg border p-4",
                                index === 0 ? "border-primary/50" : "border-border"
                              )}
                            >
                              <div className="space-y-1 text-sm">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <AppointmentTimeLabel
                                    startTime={appointment.startTime}
                                    formatStr={APPOINTMENT_TIME_FORMAT}
                                    className="font-semibold"
                                  />
                                  <span className="text-muted-foreground">
                                    {appointmentTypeLabels[appointment.type]}
                                  </span>
                                  {outcomeChip && <DotChip tone={outcomeChip.tone}>{outcomeChip.label}</DotChip>}
                                </div>
                                <p className="[overflow-wrap:anywhere]">{appointment.title}</p>
                                {appointment.description && (
                                  <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
                                    {appointment.description}
                                  </p>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={quietButtonClass}
                                  onClick={() => handleRescheduleOutcome(appointment)}
                                >
                                  Reagendar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={quietButtonClass}
                                  onClick={() => handleSetOutcome(appointment, "completed")}
                                >
                                  Realizado
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={quietButtonClass}
                                  onClick={() => handleSetOutcome(appointment, "no_show")}
                                >
                                  Não compareceu
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className={destructiveGhostClass}
                                  onClick={() => handleCancelAppointmentAction(appointment)}
                                >
                                  Cancelar compromisso
                                </Button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {pastAppointments.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold">Anteriores</h4>
                      <ul className="space-y-2">
                        {pastAppointments.map((appointment) => {
                          // normaliza status para as chaves aceitas nos mapas de UI
                          const statusStr = String(appointment.status);
                          const normalized = (statusStr === "scheduled" ? "pending" : statusStr) as keyof typeof pastStatusChips;
                          const chip = appointment.outcome
                            ? appointmentOutcomeChips[appointment.outcome]
                            : pastStatusChips[normalized];

                          return (
                            <li key={appointment.id} className="space-y-3 rounded-lg bg-muted/40 p-4">
                              <div className="space-y-1 text-sm">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <AppointmentTimeLabel
                                    startTime={appointment.startTime}
                                    formatStr={APPOINTMENT_TIME_FORMAT}
                                    className="font-medium"
                                  />
                                  <span className="text-muted-foreground">
                                    {appointmentTypeLabels[appointment.type]}
                                  </span>
                                  {chip && <DotChip tone={chip.tone}>{chip.label}</DotChip>}
                                </div>
                                <p className="[overflow-wrap:anywhere]">{appointment.title}</p>
                                {appointment.description && (
                                  <p className="whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">
                                    {appointment.description}
                                  </p>
                                )}
                              </div>
                              {!appointment.outcome && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm text-muted-foreground">Como foi?</span>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className={quietButtonClass}
                                    onClick={() => handleSetOutcome(appointment, "completed")}
                                  >
                                    Realizado
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className={quietButtonClass}
                                    onClick={() => handleSetOutcome(appointment, "no_show")}
                                  >
                                    Não compareceu
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className={quietButtonClass}
                                    onClick={() => handleRescheduleOutcome(appointment)}
                                  >
                                    Reagendar
                                  </Button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {!hasAnyAppointment && !showNextActionBox && (
                    <p className="text-sm text-muted-foreground">Nenhum compromisso marcado.</p>
                  )}
                </div>
              )}
            </section>

            {currentLead.followup_contract && (
              <section className="space-y-4">
                <SectionTitle
                  title="Follow-up"
                  action={
                    <Button
                      variant="ghost"
                      size="sm"
                      className={quietButtonClass}
                      onClick={() => navigate(`/follow-ups?leadId=${currentLead.id}`)}
                    >
                      Ver em Follow-ups
                    </Button>
                  }
                />

                <FollowUpContractSummary
                  contract={currentLead.followup_contract as FollowUpContract}
                  timeZone={businessTimezone}
                />

                {messagesData?.messages && messagesData.messages.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold">Últimas mensagens</h4>
                    <ol className="custom-scrollbar max-h-56 space-y-2 overflow-y-auto pr-1">
                      {messagesData.messages.slice(-5).reverse().map((msg) => (
                        <li key={msg.id} className="space-y-0.5 rounded-md bg-muted/40 px-3 py-2 text-sm">
                          <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                            <span className="font-semibold text-foreground">
                              {msg.model === "inbound" ? "Lead" : "Enviada"}
                            </span>
                            <span className="text-muted-foreground">
                              {capitalize(
                                formatAppointmentLabel(parseUtcTimestamp(msg.createdAt), businessTimezone)
                              )}
                            </span>
                            {msg.channel !== "whatsapp" && (
                              <span className="text-muted-foreground">
                                {MESSAGE_CHANNEL_LABELS[msg.channel] ?? msg.channel}
                              </span>
                            )}
                          </p>
                          <p className="line-clamp-2 text-foreground/90 [overflow-wrap:anywhere]">{msg.body}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            )}

            {aiQualFields.length > 0 && (
              <section className="space-y-4">
                <SectionTitle
                  title="Critérios de qualificação"
                  description={
                    hasRequiredQualif
                      ? "O bot preenche estas respostas durante a conversa. Os campos com * são obrigatórios para avançar o lead no Kanban."
                      : "O bot preenche estas respostas durante a conversa."
                  }
                  action={
                    <>
                      {qualifPendingCount > 0 ? (
                        <DotChip tone="warning">
                          {qualifPendingCount} pendente{qualifPendingCount > 1 ? "s" : ""}
                        </DotChip>
                      ) : (
                        <DotChip tone="success">Completo</DotChip>
                      )}
                      {!isEditingQualif && (
                        <Button
                          size="sm"
                          variant="outline"
                          className={quietButtonClass}
                          onClick={() => { setIsEditingQualif(true); setEditingQualif({ ...qualifFields }); }}
                        >
                          {qualifPendingCount > 0 ? "Preencher" : "Editar"}
                        </Button>
                      )}
                    </>
                  }
                />

                {isEditingQualif ? (
                  <div className="space-y-4">
                    <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                      {aiQualFields.map((field) => (
                        <div key={field.key} className="min-w-0 space-y-1.5">
                          <Label htmlFor={`qualif-${field.key}`} className="text-xs font-normal text-muted-foreground">
                            {field.label}
                            {field.mode === "required" && <span className="ml-0.5 text-destructive">*</span>}
                          </Label>
                          <Input
                            id={`qualif-${field.key}`}
                            value={editingQualif[field.key] ?? ""}
                            onChange={e => setEditingQualif(prev => ({ ...prev, [field.key]: e.target.value }))}
                            placeholder={field.question ?? `Preencher ${field.label.toLowerCase()}...`}
                            className="h-9 text-sm"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className={quietButtonClass}
                        onClick={() => setIsEditingQualif(false)}
                      >
                        Cancelar
                      </Button>
                      <Button size="sm" onClick={() => void handleSaveQualification()}>
                        Salvar critérios
                      </Button>
                    </div>
                  </div>
                ) : (
                  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    {aiQualFields.map((field) => (
                      <div key={field.key} className="min-w-0">
                        <dt className="text-xs text-muted-foreground">
                          {field.label}
                          {field.mode === "required" && (
                            <>
                              <span aria-hidden="true" className="ml-0.5 text-destructive">*</span>
                              <span className="sr-only"> (obrigatório)</span>
                            </>
                          )}
                        </dt>
                        <dd className="mt-0.5 [overflow-wrap:anywhere]">
                          {qualifFields[field.key]?.trim()
                            ? qualifFields[field.key]
                            : <EmptyValue>Não preenchido</EmptyValue>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            )}

            {/* Registrar conversa anterior (backfill manual) */}
            {hasExistingMessages === false && (
              <section className="space-y-4">
                <SectionTitle
                  title="Registrar conversa anterior"
                  description="Se este lead já trocou mensagens com você antes de o bot ser ativado, registre a conversa aqui. Assim o bot tem o contexto e não começa com uma saudação desnecessária."
                />
                <ol className="space-y-3">
                  {backfillTurns.map((turn, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <Select
                        value={turn.sender}
                        onValueChange={(value) => updateBackfillTurn(index, { sender: value as "lead" | "me" })}
                      >
                        <SelectTrigger
                          className="w-24 shrink-0 border-border bg-input"
                          aria-label={`Quem enviou a mensagem ${index + 1}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover">
                          <SelectItem value="lead">Lead</SelectItem>
                          <SelectItem value="me">Eu</SelectItem>
                        </SelectContent>
                      </Select>
                      <Textarea
                        value={turn.body}
                        onChange={(e) => updateBackfillTurn(index, { body: e.target.value })}
                        placeholder="Texto da mensagem..."
                        aria-label={`Texto da mensagem ${index + 1}`}
                        rows={2}
                        className="min-w-0 flex-1"
                      />
                      {backfillTurns.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn("shrink-0", quietButtonClass)}
                          onClick={() => removeBackfillTurn(index)}
                          aria-label={`Remover a mensagem ${index + 1}`}
                          title="Remover mensagem"
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className={quietButtonClass} onClick={addBackfillTurn}>
                    <Plus />
                    Adicionar mensagem
                  </Button>
                  <Button size="sm" onClick={() => void handleSaveBackfill()} disabled={isSavingBackfill}>
                    {isSavingBackfill ? "Salvando..." : "Salvar conversa"}
                  </Button>
                </div>
              </section>
            )}
          </div>

          {/* Ficha do lead: tudo o que "Editar dados" altera */}
          <aside className={cn("min-w-0", isEditing && "order-first lg:order-none")}>
            <div
              className={cn(
                "space-y-6 rounded-lg border bg-muted/30 p-4 text-sm",
                isEditing ? "border-primary/60" : "border-border"
              )}
            >
              <h3 className="text-base font-semibold leading-tight">Dados do lead</h3>

              <div className="space-y-3">
                <h4 className="font-semibold">Contato</h4>
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="contactName">Nome</Label>
                      <Input
                        id="contactName"
                        value={editedLead?.contactName || ""}
                        onChange={(e) =>
                          setEditedLead((prev) => (prev ? { ...prev, contactName: e.target.value } : null))
                        }
                        placeholder="Nome do contato"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="companyName">Empresa</Label>
                      <Input
                        id="companyName"
                        value={editedLead?.companyName || ""}
                        onChange={(e) =>
                          setEditedLead((prev) => (prev ? { ...prev, companyName: e.target.value } : null))
                        }
                        placeholder="Nome da empresa"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="phone">Telefone</Label>
                      <Input
                        id="phone"
                        value={editedLead?.phone || ""}
                        onChange={(e) =>
                          setEditedLead((prev) => (prev ? { ...prev, phone: e.target.value } : null))
                        }
                        placeholder="Telefone"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="email">E-mail</Label>
                      <Input
                        id="email"
                        type="email"
                        value={editedLead?.email || ""}
                        onChange={(e) =>
                          setEditedLead((prev) => (prev ? { ...prev, email: e.target.value } : null))
                        }
                        placeholder="E-mail"
                      />
                    </div>
                  </div>
                ) : (
                  <dl className="space-y-2.5">
                    <ViewField label="Nome">{contactName || <EmptyValue />}</ViewField>
                    <ViewField label="Empresa">{companyName || <EmptyValue />}</ViewField>
                    <ViewField label="Telefone">
                      {currentLead.phone ? (
                        <span className="tabular-nums">{formatPhone(currentLead.phone)}</span>
                      ) : (
                        <EmptyValue />
                      )}
                    </ViewField>
                    <ViewField label="E-mail">{currentLead.email || <EmptyValue />}</ViewField>
                  </dl>
                )}
              </div>

              <div className="space-y-3">
                <h4 className="font-semibold">Origem</h4>
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="origin">Direção</Label>
                      <Select
                        value={editedLead?.origin || ""}
                        onValueChange={(value) =>
                          setEditedLead((prev) => (prev ? { ...prev, origin: value } : null))
                        }
                      >
                        <SelectTrigger id="origin">
                          <SelectValue placeholder="Quem procurou primeiro?" />
                        </SelectTrigger>
                        <SelectContent>
                          {editedLead?.origin &&
                            !LEAD_DIRECTION_OPTIONS.some((option) => option.value === editedLead.origin) && (
                              <SelectItem value={editedLead.origin} disabled>
                                {formatLeadOriginLabel(editedLead.origin)} — atual
                              </SelectItem>
                            )}
                          {LEAD_DIRECTION_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="acquisition_channel">Canal de aquisição</Label>
                      <Input
                        id="acquisition_channel"
                        value={editedLead?.acquisition_channel || ""}
                        onChange={(e) =>
                          setEditedLead((prev) => (prev ? { ...prev, acquisition_channel: e.target.value } : null))
                        }
                        placeholder="Ex: Indicação, Website, Google Ads..."
                      />
                    </div>
                  </div>
                ) : (
                  <dl className="space-y-2.5">
                    <ViewField label="Direção">{formatLeadOriginLabel(currentLead.origin)}</ViewField>
                    <ViewField label="Canal de aquisição">
                      {currentLead.acquisition_channel || <EmptyValue />}
                    </ViewField>
                  </dl>
                )}
              </div>

              <div className="space-y-2">
                {isEditing ? (
                  <>
                    <Label htmlFor="observations" className="font-semibold">Observações</Label>
                    <Textarea
                      id="observations"
                      value={editedLead?.observations || ""}
                      onChange={(e) =>
                        setEditedLead((prev) => (prev ? { ...prev, observations: e.target.value } : null))
                      }
                      placeholder="Comentários e observações internas..."
                      rows={4}
                    />
                  </>
                ) : (
                  <>
                    <h4 className="font-semibold">Observações</h4>
                    {currentLead.observations ? (
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{currentLead.observations}</p>
                    ) : (
                      <EmptyValue>Nenhuma observação</EmptyValue>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-2">
                {isEditing ? (
                  <>
                    <Label htmlFor="customMessage" className="font-semibold">Mensagem personalizada</Label>
                    <Textarea
                      id="customMessage"
                      value={editedLead?.customMessage || ""}
                      onChange={(e) =>
                        setEditedLead((prev) => (prev ? { ...prev, customMessage: e.target.value } : null))
                      }
                      placeholder="Mensagem personalizada para este lead..."
                      rows={3}
                    />
                    <p className="text-xs text-muted-foreground">Usada na prospecção por WhatsApp.</p>
                  </>
                ) : (
                  <>
                    <h4 className="font-semibold">Mensagem personalizada</h4>
                    {currentLead.customMessage ? (
                      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{currentLead.customMessage}</p>
                    ) : (
                      <EmptyValue>Nenhuma</EmptyValue>
                    )}
                    <p className="text-xs text-muted-foreground">Usada na prospecção por WhatsApp.</p>
                  </>
                )}
              </div>

              <div className="space-y-3 border-t border-border pt-4">
                <h4 className="font-semibold">Registro</h4>
                <dl className="space-y-2.5">
                  <ViewField label="Criado em">{formatDate(currentLead.createdAt)}</ViewField>
                  <ViewField label="Última atualização">{formatLastUpdate(currentLead.lastMovement)}</ViewField>
                  <ViewField label="ID do lead">
                    <span className="tabular-nums">{currentLead.id}</span>
                  </ViewField>
                </dl>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Ações do lead: excluir longe de salvar; editar e salvar sempre à vista */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-3">
        <Button variant="ghost" size="sm" className={destructiveGhostClass} onClick={() => void handleDeleteLead()}>
          <Trash2 />
          Excluir lead
        </Button>
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {!isEditing ? (
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={startEditing}>
              <Pencil />
              Editar dados
            </Button>
          ) : (
            <>
              <Button variant="outline" size="sm" className={quietButtonClass} onClick={handleCancel}>
                Cancelar
              </Button>
              <Button size="sm" onClick={handleSave}>
                Salvar alterações
              </Button>
            </>
          )}
        </div>
      </div>

      {isScheduleDialogOpen && (
        <ScheduleAppointmentDialog
        open={isScheduleDialogOpen}
        onOpenChange={setIsScheduleDialogOpen}
        fixedLeadId={lead.id}
        appointmentToEdit={appointmentToEdit}
        initialDate={appointmentToEdit ? new Date(appointmentToEdit.startTime) : undefined}
        onSuccess={handleAppointmentSuccess}
      />
      )}

      <AlertDialog open={showDisableModal} onOpenChange={setShowDisableModal}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar o bot para este lead?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Ao desativar, o bot deixa de responder a este lead. Se voltar a ativá-lo depois, o bot
                  provavelmente <strong>não terá contexto suficiente</strong> para retomar a venda de onde
                  parou.
                </p>
                <p className="text-xs text-muted-foreground">
                  Recomendamos reativar apenas em situações de follow-up, com contexto claro sobre onde a
                  conversa parou.
                </p>
                <div className="flex items-start gap-2 pt-1 text-left">
                  <Checkbox
                    className="mt-0.5"
                    id="lead-disable-bot-aware"
                    checked={disableAware}
                    onCheckedChange={(checked) => setDisableAware(checked === true)}
                  />
                  <label htmlFor="lead-disable-bot-aware" className="cursor-pointer text-sm text-foreground">
                    Estou ciente de que o bot pode perder o contexto ao ser reativado
                  </label>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className={quietButtonClass}
              onClick={() => {
                setShowDisableModal(false);
                setDisableAware(false);
              }}
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!disableAware}
              onClick={() => void handleDisableBot()}
            >
              Desativar bot
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={showOptOutModal}
        onOpenChange={(open) => {
          setShowOptOutModal(open);
          if (!open) setOptOutAware(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Este lead pediu para não receber mensagens</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Ao reativar, o pedido é anulado: o agente volta a responder e os envios
                  automáticos (follow-up, prospecção) voltam a ser permitidos.
                </p>
                <p className="text-xs text-muted-foreground">
                  Enviar mensagens a quem pediu para parar pode levar ao bloqueio do número pelo
                  WhatsApp. O que foi cancelado quando o pedido chegou não é retomado.
                </p>
                <div className="flex items-start gap-2 pt-1 text-left">
                  <Checkbox
                    className="mt-0.5"
                    id="lead-revoke-opt-out-aware"
                    checked={optOutAware}
                    onCheckedChange={(checked) => setOptOutAware(checked === true)}
                  />
                  <label htmlFor="lead-revoke-opt-out-aware" className="cursor-pointer text-sm text-foreground">
                    Confirmo que o lead quer voltar a receber mensagens
                  </label>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={quietButtonClass}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={!optOutAware} onClick={() => void reactivateBot(true)}>
              Reativar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showReactivateWarningModal} onOpenChange={setShowReactivateWarningModal}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reativar o bot para este lead?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Você está reativando o bot depois de uma <strong>pausa manual</strong>. O bot provavelmente
                  não tem contexto suficiente para retomar a venda de onde parou.
                </p>
                <p className="text-xs text-muted-foreground">
                  Recomendamos reativar apenas para follow-up. Antes de reativar, explique nas instruções do
                  follow-up onde a venda parou e o que o bot deve fazer.
                </p>
                <div className="flex items-start gap-2 pt-1 text-left">
                  <Checkbox
                    className="mt-0.5"
                    id="lead-reactivate-bot-aware"
                    checked={reactivateAware}
                    onCheckedChange={(checked) => setReactivateAware(checked === true)}
                  />
                  <label htmlFor="lead-reactivate-bot-aware" className="cursor-pointer text-sm text-foreground">
                    Estou ciente de que o bot pode não ter o contexto da conversa anterior
                  </label>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              className={quietButtonClass}
              onClick={() => {
                setShowReactivateWarningModal(false);
                setReactivateAware(false);
              }}
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={!reactivateAware}
              onClick={() => void reactivateBot()}
            >
              Reativar mesmo assim
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogContent>
  );
}
