import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare } from "lucide-react";
import { api, LeadMessage } from "@/services/api";

// Só o que foi trocado com o contacto: rascunhos gerados guardam outro valor em `model`
const SENT_MODELS = new Set(["inbound", "outbound", "human_agent"]);
const MAX_MESSAGES = 30;

// A base guarda UTC sem indicação de fuso
const parseUtc = (value: string) =>
  new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);

const formatWhen = (value: string) =>
  new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parseUtc(value));

/** Últimas mensagens de WhatsApp trocadas com o lead, da mais antiga para a mais recente. */
export function LeadConversation({ leadId }: { leadId: string }) {
  const listRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["lead-conversation", leadId],
    queryFn: () => api.assistenteIA.mensagens(leadId, false),
    refetchInterval: 15_000,
  });

  const messages: LeadMessage[] = (data?.messages ?? [])
    .filter((m) => m.channel === "whatsapp" && SENT_MODELS.has(m.model ?? ""))
    .sort((a, b) => parseUtc(a.createdAt).getTime() - parseUtc(b.createdAt).getTime() || a.id - b.id)
    .slice(-MAX_MESSAGES);

  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  return (
    <div className="space-y-2">
      <h3 className="font-semibold text-foreground flex items-center gap-2 text-sm">
        <MessageSquare className="w-4 h-4" />
        Conversa
      </h3>
      <div
        ref={listRef}
        className="max-h-64 overflow-y-auto custom-scrollbar rounded-md border border-border bg-muted/30 p-3 space-y-2"
      >
        {isLoading && <p className="text-xs text-muted-foreground">Carregando mensagens…</p>}
        {isError && <p className="text-xs text-destructive">Não foi possível carregar a conversa.</p>}
        {!isLoading && !isError && messages.length === 0 && (
          <p className="text-xs text-muted-foreground">Nenhuma mensagem registrada.</p>
        )}
        {messages.map((message) => {
          const fromLead = message.model === "inbound";
          return (
            <div key={message.id} className={`flex ${fromLead ? "justify-start" : "justify-end"}`}>
              <div
                className={`max-w-[80%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                  fromLead ? "bg-muted text-foreground" : "bg-primary text-primary-foreground"
                }`}
              >
                <p>{message.body}</p>
                <p className="text-[10px] mt-1 text-right opacity-70">{formatWhen(message.createdAt)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
