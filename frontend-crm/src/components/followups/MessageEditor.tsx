import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { quietButtonClass } from "@/components/dashboard/DashboardSection";
import { PlaceholderWarning } from "@/components/followups/PlaceholderWarning";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { editBlockReason, hasPlaceholder, isDirty, type FollowUpItem, type MessageDraft } from "@/lib/followups";
import { refusalReason } from "@/lib/refusalReason";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";

// Abaixo do limite de uma mensagem do WhatsApp (4096).
const MAX_LENGTH = 4000;
const COUNTER_FROM = 3500;

interface MessageEditorProps {
  item: FollowUpItem;
  draft: MessageDraft;
  onChange: (text: string) => void;
  onSaved: () => void;
  onCancel: () => void;
}

export function MessageEditor({ item, draft, onChange, onSaved, onCancel }: MessageEditorProps) {
  const { lead, name } = item;
  const { text } = draft;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const textarea = textareaRef.current;
    textarea?.focus();
    textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
  }, []);

  const saved = lead.followup_contract?.scheduled_message;
  const save = useMutation({
    mutationFn: () =>
      api.followUps.saveScheduledMessage(lead.id, {
        content: text.trim(),
        media_url: saved?.media_url ?? null,
        media_type: saved?.media_type ?? null,
      }),
    onSuccess: () => {
      toast.success("Mensagem salva");
      onSaved();
    },
    onError: (error) =>
      toast.error(refusalReason(error, "Não foi possível salvar. O texto continua aqui; tente de novo.")),
  });

  const rewrite = useMutation({
    mutationFn: () => api.followUps.regenerate(lead.id),
    onSuccess: ({ content, generated }) => {
      const previous = text;
      onChange(content);
      toast(generated ? "O agente escreveu outra mensagem" : "O agente não conseguiu escrever agora", {
        description: generated ? undefined : "Ficou um texto padrão no lugar.",
        action: previous.trim() ? { label: "Desfazer", onClick: () => onChange(previous) } : undefined,
      });
    },
    onError: (error) => toast.error(refusalReason(error, "O agente não conseguiu escrever. Tente de novo.")),
  });

  const blocked = editBlockReason(item, draft);
  const busy = save.isPending || rewrite.isPending;

  return (
    <div className="space-y-3">
      {blocked && (
        <p role="alert" className="rounded-md bg-warning/25 px-3 py-2.5">
          {blocked}
        </p>
      )}
      <Textarea
        ref={textareaRef}
        rows={6}
        maxLength={MAX_LENGTH}
        aria-label={`Próxima mensagem para ${name}`}
        placeholder="Escreva a mensagem ou peça uma ao agente."
        value={text}
        readOnly={busy}
        onChange={(event) => onChange(event.target.value)}
      />
      {text.length >= COUNTER_FROM && (
        <p className="text-muted-foreground">
          {text.length.toLocaleString("pt-BR")} de {MAX_LENGTH.toLocaleString("pt-BR")} caracteres
        </p>
      )}
      <PlaceholderWarning text={text} editing />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy || !text.trim() || hasPlaceholder(text) || (isDirty(draft) && blocked !== null)}
          onClick={() => (isDirty(draft) ? save.mutate() : onCancel())}
        >
          {save.isPending ? "Salvando…" : "Salvar mensagem"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className={quietButtonClass}
          disabled={busy || blocked !== null}
          onClick={() => rewrite.mutate()}
        >
          <RefreshCw className={cn(rewrite.isPending && "motion-safe:animate-spin")} />
          {rewrite.isPending ? "O agente está escrevendo…" : text.trim() ? "Pedir outra ao agente" : "Pedir uma ao agente"}
        </Button>
        <Button variant="ghost" size="sm" className={quietButtonClass} disabled={busy} onClick={onCancel}>
          Voltar sem salvar
        </Button>
      </div>
    </div>
  );
}
