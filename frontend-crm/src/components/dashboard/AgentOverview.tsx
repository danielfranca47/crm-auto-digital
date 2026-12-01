import { Link } from "react-router-dom";
import { AlertCircle, AlertTriangle, CheckCircle2, HelpCircle, Settings2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import type { AgentStatusItem, StatusTone } from "@/lib/dashboardMetrics";
import { cn } from "@/lib/utils";

// Cor só no fundo: o texto e o ícone ficam na cor do texto para se lerem nos dois temas.
const TONES: Record<StatusTone, { icon: LucideIcon; className: string }> = {
  ok: { icon: CheckCircle2, className: "bg-success/15" },
  warning: { icon: AlertTriangle, className: "bg-warning/25" },
  danger: { icon: AlertCircle, className: "bg-destructive/20" },
  neutral: { icon: HelpCircle, className: "bg-muted" },
};

export interface HeadlineFigure {
  label: string;
  /** null = não foi possível saber. */
  value: number | null;
  loading: boolean;
}

interface AgentOverviewProps {
  name: string | null;
  brandName: string | null;
  profileLoading: boolean;
  status: AgentStatusItem[];
  statusLoading: boolean;
  figures: HeadlineFigure[];
}

/** Primeiro bloco da página: o agente está a funcionar e quanto há em mãos. */
export function AgentOverview({
  name,
  brandName,
  profileLoading,
  status,
  statusLoading,
  figures,
}: AgentOverviewProps) {
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row">
        <div className="min-w-0 space-y-3">
          {profileLoading ? (
            <Skeleton className="h-6 w-48" />
          ) : (
            <h2 className="text-lg font-semibold leading-tight [overflow-wrap:anywhere]">
              {name || "Seu agente"}
              {brandName && <span className="font-normal text-muted-foreground">, {brandName}</span>}
            </h2>
          )}

          <ul className="flex flex-wrap gap-2" aria-label="Estado do agente" aria-busy={statusLoading}>
            {status.map((item) => {
              const { icon: Icon, className } = TONES[item.tone];
              return (
                <li
                  key={item.key}
                  className={cn(
                    "flex flex-wrap items-center gap-x-2 rounded-md px-2.5 py-1.5 text-sm text-foreground",
                    className
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                  {item.action && (
                    <Link
                      to={item.action.to}
                      className="rounded-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.action.label}
                    </Link>
                  )}
                </li>
              );
            })}
            {statusLoading && (
              <li>
                <Skeleton className="h-8 w-44" />
                <span className="sr-only">Verificando o estado do agente</span>
              </li>
            )}
          </ul>
        </div>

        <Button variant="outline" size="sm" className={cn("shrink-0", quietButtonClass)} asChild>
          <Link to="/ai-profile">
            <Settings2 />
            Configurar agente
          </Link>
        </Button>
      </div>

      <dl className="grid grid-cols-2 gap-px border-t border-border bg-border md:grid-cols-4">
        {figures.map(({ label, value, loading }) => (
          <div key={label} className="relative flex flex-col-reverse justify-end gap-1 bg-card px-5 py-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-3xl font-semibold leading-none">
              {loading ? (
                <Skeleton className="h-8 w-12" />
              ) : (
                value ?? (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">Indisponível</span>
                  </>
                )
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
