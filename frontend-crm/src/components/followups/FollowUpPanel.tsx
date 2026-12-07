import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Pencil, RefreshCw, UserRound } from "lucide-react";
import { quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { FollowUpActions } from "@/components/followups/FollowUpRow";
import { MessageBubble } from "@/components/followups/MessageBubble";
import { MessageEditor } from "@/components/followups/MessageEditor";
import { PlaceholderWarning } from "@/components/followups/PlaceholderWarning";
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { retryServerErrors } from "@/hooks/useAgentStatus";
import {
  canEdit,
  canPause,
  countdownText,
  followUpTag,
  goalLabel,
  isBotOff,
  isDirty,
  momentText,
  newDraft,
  originText,
  otherColumnText,
  positionText,
  situationText,
  type FollowUpItem,
  type MessageDraft,
} from "@/lib/followups";
import { formatAppointmentLabel, parseUtcTimestamp } from "@/lib/leadCardDates";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";

// A rota devolve as mensagens dos dois lados; pedem-se mais do que as que se mostram.
const FETCHED_MESSAGES = 20;
const VISIBLE_MESSAGES = 4;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

interface PanelContentProps {
  item: FollowUpItem;
  timeZone: string;
  now: Date;
  actions: FollowUpActions;
  /** Abre já com a mensagem em edição. */
  startEditing: boolean;
  onMessageSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

interface FollowUpPanelProps extends Omit<PanelContentProps, "item" | "onDirtyChange"> {
  /** null = fechado. */
  item: FollowUpItem | null;
  onClose: () => void;
  /** Depois de fechar: devolve o foco a quem abriu. */
  onClosed: (leadId: number) => void;
}

export function FollowUpPanel({ item, onClose, onClosed, ...rest }: FollowUpPanelProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  // O último contato fica à vista até ao fim da animação de saída.
  const lastItemRef = useRef<FollowUpItem | null>(null);
  useEffect(() => {
    if (item) lastItemRef.current = item;
  }, [item]);
  const shown = item ?? lastItemRef.current;

  const [dirty, setDirty] = useState(false);
  const [confirmingExit, setConfirmingExit] = useState(false);
  const requestClose = () => (dirty ? setConfirmingExit(true) : onClose());

  return (
    <>
      <Sheet open={item !== null} onOpenChange={(open) => !open && requestClose()}>
        <SheetContent
          ref={contentRef}
          side="right"
          className="flex w-full flex-col gap-0 p-0 focus:outline-none sm:max-w-md"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            // Aberto pelo menu da linha, o menu ainda retém o foco quando o campo da mensagem o pede.
            (contentRef.current?.querySelector("textarea") ?? contentRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (lastItemRef.current) onClosed(lastItemRef.current.lead.id);
          }}
        >
          {shown && <PanelContent key={shown.lead.id} item={shown} onDirtyChange={setDirty} {...rest} />}
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmingExit} onOpenChange={setConfirmingExit}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.querySelector("textarea")?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Sair sem salvar a mensagem?</AlertDialogTitle>
            <AlertDialogDescription>O texto que você escreveu vai ser perdido.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={quietButtonClass}>Continuar editando</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={onClose}>
              Sair sem salvar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PanelContent({ item, timeZone, now, actions, startEditing, onMessageSaved, onDirtyChange }: PanelContentProps) {
  const { lead, name, situation } = item;
  const phone = (lead.phone ?? "").replace(/\D/g, "");
  const text = situationText(item, timeZone, now);
  const replyNote = situation === "replied" && !isBotOff(lead) ? " O bot continua a conversa." : "";

  const [draft, setDraft] = useState<MessageDraft | null>(() =>
    startEditing && canEdit(item) ? newDraft(item) : null
  );
  const dirty = draft !== null && isDirty(draft);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const editButtonRef = useRef<HTMLButtonElement>(null);
  const stopEditing = () => {
    setDraft(null);
    setTimeout(() => editButtonRef.current?.focus(), 0);
  };

  return (
    <>
      <SheetHeader className="space-y-3 border-b border-border p-5 pr-12 text-left">
        <div className="space-y-1">
          <SheetTitle className="text-lg leading-snug [overflow-wrap:anywhere]">{name}</SheetTitle>
          <SheetDescription>{lead.phone ? formatPhone(lead.phone) : "Sem telefone"}</SheetDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {phone && (
            <Button variant="outline" size="sm" className={quietButtonClass} asChild>
              <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle />
                Abrir no WhatsApp
              </a>
            </Button>
          )}
          {/* Abrir o contato fecha o painel: durante a edição perdia-se o texto. */}
          {!draft && actions.canOpenContact(item) && (
            <Button
              variant="outline"
              size="sm"
              className={quietButtonClass}
              onClick={() => actions.onOpenContact(item)}
            >
              <UserRound />
              Abrir contato
            </Button>
          )}
        </div>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto p-5 text-sm">
        {text && (
          <p className="rounded-md bg-muted px-3 py-2.5">
            {text}
            {replyNote}
          </p>
        )}
        {(draft || canPause(item)) && (
          <PanelSection title="Próxima mensagem">
            <p className="text-muted-foreground">{nextMessageText(item, timeZone, now)}</p>
            {draft ? (
              <MessageEditor
                item={item}
                draft={draft}
                onChange={(value) => setDraft((current) => current && { ...current, text: value })}
                onSaved={() => {
                  stopEditing();
                  onMessageSaved();
                }}
                onCancel={stopEditing}
              />
            ) : (
              <>
                <NextMessage text={lead.followup_contract?.scheduled_message?.content?.trim() ?? ""} />
                {canEdit(item) && (
                  <Button
                    ref={editButtonRef}
                    variant="outline"
                    size="sm"
                    className={cn("!mt-3", quietButtonClass)}
                    onClick={() => setDraft(newDraft(item))}
                  >
                    <Pencil />
                    Editar mensagem
                  </Button>
                )}
              </>
            )}
          </PanelSection>
        )}
        <ContactMessages leadId={lead.id} timeZone={timeZone} now={now} />
        <About item={item} timeZone={timeZone} now={now} />
      </div>

      {!draft && <PanelActions item={item} actions={actions} />}
    </>
  );
}

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

// ─── Próxima mensagem ─────────────────────────────────────────

/** "Hoje às 10:50, em 37 min, 2ª mensagem de 4" */
function nextMessageText(item: FollowUpItem, timeZone: string, now: Date): string {
  const { lead, sendAt, situation } = item;
  const when =
    situation === "sending"
      ? "Saindo agora"
      : situation === "scheduled" && sendAt
        ? [capitalize(momentText(sendAt, timeZone, now)), countdownText(sendAt, now)].filter(Boolean).join(", ")
        : null;
  return [when, positionText(lead)].filter(Boolean).join(", ");
}

function NextMessage({ text }: { text: string }) {
  if (!text) return <p>O agente ainda não escreveu esta mensagem.</p>;
  return (
    <>
      <MessageBubble kind="next">
        <p className="whitespace-pre-wrap">{text}</p>
      </MessageBubble>
      <PlaceholderWarning text={text} />
    </>
  );
}

// ─── Mensagens do contato ─────────────────────────────────────

// Só as do contato: das do agente fica guardada apenas a primeira parte (backend-executors/app/runners/whatsapp.py).
function ContactMessages({ leadId, timeZone, now }: { leadId: number; timeZone: string; now: Date }) {
  const query = useQuery({
    queryKey: ["lead-messages", leadId, "recent"],
    queryFn: () => api.assistenteIA.mensagens(leadId, false, { limit: FETCHED_MESSAGES, offset: 0 }),
    retry: retryServerErrors,
  });
  const messages = (query.data?.messages ?? [])
    .filter((message) => message.channel === "whatsapp" && message.model === "inbound")
    .slice(0, VISIBLE_MESSAGES)
    .reverse();

  return (
    <PanelSection title="Mensagens do contato">
      {query.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-9 w-1/2" />
        </div>
      ) : query.isError && !query.data ? (
        <SectionMessage
          action={
            <Button variant="outline" size="sm" className={quietButtonClass} onClick={() => query.refetch()}>
              <RefreshCw />
              Tentar de novo
            </Button>
          }
        >
          Não foi possível carregar as mensagens.
        </SectionMessage>
      ) : messages.length === 0 ? (
        <p className="text-muted-foreground">Nenhuma mensagem recente.</p>
      ) : (
        <>
          <p className="text-muted-foreground">A conversa completa está no WhatsApp.</p>
          <ol className="space-y-2">
            {messages.map((message) => (
              <li key={message.id} className="space-y-0.5">
                <MessageBubble kind="received" className="max-w-[90%]">
                  <p className="whitespace-pre-wrap">{message.body}</p>
                </MessageBubble>
                <p className="text-xs text-muted-foreground">
                  {capitalize(formatAppointmentLabel(parseUtcTimestamp(message.createdAt), timeZone, now))}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </PanelSection>
  );
}

// ─── Sobre ────────────────────────────────────────────────────

function About({ item, timeZone, now }: Pick<PanelContentProps, "item" | "timeZone" | "now">) {
  const { lead } = item;
  const contract = lead.followup_contract;
  if (!contract) return null;

  const lastSent = contract.last_followup_at ? parseUtcTimestamp(contract.last_followup_at) : null;
  const rows = [
    ["Mensagens enviadas", `${contract.attempts} de ${contract.max_attempts}`],
    ["Última enviada", lastSent && capitalize(formatAppointmentLabel(lastSent, timeZone, now))],
    ["Situação do contato", followUpTag(lead)?.label],
    ["Objetivo", goalLabel(lead)],
    ["Como começou", originText(lead)],
    ["No Kanban", otherColumnText(lead)],
  ].filter((row): row is [string, string] => !!row[1]);

  return (
    <PanelSection title="Sobre este follow-up">
      <dl className="space-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {contract.operator_note && (
        <div className="pt-1">
          <p className="text-muted-foreground">Sua observação</p>
          <p className="[overflow-wrap:anywhere]">{contract.operator_note}</p>
        </div>
      )}
    </PanelSection>
  );
}

// ─── Ações ────────────────────────────────────────────────────

function PanelActions({ item, actions }: { item: FollowUpItem; actions: FollowUpActions }) {
  const { lead, situation } = item;
  const botOff = isBotOff(lead);
  const stoppedBySystem = situation === "replied" || situation === "bot-back-on";
  const registered = situation === "registered";
  const canResume = !botOff && (stoppedBySystem || situation === "paused" || registered);
  const canStart = situation === "not-started";
  if (!canStart && !lead.followup_contract) return null;

  return (
    <div className="space-y-2 border-t border-border p-4">
      {canResume && stoppedBySystem && (
        <p className="text-sm text-muted-foreground">
          Ao retomar, o agente escreve uma mensagem nova no lugar da que estava pronta.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {canStart && (
          <Button className="flex-1" onClick={() => actions.onStart(item)}>
            Iniciar follow-up
          </Button>
        )}
        {canResume && (
          <Button className="flex-1" disabled={actions.busy} onClick={() => actions.onResume(item)}>
            {registered ? "Começar envios" : "Retomar"}
          </Button>
        )}
        {situation === "no-date" && (
          <Button className="flex-1" disabled={actions.busy} onClick={() => actions.onReschedule(item)}>
            Reprogramar
          </Button>
        )}
        {canPause(item) && (
          <Button
            variant="outline"
            className={cn("flex-1", quietButtonClass)}
            disabled={actions.busy}
            onClick={() => actions.onPause(item)}
          >
            Pausar
          </Button>
        )}
        {lead.followup_contract && (
          <Button
            variant="outline"
            className={cn("flex-1", quietButtonClass)}
            disabled={actions.busy}
            onClick={() => actions.onEnd(item)}
          >
            Encerrar follow-up
          </Button>
        )}
      </div>
    </div>
  );
}
