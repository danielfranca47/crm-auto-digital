import { useState } from "react";
import { DashboardSection, quietButtonClass, SectionMessage } from "@/components/dashboard/DashboardSection";
import { FollowUpRow, type FollowUpActions } from "@/components/followups/FollowUpRow";
import { Button } from "@/components/ui/button";
import { browserTimezone } from "@/hooks/useBusinessTimezone";
import {
  GROUP_TITLES,
  groupByDay,
  type FollowUpFilter,
  type FollowUpGroup,
  type FollowUpItem,
} from "@/lib/followups";
import { getTimezoneCityLabel } from "@/lib/timezone";

const GROUPS: FollowUpGroup[] = ["attention", "scheduled", "stopped"];
const VISIBLE_ROWS = 20;

const DESCRIPTIONS: Record<FollowUpGroup, string> = {
  attention: "Responderam, ou a mensagem não saiu.",
  scheduled: "O agente envia sozinho, na hora marcada.",
  stopped: "Não recebem mensagens enquanto estiverem aqui.",
};

const EMPTY: Record<FollowUpGroup, string> = {
  attention: "Ninguém precisa de atenção agora.",
  scheduled: "Nenhuma mensagem programada.",
  stopped: "Nenhum follow-up parado.",
};

interface FollowUpListProps {
  items: FollowUpItem[];
  filter: FollowUpFilter;
  search: string;
  onShowAll: () => void;
  timeZone: string;
  now: Date;
  actions: FollowUpActions;
}

export function FollowUpList({ items, filter, ...rest }: FollowUpListProps) {
  // Em "Todos", um bloco vazio só ocupa espaço.
  const visible =
    filter === "all" ? GROUPS.filter((group) => items.some((item) => item.group === group)) : [filter];

  return (
    <div className="space-y-6">
      {visible.map((group) => (
        <GroupSection key={group} group={group} items={items.filter((item) => item.group === group)} {...rest} />
      ))}
    </div>
  );
}

function GroupSection({
  group,
  items,
  search,
  onShowAll,
  timeZone,
  now,
  actions,
}: Omit<FollowUpListProps, "filter"> & { group: FollowUpGroup }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, VISIBLE_ROWS);
  const showsTimezone = group === "scheduled" && timeZone !== browserTimezone;

  const rows = (list: FollowUpItem[]) => (
    <ul className="divide-y divide-border">
      {list.map((item) => (
        <FollowUpRow key={item.lead.id} item={item} timeZone={timeZone} now={now} actions={actions} />
      ))}
    </ul>
  );

  return (
    <DashboardSection
      title={GROUP_TITLES[group]}
      description={`${DESCRIPTIONS[group]}${showsTimezone ? ` Horário de ${getTimezoneCityLabel(timeZone)}.` : ""}`}
    >
      {items.length === 0 ? (
        <SectionMessage
          action={
            search && (
              <Button variant="outline" size="sm" className={quietButtonClass} onClick={onShowAll}>
                Procurar em todos
              </Button>
            )
          }
        >
          {search ? `Ninguém aqui corresponde a “${search}”.` : EMPTY[group]}
        </SectionMessage>
      ) : group === "scheduled" ? (
        <div className="space-y-5">
          {groupByDay(visible, timeZone, now).map((day) => (
            <div key={day.key}>
              <h3 className="border-b border-border pb-2 text-sm font-medium text-muted-foreground">{day.label}</h3>
              {rows(day.items)}
            </div>
          ))}
        </div>
      ) : (
        rows(visible)
      )}

      {items.length > VISIBLE_ROWS && (
        <Button
          variant="ghost"
          size="sm"
          className={`mt-1 self-start ${quietButtonClass}`}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Ver menos" : `Ver mais ${items.length - VISIBLE_ROWS}`}
        </Button>
      )}
    </DashboardSection>
  );
}
