import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { AttentionItem } from "@/lib/dashboardMetrics";
import { formatLastUpdate } from "@/lib/leadCardDates";

const VISIBLE_ITEMS = 5;

interface AttentionListProps {
  items: AttentionItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  className?: string;
}

export function AttentionList({ items, loading, error, onRetry, className }: AttentionListProps) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, VISIBLE_ITEMS);

  return (
    <DashboardSection
      title="Precisa da sua atenção"
      description="Contatos com um aviso que ninguém viu ainda."
      className={className}
    >
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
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
          Não foi possível carregar os avisos.
        </SectionMessage>
      ) : items.length === 0 ? (
        <SectionMessage>
          Nenhum aviso por ver. Quando um contato responder a um follow-up, der sinal de compra ou pagar, ele aparece
          aqui.
        </SectionMessage>
      ) : (
        <>
          <ul className="divide-y divide-border">
            {visible.map((item) => (
              <li key={item.key} className="flex items-baseline justify-between gap-4 py-3 text-sm first:pt-1">
                <div className="min-w-0">
                  <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]" title={item.name}>
                    {item.name}
                  </p>
                  <p className="text-muted-foreground">{item.labels.join(", ")}</p>
                </div>
                <p className="shrink-0 text-muted-foreground">{formatLastUpdate(item.latestAt)}</p>
              </li>
            ))}
          </ul>
          {items.length > VISIBLE_ITEMS && (
            <Button
              variant="ghost"
              size="sm"
              className={`mt-1 self-start ${quietButtonClass}`}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Ver menos" : `Ver mais ${items.length - VISIBLE_ITEMS}`}
            </Button>
          )}
        </>
      )}
    </DashboardSection>
  );
}
