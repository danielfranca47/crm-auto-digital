import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface MessageBubbleProps {
  /** `next`: do agente, ainda por enviar. `received`: escrita pelo contato. */
  kind: "next" | "received";
  className?: string;
  children: ReactNode;
}

/** Balão de conversa: contorno tracejado enquanto a mensagem não saiu. */
export function MessageBubble({ kind, className, children }: MessageBubbleProps) {
  return (
    <div
      className={cn(
        "w-fit max-w-full rounded-2xl px-3.5 py-2 text-sm text-foreground [overflow-wrap:anywhere]",
        kind === "received"
          ? "rounded-tl-sm bg-muted"
          : "rounded-tr-sm border border-dashed border-success/60 bg-success/15",
        className
      )}
    >
      {children}
    </div>
  );
}
