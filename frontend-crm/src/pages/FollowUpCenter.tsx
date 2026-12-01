import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, AlertTriangle, Clock, PauseCircle, Search, X } from "lucide-react";
import { toast } from "sonner";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { FigureFilter } from "@/components/FigureFilter";
import { FollowUpList } from "@/components/followups/FollowUpList";
import { FollowUpPanel } from "@/components/followups/FollowUpPanel";
import type { FollowUpActions } from "@/components/followups/FollowUpRow";
import {
  FollowUpError,
  FollowUpFirstUse,
  FollowUpLoading,
  FollowUpNoResults,
} from "@/components/followups/FollowUpStates";
import { FollowUpTransitionModal } from "@/components/FollowUpTransitionModal";
import { LeadCardDialog } from "@/components/LeadCardDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLeads } from "@/contexts/LeadsContext";
import { retryServerErrors } from "@/hooks/useAgentStatus";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import { useNow } from "@/hooks/useNow";
import { ApiError } from "@/lib/api-client";
import {
  countByFilter,
  followUpRowId,
  GROUP_TITLES,
  matchesSearch,
  momentText,
  toFollowUpItems,
  type FollowUpFilter,
  type FollowUpItem,
} from "@/lib/followups";
import { parseUtcTimestamp } from "@/lib/leadCardDates";
import { api } from "@/services/api";
import type { Lead } from "@/types/crm";
import { inferAgentTypeFromTemplate, parseAgentType, type AgentTypeKey } from "@/utils/agentType";

const LIST_KEY = ["followups-active"];

function errorMessage(error: unknown, fallback: string): string {
  const detail = error instanceof ApiError ? (error.data as { detail?: unknown } | undefined)?.detail : undefined;
  if (typeof detail === "string") return detail;
  const message = (detail as { message?: unknown } | undefined)?.message;
  return typeof message === "string" ? message : fallback;
}

export default function FollowUpCenter() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const now = useNow(30_000);
  const timeZone = useBusinessTimezone();

  const [filter, setFilter] = useState<FollowUpFilter>("all");
  const [searchText, setSearchText] = useState("");
  const search = searchText.trim();
  const [panelLeadId, setPanelLeadId] = useState<number | null>(null);
  const [contact, setContact] = useState<Lead | null>(null);
  const [starting, setStarting] = useState<{ id: number; agent_type: AgentTypeKey } | null>(null);
  // O contato fica guardado ao fechar, para o texto da janela não sumir a meio da animação.
  const [ending, setEnding] = useState<{ item: FollowUpItem; open: boolean } | null>(null);
  const [missingLeadId, setMissingLeadId] = useState<string | null>(null);

  // ── Dados ──
  const listQuery = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => api.followUps.listActive(),
    refetchInterval: 30_000,
    retry: retryServerErrors,
  });
  const leads = listQuery.data;

  const pauseQuery = useQuery({
    queryKey: ["bot-pause-status"],
    queryFn: () => api.getBotPauseStatus(),
    refetchInterval: 30_000,
    retry: retryServerErrors,
  });

  // Contatos por iniciar sem agent_type (e conta vazia): o agente vem do perfil da conta, como no Kanban.
  const { data: profileAgentType = null } = useQuery({
    queryKey: ["followups-profile-agent-type"],
    queryFn: async () => inferAgentTypeFromTemplate((await api.core.getAiProfileMe())?.template_key),
    enabled:
      leads?.length === 0 || !!leads?.some((lead) => !lead.followup_contract && !parseAgentType(lead.agent_type)),
    staleTime: 5 * 60_000,
  });

  const items = useMemo(
    () => toFollowUpItems(leads ?? [], (lead) => parseAgentType(lead.agent_type) ?? profileAgentType, now),
    [leads, profileAgentType, now]
  );
  const found = useMemo(() => items.filter((item) => matchesSearch(item, search)), [items, search]);

  // O painel guarda só o id: se o contato responder com ele aberto, o conteúdo acompanha.
  const panelItem = items.find((item) => item.lead.id === panelLeadId) ?? null;

  const { columns, archivedColumns, prospectionColumns, updateLead, deleteLead } = useLeads();
  const contactsById = useMemo(() => {
    const all = [...columns, ...archivedColumns, ...prospectionColumns].flatMap((column) => column.leads as Lead[]);
    return new Map(all.map((lead) => [String(lead.id), lead]));
  }, [columns, archivedColumns, prospectionColumns]);

  // ── Foco ──
  const listRef = useRef<HTMLDivElement>(null);
  const focusRow = (leadId: number) => {
    const openDialog = document.querySelector<HTMLElement>(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
    );
    const target = openDialog ?? document.getElementById(followUpRowId(leadId)) ?? listRef.current;
    target?.focus({ preventScroll: true });
  };
  // Depois de uma ação a linha muda de bloco: sem isto o foco do teclado voltava ao início da página.
  const refocusLeadId = useRef<number | null>(null);
  useEffect(() => {
    const leadId = refocusLeadId.current;
    refocusLeadId.current = null;
    if (leadId !== null && document.activeElement === document.body) focusRow(leadId);
  }, [leads]);

  // ── Painel ──
  // Aberto por um aviso (?leadId=). O parâmetro é limpo a seguir; senão cada atualização reabria o painel.
  useEffect(() => {
    const leadId = searchParams.get("leadId");
    if (!leadId || !leads) return;
    const lead = leads.find(({ id }) => String(id) === leadId);
    setContact(null);
    setPanelLeadId(lead?.id ?? null);
    setMissingLeadId(lead ? null : leadId);
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("leadId");
        return next;
      },
      { replace: true }
    );
  }, [searchParams, setSearchParams, leads]);

  useEffect(() => {
    if (leads && panelLeadId !== null && !leads.some((lead) => lead.id === panelLeadId)) setPanelLeadId(null);
  }, [leads, panelLeadId]);

  // ── Ações ──
  const refreshList = () => queryClient.invalidateQueries({ queryKey: LIST_KEY });
  const afterAction = (leadId: number) => {
    setPanelLeadId(null);
    refocusLeadId.current = leadId;
    return refreshList();
  };
  const nextMessageText = (next: string | null | undefined) =>
    next ? `Próxima mensagem: ${momentText(parseUtcTimestamp(next), timeZone, new Date())}.` : undefined;

  const pause = useMutation({
    mutationFn: (leadId: number) => api.followUps.pause(leadId),
    onSuccess: (_result, leadId) => {
      toast.success("Follow-up pausado", { description: "Está em Parados. Retome quando quiser." });
      afterAction(leadId);
    },
    onError: (error) => toast.error(errorMessage(error, "Não foi possível pausar. Tente de novo.")),
  });

  const resume = useMutation({
    mutationFn: (leadId: number) => api.followUps.resume(leadId),
    onSuccess: (result, leadId) => {
      toast.success("Follow-up retomado", { description: nextMessageText(result.next_followup_at) });
      afterAction(leadId);
    },
    onError: (error) => toast.error(errorMessage(error, "Não foi possível retomar. Tente de novo.")),
  });

  // Um follow-up ativo sem data só volta a enviar depois de pausado e retomado.
  const reschedule = useMutation({
    mutationFn: async (leadId: number) => {
      await api.followUps.pause(leadId);
      return api.followUps.resume(leadId);
    },
    onSuccess: (result) =>
      toast.success("Follow-up reprogramado", { description: nextMessageText(result.next_followup_at) }),
    onError: (error) => toast.error(errorMessage(error, "Não foi possível reprogramar. Tente de novo.")),
    // Também depois de uma falha: a pausa pode já estar gravada.
    onSettled: (_result, _error, leadId) => afterAction(leadId),
  });

  const closeEnding = () => setEnding((current) => current && { ...current, open: false });
  const end = useMutation({
    mutationFn: (leadId: number) => api.followUps.cancel(leadId),
    onSuccess: (_result, leadId) => {
      toast.success("Follow-up encerrado");
      closeEnding();
      afterAction(leadId);
    },
    onError: (error) => toast.error(errorMessage(error, "Não foi possível encerrar. Tente de novo.")),
  });

  const openContact = (leadId: string) => {
    setPanelLeadId(null);
    setMissingLeadId(null);
    setContact(contactsById.get(leadId) ?? null);
  };
  const closeContact = () => {
    const leadId = Number(contact?.id);
    setContact(null);
    refreshList();
    // O diálogo não tem um DialogTrigger, por isso o Radix não devolve o foco a quem o abriu.
    setTimeout(() => focusRow(leadId), 0);
  };

  const actions: FollowUpActions = {
    onOpen: ({ lead }) => setPanelLeadId(lead.id),
    onEdit: ({ lead }) => navigate(`/follow-ups/${lead.id}/edit`),
    onPause: ({ lead }) => pause.mutate(lead.id),
    onResume: ({ lead }) => resume.mutate(lead.id),
    onReschedule: ({ lead }) => reschedule.mutate(lead.id),
    onStart: ({ lead, agentType }) => {
      if (!agentType) return;
      setPanelLeadId(null);
      setStarting({ id: lead.id, agent_type: agentType });
    },
    onEnd: (item) => setEnding({ item, open: true }),
    onOpenContact: ({ lead }) => openContact(String(lead.id)),
    canOpenContact: ({ lead }) => contactsById.has(String(lead.id)),
    busy: pause.isPending || resume.isPending || reschedule.isPending || end.isPending,
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Follow-ups</h1>
        <p className="text-sm text-muted-foreground">
          Mensagens programadas para retomar a conversa com quem parou de responder.
        </p>
      </header>

      {pauseQuery.data?.is_paused && (
        <Alert className="border-warning/50">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>O bot está pausado para todos os contatos</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>Nenhuma mensagem sai enquanto a pausa estiver ligada.</span>
            <Button variant="outline" size="sm" className={quietButtonClass} asChild>
              <Link to="/">Retomar no CRM</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {listQuery.isRefetchError && (
        <Alert variant="destructive" className="text-foreground">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>A lista pode estar desatualizada</AlertTitle>
          <AlertDescription>Não foi possível atualizar. A página tenta de novo a cada 30 segundos.</AlertDescription>
        </Alert>
      )}

      {missingLeadId && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Este contato já não tem follow-up em andamento</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>O follow-up foi encerrado ou o contato mudou de etapa.</span>
            <span className="flex flex-wrap gap-2">
              {contactsById.has(missingLeadId) && (
                <Button
                  variant="outline"
                  size="sm"
                  className={quietButtonClass}
                  onClick={() => openContact(missingLeadId)}
                >
                  Abrir contato
                </Button>
              )}
              <Button variant="ghost" size="sm" className={quietButtonClass} onClick={() => setMissingLeadId(null)}>
                Fechar aviso
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      )}

      {listQuery.isError && !leads ? (
        <FollowUpError onRetry={() => listQuery.refetch()} />
      ) : leads?.length === 0 ? (
        <FollowUpFirstUse agentType={profileAgentType} />
      ) : (
        <>
          <FigureFilter<FollowUpFilter>
            label="Mostrar follow-ups"
            options={[
              { value: "all", label: "Todos" },
              { value: "attention", label: GROUP_TITLES.attention, icon: AlertCircle },
              { value: "scheduled", label: GROUP_TITLES.scheduled, icon: Clock },
              { value: "stopped", label: GROUP_TITLES.stopped, icon: PauseCircle },
            ]}
            value={filter}
            onChange={setFilter}
            counts={leads ? countByFilter(found) : null}
            loading={listQuery.isPending}
          />

          <div className="relative sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="px-9"
              placeholder="Buscar por nome ou telefone"
              aria-label="Buscar por nome ou telefone"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            {searchText && (
              <button
                type="button"
                aria-label="Limpar busca"
                className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setSearchText("")}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div ref={listRef} tabIndex={-1} className="focus:outline-none">
            {listQuery.isPending ? (
              <FollowUpLoading />
            ) : found.length === 0 ? (
              <FollowUpNoResults search={search} onClear={() => setSearchText("")} />
            ) : (
              <FollowUpList
                items={found}
                filter={filter}
                search={search}
                onShowAll={() => setFilter("all")}
                timeZone={timeZone}
                now={now}
                actions={actions}
              />
            )}
          </div>
        </>
      )}

      <FollowUpPanel
        item={panelItem}
        timeZone={timeZone}
        now={now}
        actions={actions}
        onClose={() => setPanelLeadId(null)}
        onClosed={focusRow}
      />

      <AlertDialog open={ending?.open ?? false} onOpenChange={(open) => !open && closeEnding()}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (ending) focusRow(ending.item.lead.id);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              Encerrar o follow-up de {ending?.item.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Este contato deixa de receber mensagens de follow-up e continua no CRM. Para recomeçar, é preciso levá-lo
              de volta para Apresentação.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={quietButtonClass}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              disabled={end.isPending}
              onClick={(event) => {
                // A janela só fecha depois de gravar.
                event.preventDefault();
                if (ending) end.mutate(ending.item.lead.id);
              }}
            >
              {end.isPending ? "Encerrando…" : "Encerrar follow-up"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <FollowUpTransitionModal
        open={starting !== null}
        onOpenChange={(open) => {
          if (open || !starting) return;
          setStarting(null);
          setTimeout(() => focusRow(starting.id), 0);
        }}
        lead={starting}
        onSuccess={refreshList}
      />

      <LeadCardDialog
        lead={contact}
        isOpen={contact !== null}
        onClose={closeContact}
        onUpdateLead={(leadId, updates) => {
          updateLead(leadId, updates);
          setContact((lead) => (lead?.id === leadId ? { ...lead, ...updates } : lead));
        }}
        onDeleteLead={async (leadId) => {
          try {
            await deleteLead(leadId);
            closeContact();
            toast.success("Lead excluído");
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Não foi possível excluir o lead.");
          }
        }}
      />
    </div>
  );
}
