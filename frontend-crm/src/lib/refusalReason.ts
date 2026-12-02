import { ApiError } from "@/lib/api-client";

/** Porque é que o backend recusou o pedido. Numa falha do servidor ou da rede vale o texto alternativo. */
export function refusalReason(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError) || !error.status || error.status >= 500) return fallback;
  const detail = (error.data as { detail?: unknown } | undefined)?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  // Os limites do plano devolvem { error, message }.
  const message = (detail as { message?: unknown } | undefined)?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}
