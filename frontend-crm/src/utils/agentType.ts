export type AgentTypeKey = "agent_1" | "agent_2" | "agent_3";

export function parseAgentType(raw: unknown): AgentTypeKey | null {
  const value = String(raw || "").trim().toLowerCase();
  return value === "agent_1" || value === "agent_2" || value === "agent_3" ? value : null;
}

/** Tipo de agente da conta a partir do `template_key` do AI Profile. */
export function inferAgentTypeFromTemplate(templateKey: unknown): AgentTypeKey {
  const key = String(templateKey || "").trim().toLowerCase();
  if (key === "hybrid_scheduler") return "agent_3";
  if (key.startsWith("closer")) return "agent_2";
  return "agent_1";
}
