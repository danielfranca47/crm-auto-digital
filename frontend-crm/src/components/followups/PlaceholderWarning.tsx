import { hasPlaceholder } from "@/lib/followups";

/** Aviso para mensagens com `{{nome_lead}}` e afins, que seguem por substituir. */
export function PlaceholderWarning({ text }: { text: string }) {
  if (!hasPlaceholder(text)) return null;
  return (
    <p className="rounded-md bg-warning/25 px-3 py-2.5">
      O que está entre {"{{ }}"} vai escrito assim mesmo para o contato. Troque pelo texto certo.
    </p>
  );
}
