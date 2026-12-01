import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { STATUS_STYLES } from "@/components/prospection-history/statusStyles";
import { countFor, type HistoryStatusFilter } from "@/lib/prospectionHistory";
import type { ProspectionSummary } from "@/services/api";

const OPTIONS: { value: HistoryStatusFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "sent", label: "Enviados" },
  { value: "failed", label: "Falharam" },
  { value: "queued", label: "Na fila" },
];

interface HistoryFilterProps {
  value: HistoryStatusFilter;
  onChange: (value: HistoryStatusFilter) => void;
  /** null = não foi possível saber. */
  summary: ProspectionSummary | null;
  loading: boolean;
}

/** Os números são o filtro: carregar num deles mostra só esses envios. */
export function HistoryFilter({ value, onChange, summary, loading }: HistoryFilterProps) {
  return (
    <Card className="overflow-hidden">
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => next && onChange(next as HistoryStatusFilter)}
        aria-label="Mostrar envios"
        className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4"
      >
        {OPTIONS.map((option) => {
          const Icon = option.value === "all" ? null : STATUS_STYLES[option.value].icon;
          return (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className="group relative h-auto flex-col items-start justify-start gap-1.5 rounded-none bg-card px-5 py-4 text-left font-normal text-foreground before:absolute before:inset-x-0 before:bottom-0 before:h-0.5 hover:bg-muted hover:text-foreground focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=on]:bg-muted data-[state=on]:text-foreground data-[state=on]:before:bg-primary"
            >
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground group-hover:text-foreground group-data-[state=on]:text-foreground">
                {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                {option.label}
              </span>
              <span className="text-3xl font-semibold leading-none tabular-nums">
                {loading ? (
                  <Skeleton className="h-8 w-12" />
                ) : summary ? (
                  countFor(summary, option.value).toLocaleString("pt-BR")
                ) : (
                  <>
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">Indisponível</span>
                  </>
                )}
              </span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </Card>
  );
}
