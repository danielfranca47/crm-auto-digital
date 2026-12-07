import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface FigureFilterProps<T extends string> {
  /** Nome do grupo para leitores de tela. */
  label: string;
  options: { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  /** null = não foi possível saber. */
  counts: Record<T, number> | null;
  loading: boolean;
}

/** Os números são o filtro: carregar num deles mostra só essas linhas. */
export function FigureFilter<T extends string>({
  label,
  options,
  value,
  onChange,
  counts,
  loading,
}: FigureFilterProps<T>) {
  return (
    <Card className="overflow-hidden">
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => next && onChange(next as T)}
        aria-label={label}
        className="grid grid-cols-2 items-stretch gap-px bg-border lg:grid-cols-4"
      >
        {options.map(({ value: option, label: optionLabel, icon: Icon }) => (
          <ToggleGroupItem
            key={option}
            value={option}
            className="group relative h-auto flex-col items-start justify-between gap-1.5 rounded-none bg-card px-5 py-4 text-left font-normal text-foreground before:absolute before:inset-x-0 before:bottom-0 before:h-0.5 hover:bg-muted hover:text-foreground focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=on]:bg-muted data-[state=on]:text-foreground data-[state=on]:before:bg-primary"
          >
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground group-hover:text-foreground group-data-[state=on]:text-foreground">
              {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {optionLabel}
            </span>
            <span className="text-3xl font-semibold leading-none tabular-nums">
              {loading ? (
                <Skeleton className="h-8 w-12" />
              ) : counts ? (
                counts[option].toLocaleString("pt-BR")
              ) : (
                <>
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">Indisponível</span>
                </>
              )}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Card>
  );
}
