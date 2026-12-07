import { KanbanColumn as KanbanColumnType, Lead } from "../types/crm";
import { LeadCard } from "./LeadCard";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { SalesFlowPhaseId } from "@/types/agente";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface KanbanColumnProps {
  column: KanbanColumnType;
  columns: KanbanColumnType[];
  archivedColumns: KanbanColumnType[];
  onMoveLead: (leadId: string, newCategory: string) => void;
  onArchiveLead: (leadId: string, archiveCategory: string) => void;
  onScheduleMeeting: (leadId: string) => void;
  onRescheduleMeeting: (lead: Lead) => void;
  onCancelMeeting: (lead: Lead) => void;
  onOpenCard: (leadId: string) => void;
  onDeleteLead: (leadId: string) => Promise<void>;
  notificationTypesByLead?: Map<string, string[]>;
  onOpenAlert: (leadId: string, type: string) => void;
  businessTimezone: string;
  phaseSequence?: SalesFlowPhaseId[];
  isSearching?: boolean;
  fullWidth?: boolean;
  collapsible?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function KanbanColumn({
  column,
  columns,
  archivedColumns,
  onMoveLead,
  onArchiveLead,
  onScheduleMeeting,
  onRescheduleMeeting,
  onCancelMeeting,
  onOpenCard,
  onDeleteLead,
  notificationTypesByLead,
  onOpenAlert,
  businessTimezone,
  phaseSequence,
  isSearching,
  fullWidth,
  collapsible,
  isCollapsed,
  onToggleCollapse,
}: KanbanColumnProps) {
  const { setNodeRef } = useDroppable({
    id: column.id,
  });
  const collapsed = collapsible && isCollapsed;

  return (
    <div ref={setNodeRef} className={cn(
        "kanban-column",
        fullWidth ? cn("w-full", !collapsed && "min-h-[600px]") : "flex h-full w-72 shrink-0 flex-col"
      )}>
      <div className="kanban-column-header p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 min-w-0">
            {collapsible && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded={!collapsed}
                aria-label={collapsed ? "Expandir coluna" : "Colapsar coluna"}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            )}
            <h3 className="font-semibold text-foreground text-sm truncate">{column.title}</h3>
          </div>
          <span
            className="text-xs px-2 py-1 rounded-full text-white font-medium shrink-0"
            style={{ backgroundColor: column.color }}
          >
            {column.leads.length}
          </span>
        </div>
      </div>

      {!collapsed && (
        <div
          className={cn(
            "p-4 custom-scrollbar overflow-y-auto overflow-x-hidden min-w-0",
            fullWidth ? "max-h-[calc(100vh-200px)]" : "flex-1 min-h-0"
          )}
        >
          <SortableContext items={column.leads.map(lead => lead.id)} strategy={verticalListSortingStrategy}>
            {column.leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                columns={columns}
                archivedColumns={archivedColumns}
                onMoveLead={onMoveLead}
                onArchiveLead={onArchiveLead}
                onScheduleMeeting={onScheduleMeeting}
                onRescheduleMeeting={onRescheduleMeeting}
                onCancelMeeting={onCancelMeeting}
                onOpenCard={onOpenCard}
                onDeleteLead={onDeleteLead}
                notificationTypes={notificationTypesByLead?.get(lead.id)}
                onOpenAlert={onOpenAlert}
                businessTimezone={businessTimezone}
                phaseSequence={phaseSequence}
              />
            ))}
          </SortableContext>

          {column.leads.length === 0 && (
            <div className="text-center text-muted-foreground py-8">
              <p className="text-sm">
                {isSearching ? "Nenhum lead corresponde à pesquisa" : column.emptyHint ?? "Nenhum lead"}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
