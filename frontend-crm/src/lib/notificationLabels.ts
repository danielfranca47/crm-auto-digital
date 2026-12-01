const NOTIFICATION_LABELS: Record<string, string> = {
  followup_paused_by_reply: "Respondeu ao follow-up",
  buying_signal_detected: "Sinal de compra",
  payment_confirmed: "Pagamento confirmado",
  payment_unmatched: "Pagamento sem lead correspondente",
};

/** Texto de um tipo de notificação, igual no cartão do Kanban e no Dashboard. */
export function notificationLabel(type: string): string {
  return NOTIFICATION_LABELS[type] ?? "Nova notificação";
}
