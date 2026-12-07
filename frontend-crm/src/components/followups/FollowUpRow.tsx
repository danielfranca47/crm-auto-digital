import { AlertCircle, MessageCircleReply, MoreHorizontal, PauseCircle, type LucideIcon } from "lucide-react";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { MessageBubble } from "@/components/followups/MessageBubble";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  canEdit,
  canPause,
  followUpRowId,
  followUpTag,
  isBotOff,
  situationText,
  upcomingText,
  type FollowUpItem,
} from "@/lib/followups";
import { formatInBusinessTimezone } from "@/lib/timezone";
import { cn } from "@/lib/utils";

export interface FollowUpActions {
  onOpen: (item: FollowUpItem) => void;
  onEdit: (item: FollowUpItem) => void;
  onPause: (item: FollowUpItem) => void;
  onResume: (item: FollowUpItem) => void;
  onReschedule: (item: FollowUpItem) => void;
  onStart: (item: FollowUpItem) => void;
  onEnd: (item: FollowUpItem) => void;
  onOpenContact: (item: FollowUpItem) => void;
  canOpenContact: (item: FollowUpItem) => boolean;
  busy: boolean;
}

/** A ação que resolve a situação, com o nome do que faz. */
function mainAction(item: FollowUpItem, actions: FollowUpActions): { label: string; run: () => void } | null {
  const resume = { label: "Retomar", run: () => actions.onResume(item) };
  const openContact = actions.canOpenContact(item)
    ? { label: "Abrir contato", run: () => actions.onOpenContact(item) }
    : null;

  switch (item.situation) {
    case "replied":
      return { label: "Ver resposta", run: () => actions.onOpen(item) };
    case "late":
      return { label: "Ver mensagem", run: () => actions.onOpen(item) };
    case "no-date":
      return { label: "Reprogramar", run: () => actions.onReschedule(item) };
    case "scheduled":
      return { label: "Editar", run: () => actions.onEdit(item) };
    case "paused":
      return isBotOff(item.lead) ? openContact : resume;
    case "registered":
      return isBotOff(item.lead) ? openContact : { label: "Começar envios", run: () => actions.onResume(item) };
    case "bot-back-on":
      return resume;
    case "bot-off":
    case "unknown-agent":
      return openContact;
    case "not-started":
      return { label: "Iniciar follow-up", run: () => actions.onStart(item) };
    default:
      return null;
  }
}

// Cor só no fundo: o ícone fica na cor do texto para se ler nos dois temas.
function situationIcon({ situation, group }: FollowUpItem): { icon: LucideIcon; className: string } {
  if (situation === "replied") return { icon: MessageCircleReply, className: "bg-primary/20" };
  if (group === "attention") return { icon: AlertCircle, className: "bg-warning/25" };
  return { icon: PauseCircle, className: "bg-muted" };
}

interface FollowUpRowProps {
  item: FollowUpItem;
  timeZone: string;
  now: Date;
  actions: FollowUpActions;
}

export function FollowUpRow({ item, timeZone, now, actions }: FollowUpRowProps) {
  const { lead, name, group, situation, sendAt } = item;
  const upcoming = group === "scheduled";
  const text = situationText(item, timeZone, now);
  const tag = followUpTag(lead);
  const reply = situation === "replied" ? lead.last_reply?.body.trim() : null;
  const bubble = reply || (upcoming && lead.followup_contract?.scheduled_message?.content?.trim());
  const main = mainAction(item, actions);
  const { icon: Icon, className: iconClass } = situationIcon(item);

  return (
    <li className="relative -mx-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 px-5 py-4 text-sm hover:bg-muted/40 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4">
      {upcoming && sendAt ? (
        <div className="w-12 text-base font-semibold leading-5 tabular-nums">
          {situation === "sending" ? (
            "Agora"
          ) : (
            <time dateTime={sendAt.toISOString()}>{formatInBusinessTimezone(sendAt, "HH:mm", timeZone)}</time>
          )}
        </div>
      ) : (
        <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", iconClass)} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
      )}

      <div className={cn("min-w-0 space-y-1", !upcoming && "pt-1.5")}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {/* O nome abre o painel; o ::after estende o clique a toda a linha. */}
          <button
            type="button"
            id={followUpRowId(lead.id)}
            onClick={() => actions.onOpen(item)}
            className="rounded-sm text-left font-medium leading-5 [overflow-wrap:anywhere] after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {name}
          </button>
          {tag && (
            <Badge variant="secondary" className={cn("font-medium", tag.hot && "bg-warning/25 hover:bg-warning/25")}>
              {tag.label}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground">{upcoming ? upcomingText(item, now) : text}</p>
      </div>

      {bubble && (
        <MessageBubble kind={reply ? "received" : "next"} className="col-span-2 col-start-2 row-start-2 -mt-1">
          <p className="line-clamp-3 max-w-prose">{bubble}</p>
        </MessageBubble>
      )}

      {main && (
        <Button
          variant={upcoming ? "ghost" : "outline"}
          size="sm"
          className={cn(
            "relative z-10 col-start-2 justify-self-start max-sm:h-10 sm:col-start-3 sm:row-start-1",
            bubble ? "row-start-3" : "row-start-2",
            // No telemóvel a linha inteira abre o painel, que tem este botão.
            upcoming && "max-sm:hidden",
            quietButtonClass
          )}
          aria-label={`${main.label}: ${name}`}
          disabled={actions.busy}
          onClick={main.run}
        >
          {main.label}
        </Button>
      )}

      <div className="relative z-10 col-start-3 row-start-1 sm:col-start-4">
        <RowMenu item={item} actions={actions} />
      </div>
    </li>
  );
}

// O realce padrão do menu usa o verde do tema escuro.
const menuItemClass = "focus:bg-muted focus:text-foreground";

function RowMenu({ item, actions }: { item: FollowUpItem; actions: FollowUpActions }) {
  const { lead, name } = item;
  const phone = (lead.phone ?? "").replace(/\D/g, "");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-9 w-9 max-sm:h-10 max-sm:w-10", quietButtonClass)}
          aria-label={`Mais opções: ${name}`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className={menuItemClass} onSelect={() => actions.onOpen(item)}>
          Ver detalhes
        </DropdownMenuItem>
        {canEdit(item) && (
          <DropdownMenuItem className={menuItemClass} onSelect={() => actions.onEdit(item)}>
            Editar mensagem
          </DropdownMenuItem>
        )}
        {actions.canOpenContact(item) && (
          <DropdownMenuItem className={menuItemClass} onSelect={() => actions.onOpenContact(item)}>
            Abrir contato
          </DropdownMenuItem>
        )}
        {phone && (
          <DropdownMenuItem className={menuItemClass} asChild>
            <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer">
              Abrir no WhatsApp
            </a>
          </DropdownMenuItem>
        )}
        {canPause(item) && (
          <DropdownMenuItem className={menuItemClass} disabled={actions.busy} onSelect={() => actions.onPause(item)}>
            Pausar
          </DropdownMenuItem>
        )}
        {lead.followup_contract && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={menuItemClass} disabled={actions.busy} onSelect={() => actions.onEnd(item)}>
              Encerrar follow-up
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
