import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { AttentionItem } from "@/lib/dashboardMetrics";
import { formatLastUpdate } from "@/lib/leadCardDates";

const VISIBLE_ITEMS = 5;

interface LeadActions {
  canOpenLead: (leadId: string) => boolean;
  onOpenLead: (leadId: string) => void;
}

interface AttentionListProps extends LeadActions {
  items: AttentionItem[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Devolve false quando não foi possível gravar. */
  onMarkSeen: (notificationIds: number[]) => Promise<boolean>;
  className?: string;
}

export function AttentionList({
  items,
  loading,
  error,
  onRetry,
  canOpenLead,
  onOpenLead,
  onMarkSeen,
  className,
}: AttentionListProps) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const visible = expanded ? items : items.slice(0, VISIBLE_ITEMS);

  const markSeen = async (item: AttentionItem) => {
    setSaving(true);
    const saved = await onMarkSeen(item.notificationIds);
    setSaving(false);
    // A linha desaparece: sem isto o foco do teclado voltava ao início da página.
    if (saved) contentRef.current?.focus();
  };

  return (
    <DashboardSection
      title="Precisa da sua atenção"
      description="Contatos com um aviso que ninguém marcou como visto."
      className={className}
    >
      <div
        ref={contentRef}
        tabIndex={-1}
        className="flex flex-col rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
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
                <li
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm first:pt-1"
                >
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="line-clamp-2 font-medium [overflow-wrap:anywhere]" title={item.name}>
                      {item.name}
                    </p>
                    <p className="text-muted-foreground">
                      {item.labels.join(", ")}, {formatLastUpdate(item.latestAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <ItemAction item={item} canOpenLead={canOpenLead} onOpenLead={onOpenLead} />
                    <Button
                      variant="ghost"
                      size="sm"
                      className={quietButtonClass}
                      title="Marcar como visto"
                      aria-label={`Marcar como visto: ${item.name}`}
                      disabled={saving}
                      onClick={() => markSeen(item)}
                    >
                      <Check />
                      Visto
                    </Button>
                  </div>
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
      </div>
    </DashboardSection>
  );
}

/** Mesmo destino do aviso no cartão do Kanban: a resposta a um follow-up resolve-se na Central de Follow-ups. */
function ItemAction({ item, canOpenLead, onOpenLead }: LeadActions & { item: AttentionItem }) {
  const { leadId, latestType, name } = item;
  if (!leadId || !canOpenLead(leadId)) return null;

  if (latestType === "followup_paused_by_reply") {
    return (
      <Button variant="outline" size="sm" className={quietButtonClass} asChild>
        <Link to={`/follow-ups?leadId=${leadId}`} aria-label={`Ver follow-up: ${name}`}>
          Ver follow-up
        </Link>
      </Button>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className={quietButtonClass}
      aria-label={`Abrir lead: ${name}`}
      onClick={() => onOpenLead(leadId)}
    >
      Abrir lead
    </Button>
  );
}
