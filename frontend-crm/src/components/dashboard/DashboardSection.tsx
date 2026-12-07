import { useId, type ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface DashboardSectionProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Bloco do Dashboard: título, explicação curta e, à direita, a ação do bloco. */
export function DashboardSection({ title, description, action, className, children }: DashboardSectionProps) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className={cn("min-w-0", className)}>
      <Card className="flex h-full flex-col">
        <CardHeader className="flex-row items-start justify-between gap-4 space-y-0 p-5 pb-3">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-base font-semibold leading-tight">
              {title}
            </h2>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </CardHeader>
        <CardContent className="flex flex-1 flex-col p-5 pt-1">{children}</CardContent>
      </Card>
    </section>
  );
}

/** Botão discreto dos blocos: o `hover` padrão da variante `outline` usa o verde do tema escuro. */
export const quietButtonClass = "text-foreground hover:bg-muted hover:text-foreground";

/** Texto de um bloco sem conteúdo ou com falha ao carregar. */
export function SectionMessage({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 pt-1 text-sm text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}
