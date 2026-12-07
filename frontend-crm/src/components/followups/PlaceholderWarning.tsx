import { hasPlaceholder } from "@/lib/followups";

/**
 * Mensagens com `{{nome_lead}}` e afins: nada as troca. Em edição não se salvam; uma já guardada não sai,
 * e no envio vai a que o agente escrever.
 */
export function PlaceholderWarning({ text, editing = false }: { text: string; editing?: boolean }) {
  if (!hasPlaceholder(text)) return null;
  return (
    <p className="rounded-md bg-warning/25 px-3 py-2.5">
      {editing
        ? "Tire as partes entre {{ }} para salvar: nada as troca pelo nome nem por outros dados."
        : "Tem partes entre {{ }}, que nada troca. Por isso esta mensagem não sai: no envio, vai a que o agente escrever."}
    </p>
  );
}
