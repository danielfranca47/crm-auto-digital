import { FigureFilter } from "@/components/FigureFilter";
import { STATUS_STYLES } from "@/components/prospection-history/statusStyles";
import { countFor, type HistoryStatusFilter } from "@/lib/prospectionHistory";
import type { ProspectionSummary } from "@/services/api";

interface HistoryFilterProps {
   value: HistoryStatusFilter;
   onChange: (value: HistoryStatusFilter) => void;
   /** null = não foi possível saber. */
   summary: ProspectionSummary | null;
   loading: boolean;
}

export function HistoryFilter({ value, onChange, summary, loading }: HistoryFilterProps) {
   return (
      <FigureFilter
         label="Mostrar envios"
         options={[
            { value: "all", label: "Todos" },
            { value: "sent", label: "Enviados", icon: STATUS_STYLES.sent.icon },
            { value: "failed", label: "Falharam", icon: STATUS_STYLES.failed.icon },
            { value: "queued", label: "Na fila", icon: STATUS_STYLES.queued.icon },
         ]}
         value={value}
         onChange={onChange}
         counts={
            summary && {
               all: countFor(summary, "all"),
               sent: countFor(summary, "sent"),
               failed: countFor(summary, "failed"),
               queued: countFor(summary, "queued"),
            }
         }
         loading={loading}
      />
   );
}
