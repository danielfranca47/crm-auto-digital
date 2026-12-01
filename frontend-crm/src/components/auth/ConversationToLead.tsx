import { Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SALES_FLOW_PHASE_COLORS,
  SALES_FLOW_PHASE_ID_LABELS,
  SALES_FLOW_PHASES_BY_AGENT_MODE,
} from "@/types/agente";

const MESSAGES = [
  { from: "lead", text: "Oi! Ainda têm horário na sexta à tarde?" },
  { from: "agent", text: "Temos às 15h e às 16h30. Qual prefere?" },
  { from: "lead", text: "15h está ótimo." },
  { from: "agent", text: "Marcado para sexta, às 15h." },
] as const;

const PHASES = SALES_FLOW_PHASES_BY_AGENT_MODE.agenda;
const CURRENT = PHASES.indexOf("p3b");

/** Conversa de exemplo que se torna um cartão do Kanban. Puramente ilustrativa. */
export function ConversationToLead() {
  return (
    <figure className="w-full max-w-md">
      <div className="space-y-3" aria-hidden="true">
        {MESSAGES.map(({ from, text }) => (
          <p
            key={text}
            className={cn(
              "w-fit max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
              from === "lead"
                ? "rounded-bl-sm border border-border bg-card"
                : "ml-auto rounded-br-sm bg-primary/20"
            )}
          >
            {text}
          </p>
        ))}
      </div>

      <div
        aria-hidden="true"
        className="mt-10 space-y-3 rounded-lg border border-lead-card-border bg-lead-card p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:fill-mode-both motion-safe:delay-700 motion-safe:duration-500"
      >
        <p className="text-base font-semibold">Marina Alves</p>
        <p className="flex items-center gap-2 text-sm">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-success" />
          Compromisso sexta, 15:00
        </p>
        <div className="space-y-1">
          <div className="flex gap-1">
            {PHASES.map((phase, i) => (
              <span
                key={phase}
                className={cn("h-1.5 flex-1 rounded-full", i < CURRENT ? "bg-muted-foreground" : "bg-border")}
                style={i === CURRENT ? { backgroundColor: SALES_FLOW_PHASE_COLORS[phase] } : undefined}
              />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Etapa {CURRENT + 1} de {PHASES.length}: {SALES_FLOW_PHASE_ID_LABELS.p3b}
          </p>
        </div>
      </div>

      <figcaption className="mt-6 text-sm text-muted-foreground">
        Exemplo: o agente responde no WhatsApp e o lead avança no Kanban.
      </figcaption>
    </figure>
  );
}
