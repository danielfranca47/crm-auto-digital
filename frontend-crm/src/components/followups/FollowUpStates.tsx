import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AgentTypeKey } from "@/utils/agentType";

export function FollowUpLoading() {
  return (
    <Card className="space-y-4 p-5">
      <span className="sr-only" role="status">
        Carregando follow-ups
      </span>
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </Card>
  );
}

export function FollowUpError({ onRetry }: { onRetry: () => void }) {
  return (
    <DashboardSection title="Não foi possível carregar os follow-ups">
      <SectionMessage
        action={
          <Button variant="outline" size="sm" className={quietButtonClass} onClick={onRetry}>
            <RefreshCw />
            Tentar de novo
          </Button>
        }
      >
        Confira a sua internet ou tente de novo em instantes.
      </SectionMessage>
    </DashboardSection>
  );
}

export function FollowUpNoResults({ search, onClear }: { search: string; onClear: () => void }) {
  return (
    <DashboardSection title={`Nenhum contato com “${search}”`}>
      <SectionMessage
        action={
          <Button variant="outline" size="sm" className={quietButtonClass} onClick={onClear}>
            Limpar busca
          </Button>
        }
      >
        Procure por parte do nome ou do telefone.
      </SectionMessage>
    </DashboardSection>
  );
}

/** Conta sem follow-ups: como é que um começa, conforme o agente (null = ainda não se sabe qual é). */
export function FollowUpFirstUse({ agentType }: { agentType: AgentTypeKey | null }) {
  return (
    <DashboardSection title="Nenhum follow-up em andamento">
      <div className="space-y-4 text-sm">
        {agentType === "agent_2" ? (
          <p className="text-muted-foreground">
            Um follow-up começa quando o bot envia o link de pagamento a um contato da coluna Follow-up.
          </p>
        ) : (
          <>
            <p className="text-muted-foreground">Um follow-up pode começar de duas formas:</p>
            <ul className="list-disc space-y-2 pl-5">
              <li>No CRM, arraste um contato de Apresentação para Follow-up e conte como foi a conversa.</li>
              <li>Ligue o follow-up automático: começa sozinho quando o contato fica dias sem responder.</li>
            </ul>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" asChild>
            <Link to="/">Abrir CRM</Link>
          </Button>
          {agentType !== "agent_2" && (
            <Button variant="outline" size="sm" className={quietButtonClass} asChild>
              <Link to="/ai-profile/follow-up">Configurar follow-up automático</Link>
            </Button>
          )}
        </div>
      </div>
    </DashboardSection>
  );
}
