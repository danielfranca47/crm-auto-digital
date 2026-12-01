import { useQuery } from "@tanstack/react-query";
import { useUsage } from "@/hooks/useUsage";
import { useWhatsappConnectionAlert } from "@/hooks/useWhatsappConnectionAlert";
import { ApiError } from "@/lib/api-client";
import { isWhatsappConnected, type RepliesState, type WhatsappState } from "@/lib/dashboardMetrics";
import { api } from "@/services/api";

/** Repete só falhas de rede ou 5xx; um 4xx não muda à segunda tentativa. */
export const retryServerErrors = (failureCount: number, error: unknown) =>
  failureCount < 1 && !(error instanceof ApiError && !!error.status && error.status < 500);

/**
 * Estado do agente no Dashboard. Só afirma o que foi confirmado: na dúvida devolve `unknown`.
 *
 * `/whatsapp/status` responde "disconnected" também quando o provedor falha, por isso só
 * serve para confirmar a conexão; quem acusa a desconexão é o alerta do core.
 */
export function useAgentStatus(): { whatsapp: WhatsappState; replies: RepliesState } {
  const { disconnected } = useWhatsappConnectionAlert();
  const { data: usage } = useUsage();

  const whatsappQuery = useQuery({
    queryKey: ["whatsapp-status"],
    queryFn: () => api.crm.whatsappStatus(),
    staleTime: 60_000,
    retry: retryServerErrors,
  });

  const pauseQuery = useQuery({
    queryKey: ["bot-pause-status"],
    queryFn: () => api.getBotPauseStatus(),
    refetchInterval: 30_000,
    retry: retryServerErrors,
  });

  let whatsapp: WhatsappState = "unknown";
  if (disconnected) whatsapp = "disconnected";
  else if (whatsappQuery.isPending) whatsapp = "loading";
  else if (whatsappQuery.error instanceof ApiError && whatsappQuery.error.status === 404) whatsapp = "not-connected";
  else if (isWhatsappConnected(whatsappQuery.data?.status)) whatsapp = "connected";

  const conversations = usage?.usage?.ia_monthly as { pct?: number | null } | undefined;
  let replies: RepliesState = "unknown";
  if ((conversations?.pct ?? 0) >= 100) replies = "limit-reached";
  else if (pauseQuery.isPending) replies = "loading";
  else if (pauseQuery.data) replies = pauseQuery.data.is_paused ? "paused" : "on";

  return { whatsapp, replies };
}
