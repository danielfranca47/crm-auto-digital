import { isValid } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import { KANBAN_COLUMNS } from "@/data/mockData";
import { formatAppointmentLabel, formatLastUpdate, parseUtcTimestamp } from "@/lib/leadCardDates";
import { formatPhone } from "@/lib/phone";
import type { FollowUpLead } from "@/services/api";
import type { AgentTypeKey } from "@/utils/agentType";
import { leadDisplayName } from "@/utils/leadDisplayName";

// ─── Situações e grupos ───────────────────────────────────────

export type FollowUpGroup = "attention" | "scheduled" | "stopped";
export type FollowUpFilter = "all" | FollowUpGroup;

export type FollowUpSituation =
  | "replied"
  | "late"
  | "no-date"
  | "sending"
  | "scheduled"
  | "paused"
  | "registered"
  | "bot-back-on"
  | "bot-off"
  | "not-started"
  | "unknown-agent"
  | "waiting-link";

/** A ordem das chaves é a ordem das linhas dentro de cada grupo. */
const GROUP_OF: Record<FollowUpSituation, FollowUpGroup> = {
  replied: "attention",
  late: "attention",
  "no-date": "attention",
  sending: "scheduled",
  scheduled: "scheduled",
  paused: "stopped",
  registered: "stopped",
  "bot-back-on": "stopped",
  "bot-off": "stopped",
  "not-started": "stopped",
  "unknown-agent": "stopped",
  "waiting-link": "stopped",
};

const SITUATION_ORDER = Object.keys(GROUP_OF) as FollowUpSituation[];

export const GROUP_TITLES: Record<FollowUpGroup, string> = {
  attention: "Precisam de atenção",
  scheduled: "Programados",
  stopped: "Parados",
};

// O reconciliador corre a cada minuto: até aqui a mensagem ainda está a caminho.
const LATE_AFTER_MS = 10 * 60_000;

export function isBotOff(lead: FollowUpLead): boolean {
  return Number(lead.bot_disabled) === 1;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = parseUtcTimestamp(value);
  return isValid(date) ? date : null;
}

export function followUpSituation(
  lead: FollowUpLead,
  agentType: AgentTypeKey | null,
  now: Date
): FollowUpSituation {
  const contract = lead.followup_contract;
  if (!contract) {
    if (agentType === "agent_2") return "waiting-link";
    return agentType ? "not-started" : "unknown-agent";
  }

  const status = lead.followup_status ?? contract.status;
  // "Apenas registrar" começa parado, à espera de alguém começar os envios.
  if (status === "manually_paused") return contract.stop_reason === "register_only" ? "registered" : "paused";
  // `paused` cobre duas situações: o contato respondeu ou o bot foi desligado.
  if (status === "paused") {
    if (contract.stop_reason !== "handoff_human") return "replied";
    return isBotOff(lead) ? "bot-off" : "bot-back-on";
  }

  // Com o bot desligado (neste contato ou na pausa geral) o reconciliador salta o envio.
  if (isBotOff(lead)) return "bot-off";
  const sendAt = parseDate(lead.next_followup_at);
  if (!sendAt) return "no-date";
  const overdueMs = now.getTime() - sendAt.getTime();
  if (overdueMs > LATE_AFTER_MS) return "late";
  return overdueMs >= 0 ? "sending" : "scheduled";
}

/**
 * Se o formulário "Iniciar follow-up" vai enviar mensagens. Mesma regra que `start_sends_messages` no
 * backend: "Apenas registrar" e, no Agente 03, "Precisa reagendar" com "remarcar automaticamente? Não"
 * (resposta guardada em `proposalSent`) não enviam.
 */
export function startSendsMessages(form: {
  agentType: string;
  meeting: string;
  outcome: string;
  goal: string;
  proposalSent: string;
}): boolean {
  if (form.goal === "register_only") return false;
  return !(
    form.agentType === "agent_3" &&
    form.meeting === "yes" &&
    form.outcome === "reschedule_needed" &&
    form.proposalSent === "no"
  );
}

export interface FollowUpItem {
  lead: FollowUpLead;
  name: string;
  agentType: AgentTypeKey | null;
  situation: FollowUpSituation;
  group: FollowUpGroup;
  /** Da coluna do lead, não do contrato: o reconciliador adia a data sem mexer no contrato. */
  sendAt: Date | null;
}

export function canPause({ group, situation }: FollowUpItem): boolean {
  return group === "scheduled" || situation === "late";
}

/** As outras mensagens já saíram, estão saindo ou não têm data. */
export function canEdit({ situation }: FollowUpItem): boolean {
  return situation === "scheduled" || situation === "late";
}

/** Texto da próxima mensagem em edição. */
export interface MessageDraft {
  text: string;
  /** Texto guardado quando a edição começou. */
  original: string;
  /** Envios feitos quando a edição começou. */
  attempts: number;
}

export function newDraft({ lead }: FollowUpItem): MessageDraft {
  const contract = lead.followup_contract;
  const original = contract?.scheduled_message?.content?.trim() ?? "";
  return { text: original, original, attempts: contract?.attempts ?? 0 };
}

export function isDirty(draft: MessageDraft): boolean {
  return draft.text.trim() !== draft.original;
}

/** Por que o texto em edição já não pode ser salvo; null se pode. */
export function editBlockReason(item: FollowUpItem, draft: MessageDraft): string | null {
  // Com mais envios do que no início, o texto era da mensagem que entretanto saiu.
  if ((item.lead.followup_contract?.attempts ?? 0) !== draft.attempts) {
    return "Esta mensagem já saiu. O texto não foi salvo.";
  }
  if (canEdit(item)) return null;
  if (item.situation === "sending") return "A mensagem está saindo agora e já não dá para mudar.";
  if (item.situation === "replied") return "O contato respondeu e os envios pararam. O texto não foi salvo.";
  return "Os envios pararam. O texto não foi salvo.";
}

/** Nada troca `{{nome_lead}}` e afins: com eles a mensagem não se salva, e uma já guardada não sai. */
export function hasPlaceholder(text: string): boolean {
  return /\{\{.*?\}\}/.test(text);
}

/** Sem nome, o telefone identifica melhor o contato do que "Lead sem nome". */
function itemName(lead: FollowUpLead): string {
  const named = !!lead.contactName?.trim() || !!lead.companyName?.trim();
  return named || !lead.phone ? leadDisplayName(lead) : formatPhone(lead.phone);
}

export function toFollowUpItems(
  leads: FollowUpLead[],
  agentTypeOf: (lead: FollowUpLead) => AgentTypeKey | null,
  now: Date
): FollowUpItem[] {
  const items = leads.map((lead): FollowUpItem => {
    const agentType = agentTypeOf(lead);
    const situation = followUpSituation(lead, agentType, now);
    return {
      lead,
      name: itemName(lead),
      agentType,
      situation,
      group: GROUP_OF[situation],
      sendAt: parseDate(lead.next_followup_at),
    };
  });

  // Em cada situação: quem respondeu há menos tempo e a mensagem que sai mais cedo vêm primeiro.
  const position = (item: FollowUpItem): number => {
    if (item.situation === "replied") {
      return -(parseDate(item.lead.last_reply?.createdAt ?? item.lead.lastMovement)?.getTime() ?? 0);
    }
    return item.sendAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
  };
  return items.sort(
    (a, b) =>
      SITUATION_ORDER.indexOf(a.situation) - SITUATION_ORDER.indexOf(b.situation) || position(a) - position(b)
  );
}

export function countByFilter(items: FollowUpItem[]): Record<FollowUpFilter, number> {
  const counts = { all: items.length, attention: 0, scheduled: 0, stopped: 0 };
  for (const item of items) counts[item.group] += 1;
  return counts;
}

const withoutAccents = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Procura por nome, sem ligar a acentos, ou por parte do telefone. */
export function matchesSearch(item: FollowUpItem, search: string): boolean {
  const term = withoutAccents(search.trim());
  if (!term) return true;
  if (withoutAccents(item.name).includes(term)) return true;
  const digits = term.replace(/\D/g, "");
  return digits.length >= 3 && (item.lead.phone ?? "").replace(/\D/g, "").includes(digits);
}

/** Id do elemento da linha, para devolver o foco a quem abriu um painel ou uma janela. */
export const followUpRowId = (leadId: number) => `follow-up-${leadId}`;

// ─── Textos ───────────────────────────────────────────────────

/** "hoje às 15:00", para usar a meio de uma frase. */
export function momentText(date: Date, timeZone: string, now: Date): string {
  return formatAppointmentLabel(date, timeZone, now).replace(", ", " às ");
}

/** " há 42 minutos", quando se sabe a hora da resposta. */
function replyAge(lead: FollowUpLead): string {
  const at = parseDate(lead.last_reply?.createdAt);
  return at ? ` ${formatLastUpdate(at)}` : "";
}

/** " em 02/12", o dia em que parou. */
function pausedOn(lead: FollowUpLead, timeZone: string): string {
  const at = parseDate(lead.followup_contract?.manually_paused_at);
  return at ? ` em ${formatInTimeZone(at, timeZone, "dd/MM")}` : "";
}

/** O que se passa com este contato, numa frase. As mensagens programadas usam `upcomingText`. */
export function situationText({ lead, situation, sendAt }: FollowUpItem, timeZone: string, now: Date): string | null {
  switch (situation) {
    case "replied":
      return isBotOff(lead)
        ? `Respondeu${replyAge(lead)}, e o bot está desligado: quem responde é você.`
        : `Respondeu${replyAge(lead)}. Os envios pararam até você decidir.`;
    case "late":
      return `A mensagem devia ter saído ${momentText(sendAt!, timeZone, now)} e ainda não saiu.`;
    case "no-date":
      return "Ficou sem data: a próxima mensagem não vai sair.";
    case "paused":
      return isBotOff(lead)
        ? `Pausado por você${pausedOn(lead, timeZone)}. Para retomar, ligue o bot no contato.`
        : `Pausado por você${pausedOn(lead, timeZone)}.`;
    case "registered":
      return isBotOff(lead)
        ? `Só registrado${pausedOn(lead, timeZone)}: nada é enviado. Para começar os envios, ligue o bot no contato.`
        : `Só registrado${pausedOn(lead, timeZone)}: nada é enviado a este contato.`;
    case "bot-back-on":
      return "Parou quando o bot foi desligado. O bot já está ligado de novo.";
    case "bot-off":
      return "O bot está desligado para este contato.";
    case "not-started":
      return "Está na coluna Follow-up, mas ainda não recebe mensagens.";
    case "unknown-agent":
      return "Está na coluna Follow-up, mas não foi possível identificar o agente.";
    case "waiting-link":
      return "Começa sozinho quando o bot envia o link de pagamento.";
    default:
      return null;
  }
}

/** "2ª mensagem de 4" */
export function positionText(lead: FollowUpLead): string {
  const { attempts, max_attempts: total } = lead.followup_contract!;
  return `${Math.min(attempts + 1, total)}ª mensagem de ${total}`;
}

/** "em 37 min", só na última hora. */
export function countdownText(sendAt: Date, now: Date): string | null {
  const leftMs = sendAt.getTime() - now.getTime();
  // Arredonda para o minuto mais próximo: o relógio da página pode estar 30 segundos atrás.
  const minutes = Math.max(Math.round(leftMs / 60_000), 1);
  return leftMs > 0 && minutes < 60 ? `em ${minutes} min` : null;
}

/** "2ª mensagem de 4, sai em 37 min" */
export function upcomingText({ lead, situation, sendAt }: FollowUpItem, now: Date): string {
  const message = lead.followup_contract?.scheduled_message;
  const countdown = situation === "scheduled" && sendAt ? countdownText(sendAt, now) : null;
  return [
    positionText(lead),
    countdown && `sai ${countdown}`,
    message?.edited_by_user && "editada por você",
    !message?.content?.trim() && "o agente ainda vai escrever",
  ]
    .filter(Boolean)
    .join(", ");
}

const OUTCOME_LABELS: Record<string, string> = {
  hot: "Quente",
  warm: "Morno",
  cold: "Frio",
  lost: "Perdido",
  interested_not_closed: "Interessado",
  reschedule_needed: "Precisa reagendar",
  converted: "Convertido",
};

const VARIANT_LABELS: Record<string, string> = {
  cart_recovery: "Carrinho abandonado",
  client_checkin: "Check-in de cliente",
};

/** Só o que alguém indicou ou que o sistema sabe; sem isso não há etiqueta. */
export function followUpTag(lead: FollowUpLead): { label: string; hot: boolean } | null {
  const contract = lead.followup_contract;
  if (!contract) return null;
  const outcome = (contract.outcome ?? "").toLowerCase();
  const label = OUTCOME_LABELS[outcome] ?? VARIANT_LABELS[contract.followup_variant ?? ""];
  return label ? { label, hot: outcome === "hot" } : null;
}

// Mesmas palavras do formulário "Iniciar follow-up" (FollowUpTransitionModal).
const GOAL_LABELS: Record<string, string> = {
  advance_closing: "Avançar para fechamento",
  nurture: "Nutrir relacionamento",
  reschedule_conversation: "Reagendar conversa",
  register_only: "Apenas registrar",
  recover_and_reschedule: "Recuperar e reagendar",
  reengage: "Reengajar",
  nurture_interest: "Nutrir interesse",
  prompt_reply: "Incentivar resposta",
  prepare_next_conversation: "Preparar próxima conversa",
  reengage_conversation: "Reengajar conversa",
  cart_recovery: "Recuperar o pagamento",
  checkin: "Saber como o cliente está",
};

export function goalLabel(lead: FollowUpLead): string | null {
  return GOAL_LABELS[lead.followup_contract?.followup_goal ?? ""] ?? null;
}

/** A coluna do Kanban, quando não é Acompanhamento: o carrinho fica em Fechamento, o check-in na Lista de Clientes. */
export function otherColumnText(lead: FollowUpLead): string | null {
  if (!lead.category || lead.category === "follow-up") return null;
  return KANBAN_COLUMNS.find((column) => column.id === lead.category)?.title ?? null;
}

export function originText(lead: FollowUpLead): string | null {
  const contract = lead.followup_contract;
  if (contract?.trigger === "auto_inactivity") return "Sozinho, por falta de resposta";
  if (contract?.trigger === "manual_crm_transition") return "Iniciado por você";
  if (contract?.followup_variant === "cart_recovery") return "Sozinho, depois do link de pagamento";
  return null;
}

// ─── Dias ─────────────────────────────────────────────────────

export interface FollowUpDay {
  key: string;
  label: string;
  items: FollowUpItem[];
}

/** Agrupa as mensagens programadas por dia, no fuso do negócio. Os itens já chegam por ordem de envio. */
export function groupByDay(items: FollowUpItem[], timeZone: string, now: Date): FollowUpDay[] {
  const dayOf = (date: Date) => formatInTimeZone(date, timeZone, "yyyy-MM-dd");
  const today = dayOf(now);
  // Pelo calendário: no dia em que a hora muda, "daqui a 24 horas" pode cair dois dias à frente.
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 24 * 3_600_000).toISOString().slice(0, 10);

  const days: FollowUpDay[] = [];
  for (const item of items) {
    // A mensagem a sair agora pode ter a data de há minutos, ainda no dia anterior.
    const key = item.situation === "sending" ? today : dayOf(item.sendAt!);
    if (days[days.length - 1]?.key !== key) {
      const label = key === today ? "Hoje" : key === tomorrow ? "Amanhã" : dayLabel(item.sendAt!, timeZone);
      days.push({ key, label, items: [] });
    }
    days[days.length - 1].items.push(item);
  }
  return days;
}

function dayLabel(date: Date, timeZone: string): string {
  const label = formatInTimeZone(date, timeZone, "EEEE, d 'de' MMMM", { locale: ptBR });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
