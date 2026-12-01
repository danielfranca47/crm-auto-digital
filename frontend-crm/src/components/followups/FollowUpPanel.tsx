import { useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Pencil, RefreshCw, UserRound } from "lucide-react";
import { quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import type { FollowUpActions } from "@/components/followups/FollowUpRow";
import { MessageBubble } from "@/components/followups/MessageBubble";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { retryServerErrors } from "@/hooks/useAgentStatus";
import {
  canPause,
  countdownText,
  followUpTag,
  goalLabel,
  isBotOff,
  momentText,
  originText,
  positionText,
  situationText,
  type FollowUpItem,
} from "@/lib/followups";
import { formatAppointmentLabel, parseUtcTimestamp } from "@/lib/leadCardDates";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";

// A rota devolve as mensagens dos dois lados; pedem-se mais do que as que se mostram.
const FETCHED_MESSAGES = 20;
const VISIBLE_MESSAGES = 4;

interface PanelContentProps {
  item: FollowUpItem;
  timeZone: string;
  now: Date;
  actions: FollowUpActions;
}

interface FollowUpPanelProps extends Omit<PanelContentProps, "item"> {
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

  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        ref={contentRef}
        side="right"
        className="flex w-full flex-col gap-0 p-0 focus:outline-none sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (lastItemRef.current) onClosed(lastItemRef.current.lead.id);
        }}
      >
        {shown && <PanelContent key={shown.lead.id} item={shown} {...rest} />}
      </SheetContent>
    </Sheet>
  );
}

function PanelContent({ item, timeZone, now, actions }: PanelContentProps) {
  const { lead, name, group, situation } = item;
  const phone = (lead.phone ?? "").replace(/\D/g, "");
  const text = situationText(item, timeZone, now);
  const replyNote = situation === "replied" && !isBotOff(lead) ? " O bot continua a conversa." : "";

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
          {actions.canOpenContact(item) && (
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
        {(group === "scheduled" || situation === "late") && (
          <NextMessage item={item} timeZone={timeZone} now={now} actions={actions} />
        )}
        <ContactMessages leadId={lead.id} timeZone={timeZone} now={now} />
        <About item={item} timeZone={timeZone} now={now} />
      </div>

      <PanelActions item={item} actions={actions} />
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

function NextMessage({ item, timeZone, now, actions }: PanelContentProps) {
  const { lead, sendAt, situation } = item;
  const message = lead.followup_contract?.scheduled_message?.content?.trim();
  const countdown = sendAt && countdownText(sendAt, now);
  const when =
    situation === "sending"
      ? "Saindo agora"
      : situation === "scheduled" && sendAt
        ? `${capitalize(momentText(sendAt, timeZone, now))}${countdown ? `, ${countdown}` : ""}`
        : null;

  return (
    <PanelSection title="Próxima mensagem">
      <p className="text-muted-foreground">{[when, positionText(lead)].filter(Boolean).join(", ")}</p>
      {message ? (
        <MessageBubble kind="next">
          <p className="whitespace-pre-wrap">{message}</p>
        </MessageBubble>
      ) : (
        <p>O agente ainda não escreveu esta mensagem.</p>
      )}
      {situation !== "sending" && (
        <Button
          variant="outline"
          size="sm"
          className={cn("!mt-3", quietButtonClass)}
          onClick={() => actions.onEdit(item)}
        >
          <Pencil />
          Editar mensagem
        </Button>
      )}
    </PanelSection>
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

function About({ item, timeZone, now }: Omit<PanelContentProps, "actions">) {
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
  const canResume = !botOff && (stoppedBySystem || situation === "paused");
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
            Retomar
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

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
