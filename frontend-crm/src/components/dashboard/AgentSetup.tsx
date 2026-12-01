import { Link } from "react-router-dom";
import { CheckCircle2, CircleDashed, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { SetupGroup } from "@/lib/dashboardMetrics";

interface AgentSetupProps {
  groups: SetupGroup[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  className?: string;
}

export function AgentSetup({ groups, loading, error, onRetry, className }: AgentSetupProps) {
  const complete = groups.every((group) => group.missing.length === 0);

  return (
    <DashboardSection
      title="Configuração do agente"
      action={
        !loading && !error && !complete ? (
          <Button variant="outline" size="sm" className={quietButtonClass} asChild>
            <Link to="/ai-profile">Completar</Link>
          </Button>
        ) : undefined
      }
      className={className}
    >
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : error ? (
        <SectionMessage
          action={
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={onRetry}>
              <RefreshCw />
              Tentar de novo
            </Button>
          }
        >
          Não foi possível carregar a configuração do agente.
        </SectionMessage>
      ) : (
        <ul className="divide-y divide-border">
          {groups.map(({ title, total, missing }) => {
            const done = missing.length === 0;
            const Icon = done ? CheckCircle2 : CircleDashed;
            return (
              <li key={title} className="flex items-start gap-3 py-3 text-sm first:pt-1">
                <Icon
                  className={done ? "mt-0.5 h-4 w-4 shrink-0 text-success" : "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="font-medium">{title}</p>
                    <p className="text-muted-foreground">
                      {done ? "Completa" : `${total - missing.length} de ${total}`}
                    </p>
                  </div>
                  {!done && <p className="text-muted-foreground">Falta: {missing.join(", ")}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardSection>
  );
}
