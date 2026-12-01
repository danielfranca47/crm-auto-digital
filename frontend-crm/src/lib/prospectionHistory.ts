import { isValid } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import { parseUtcTimestamp } from "@/lib/leadCardDates";
import type { ProspectionHistoryEntry, ProspectionStatus, ProspectionSummary } from "@/services/api";

export type HistoryStatusFilter = "all" | ProspectionStatus;
export type HistoryChannelFilter = "all" | "whatsapp" | "email";

const CHANNEL_LABELS = new Map([
  ["whatsapp", "WhatsApp"],
  ["email", "E-mail"],
]);

const SEND_ACTIONS = new Set<string>(["sent", "manual_outbound", "failed", "queued"]);

/** Falso para os eventos internos que um backend anterior a `prospection_history.py` ainda devolve. */
export function isSend(entry: ProspectionHistoryEntry): boolean {
  return SEND_ACTIONS.has(entry.action);
}

export function entryStatus(entry: ProspectionHistoryEntry): ProspectionStatus {
  return entry.action === "manual_outbound" ? "sent" : entry.action;
}

/** "+5511912345678" → "+55 11 91234-5678". Números de outros países ficam como estão. */
function formatPhone(phone: string): string {
  return phone.replace(/^\+?55(\d{2})(\d{4,5})(\d{4})$/, "+55 $1 $2-$3");
}

/** "WhatsApp, +55 11 91234-5678". Os envios manuais não guardam o canal, por isso mostram só o número. */
export function entryContact(entry: ProspectionHistoryEntry): string {
  const address = entry.channel === "email" ? entry.email : formatPhone(entry.phone);
  return [CHANNEL_LABELS.get(entry.channel) ?? entry.channel, address].filter(Boolean).join(", ");
}

// Códigos gravados por agent-local/agent/whatsapp_runner.py.
const WHATSAPP_FAILURES = new Map([
  ["invalid_number", "O número não está no WhatsApp."],
  ["not_logged", "O WhatsApp Web estava desconectado. Leia o QR code no computador que faz os envios."],
  ["open_timeout", "O WhatsApp Web não abriu a conversa a tempo."],
  ["composer_timeout", "O WhatsApp Web não abriu a conversa a tempo."],
  ["send_button_not_found", "O WhatsApp Web não mostrou o botão de enviar."],
  ["send_confirm_timeout", "O envio não foi confirmado. Veja a conversa antes de enviar de novo."],
  ["sendfail", "O envio não foi confirmado. Veja a conversa antes de enviar de novo."],
]);

// Início das mensagens gravadas por backend-executors/app/runners/email.py.
const EMAIL_FAILURES: [prefix: string, reason: string][] = [
  ["usuário sem conta de email", "Nenhuma conta de e-mail conectada. Conecte a sua em Conta, no app Gerador de Leads."],
  ["autenticação SMTP recusada", "O provedor de e-mail recusou a senha. Confira a sua em Conta, no app Gerador de Leads."],
  ["erro ao enviar via SMTP", "O provedor de e-mail não aceitou o envio."],
  ["erro ao buscar credencial SMTP", "Não foi possível ler a sua conta de e-mail."],
  ["payload incompleto", "Faltava o e-mail do contato ou o texto da mensagem."],
];

export function failureReason(notes: string): string {
  const code = notes.trim();
  if (!code || code === "erro") return "Motivo não informado.";
  const email = EMAIL_FAILURES.find(([prefix]) => code.startsWith(prefix));
  return WHATSAPP_FAILURES.get(code) ?? email?.[1] ?? code;
}

/** Segunda linha de um envio: o motivo da falha, ou o texto que foi enviado à mão. */
export function entryDetail(entry: ProspectionHistoryEntry): string | null {
  if (entry.action === "failed") return failureReason(entry.notes);
  if (entry.action === "manual_outbound") return entry.notes.trim() || null;
  return null;
}

export function countFor(summary: ProspectionSummary, status: HistoryStatusFilter): number {
  return status === "all" ? summary.sent + summary.failed + summary.queued : summary[status];
}

export interface HistoryDay {
  key: string;
  label: string;
  entries: (ProspectionHistoryEntry & { time: string | null })[];
}

/** Agrupa por dia no fuso do negócio. As entradas já chegam da mais recente para a mais antiga. */
export function groupByDay(entries: ProspectionHistoryEntry[], timeZone: string, now: Date): HistoryDay[] {
  const dayOf = (date: Date) => formatInTimeZone(date, timeZone, "yyyy-MM-dd");
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getTime() - 24 * 3_600_000));

  const days: HistoryDay[] = [];
  for (const entry of entries) {
    const parsed = parseUtcTimestamp(entry.created_at);
    const date = isValid(parsed) ? parsed : null;
    const key = date ? dayOf(date) : "";
    if (days[days.length - 1]?.key !== key) {
      days.push({ key, label: date ? dayLabel(date, key, today, yesterday, timeZone) : "Sem data", entries: [] });
    }
    days[days.length - 1].entries.push({ ...entry, time: date && formatInTimeZone(date, timeZone, "HH:mm") });
  }
  return days;
}

function dayLabel(date: Date, day: string, today: string, yesterday: string, timeZone: string): string {
  if (day === today) return "Hoje";
  if (day === yesterday) return "Ontem";
  const pattern = day.slice(0, 4) === today.slice(0, 4) ? "EEEE, d 'de' MMMM" : "d 'de' MMMM 'de' yyyy";
  const label = formatInTimeZone(date, timeZone, pattern, { locale: ptBR });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
