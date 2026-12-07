import { useId, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import { STATUS_STYLES } from "@/components/prospection-history/statusStyles";
import {
  entryContact,
  entryDetail,
  entryStatus,
  type HistoryChannelFilter,
  type HistoryDay,
  type HistoryStatusFilter,
} from "@/lib/prospectionHistory";
import { cn } from "@/lib/utils";

const HEADINGS: Record<HistoryStatusFilter, { title: string; description: string }> = {
  all: { title: "Todos os envios", description: "Do mais recente para o mais antigo." },
  sent: { title: "Mensagens enviadas", description: "Saíram do seu WhatsApp ou do seu e-mail." },
  failed: { title: "Envios que falharam", description: "O motivo aparece em cada um." },
  queued: {
    title: "Envios na fila",
    description: "Os de WhatsApp saem quando o Agente Local está ligado no seu computador.",
  },
};

const EMPTY: Record<HistoryStatusFilter, string> = {
  all: "Nenhum envio",
  sent: "Nenhuma mensagem enviada",
  failed: "Nenhum envio falhou",
  queued: "Nenhum envio na fila",
};

const CHANNEL_SUFFIX: Record<HistoryChannelFilter, string> = {
  all: ".",
  whatsapp: " no WhatsApp.",
  email: " no e-mail.",
};

const FIRST_STEPS = [
  "Abra o app Gerador de Leads no computador e entre com a sua conta.",
  "Em Pesquisar, encontre empresas no Google Maps e guarde no CRM.",
  "Em Prospectar, envie a mensagem por WhatsApp ou e-mail.",
];

interface HistoryListProps {
  status: HistoryStatusFilter;
  channel: HistoryChannelFilter;
  channelSelect: ReactNode;
  days: HistoryDay[];
  shown: number;
  /** Total do filtro atual; null = desconhecido. */
  total: number | null;
  /** A conta nunca enviou nada. */
  firstUse: boolean;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onShowAll: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  onLoadMore: () => void;
}

export function HistoryList(props: HistoryListProps) {
  const { status, channel, channelSelect, firstUse } = props;
  const titleId = useId();
  const { title, description } = HEADINGS[status];

  return (
    <section aria-labelledby={titleId}>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-5 pb-4">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-base font-semibold leading-tight">
              {firstUse ? "Nenhum envio ainda" : title}
            </h2>
            {!firstUse && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {!firstUse && channelSelect}
        </div>

        <div className="px-5 pb-5">
          {channel !== "all" && (
            <p className="pb-4 text-sm text-muted-foreground">
              Alguns envios não guardam o canal e só aparecem em “Todos os canais”.
            </p>
          )}
          <ListBody {...props} />
        </div>
      </Card>
    </section>
  );
}

function ListBody({
  status,
  channel,
  days,
  shown,
  total,
  firstUse,
  loading,
  error,
  onRetry,
  onShowAll,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
}: HistoryListProps) {
  if (loading) {
    return (
      <div className="space-y-3">
        <span className="sr-only" role="status">
          Carregando envios
        </span>
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <SectionMessage
        action={
          <Button variant="outline" size="sm" className={quietButtonClass} onClick={onRetry}>
            <RefreshCw />
            Tentar de novo
          </Button>
        }
      >
        Não foi possível carregar os envios.
      </SectionMessage>
    );
  }

  if (firstUse) {
    return (
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">Para abordar a sua primeira empresa:</p>
        <ol className="space-y-3">
          {FIRST_STEPS.map((step, index) => (
            <li key={step} className="flex items-start gap-3">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground">O resultado de cada envio aparece aqui.</p>
      </div>
    );
  }

  if (days.length === 0) {
    return (
      <SectionMessage
        action={
          (status !== "all" || channel !== "all") && (
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={onShowAll}>
              Ver todos os envios
            </Button>
          )
        }
      >
        {EMPTY[status]}
        {CHANNEL_SUFFIX[channel]}
      </SectionMessage>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {days.map((day) => (
          <div key={day.key}>
            <h3 className="border-b border-border pb-2 text-sm font-medium text-muted-foreground">{day.label}</h3>
            <ul className="divide-y divide-border">
              {day.entries.map((entry) => {
                const { icon: Icon, label, className } = STATUS_STYLES[entryStatus(entry)];
                const detail = entryDetail(entry);
                return (
                  <li key={entry.id} className="flex gap-3 py-3 text-sm">
                    <span
                      className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", className)}
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 pt-1.5 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_4rem]">
                      <p className="font-medium [overflow-wrap:anywhere]">{entry.lead_name}</p>
                      <p className="text-muted-foreground [overflow-wrap:anywhere]">{entryContact(entry)}</p>
                      <p>{label}</p>
                      {detail && (
                        <p
                          className={cn(
                            "[overflow-wrap:anywhere] lg:col-span-full",
                            entry.action === "failed" ? "line-clamp-6" : "line-clamp-2 text-muted-foreground"
                          )}
                          title={detail}
                        >
                          {detail}
                        </p>
                      )}
                    </div>
                    {entry.time && (
                      <time
                        dateTime={`${day.key}T${entry.time}`}
                        className="shrink-0 pt-1.5 tabular-nums text-muted-foreground"
                      >
                        {entry.time}
                      </time>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
        <p role="status">
          {loadMoreError
            ? "Não foi possível carregar mais envios."
            : total !== null && total >= shown
              ? `Mostrando ${shown.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")}`
              : `Mostrando ${shown.toLocaleString("pt-BR")}`}
        </p>
        {hasMore && (
          // aria-disabled: com `disabled` o botão perdia o foco do teclado a cada página.
          <Button
            variant="outline"
            size="sm"
            className={cn(quietButtonClass, "aria-disabled:opacity-50")}
            aria-disabled={loadingMore}
            onClick={() => !loadingMore && onLoadMore()}
          >
            {loadingMore ? "Carregando…" : loadMoreError ? "Tentar de novo" : "Carregar mais"}
          </Button>
        )}
      </div>
    </>
  );
}
