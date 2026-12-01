import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, RefreshCw } from "lucide-react";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { AppExtensions } from "@/components/prospection-history/AppExtensions";
import { HistoryFilter } from "@/components/prospection-history/HistoryFilter";
import { HistoryList } from "@/components/prospection-history/HistoryList";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { retryServerErrors } from "@/hooks/useAgentStatus";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import {
  countFor,
  groupByDay,
  isSend,
  type HistoryChannelFilter,
  type HistoryStatusFilter,
} from "@/lib/prospectionHistory";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";

const PAGE_SIZE = 50;
const QUERY_KEY = "prospection-history";

const Pesquisa = () => {
  const queryClient = useQueryClient();
  const timeZone = useBusinessTimezone();
  const [status, setStatus] = useState<HistoryStatusFilter>("all");
  const [channel, setChannel] = useState<HistoryChannelFilter>("all");
  const channelParam = channel === "all" ? undefined : channel;

  const summaryQuery = useQuery({
    queryKey: [QUERY_KEY, "summary", channel],
    queryFn: () => api.prospeccao.historySummary(channelParam),
    retry: retryServerErrors,
  });
  const summary = summaryQuery.data ?? null;

  const listQuery = useInfiniteQuery({
    queryKey: [QUERY_KEY, "list", channel, status],
    queryFn: ({ pageParam }) =>
      api.prospeccao.history({
        limit: PAGE_SIZE,
        offset: pageParam,
        channel: channelParam,
        status: status === "all" ? undefined : status,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => (lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined),
    retry: retryServerErrors,
  });

  // Um envio novo entre duas páginas empurra as linhas e repete a última da página anterior.
  const entries = useMemo(
    () => [...new Map(listQuery.data?.pages.flat().map((entry) => [entry.id, entry])).values()].filter(isSend),
    [listQuery.data]
  );
  const days = useMemo(() => groupByDay(entries, timeZone, new Date()), [entries, timeZone]);

  const profileQuery = useQuery({
    queryKey: ["ai-profile-me"],
    queryFn: () => api.core.getAiProfileMe(),
    retry: retryServerErrors,
  });

  const refreshing = summaryQuery.isRefetching || listQuery.isRefetching;
  const refresh = () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
  const isUnfiltered = status === "all" && channel === "all";
  const total = summary && countFor(summary, status);
  const stale = (listQuery.isRefetchError && entries.length > 0) || (summaryQuery.isRefetchError && summary !== null);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="text-2xl font-bold tracking-tight">Leads do Agente Local</h1>
          <p className="text-sm text-muted-foreground">
            Veja o que aconteceu com cada mensagem enviada pelo app Gerador de Leads ou pela página Prospecção.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className={cn(quietButtonClass, "aria-disabled:opacity-50")}
          aria-disabled={refreshing}
          onClick={() => !refreshing && refresh()}
        >
          <RefreshCw className={cn(refreshing && "motion-safe:animate-spin")} />
          Atualizar
        </Button>
      </header>

      {stale && (
        <Alert variant="destructive" className="text-foreground">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Os envios podem estar desatualizados</AlertTitle>
          <AlertDescription>Não foi possível atualizar a página. Tente de novo em instantes.</AlertDescription>
        </Alert>
      )}

      <HistoryFilter value={status} onChange={setStatus} summary={summary} loading={summaryQuery.isPending} />

      <HistoryList
        status={status}
        channel={channel}
        channelSelect={
          <Select value={channel} onValueChange={(value) => setChannel(value as HistoryChannelFilter)}>
            <SelectTrigger className="h-9 w-44" aria-label="Canal">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os canais</SelectItem>
              <SelectItem value="whatsapp">WhatsApp</SelectItem>
              <SelectItem value="email">E-mail</SelectItem>
            </SelectContent>
          </Select>
        }
        days={days}
        shown={entries.length}
        total={total}
        firstUse={isUnfiltered && listQuery.isSuccess && entries.length === 0}
        loading={listQuery.isPending}
        error={listQuery.isError && entries.length === 0}
        onRetry={refresh}
        onShowAll={() => {
          setStatus("all");
          setChannel("all");
        }}
        hasMore={listQuery.hasNextPage && (total === null || entries.length < total)}
        loadingMore={listQuery.isFetchingNextPage}
        loadMoreError={listQuery.isFetchNextPageError}
        onLoadMore={() => listQuery.fetchNextPage()}
      />

      <AppExtensions enabledIds={profileQuery.data?.enabled_extensions ?? []} />
    </div>
  );
};

export default Pesquisa;
