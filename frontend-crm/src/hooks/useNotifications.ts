import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, AppNotification } from "@/services/api";

/** Avisos que aparecem no cartão com o motivo escrito. */
export const ALERT_LABELS: Record<string, string> = {
  opt_out: "Pediu para não receber mensagens",
  opt_out_reply: "Escreveu depois de pedir para parar",
  handoff_requested: "Pediu para falar com uma pessoa",
  handoff_other: "A IA passou a conversa para você",
};

const FOLLOWUP_REPLY_TYPE = "followup_paused_by_reply";

export type LeadAlert = { type: string; label: string; body: string | null; ids: number[] };

export type LeadAlerts = {
  followupReply: boolean;
  /** Um por tipo, do mais recente para o mais antigo. */
  alerts: LeadAlert[];
  /** Avisos sem etiqueta própria (ex.: sinal de compra). */
  otherIds: number[];
};

function groupByLead(notifications: AppNotification[]) {
  const byLead = new Map<string, LeadAlerts>();
  for (const n of notifications) {
    if (n.lead_id === null) continue;
    const key = String(n.lead_id);
    const entry = byLead.get(key) ?? { followupReply: false, alerts: [], otherIds: [] };
    byLead.set(key, entry);

    if (n.type === FOLLOWUP_REPLY_TYPE) {
      entry.followupReply = true;
    } else if (ALERT_LABELS[n.type]) {
      const same = entry.alerts.find((a) => a.type === n.type);
      if (same) same.ids.push(n.id);
      else entry.alerts.push({ type: n.type, label: ALERT_LABELS[n.type], body: n.body ?? null, ids: [n.id] });
    } else {
      entry.otherIds.push(n.id);
    }
  }
  return byLead;
}

export function useNotifications() {
  const queryClient = useQueryClient();

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: () => api.notifications.getUnread(),
    refetchInterval: 15_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) => api.notifications.markRead(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications-unread"] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.notifications.markAllRead(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications-unread"] }),
  });

  /** Avisos não lidos por lead ID (string). */
  const alertsByLeadId = useMemo(() => groupByLead(notifications), [notifications]);

  return {
    notifications,
    alertsByLeadId,
    markRead: markReadMutation.mutate,
    markAllRead: markAllReadMutation.mutate,
  };
}
