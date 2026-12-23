import { subDays } from "date-fns";
import { parseUtcTimestamp } from "@/lib/leadCardDates";
import { notificationLabel } from "@/lib/notificationLabels";
import type { AiProfile, AppNotification } from "@/services/api";
import type { AgentConfig } from "@/types/agente";
import type { Appointment, KanbanColumn, Lead } from "@/types/crm";
import { leadDisplayName } from "@/utils/leadDisplayName";

// ─── Leads ────────────────────────────────────────────────────

/** Colunas do Kanban que não são uma venda em andamento. */
const MONITORED_COLUMN = "monitoring";
const CLIENTS_COLUMN = "client-list";

export interface StageCount {
  id: string;
  title: string;
  count: number;
}

export interface LeadSummary {
  /** Etapas da venda, na ordem do Kanban. */
  stages: StageCount[];
  inProgress: number;
  clients: number;
  monitored: number;
  archived: number;
  newLast7Days: number;
}

const countLeads = (columns: KanbanColumn[]) =>
  columns.reduce((total, column) => total + column.leads.length, 0);

/** Contagens a partir das mesmas colunas que o Kanban mostra, para os números baterem. */
export function summarizeLeads(
  columns: KanbanColumn[],
  archivedColumns: KanbanColumn[],
  now: Date
): LeadSummary {
  const stageColumns = columns.filter(
    (column) => column.id !== MONITORED_COLUMN && column.id !== CLIENTS_COLUMN
  );
  const ofColumn = (id: string) => countLeads(columns.filter((column) => column.id === id));

  const weekAgo = subDays(now, 7);
  const newLast7Days = [...columns, ...archivedColumns]
    .filter((column) => column.id !== MONITORED_COLUMN)
    .flatMap((column) => column.leads)
    .filter((lead) => lead.createdAt >= weekAgo).length;

  return {
    stages: stageColumns.map(({ id, title, leads }) => ({ id, title, count: leads.length })),
    inProgress: countLeads(stageColumns),
    clients: ofColumn(CLIENTS_COLUMN),
    monitored: ofColumn(MONITORED_COLUMN),
    archived: countLeads(archivedColumns),
    newLast7Days,
  };
}

// ─── Avisos ───────────────────────────────────────────────────

export interface AttentionItem {
  key: string;
  /** null quando o aviso não é de um lead (ex.: pagamento sem lead correspondente). */
  leadId: string | null;
  name: string;
  /** Tipo do aviso mais recente: decide para onde a linha leva. */
  latestType: string;
  labels: string[];
  latestAt: Date;
  notificationIds: number[];
}

/** Uma linha por lead, com todos os avisos dele; o mais recente primeiro. */
export function groupNotifications(
  notifications: AppNotification[],
  leadsById: Map<string, Lead>
): AttentionItem[] {
  const items = new Map<string, AttentionItem>();
  const newestFirst = [...notifications].sort(
    (a, b) => parseUtcTimestamp(b.created_at).getTime() - parseUtcTimestamp(a.created_at).getTime()
  );

  for (const notification of newestFirst) {
    const leadId = notification.lead_id === null ? null : String(notification.lead_id);
    const key = leadId ?? `notification-${notification.id}`;
    const label = notificationLabel(notification.type);
    const item = items.get(key);

    if (!item) {
      items.set(key, {
        key,
        leadId,
        name: attentionName(notification, leadId, leadsById),
        latestType: notification.type,
        labels: [label],
        latestAt: parseUtcTimestamp(notification.created_at),
        notificationIds: [notification.id],
      });
      continue;
    }

    item.notificationIds.push(notification.id);
    if (!item.labels.includes(label)) item.labels.push(label);
  }

  return [...items.values()];
}

function attentionName(
  notification: AppNotification,
  leadId: string | null,
  leadsById: Map<string, Lead>
): string {
  if (leadId === null) return "Sem lead associado";
  const lead = leadsById.get(leadId);
  if (lead) return leadDisplayName(lead);
  // Todo lead tem nome de contato ou de empresa; sem nenhum, o lead já foi excluído.
  if (!notification.contactName && !notification.companyName) return "Lead removido";
  return leadDisplayName(notification);
}

// ─── Agenda ───────────────────────────────────────────────────

export type AppointmentMoment = "past" | "now" | "next" | "later";

/** Situação de cada compromisso do dia; só o primeiro que ainda não começou é o próximo. */
export function appointmentMoments(
  appointments: Appointment[],
  now: Date
): { appointment: Appointment; moment: AppointmentMoment }[] {
  let nextFound = false;
  return [...appointments]
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())
    .map((appointment) => {
      const start = new Date(appointment.startTime);
      const end = appointment.endTime ? new Date(appointment.endTime) : start;
      if (appointment.status === "completed" || end <= now) return { appointment, moment: "past" as const };
      if (start <= now) return { appointment, moment: "now" as const };
      if (nextFound) return { appointment, moment: "later" as const };
      nextFound = true;
      return { appointment, moment: "next" as const };
    });
}

// ─── Estado do agente ─────────────────────────────────────────

export type WhatsappState = "loading" | "connected" | "disconnected" | "not-connected" | "unknown";
export type RepliesState = "loading" | "on" | "paused" | "limit-reached" | "unknown";
export type StatusTone = "ok" | "warning" | "danger" | "neutral";

export interface AgentStatusItem {
  key: "whatsapp" | "replies";
  tone: StatusTone;
  label: string;
  action?: { label: string; to: string };
}

const CONNECTED_STATUSES = new Set(["active", "connected", "loggedin", "logged_in", "open"]);

export function isWhatsappConnected(status: string | null | undefined): boolean {
  return CONNECTED_STATUSES.has(String(status ?? "").trim().toLowerCase());
}

export function agentStatus(whatsapp: WhatsappState, replies: RepliesState): AgentStatusItem[] {
  const items: AgentStatusItem[] = [];

  if (whatsapp === "connected") {
    items.push({ key: "whatsapp", tone: "ok", label: "WhatsApp conectado" });
  } else if (whatsapp === "disconnected") {
    items.push({
      key: "whatsapp",
      tone: "danger",
      label: "WhatsApp desconectado",
      action: { label: "Reconectar", to: "/ai-profile/conexao" },
    });
  } else if (whatsapp === "not-connected") {
    items.push({
      key: "whatsapp",
      tone: "warning",
      label: "WhatsApp ainda não conectado",
      action: { label: "Conectar", to: "/ai-profile/conexao" },
    });
  } else if (whatsapp === "unknown") {
    items.push({
      key: "whatsapp",
      tone: "neutral",
      label: "Conexão do WhatsApp não confirmada",
      action: { label: "Verificar", to: "/ai-profile/conexao" },
    });
  }

  if (replies === "limit-reached") {
    items.push({
      key: "replies",
      tone: "danger",
      label: "Limite de conversas do plano atingido",
      action: { label: "Ver uso do plano", to: "/uso-do-plano" },
    });
  } else if (replies === "paused") {
    items.push({
      key: "replies",
      tone: "warning",
      label: "Respostas automáticas pausadas",
      action: { label: "Retomar no CRM", to: "/" },
    });
  } else if (replies === "unknown") {
    items.push({ key: "replies", tone: "neutral", label: "Respostas automáticas não confirmadas" });
  } else if (replies === "on" && whatsapp !== "disconnected" && whatsapp !== "not-connected") {
    // Sem WhatsApp ninguém é respondido: dizer "ligadas" ali passaria a ideia contrária.
    items.push({ key: "replies", tone: "ok", label: "Respostas automáticas ligadas" });
  }

  return items;
}

// ─── Configuração do agente ───────────────────────────────────

export interface SetupGroup {
  title: string;
  total: number;
  missing: string[];
}

/** Os nomes dos grupos e dos itens são os da página Identidade do Agente. */
export function agentSetup(profile: AiProfile, config: AgentConfig): SetupGroup[] {
  const group = (title: string, items: [label: string, filled: unknown][]): SetupGroup => ({
    title,
    total: items.length,
    missing: items.filter(([, filled]) => !filled).map(([label]) => label),
  });

  // Filtro 1, 2 e 3 só existem no SDR; os outros agentes têm uma lista única de campos.
  const questions: [string, unknown][] =
    config.agent_mode === "sdr_scheduler"
      ? [
          ["Filtro 1", config.f1_questions.length],
          ["Filtro 2", config.f2_questions.length],
          ["Filtro 3", config.f3_questions.length],
        ]
      : [["Campos de qualificação", config.qualification_fields.some((field) => field.mode !== "off")]];

  return [
    group("Identidade", [
      ["Nome do agente", profile.name],
      ["Empresa", profile.brand_name],
      // Primeiro de todos porque tudo o resto depende dele: as secoes da Camada 4,
      // as fases do fluxo e o playbook do agente saem todos do tipo escolhido.
      // Conta a string vazia como em falta -- e o que o `GET /ai-profiles/me` grava
      // a uma conta nova, e sem esta linha o Dashboard dizia "Identidade: Completa"
      // a quem nao tinha escolhido nada (a forma de vender nunca esta vazia, porque
      // o backend-core grava `sdr_scheduler` por omissao).
      ["Tipo de agente", profile.template_key],
      ["Forma de vender", profile.agent_mode],
      ["Modo de identidade", profile.identity_mode],
      ["Tom de voz", profile.tone_of_voice],
    ]),
    group("Qualificação", [
      ["Nicho", config.niche],
      ["Público", config.target_audience],
      ["Oferta", config.offer_description],
      ...questions,
    ]),
    group("Pipeline", [
      ["Mídia inválida", config.media_fallback],
    ]),
  ];
}
