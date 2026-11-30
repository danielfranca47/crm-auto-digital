import { differenceInCalendarDays, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatInBusinessTimezone, toBusinessTimezoneDate } from "@/lib/timezone";

/** Dias de calendário entre agora e a data, contados no fuso do negócio (0 = hoje). */
function businessDaysUntil(date: Date, timeZone: string, now: Date): number {
  return differenceInCalendarDays(
    toBusinessTimezoneDate(date, timeZone),
    toBusinessTimezoneDate(now, timeZone)
  );
}

export function isBusinessToday(date: Date, timeZone: string, now: Date = new Date()): boolean {
  return businessDaysUntil(date, timeZone, now) === 0;
}

/** "hoje, 15:00", "amanhã, 15:00" ou "12/03, 15:00" (com ano quando não é o atual). */
export function formatAppointmentLabel(date: Date, timeZone: string, now: Date = new Date()): string {
  const time = formatInBusinessTimezone(date, "HH:mm", timeZone);
  const days = businessDaysUntil(date, timeZone, now);
  if (days === 0) return `hoje, ${time}`;
  if (days === 1) return `amanhã, ${time}`;
  const sameYear =
    formatInBusinessTimezone(date, "yyyy", timeZone) === formatInBusinessTimezone(now, "yyyy", timeZone);
  return `${formatInBusinessTimezone(date, sameYear ? "dd/MM" : "dd/MM/yyyy", timeZone)}, ${time}`;
}

/** "há 4 dias". Mede a última alteração do lead, não o silêncio do cliente. */
export function formatLastUpdate(date: Date): string {
  return formatDistanceToNow(date, { addSuffix: true, locale: ptBR });
}

/** O SQLite grava CURRENT_TIMESTAMP em UTC sem fuso; sem o "Z" o navegador leria como hora local. */
export function parseUtcTimestamp(value: Date | string): Date {
  if (value instanceof Date) return value;
  const iso = value.trim().replace(" ", "T");
  const hasZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(iso);
  return new Date(hasZone || !iso.includes("T") ? iso : `${iso}Z`);
}
