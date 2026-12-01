import { AlertCircle, CheckCircle2, Clock, type LucideIcon } from "lucide-react";
import type { ProspectionStatus } from "@/services/api";

// Cor só no fundo: o texto e o ícone ficam na cor do texto para se lerem nos dois temas.
export const STATUS_STYLES: Record<ProspectionStatus, { icon: LucideIcon; label: string; className: string }> = {
  sent: { icon: CheckCircle2, label: "Enviado", className: "bg-success/15" },
  failed: { icon: AlertCircle, label: "Falhou", className: "bg-destructive/20" },
  queued: { icon: Clock, label: "Na fila", className: "bg-muted" },
};
