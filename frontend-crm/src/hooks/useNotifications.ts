import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";

export function useNotifications() {
  const queryClient = useQueryClient();

  const { data: notifications = [], isPending, isError, refetch } = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: () => api.notifications.getUnread(),
    refetchInterval: 15_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: number) => api.notifications.markRead(id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications-unread"] }),
  });

  const markManyReadMutation = useMutation({
    mutationFn: (ids: number[]) => Promise.all(ids.map((id) => api.notifications.markRead(id))),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications-unread"] }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => api.notifications.markAllRead(),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["notifications-unread"] }),
  });

  /** Set de lead IDs (string) que têm notificações não lidas. */
  const notifiedLeadIds = useMemo(
    () =>
      new Set(
        notifications
          .filter((n) => n.lead_id !== null)
          .map((n) => String(n.lead_id))
      ),
    [notifications]
  );

  /** Tipos de notificação não lida por lead, sem repetição. */
  const notificationTypesByLead = useMemo(() => {
    const byLead = new Map<string, string[]>();
    for (const n of notifications) {
      if (n.lead_id === null) continue;
      const types = byLead.get(String(n.lead_id)) ?? [];
      if (!types.includes(n.type)) byLead.set(String(n.lead_id), [...types, n.type]);
    }
    return byLead;
  }, [notifications]);

  return {
    notifications,
    isPending,
    isError,
    refetch,
    notifiedLeadIds,
    notificationTypesByLead,
    markRead: markReadMutation.mutate,
    markManyRead: markManyReadMutation.mutateAsync,
    markAllRead: markAllReadMutation.mutate,
  };
}
