const NOTIFICATION_LABELS: Record<string, string> = {
  opt_out: "Pediu para não receber mensagens",
  opt_out_reply: "Escreveu depois de pedir para parar",
  handoff_requested: "Pediu para falar com uma pessoa",
  handoff_other: "A IA passou a conversa para você",
  followup_paused_by_reply: "Respondeu ao follow-up",
  buying_signal_detected: "Sinal de compra",
  payment_confirmed: "Pagamento confirmado",
  payment_unmatched: "Pagamento sem lead correspondente",
};

/** Texto de um tipo de notificação, igual no cartão do Kanban e no Dashboard. */
export function notificationLabel(type: string): string {
  return NOTIFICATION_LABELS[type] ?? "Nova notificação";
}

/** Avisos de quem pediu para parar: destacados a vermelho. */
export function isStopNotification(type: string): boolean {
  return type === "opt_out" || type === "opt_out_reply";
}
