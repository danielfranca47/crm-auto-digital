import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { LeadSummary } from "@/lib/dashboardMetrics";

function leftOutText({ monitored, archived }: LeadSummary): string | null {
  const parts: string[] = [];
  if (monitored > 0) parts.push(monitored === 1 ? "1 conversa monitorada" : `${monitored} conversas monitoradas`);
  if (archived > 0) parts.push(archived === 1 ? "1 lead arquivado" : `${archived} leads arquivados`);
  if (parts.length === 0) return null;
  return `Fora desta conta: ${parts.join(" e ")}.`;
}

interface LeadsByStageProps {
  summary: LeadSummary;
  loading: boolean;
  error: boolean;
  className?: string;
}

export function LeadsByStage({ summary, loading, error, className }: LeadsByStageProps) {
  const { stages, inProgress } = summary;
  const largest = Math.max(...stages.map((stage) => stage.count), 1);
  const leftOut = leftOutText(summary);

  return (
    <DashboardSection
      title="Leads por etapa"
      description="Onde está agora cada lead em andamento."
      action={
        <Button variant="outline" size="sm" className={quietButtonClass} asChild>
          <Link to="/">Abrir CRM</Link>
        </Button>
      }
      className={className}
    >
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </div>
      ) : error ? (
        <SectionMessage>Não foi possível carregar os leads.</SectionMessage>
      ) : inProgress === 0 ? (
        <SectionMessage>
          Nenhum lead em andamento. Quem escrever no WhatsApp conectado aparece aqui; também dá para adicionar leads no
          CRM.
        </SectionMessage>
      ) : (
        <ol className="space-y-2.5">
          {stages.map(({ id, title, count }) => {
            const share = Math.round((count / inProgress) * 100);
            return (
              <li
                key={id}
                title={`${count} de ${inProgress} leads em andamento (${share}%)`}
                className="grid grid-cols-[7.75rem_minmax(0,1fr)] items-center gap-3 text-sm"
              >
                <span className={count === 0 ? "text-muted-foreground" : undefined}>{title}</span>
                <span className="flex items-center gap-2 border-l border-border">
                  {count > 0 && (
                    <span
                      aria-hidden="true"
                      className="h-4 min-w-1 rounded-r bg-primary"
                      // 5rem reservados à direita para o número e a percentagem
                      style={{ width: `calc((100% - 5rem) * ${count / largest})` }}
                    />
                  )}
                  <span className={count === 0 ? "pl-2 text-muted-foreground" : "font-semibold"}>{count}</span>
                  {count > 0 && <span className="text-xs text-muted-foreground">{share}%</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {!loading && !error && leftOut && <p className="mt-4 text-sm text-muted-foreground">{leftOut}</p>}
    </DashboardSection>
  );
}
