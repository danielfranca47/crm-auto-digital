import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface KanbanColumnSkeletonProps {
  /** Título real da coluna — conhecido sem dados (KANBAN_COLUMNS) */
  title: string;
  /** Cor real da coluna, usada no lugar do contador */
  color: string;
  /** Quantos cartões em esqueleto mostrar nesta coluna */
  cardCount?: number;
  /** Mesmo layout empilhado que KanbanColumn usa no telemóvel */
  fullWidth?: boolean;
}

/**
 * Placeholder visual de uma coluna do Kanban durante o primeiro carregamento dos
 * leads. Espelha a estrutura de `KanbanColumn` (mesmas classes de coluna e cartão)
 * para o layout não saltar quando os dados reais chegam, mas sem drag-and-drop:
 * não há nada para arrastar enquanto carrega.
 */
export function KanbanColumnSkeleton({
  title,
  color,
  cardCount = 3,
  fullWidth,
}: KanbanColumnSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "kanban-column",
        fullWidth ? "w-full" : "flex h-full w-72 shrink-0 flex-col"
      )}
    >
      <div className="kanban-column-header p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-foreground text-sm truncate">{title}</h3>
          <span
            className="w-6 h-6 rounded-full shrink-0 animate-pulse opacity-40"
            style={{ backgroundColor: color }}
          />
        </div>
      </div>

      <div className={cn("p-4", !fullWidth && "flex-1 min-h-0")}>
        {Array.from({ length: cardCount }, (_, i) => (
          <div key={i} className="lead-card p-4 mb-3">
            <Skeleton className="h-4 w-3/4 mb-3" />
            <Skeleton className="h-3 w-1/2 mb-2" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
