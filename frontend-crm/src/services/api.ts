// services/api.ts
import { apiClient, API_BASE, CORE_AUTH_BASE, coreClient } from "../lib/api-client";
import { clearAuthToken, persistAuthToken } from "../lib/auth-token";

export type CorePlan = {
  code: string;
  name?: string;
  billing_period?: string | null;
  product_code?: string;
  active?: boolean;
};

export type CoreProduct = {
  code: string;
  name?: string;
};

/** Códigos em `last_error`: missing_calendar_scope | token_revoked (ver docs/architecture/google-calendar.md) */
export type GoogleCalendarStatus = {
  connected: boolean;
  email: string | null;
  last_error?: string | null;
  last_error_at?: string | null;
};

export type CoreUser = {
  id?: number;
  email?: string | null;
  status?: string;
  created_at?: string;
};

export type ProductEntitlement = {
  product_code?: string;
  plan_code?: string | null;
  status?: string;
  current_period_end?: string | null;
  renewal_checkout_url?: string | null;
};

export type EntitlementsResponse = {
  subscription_status?: string;
  products?: ProductEntitlement[];
  limits?: Record<string, number | null>;
};

export type AiTemplate = {
  key: string;
  name: string;
  description?: string;
};

export type OfferPack = {
  items?: Array<{
    name?: string;
    price?: string;
    description?: string;
    checkout_link?: string;
    bullets?: string[];
  }> | null;
  checkout_link?: string | null;
  cta_text?: string | null;
  disclaimers?: string[] | null;
  // Mídia rica — Tarefa 3.6
  media_url?: string | null;
  media_type?: "image" | "video" | "audio" | null;
  anchor_price?: string | null;
  guarantee_text?: string | null;
  upsell_message?: string | null;
};

export type AiProfilePayload = {
  template_key: string;
  name: string;
  brand_name: string;
  tone_of_voice: string;
  timezone?: string | null;
  niche: string;
  target_audience: string;
  offer_description: string;
  goals: string;
  custom_instructions?: string | null;
  agent_mode?: "consultivo" | "agenda" | "direto" | "sdr_scheduler" | "closer" | null;
  identity_mode?: "virtual_assistant" | "human_agent" | "user_clone";
  llm_provider?: "openai" | "openrouter";
  llm_provider_model?: "meta-llama/llama-3.3-70b-instruct" | "nousresearch/hermes-3-llama-3.1-405b" | null;
  handoff_policy?: "disable_bot" | "keep_active_notify" | "ignore";
  handoff_custom_text?: string | null;
  requires_handoff?: boolean | null;
  human_in_loop?: boolean | null;
  followup_cadence?: number[] | null;
  followup_max_attempts?: number | null;
  followup_first_offset?: number | null;
  followup_allowed_hours?: string | null;
  origin_inbound_opener?: string | null;
  origin_outbound_opener?: string | null;
  objection_common?: string | null;
  qualification_score_threshold?: number | null;
  nurture_vs_discard_rule?: "nurture" | "discard" | null;
  warming_social_proof?: string | null;
  warming_session_preview?: string | null;
  offer_pack?: OfferPack | null;
  appointment_reminder_offsets?: number[] | null;
  briefing_enabled?: boolean | null;
  briefing_channel?: "whatsapp" | "internal" | null;
  briefing_lead_time?: number | null;
  operator_whatsapp?: string | null;
  buying_signal_keywords?: string[] | null;
  qualification_required_fields?: string[] | null;
  qualification_fields?: import('../types/agente').QualificationField[] | null;
  qualification_extraction_tolerance?: "flexivel" | "equilibrado" | "rigoroso" | null;
  calendar_integration?: "none" | "google_calendar" | "calendly" | null;
  payment_gateway?: "hotmart" | "kiwify" | "stripe" | "generico" | null;
  response_style?: "active" | "passive" | null;
  response_creativity?: "creative" | "balanced" | "strict" | null;
  qualification_price_disclosure?: "after_qualification" | "on_request" | null;
  custom_variables?: Record<string, string> | null;
};

export type AiProfile = AiProfilePayload & {
  id?: number;
  user_id?: number;
  created_at?: string;
  updated_at?: string;
  payment_webhook_secret?: string | null;
  payment_webhook_url?: string | null;
  enabled_extensions?: string[] | null;
};

// ── Playground ──────────────────────────────────────────────────────────────

export type PlaygroundDecisionTrace = {
  agent_mode?: string | null;
  presentation_variant?: string | null;
  mother_route?: string | null;
  effective_route?: string | null;
  guardrails_applied: string[];
  category_suggestion_cleared: boolean;
  ai_profile_id: number;
  lead_id: number;
  lead_is_sandbox: boolean;
  timestamp: string;
};

export type PlaygroundMotherDecision = {
  route_to?: string | null;
  confidence: number;
  reason: string;
  signals?: Record<string, unknown> | null;
};

export type PlaygroundChildResult = {
  message_text: string;
  question_text?: string | null;
  field?: string | null;
  should_ask: boolean;
  did_complete_phase: boolean;
  recommended_next_category?: string | null;
  outcome?: string | null;
  kanban_highlight?: string | null;
  confidence: number;
};

export type PlaygroundQualificationState = {
  exists: boolean;
  data_json?: Record<string, unknown> | null;
  missing_fields: string[];
  filled_fields: string[];
  power_score: number;
  priority_score: number;
  price_score: number;
  timing_score: number;
  qualification_total_score: number;
};

export type PlaygroundPreSendMediaItem = {
  media_url: string;
  media_type: "image" | "video" | "audio" | "pdf" | "myaudio" | "ptt";
  send_order: number;
};

export type PlaygroundAutoItem =
  | { type: "text"; content: string; source?: string; source_label?: string }
  | { type: "media"; media_url: string; media_type: string };

export type PlaygroundAppointmentEvent = {
  action: "created" | "rescheduled" | "canceled";
  start_at: string;
  end_at: string;
};

export type PlaygroundSalesFlowWait = {
  until: string;       // ISO UTC (sem sufixo) — interpretar como UTC ao formatar
  block_id: string;
  phase_id: string;
  suppress_llm: boolean;
};

export type PlaygroundChatResponse = {
  lead_id: number;
  message_to_send: string;
  next_action: string;
  mother_decision?: PlaygroundMotherDecision | null;
  child_result?: PlaygroundChildResult | null;
  lead_state: {
    category: string;
    qualification_state?: PlaygroundQualificationState | null;
    sales_flow_wait?: PlaygroundSalesFlowWait | null;
  };
  decision_trace: PlaygroundDecisionTrace;
  pre_send_media?: PlaygroundPreSendMediaItem[];
  simulated_delay_seconds?: number;
  typing_seconds?: number;
  message_parts?: string[];
  audio_previews?: string[];
  auto_messages?: string[];
  auto_items?: PlaygroundAutoItem[];
  requeue_items?: PlaygroundAutoItem[];
  phase_advances?: string[];
  phase_trigger_fired?: boolean;
  suppress_llm_response?: boolean;
  transcription?: string | null;
  appointment_event?: PlaygroundAppointmentEvent | null;
};

// ── Playground FeedbackAssist ────────────────────────────────────────────────

export type FeedbackAssistConversationMessage = {
  role: "lead" | "bot";
  text: string;
  timestamp: string;
  motherRoute?: string | null;
  confidence?: number;
  guardrails?: string[];
  decisionTrace?: PlaygroundDecisionTrace;
};

export type FeedbackAssistItem = {
  messageId: string;
  messagePreview: string;
  notes: string;
  tags: string[];
};

export type FeedbackAssistPreviousAttempt = {
  attempt_number: number;
  user_question: string;
  analysis: string;
  fields_changed?: Record<string, { from: unknown; to: unknown }> | null;
  outcome: string;
  timestamp: string;
};

export type FeedbackAssistRequest = {
  ai_profile_id: number;
  conversation_messages: FeedbackAssistConversationMessage[];
  feedback_items: FeedbackAssistItem[];
  user_question: string;
  attempt_number: number;
  previous_attempts: FeedbackAssistPreviousAttempt[];
  mode?: "edicao" | "planejamento" | "duvidas";
};

export type FeedbackAssistResponse = {
  action: "update_profile" | "explain_only" | "export_required";
  fields_to_update: Record<string, unknown> | null;
  fields_current_values: Record<string, unknown> | null;
  explanation: string;
  analysis: string;
  is_config_fixable: boolean;
  attempt_number: number;
};

// ── FollowUp ─────────────────────────────────────────────────────────────────

export type FollowUpContract = {
  status: string;
  attempts: number;
  max_attempts: number;
  followup_variant?: string | null;
  trigger?: string | null;
  next_followup_at: string | null;
  last_followup_at?: string | null;
  stop_reason?: string | null;
  manually_paused_at?: string | null;
  followup_goal?: string | null;
  meeting_or_session_happened?: string | null;
  outcome?: string | null;
  operator_note?: string | null;
  scheduled_message?: ScheduledMessage | null;
};

export type ScheduledMessage = {
  content: string;
  media_url?: string | null;
  media_type?: string | null;
  edited_by_user?: boolean;
  saved_at?: string | null;
};

export type FollowUpLead = {
  id: number;
  companyName: string;
  contactName: string | null;
  phone: string | null;
  agent_type: string | null;
  /** Coluna do Kanban: o carrinho abandonado sai em Apresentação ou Fechamento, o check-in na Lista de Clientes. */
  category: string | null;
  followup_status: string | null;
  next_followup_at: string | null;
  followup_contract: FollowUpContract | null;
  lastMovement: string | null;
  createdAt: string | null;
  bot_disabled: number;
  /** Última mensagem de quem parou por ter respondido. Falta num backend anterior a `followup_replies.py`. */
  last_reply?: { body: string; createdAt: string } | null;
};

export type MediaLanguage = "all" | "pt" | "en" | "es";
export type MediaFileType = "image" | "video" | "audio" | "pdf";

export type KnowledgeMediaItem = {
  id: number;
  knowledge_item_id: number;
  media_url: string;
  media_type: MediaFileType;
  language: MediaLanguage;
  send_order: number;
  created_at: string;
};

export type KnowledgeItem = {
  id: number;
  user_id: number;
  title: string;
  source_type: "manual" | "file" | "ai_extracted";
  content_text: string;
  file_path?: string | null;
  category?: string | null;
  active_in_funnel: number;
  media_url?: string | null;
  media_items: KnowledgeMediaItem[];
  created_at: string;
  updated_at: string;
};

export type KnowledgeIngestSourceMeta =
  | { kind: "file"; filename: string; description?: string }
  | { kind: "url"; url: string; description?: string };

export type KnowledgeIngestMeta = {
  sources: KnowledgeIngestSourceMeta[];
  context: { niche?: string; audience?: string; offer?: string };
  categories: Array<{ key: string; label: string; description: string; importance: string }>;
};

export type KnowledgeIngestCreateResponse = {
  job_id: number;
  status: string;
  accepted: number;
  rejected: Array<{ filename?: string; url?: string; reason: string }>;
};

export type KnowledgeIngestProposedItem = {
  category: string;
  label: string;
  content: string;
  preview: string;
};

export type KnowledgeIngestAppliedItem = { category: string; item_id: number; preview: string };

export type KnowledgeIngestStatus = {
  job_id: number;
  status: "pending" | "in_progress" | "completed" | "failed";
  result: {
    phase?: string;
    sources?: Array<{
      status: "extracted" | "failed";
      chars: number;
      reason?: string | null;
      filename?: string;
      url?: string;
      description?: string;
    }>;
    proposed?: KnowledgeIngestProposedItem[];
    applied?: KnowledgeIngestAppliedItem[];
    uncovered?: string[];
    skipped_existing?: string[];
  } | null;
  error: string | null;
};

export type KnowledgeIngestApplyResponse = {
  job_id: number;
  applied: KnowledgeIngestAppliedItem[];
  already_applied: string[];
  now_existing: string[];
};

export type KnowledgeIngestPendingResponse = {
  job_id: number | null;
  status?: KnowledgeIngestStatus["status"];
  result?: KnowledgeIngestStatus["result"];
};

export type BusinessInfoField = {
  id: number;
  field_key: string;
  label: string;
  value: string | null;
  enabled: number;
  sort_order: number;
};

export type WhatsappQrPayload = {
  kind: "base64" | "text" | "url" | null;
  value: string | null;
};

export type WhatsappConnectResponse = {
  instance_id: string;
  status?: string | null;
  qr: WhatsappQrPayload;
  pair_code?: string | null;
};

export type WhatsappStatusResponse = {
  instance_id: string;
  status?: string | null;
  phone_e164?: string | null;
  last_updated?: string | null;
};

export type WhatsappConnectionAlertResponse = {
  disconnected: boolean;
  since?: string | null;
};

export type CollabMonitorInstance = {
  id: number;
  instance_id: string;
  collaborator_name: string;
  status: string;
  phone_e164?: string | null;
  connection_status?: string | null;
  created_at: string;
  updated_at: string;
};

export type CollabMonitorConnectResponse = {
  id: number;
  instance_id: string;
  collaborator_name: string;
  status?: string | null;
  qr: WhatsappQrPayload;
  pair_code?: string | null;
};

export type CollabMonitorConversation = {
  lead_id: number;
  contact_name?: string | null;
  phone?: string | null;
  instance_id: string;
  collaborator_name?: string | null;
  msg_count: number;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  category?: string | null;
  last_message_from?: string | null;
};

export type CollabMonitorConversationsPage = {
  items: CollabMonitorConversation[];
  has_more: boolean;
};

export type CollabMonitorSettings = {
  stale_threshold_hours: number;
};

export type AppNotification = {
  id: number;
  lead_id: number | null;
  type: string;
  body?: string | null;
  created_at: string;
  companyName?: string | null;
  contactName?: string | null;
};

const AUTH_BASE = CORE_AUTH_BASE;
const CORE_BASE = CORE_AUTH_BASE.replace(/\/auth$/, "");

// ---- Tipos da Pesquisa ----
export type SearchPayload = {
  proposal: string;
  country: string;
  state: string;
  city: string;
  neighborhood?: string;
  sector: string;
  quantity: number; // 5..50
};

export type Manifest = {
  run_id: string;
  files?: { csv?: string; xlsx?: string; xlsx_validado?: string };
  counts?: Record<string, number>;
  summary?: Record<string, any>;
};

export type LeadMessage = {
  id: number;
  channel: "email" | "whatsapp" | "instagram" | "call";
  subject?: string | null;
  body: string;
  model?: string | null;
  createdAt: string;
};

export type BackfillTurn = {
  sender: "lead" | "me";
  body: string;
  occurred_at?: string | null;
};

export type BackfillInteractionsResponse = {
  status: string;
  lead_id: number;
  created: number[];
  counts: { inbound: number; outbound: number };
};

export type ManifestResponse = {
  ok: boolean;
  manifest: Manifest;
};

// ========= Tipos adicionais (Prospecção) =========
export type Channel = "email" | "whatsapp" | "instagram" | "call";

export type ProspectionStatus = "sent" | "failed" | "queued";

export type ProspectionHistoryEntry = {
  id: number;
  lead_id: number;
  lead_name: string;
  phone: string;
  email: string;
  /** Vazio nos envios manuais, que não guardam o canal. */
  channel: string;
  action: "sent" | "manual_outbound" | "failed" | "queued";
  notes: string;
  /** UTC sem fuso. */
  created_at: string;
};

export type ProspectionSummary = Record<ProspectionStatus, number>;

export type ProspectionLogPayload = {
  lead_id: number;
  action:
    | "copied"
    | "wa_opened"
    | "mail_opened"
    | "sent"
    | "replied"
    | "moved_stage"
    | "scheduled_followup"
    | "queued"
    | "failed";
  channel?: Channel;
  message_id?: number;
  notes?: string;
};

export type WhatsQueueItem = {
  lead_id: number;
  message_id: number;
  phone: string;
  body: string;
};

export type SaveMessagePayload = {
  lead_id: number;
  channel: Channel; // "email" | "whatsapp" | "instagram" | "call"
  body: string;
  subject?: string;
  select?: boolean; // se true, faz upsert em message_selections
};

export type SaveMessageResponse = {
  ok: boolean;
  id: number; // id da linha criada em messages
  selected?: boolean; // true se fez a seleção
};

export type WhatsEnqueueResp = {
  ok: boolean;
  queued: { lead_id: number; message_id: number }[];
  skipped: { lead_id: number; reason: string }[];
};

export type WhatsEnqueuePayload = {
  lead_ids: number[];
  message?: string;
  lead_messages?: Record<number, string>;
};
// ================================================

const normalizeNextScheduledAction = (raw: any) => {
  if (!raw) return null;
  const dateValue = raw.date ?? raw.start_at ?? raw.startAt;
  if (!dateValue) return null;

  return {
    date: new Date(dateValue),
    description: raw.description ?? "",
  };
};

export const api = {
  // -------- LEADS --------
  getLeads: async () => {
    const data = await apiClient.get<any[]>("/leads");
    if (!Array.isArray(data)) return data;
    return data.map((lead) => ({
      ...lead,
      nextScheduledAction: normalizeNextScheduledAction(
        (lead as any).nextScheduledAction
      ),
    }));
  },
  // --- LEADS (CRUD) ---
  createLead: async (payload: {
    companyName?: string | null;
    contactName?: string | null;
    phone?: string | null;
    country_code?: string | null;
    email?: string | null;
    origin?: string | null;
    acquisition_channel?: string | null;
    category: string; // ex.: "to-prospect"
    customMessage?: string | null;
    observations?: string | null;
    priority?: number; // default no back = 1
  }) => {
    return apiClient.post("/leads", {
      companyName: payload.companyName,
      contactName: payload.contactName ?? null,
      phone: payload.phone ?? null,
      country_code: payload.country_code ?? null,
      email: payload.email ?? null,
      origin: payload.origin ?? "Manual",
      acquisition_channel: payload.acquisition_channel ?? null,
      category: payload.category,
      customMessage: payload.customMessage ?? null,
      observations: payload.observations ?? null,
      priority: payload.priority ?? 1, // <- **priority** (int), não "prioridade"
    });
  },

  updateLead: async (
    id: string | number,
    patch: Partial<{
      companyName: string;
      contactName: string | null;
      phone: string | null;
      email: string | null;
      origin: string | null;
      acquisition_channel: string | null;
      category: string;
      customMessage: string | null;
      observations: string | null;
      priority: number;
      lastMovement: string | Date;
      prospection_context: string;
    }>
  ) => {
    return apiClient.patch(`/leads/${id}`, {
      ...(patch.companyName !== undefined ? { companyName: patch.companyName } : {}),
      ...(patch.contactName !== undefined ? { contactName: patch.contactName } : {}),
      ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
      ...(patch.email !== undefined ? { email: patch.email } : {}),
      ...(patch.origin !== undefined ? { origin: patch.origin } : {}),
      ...(patch.acquisition_channel !== undefined ? { acquisition_channel: patch.acquisition_channel } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {}),
      ...(patch.customMessage !== undefined ? { customMessage: patch.customMessage } : {}),
      ...(patch.observations !== undefined ? { observations: patch.observations } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.lastMovement !== undefined
        ? {
            lastMovement:
              patch.lastMovement instanceof Date
                ? patch.lastMovement.toISOString()
                : patch.lastMovement,
          }
        : {}),
      ...(patch.prospection_context !== undefined ? { prospection_context: patch.prospection_context } : {}),
    });
  },

  deleteLead: async (id: string | number) => {
    return apiClient.delete(`/leads/${id}`);
  },

  setLeadBotDisabled: async (
    leadId: string | number,
    payload: { disabled: boolean; reason?: string; revoke_opt_out?: boolean }
  ) => {
    return apiClient.post(`/leads/${leadId}/bot-disabled`, payload);
  },

  getLeadOptOut: async (
    leadId: string | number
  ): Promise<{ opted_out: boolean; since: string | null }> => {
    return apiClient.get(`/leads/${leadId}/opt-out`);
  },

  getBotPauseStatus: async (): Promise<{ is_paused: boolean; paused_at: string | null }> => {
    return apiClient.get(`/bot-pause/status`);
  },

  pauseAllBots: async (): Promise<{ status: string; paused_count: number }> => {
    return apiClient.post(`/bot-pause/pause`, {});
  },

  resumeAllBots: async (
    mode: "previously_paused" | "all"
  ): Promise<{ status: string; resumed_count: number; skipped_opt_out_count: number }> => {
    return apiClient.post(`/bot-pause/resume`, { mode });
  },

  patchLeadQualificationFields: async (leadId: number, fields: Record<string, string>) => {
    return apiClient.patch(`/leads/${leadId}/qualification-fields`, { fields });
  },

  getLeadQualificationFields: async (leadId: number) => {
    return apiClient.get<{ fields: Record<string, string> }>(`/leads/${leadId}/qualification-fields`);
  },

  backfillLeadInteractions: async (leadId: number, turns: BackfillTurn[]) => {
    return apiClient.post<BackfillInteractionsResponse>(
      `/leads/${leadId}/interactions/backfill`,
      { turns }
    );
  },

  startFollowup: async (payload: {
    lead_id: string | number;
    agent_type: "agent_1" | "agent_3";
    meeting_or_session_happened: "yes" | "no_show" | "canceled" | "needs_reschedule";
    outcome?: string | null;
    followup_goal?: string | null;
    proposal_sent?: boolean | null;
    operator_note?: string | null;
  }) => {
    // `sends_messages` falta num backend anterior a "Apenas registrar" deixar de enviar.
    return apiClient.post<{ sends_messages?: boolean }>(`/leads/start-followup`, payload);
  },

  appointments: {
    list: async (params?: {
      start?: string;
      end?: string;
      status?: string;
      leadId?: string | number | null;
    }) => {
      const search = new URLSearchParams();
      if (params?.start) search.set("start", params.start);
      if (params?.end) search.set("end", params.end);
      if (params?.status) search.set("status", params.status);
      if (params?.leadId) search.set("lead_id", String(params.leadId));

      const qs = search.toString();
      const url = qs ? `/appointments?${qs}` : `/appointments`;
      return apiClient.get(url);
    },

    create: async (payload: {
      leadId?: string | number | null;
      title: string;
      description?: string;
      type: string;
      status?: string;
      startTime: string; // ISO
      endTime?: string | null; // ISO | null
    }) => {
      return apiClient.post(`/appointments`, {
        lead_id: payload.leadId ? Number(payload.leadId) : null,
        title: payload.title,
        description: payload.description,
        type: payload.type,
        status: payload.status ?? "pending",
        start_at: payload.startTime,
        end_at: payload.endTime ?? null,
      });
    },

    update: async (
      id: string | number,
      payload: Partial<{
        leadId?: string | number | null;
        title: string;
        description?: string;
        type: string;
        status?: string;
        startTime: string; // ISO
        endTime?: string | null; // ISO | null
      }>
    ) => {
      return apiClient.patch(`/appointments/${id}`, {
        ...(payload.leadId !== undefined
          ? {
              lead_id: payload.leadId === null ? null : Number(payload.leadId),
            }
          : {}),
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.description !== undefined
          ? { description: payload.description }
          : {}),
        ...(payload.type !== undefined ? { type: payload.type } : {}),
        ...(payload.status !== undefined ? { status: payload.status } : {}),
        ...(payload.startTime !== undefined
          ? { start_at: payload.startTime }
          : {}),
        ...(payload.endTime !== undefined ? { end_at: payload.endTime } : {}),
      });
    },

    cancel: async (
      arg: string | number | { id: string | number; leadId: string | number }
    ) => {
      if (
        typeof arg === "object" &&
        arg !== null &&
        "id" in arg &&
        "leadId" in arg
      ) {
        const { id, leadId } = arg as { id: string | number; leadId: string | number };
        return api.updateAppointment(String(leadId), String(id), {
          status: "canceled",
        });
      }

      return api.appointments.update(arg as string | number, {
        status: "canceled",
      });
    },

    setOutcome: async (
      appointmentId: string | number,
      payload: {
        outcome: "completed" | "no_show" | "rescheduled";
        note?: string;
        reschedule_start_at?: string;
        reschedule_end_at?: string | null;
        reactivate_bot?: boolean;
        move_lead_to?: string | null;
      }
    ) => {
      return apiClient.post(`/appointments/${appointmentId}/outcome`, payload);
    },

    /**
     * (opcional) Remoção tolerante: aceita { id, leadId } e usa a rota por lead
     */
    remove: async (
      arg: string | number | { id: string | number; leadId: string | number }
    ) => {
      if (
        typeof arg === "object" &&
        arg !== null &&
        "id" in arg &&
        "leadId" in arg
      ) {
        const { id, leadId } = arg as { id: string | number; leadId: string | number };
        return apiClient.delete(`/leads/${leadId}/appointments/${id}`);
      }
      return apiClient.delete(`/appointments/${arg}`);
    },
  },

  getAppointments: async (leadId: number | string) => {
    return apiClient.get(`/leads/${leadId}/appointments`);
  },

  createAppointment: async (
    leadId: number | string,
    payload: {
      title?: string;
      description?: string;
      type?: string;
      status?: string;
      location?: string;
      startAt: Date;
      endAt?: Date | null;
    }
  ) => {
    const data = await apiClient.post(`/leads/${leadId}/appointments`, {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.description !== undefined
        ? { description: payload.description }
        : {}),
      ...(payload.type !== undefined ? { type: payload.type } : {}),
      status: payload.status ?? "pending",
      ...(payload.location !== undefined ? { location: payload.location } : {}),
      start_at: payload.startAt.toISOString(),
      ...(payload.endAt !== undefined
        ? {
            end_at: payload.endAt === null ? null : payload.endAt.toISOString(),
          }
        : {}),
    });
    return data;
  },

  updateAppointment: async (
    leadId: number | string,
    appointmentId: number | string,
    payload: {
      title?: string;
      description?: string;
      type?: string;
      status?: string;
      location?: string;
      startAt?: Date;
      endAt?: Date | null;
    }
  ) => {
    return apiClient.patch(`/leads/${leadId}/appointments/${appointmentId}`, {
      ...(payload.title !== undefined ? { title: payload.title } : {}),
      ...(payload.description !== undefined
        ? { description: payload.description }
        : {}),
      ...(payload.type !== undefined ? { type: payload.type } : {}),
      ...(payload.status !== undefined ? { status: payload.status } : {}),
      ...(payload.location !== undefined ? { location: payload.location } : {}),
      ...(payload.startAt !== undefined
        ? { start_at: payload.startAt.toISOString() }
        : {}),
      ...(payload.endAt !== undefined
        ? {
            end_at: payload.endAt === null ? null : payload.endAt.toISOString(),
          }
        : {}),
    });
  },

  deleteAppointment: async (
    leadId: number | string,
    appointmentId: number | string
  ) => {
    return apiClient.delete(`/leads/${leadId}/appointments/${appointmentId}`);
  },

  // -------- PESQUISA (automação) --------
  pesquisa: {
    executar: async (payload: SearchPayload): Promise<ManifestResponse> => {
      return apiClient.post(`/pesquisa/executar`, payload);
    },

    downloadUrl: (runId: string, kind: "xlsx_validado" | "xlsx" | "csv") =>
      `${API_BASE}/pesquisa/baixar/${encodeURIComponent(runId)}/${kind}`,
  },

  // -------- UPLOADS da página Assistente IA --------
  uploads: {
    enviar: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiClient.post(`/uploads`, fd);
    },
  },

  // -------- ASSISTENTE IA --------
  assistenteIA: {
    processar: async (payload: any) => {
      return apiClient.post(`/assistente-ia/processar`, payload);
    },

    mensagens: async (
      leadId: number | string,
      latest = true,
      page?: { limit: number; offset: number }
    ): Promise<{ ok: boolean; messages: LeadMessage[]; has_more?: boolean }> => {
      const pageQs = page ? `&limit=${page.limit}&offset=${page.offset}` : "";
      return apiClient.get(
        `/assistente-ia/messages/${leadId}?latest=${latest}${pageQs}`
      );
    },

    preview: async (payload: {
      upload_id: string;
      overwrite: "skip" | "update" | "duplicate";
    }) => {
      return apiClient.post(`/assistente-ia/preview`, payload);
    },
  },

  // -------- PROSPECÇÃO --------
  prospeccao: {
    selecionarMensagem: async (
      leadId: number,
      channel: Channel,
      messageId: number
    ) => {
      return apiClient.post(`/prospeccao/select-message`, {
        lead_id: leadId,
        channel,
        message_id: messageId,
      });
    },

    selecoesDoLead: async (leadId: number): Promise<Record<string, number>> => {
      const data = await apiClient.get(`/prospeccao/selection/${leadId}`);
      return (data as any)?.selections ?? {};
    },

    registrarLog: async (payload: ProspectionLogPayload) => {
      return apiClient.post(`/prospeccao/log`, payload);
    },

    // Normaliza a resposta do backend (message_id -> id)
    saveMessage: async (
      payload: SaveMessagePayload
    ): Promise<SaveMessageResponse> => {
      const data = await apiClient.post(`/prospeccao/save-message`, payload);
      return {
        ok: !!(data as any)?.ok,
        id: Number((data as any)?.message_id ?? (data as any)?.id),
        selected: (data as any)?.selected ?? undefined,
      };
    },

    // alias compatível
    salvarMensagem: async (
      payload: SaveMessagePayload
    ): Promise<SaveMessageResponse> => api.prospeccao.saveMessage(payload),

    // ===== WhatsApp (envio automático via fila) =====
    whatsapp: {
      enqueue: async (
        payload: WhatsEnqueuePayload
      ): Promise<WhatsEnqueueResp> => {
        return apiClient.post(`/prospeccao/whatsapp/enqueue`, payload);
      },

      queue: async (limit = 5): Promise<WhatsQueueItem[]> => {
        return apiClient.get(
          `/prospeccao/whatsapp/queue?limit=${limit}`
        );
      },

      mark: async (payload: {
        lead_id: number;
        message_id: number;
        ok: boolean;
        notes?: string;
      }) => {
        return apiClient.post(`/prospeccao/whatsapp/mark`, payload);
      },

      recent: async (sinceSecs = 300) => {
        return apiClient.get(
          `/prospeccao/whatsapp/recent?since_secs=${sinceSecs}`
        );
      },
      summary: async () => {
        return apiClient.get(`/prospeccao/whatsapp/summary`);
      },
    },

    history: async (params: { limit: number; offset: number; channel?: string; status?: ProspectionStatus }) => {
      const query = new URLSearchParams({ limit: String(params.limit), offset: String(params.offset) });
      if (params.channel) query.set("channel", params.channel);
      if (params.status) query.set("status", params.status);
      return apiClient.get<ProspectionHistoryEntry[]>(`/prospeccao/history?${query}`);
    },

    historySummary: async (channel?: string) => {
      const channelParam = channel ? `?channel=${encodeURIComponent(channel)}` : "";
      return apiClient.get<ProspectionSummary>(`/prospeccao/history/summary${channelParam}`);
    },
  },

  // -------- WHATSAPP (QR via Selenium) --------
  whatsapp: {
    iniciarQR: async () => {
      return apiClient.post(`/whatsapp/iniciar-qr`);
    },
    verificarLogin: async (opts?: { passive?: boolean }) => {
      const passive = opts?.passive !== false;
      const qs = passive ? "?passive=1" : "";
      return apiClient.get(`/whatsapp/verificar-login${qs}`);
    },
    novoQR: async () => {
      return apiClient.get(`/whatsapp/novo-qr`);
    },
    stop: async () => {
      return apiClient.post(`/whatsapp/stop`);
    },
  },

  // -------- AUTH (MVP) --------
  auth: {
    login: async (email: string, password: string) => {
      const data = await apiClient.post(`${AUTH_BASE}/login`, { email, password });

      const accessToken =
        (data as any)?.access_token ?? (data as any)?.token ?? (data as any)?.accessToken;

      if (accessToken) {
        persistAuthToken(accessToken);
      }

      return data;
    },

    me: async () => {
      return apiClient.get<CoreUser>(`${CORE_BASE}/users/me`);
    },

    logout: async () => {
      clearAuthToken();
      return { ok: true };
    },

    forgotPassword: async (email: string) => {
      return apiClient.post<{ ok: boolean }>(`${AUTH_BASE}/forgot-password`, { email });
    },

    resetPassword: async (token: string, newPassword: string) => {
      return apiClient.post<{ ok: boolean }>(`${AUTH_BASE}/reset-password`, {
        token,
        new_password: newPassword,
      });
    },

    changePassword: async (currentPassword: string, newPassword: string) => {
      return apiClient.post<{ ok: boolean }>(`${AUTH_BASE}/change-password`, {
        current_password: currentPassword,
        new_password: newPassword,
      });
    },

    register: async (email: string, password: string, name?: string) => {
      return apiClient.post<{ id: number; email: string }>(`${AUTH_BASE}/register`, {
        email,
        password,
        ...(name ? { name } : {}),
      });
    },
  },

  core: {
    getPlans: async (productCode?: string) => {
      const qs = productCode ? `?product_code=${encodeURIComponent(productCode)}` : "";
      return coreClient.get<CorePlan[]>(`/plans${qs}`);
    },
    getProducts: async () => coreClient.get<CoreProduct[]>("/products"),
    getEntitlements: async () =>
      coreClient.get<EntitlementsResponse>("/me/entitlements"),
    getAiTemplates: async () => coreClient.get<AiTemplate[]>("/ai-templates"),
    getAiProfileMe: async () => coreClient.get<AiProfile>("/ai-profiles/me"),
    createAiProfile: async (payload: AiProfilePayload) =>
      coreClient.post<AiProfile>(`/ai-profiles`, payload),
    updateAiProfileMe: async (payload: Partial<AiProfilePayload>) =>
      coreClient.put<AiProfile>(`/ai-profiles/me`, payload),
    patchAiProfileMe: async (payload: Partial<AiProfilePayload>) =>
      coreClient.patch<AiProfile>(`/ai-profiles/me`, payload),
    regenerateWebhookSecret: async () =>
      coreClient.post<{ payment_webhook_secret: string; payment_webhook_url: string | null }>(
        `/ai-profiles/me/regenerate-webhook-secret`
      ),
  },

  admin: {
    listUsers: async (search?: string) => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      const qs = search ? `?search=${encodeURIComponent(search)}` : "";
      return coreClient.get<Array<{ id: number; email: string; name?: string; enabled_extensions?: string[] }>>(
        `/admin/users${qs}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
    },
    setExtensions: async (userId: number, extensions: string[]) => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      return coreClient.patch<{ ok: boolean; enabled_extensions: string[] }>(
        `/admin/users/${userId}/extensions`,
        { enabled_extensions: extensions },
        { headers: { Authorization: `Bearer ${token}` } }
      );
    },
    getStats: async () => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      return coreClient.get<{
        total_users: number;
        active_subscriptions: number;
        instances_total: number;
        instances_online: number;
        instances_offline: number;
        subscriptions_by_plan: Array<{ plan: string; count: number }>;
      }>(`/admin/stats`, { headers: { Authorization: `Bearer ${token}` } });
    },
    listInstances: async () => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      return coreClient.get<Array<{
        id: number;
        instance_id: string;
        user_id: number;
        user_email: string;
        phone_e164: string | null;
        provider: string;
        status: string;
        created_at: string | null;
        updated_at: string | null;
      }>>(`/admin/instances`, { headers: { Authorization: `Bearer ${token}` } });
    },
    reconnectInstance: async (instanceId: string) => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      return coreClient.post<{ ok: boolean; error?: string; result?: unknown }>(
        `/admin/instances/${instanceId}/reconnect`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
    },

    // --- Admin Agents (backend-crm, montado em /admin/agents/* sem prefixo /api/) ---
    getAgentsOverview: async () => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      const crmBase = API_BASE.replace(/\/api$/, "");
      const res = await fetch(`${crmBase}/admin/agents/overview`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{
        queried_at: string;
        total: number;
        agent_modes: Array<{
          key: string;
          name: string;
          description: string;
          canonical_agent_mode: string;
          max_chars?: number;
          response_style?: string;
          default_next_action?: string;
          tone_rule?: string;
          has_warming: boolean;
          has_followup_attempts: boolean;
          has_followup_outcomes: boolean;
          stages: Array<{
            key: string;
            label: string;
            description: string;
            sample_questions?: string[];
            tone_rule?: string;
            followup_attempts?: number[];
            followup_outcomes?: Record<string, string>;
          }>;
        }>;
      }>;
    },

    getAgentsUsers: async () => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      const crmBase = API_BASE.replace(/\/api$/, "");
      const res = await fetch(`${crmBase}/admin/agents/users`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{
        queried_at: string;
        total: number;
        users: Array<{
          user_id: number;
          email?: string;
          name?: string;
          brand_name?: string;
          niche?: string;
          template_key?: string;
          agent_mode?: string;
          presentation_variant?: string;
          hybrid_flow_style?: string;
          offer_pack?: unknown;
          qualification_score_threshold?: number;
          qualification_required_fields?: string[];
          followup_max_attempts?: number;
          has_custom_config: boolean;
          updated_at?: string;
        }>;
      }>;
    },

    getAgentUserDetail: async (userId: number) => {
      const { readAdminToken } = await import("../lib/admin-token");
      const token = readAdminToken();
      const crmBase = API_BASE.replace(/\/api$/, "");
      const res = await fetch(`${crmBase}/admin/agents/users/${userId}`, {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{
        queried_at: string;
        user_id: number;
        profile: Record<string, unknown>;
        playbook: {
          key: string;
          name: string;
          description: string;
          canonical_agent_mode: string;
          max_chars?: number;
          response_style?: string;
          tone_rule?: string;
          stages: Array<{
            key: string;
            label: string;
            description: string;
            sample_questions?: string[];
            tone_rule?: string;
            followup_attempts?: number[];
            followup_outcomes?: Record<string, string>;
          }>;
        };
        diff: Record<string, { default: unknown; user: unknown }>;
        has_custom_config: boolean;
        default_qual_fields_for_mode: string[];
      }>;
    },
  },

  crm: {
    getKnowledgeList: async () => apiClient.get<KnowledgeItem[]>(`/knowledge`),
    createKnowledgeManual: async (payload: { title: string; content_text: string; category?: string | null; active_in_funnel?: number }) =>
      apiClient.post<KnowledgeItem>(`/knowledge`, payload),
    updateKnowledge: async (
      id: number,
      payload: Partial<{ title: string; content_text: string; category: string | null; active_in_funnel: number }>
    ) => apiClient.put<KnowledgeItem>(`/knowledge/${id}`, payload),
    deleteKnowledge: async (id: number) => apiClient.delete(`/knowledge/${id}`),
    ingestKnowledge: async (files: File[], meta: KnowledgeIngestMeta) => {
      const formData = new FormData();
      for (const f of files) formData.append("files", f);
      formData.append("meta", JSON.stringify(meta));
      return apiClient.post<KnowledgeIngestCreateResponse>(`/knowledge/ingest`, formData);
    },
    getKnowledgeIngestStatus: async (jobId: number) =>
      apiClient.get<KnowledgeIngestStatus>(`/knowledge/ingest/${jobId}`),
    getPendingKnowledgeIngestReview: async () =>
      apiClient.get<KnowledgeIngestPendingResponse>(`/knowledge/ingest/pending`),
    applyKnowledgeIngest: async (jobId: number, approved: string[], editedContent?: Record<string, string>) =>
      apiClient.post<KnowledgeIngestApplyResponse>(`/knowledge/ingest/${jobId}/apply`, {
        approved,
        edited_content: editedContent ?? {},
      }),
    uploadKnowledgeFile: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiClient.post<KnowledgeItem>(`/knowledge/upload`, formData);
    },
    uploadKnowledgeAudio: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiClient.post<KnowledgeItem>(`/knowledge/upload-audio`, formData);
    },
    uploadKnowledgeMedia: async (id: number, file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiClient.post<KnowledgeItem>(`/knowledge/${id}/upload-media`, formData);
    },
    deleteKnowledgeMedia: async (id: number) =>
      apiClient.delete<KnowledgeItem>(`/knowledge/${id}/media`),
    // Novos endpoints multi-mídia
    addKnowledgeMedia: async (id: number, file: File, language: MediaLanguage = "all", send_order = 0) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("language", language);
      formData.append("send_order", String(send_order));
      return apiClient.post<KnowledgeMediaItem>(`/knowledge/${id}/media`, formData);
    },
    updateKnowledgeMediaMeta: async (itemId: number, mediaId: number, payload: { language?: MediaLanguage; send_order?: number }) =>
      apiClient.patch<KnowledgeMediaItem>(`/knowledge/${itemId}/media/${mediaId}`, payload),
    deleteKnowledgeMediaItem: async (itemId: number, mediaId: number) =>
      apiClient.delete(`/knowledge/${itemId}/media/${mediaId}`),
    reorderKnowledgeMedia: async (itemId: number, items: Array<{ id: number; send_order: number }>) =>
      apiClient.put(`/knowledge/${itemId}/media/reorder`, { items }),
    uploadFluxoMedia: async (file: File): Promise<{ media_url: string; media_type: string }> => {
      const formData = new FormData();
      formData.append("file", file);
      return apiClient.post(`/knowledge/upload-fluxo-media`, formData);
    },
    // Business Info
    getBusinessInfo: async () => apiClient.get<BusinessInfoField[]>(`/knowledge/business-info`),
    updateBusinessInfoField: async (id: number, payload: { label?: string; value?: string | null; enabled?: number; sort_order?: number }) =>
      apiClient.put<BusinessInfoField>(`/knowledge/business-info/${id}`, payload),
    clearBusinessInfoField: async (id: number) =>
      apiClient.patch<BusinessInfoField>(`/knowledge/business-info/${id}/clear`, {}),
    createBusinessInfoField: async (payload: { field_key: string; label: string; value?: string | null }) =>
      apiClient.post<BusinessInfoField>(`/knowledge/business-info`, payload),
    deleteBusinessInfoField: async (id: number) =>
      apiClient.delete(`/knowledge/business-info/${id}`),
    whatsappConnect: async (phone?: string) =>
      apiClient.post<WhatsappConnectResponse>(`/whatsapp/connect`, phone ? { phone } : undefined),
    whatsappStatus: async () => apiClient.get<WhatsappStatusResponse>(`/whatsapp/status`),
    whatsappConnectionAlert: async () =>
      apiClient.get<WhatsappConnectionAlertResponse>(`/whatsapp/connection-alert`),
    whatsappRefreshQr: async (phone?: string) =>
      apiClient.post<WhatsappConnectResponse>(`/whatsapp/qr/refresh`, phone ? { phone } : undefined),
    collabMonitorList: async () =>
      apiClient.get<CollabMonitorInstance[]>(`/collab-monitor/instances`),
    collabMonitorCreate: async (collaborator_name: string, phone?: string) =>
      apiClient.post<CollabMonitorConnectResponse>(`/collab-monitor/instances`, { collaborator_name, phone }),
    collabMonitorDelete: async (id: number) =>
      apiClient.delete(`/collab-monitor/instances/${id}`),
    collabMonitorReconnect: async (id: number, phone?: string) =>
      apiClient.post<CollabMonitorConnectResponse>(`/collab-monitor/instances/${id}/reconnect`, phone ? { phone } : undefined),
    collabMonitorConversations: async (
      instanceId?: string,
      page: { limit: number; offset: number } = { limit: 20, offset: 0 },
      status: "active" | "all" = "active"
    ) => {
      const params = new URLSearchParams();
      if (instanceId) params.set("instance_id", instanceId);
      params.set("status", status);
      params.set("limit", String(page.limit));
      params.set("offset", String(page.offset));
      return apiClient.get<CollabMonitorConversationsPage>(
        `/collab-monitor/conversations?${params.toString()}`
      );
    },
    collabMonitorGetSettings: async () =>
      apiClient.get<CollabMonitorSettings>(`/collab-monitor/settings`),
    collabMonitorUpdateSettings: async (staleThresholdHours: number) =>
      apiClient.put<CollabMonitorSettings>(`/collab-monitor/settings`, {
        stale_threshold_hours: staleThresholdHours,
      }),
  },

  agents: {
    overview: async (seconds = 120) => {
      return apiClient.get<{ agents: any[] }>(`/agents/overview?seconds=${seconds}`);
    },
    summary: async () => {
      return apiClient.get(`/agents/jobs/summary`);
    },
    /** Lista todos os agentes locais (runners) do usuário autenticado */
    list: async (): Promise<import('../types/agente').AgenteRunner[]> => {
      const data = await apiClient.get<any[]>(`/agents/`);
      if (!Array.isArray(data)) return [];
      return data as import('../types/agente').AgenteRunner[];
    },
  },

  /** Métodos específicos do módulo de configuração do agente */
  agente: {
    /**
     * Carrega o perfil de IA + offer_pack e monta um AgentConfig completo.
     * Lê de GET /ai-profiles/me (backend-core).
     */
    getConfig: async (): Promise<import('../types/agente').AgentConfig> => {
      const profile = await coreClient.get<AiProfile>('/ai-profiles/me');
      const pack = (profile as any)?.offer_pack ?? {};
      const { DEFAULT_AGENT_CONFIG } = await import('../types/agente');

      return {
        // Camada 1
        name:              (profile as any)?.name              ?? DEFAULT_AGENT_CONFIG.name,
        brand_name:        (profile as any)?.brand_name        ?? DEFAULT_AGENT_CONFIG.brand_name,
        tone_of_voice:     (profile as any)?.tone_of_voice     ?? DEFAULT_AGENT_CONFIG.tone_of_voice,
        agent_mode:        (profile as any)?.agent_mode        ?? DEFAULT_AGENT_CONFIG.agent_mode,
        identity_mode:     (profile as any)?.identity_mode     ?? DEFAULT_AGENT_CONFIG.identity_mode,
        llm_provider:      (profile as any)?.llm_provider      ?? DEFAULT_AGENT_CONFIG.llm_provider,
        llm_provider_model:(profile as any)?.llm_provider_model ?? DEFAULT_AGENT_CONFIG.llm_provider_model,
        template_key:      (profile as any)?.template_key      ?? DEFAULT_AGENT_CONFIG.template_key,
        handoff_policy:    (profile as any)?.handoff_policy    ?? DEFAULT_AGENT_CONFIG.handoff_policy,
        requires_handoff:  (profile as any)?.requires_handoff  ?? DEFAULT_AGENT_CONFIG.requires_handoff,
        human_in_loop:     (profile as any)?.human_in_loop     ?? DEFAULT_AGENT_CONFIG.human_in_loop,
        timezone:          (profile as any)?.timezone          ?? DEFAULT_AGENT_CONFIG.timezone,
        custom_instructions: (profile as any)?.custom_instructions ?? DEFAULT_AGENT_CONFIG.custom_instructions,
        response_style:      ((profile as any)?.response_style ?? DEFAULT_AGENT_CONFIG.response_style) as 'active' | 'passive',
        response_creativity: ((profile as any)?.response_creativity ?? DEFAULT_AGENT_CONFIG.response_creativity) as import('../types/agente').AgentConfig['response_creativity'],
        qualification_price_disclosure: ((profile as any)?.qualification_price_disclosure ?? DEFAULT_AGENT_CONFIG.qualification_price_disclosure) as 'after_qualification' | 'on_request',

        // Camada 2
        niche:            (profile as any)?.niche            ?? DEFAULT_AGENT_CONFIG.niche,
        target_audience:  (profile as any)?.target_audience  ?? DEFAULT_AGENT_CONFIG.target_audience,
        offer_description:(profile as any)?.offer_description ?? DEFAULT_AGENT_CONFIG.offer_description,
        goals:            (profile as any)?.goals            ?? DEFAULT_AGENT_CONFIG.goals,
        ticket_range:     pack.ticket_range   ?? DEFAULT_AGENT_CONFIG.ticket_range,
        main_pain:        pack.main_pain      ?? DEFAULT_AGENT_CONFIG.main_pain,
        main_objection:   pack.main_objection ?? DEFAULT_AGENT_CONFIG.main_objection,
        f1_questions:     pack.f1_questions   ?? DEFAULT_AGENT_CONFIG.f1_questions,
        f2_questions:     pack.f2_questions   ?? DEFAULT_AGENT_CONFIG.f2_questions,
        f3_questions:     pack.f3_questions   ?? DEFAULT_AGENT_CONFIG.f3_questions,

        // Camada 1 — Contexto de abertura
        handoff_custom_text:    pack.handoff_custom_text    ?? DEFAULT_AGENT_CONFIG.handoff_custom_text,
        origin_inbound_opener:  pack.origin_inbound_opener  ?? DEFAULT_AGENT_CONFIG.origin_inbound_opener,
        origin_outbound_opener: pack.origin_outbound_opener ?? DEFAULT_AGENT_CONFIG.origin_outbound_opener,
        warming_social_proof:   pack.warming_social_proof   ?? DEFAULT_AGENT_CONFIG.warming_social_proof,
        warming_session_preview:pack.warming_session_preview?? DEFAULT_AGENT_CONFIG.warming_session_preview,

        // Camada 3
        audio_transcription_enabled: (profile as any)?.audio_transcription_enabled ?? false,
        media_fallback:     pack.media_fallback     ?? DEFAULT_AGENT_CONFIG.media_fallback,
        media_fallback_msg: pack.media_fallback_msg ?? DEFAULT_AGENT_CONFIG.media_fallback_msg,
        opt_out_keywords:   pack.opt_out_keywords   ?? DEFAULT_AGENT_CONFIG.opt_out_keywords,
        opt_out_disable:    pack.opt_out_disable     ?? DEFAULT_AGENT_CONFIG.opt_out_disable,
        opt_out_notify:     pack.opt_out_notify      ?? DEFAULT_AGENT_CONFIG.opt_out_notify,
        opt_out_confirm:    pack.opt_out_confirm     ?? DEFAULT_AGENT_CONFIG.opt_out_confirm,
        opt_out_confirm_msg:pack.opt_out_confirm_msg ?? DEFAULT_AGENT_CONFIG.opt_out_confirm_msg,
        lgpd_mode:          pack.lgpd_mode           ?? DEFAULT_AGENT_CONFIG.lgpd_mode,
        lgpd_msg:           pack.lgpd_msg            ?? DEFAULT_AGENT_CONFIG.lgpd_msg,
        reactivation_mode:  pack.reactivation_mode   ?? DEFAULT_AGENT_CONFIG.reactivation_mode,
        reactivation_msg:   pack.reactivation_msg    ?? DEFAULT_AGENT_CONFIG.reactivation_msg,
        daily_limit:        pack.daily_limit         ?? DEFAULT_AGENT_CONFIG.daily_limit,
        interval_min:       pack.interval_min        ?? DEFAULT_AGENT_CONFIG.interval_min,
        interval_max:       pack.interval_max        ?? DEFAULT_AGENT_CONFIG.interval_max,
        first_reply_delay_min_seconds: (profile as any)?.first_reply_delay_min_seconds ?? 0,
        first_reply_delay_max_seconds: (profile as any)?.first_reply_delay_max_seconds ?? 0,
        reply_delay_min_seconds:       (profile as any)?.reply_delay_min_seconds       ?? 0,
        reply_delay_max_seconds:       (profile as any)?.reply_delay_max_seconds       ?? 0,
        multi_message_buffer_seconds:  (profile as any)?.multi_message_buffer_seconds  ?? 8,

        // Camada 2 — Qualificação avançada
        qualification_score_threshold: pack.qualification_score_threshold ?? DEFAULT_AGENT_CONFIG.qualification_score_threshold,
        nurture_vs_discard_rule:        (profile as any)?.nurture_vs_discard_rule        ?? DEFAULT_AGENT_CONFIG.nurture_vs_discard_rule,
        qualification_extraction_tolerance: ((profile as any)?.qualification_extraction_tolerance ?? DEFAULT_AGENT_CONFIG.qualification_extraction_tolerance) as 'flexivel' | 'equilibrado' | 'rigoroso',
        buying_signal_keywords:         pack.buying_signal_keywords         ?? DEFAULT_AGENT_CONFIG.buying_signal_keywords,
        qualification_fields:           (profile as any)?.qualification_fields ?? DEFAULT_AGENT_CONFIG.qualification_fields,
        qualification_required_fields:  (profile as any)?.qualification_required_fields ?? pack.qualification_required_fields ?? DEFAULT_AGENT_CONFIG.qualification_required_fields,

        // Camada 3 — Follow-up avançado
        followup_max_attempts:  (profile as any)?.followup_max_attempts  ?? DEFAULT_AGENT_CONFIG.followup_max_attempts,
        followup_first_offset:  (profile as any)?.followup_first_offset  ?? DEFAULT_AGENT_CONFIG.followup_first_offset,
        followup_cadence:       Array.isArray((profile as any)?.followup_cadence) ? (profile as any).followup_cadence.join(',') : DEFAULT_AGENT_CONFIG.followup_cadence,
        followup_allowed_hours: (profile as any)?.followup_allowed_hours ?? DEFAULT_AGENT_CONFIG.followup_allowed_hours,
        followup_auto_trigger_enabled: (profile as any)?.followup_auto_trigger_enabled ?? DEFAULT_AGENT_CONFIG.followup_auto_trigger_enabled,
        followup_auto_trigger_inactivity_days: (profile as any)?.followup_auto_trigger_inactivity_days ?? DEFAULT_AGENT_CONFIG.followup_auto_trigger_inactivity_days,
        followup_checkin_auto_trigger_enabled: (profile as any)?.followup_checkin_auto_trigger_enabled ?? DEFAULT_AGENT_CONFIG.followup_checkin_auto_trigger_enabled,
        followup_checkin_inactivity_days: (profile as any)?.followup_checkin_inactivity_days ?? DEFAULT_AGENT_CONFIG.followup_checkin_inactivity_days,
        followup_sdr_instructions:              (profile as any)?.followup_sdr_instructions              ?? null,
        followup_recovery_instructions:         (profile as any)?.followup_recovery_instructions         ?? null,
        followup_postsession_instructions:      (profile as any)?.followup_postsession_instructions      ?? null,
        followup_checkin_instructions:           (profile as any)?.followup_checkin_instructions           ?? null,
        followup_goal_instructions:             (profile as any)?.followup_goal_instructions             ?? null,
        cart_recovery_attempt_instructions:     (profile as any)?.cart_recovery_attempt_instructions     ?? null,
        followup_outcome_instructions:          (profile as any)?.followup_outcome_instructions          ?? null,

        // Apresentação e agendamento
        // appointment_mode é coluna de topo própria (lida pelo decision engine via
        // ai_profile.get("appointment_mode")) — fallback em offer_pack só para perfis
        // salvos antes da correção deste bug (valor nunca chegava à coluna de topo)
        appointment_mode:        (
          (profile as any)?.appointment_mode ?? pack.appointment_mode ?? DEFAULT_AGENT_CONFIG.appointment_mode
        ) as 'commercial' | 'exploratory',
        appointment_reminder_h1: (() => {
          const offsets = (profile as any)?.appointment_reminder_offsets as number[] | null | undefined;
          return offsets?.[0] != null ? Math.round(Math.abs(offsets[0]) / 60) : DEFAULT_AGENT_CONFIG.appointment_reminder_h1;
        })(),
        appointment_reminder_h2: (() => {
          const offsets = (profile as any)?.appointment_reminder_offsets as number[] | null | undefined;
          return offsets?.[1] != null ? Math.round(Math.abs(offsets[1]) / 60) : DEFAULT_AGENT_CONFIG.appointment_reminder_h2;
        })(),
        briefing_enabled:        (profile as any)?.briefing_enabled        ?? DEFAULT_AGENT_CONFIG.briefing_enabled,
        briefing_channel:        (profile as any)?.briefing_channel        ?? DEFAULT_AGENT_CONFIG.briefing_channel,
        briefing_lead_time:      (profile as any)?.briefing_lead_time      ?? DEFAULT_AGENT_CONFIG.briefing_lead_time,
        operator_whatsapp:       (profile as any)?.operator_whatsapp       ?? DEFAULT_AGENT_CONFIG.operator_whatsapp,
        calendar_integration:    pack.calendar_integration    ?? DEFAULT_AGENT_CONFIG.calendar_integration,
        availability_mode:       ((profile as any)?.availability_mode ?? DEFAULT_AGENT_CONFIG.availability_mode) as import('../types/agente').AgentConfig['availability_mode'],
        availability_schedule:   (profile as any)?.availability_schedule ?? DEFAULT_AGENT_CONFIG.availability_schedule,
        professional_availability: (profile as any)?.professional_availability ?? DEFAULT_AGENT_CONFIG.professional_availability,
        scheduling_offer_style:  ((profile as any)?.scheduling_offer_style ?? DEFAULT_AGENT_CONFIG.scheduling_offer_style) as import('../types/agente').AgentConfig['scheduling_offer_style'],
        default_session_duration_minutes: (profile as any)?.default_session_duration_minutes ?? DEFAULT_AGENT_CONFIG.default_session_duration_minutes,
        session_buffer_minutes: (profile as any)?.session_buffer_minutes ?? DEFAULT_AGENT_CONFIG.session_buffer_minutes,
        meeting_management_enabled: (profile as any)?.meeting_management_enabled ?? DEFAULT_AGENT_CONFIG.meeting_management_enabled,

        // Oferta e pagamento
        offer_media_url:      pack.media_url      ?? DEFAULT_AGENT_CONFIG.offer_media_url,
        offer_media_type:     pack.media_type     ?? DEFAULT_AGENT_CONFIG.offer_media_type,
        offer_anchor_price:   pack.anchor_price   ?? DEFAULT_AGENT_CONFIG.offer_anchor_price,
        offer_guarantee_text: pack.guarantee_text ?? DEFAULT_AGENT_CONFIG.offer_guarantee_text,
        offer_upsell_message: pack.upsell_message ?? DEFAULT_AGENT_CONFIG.offer_upsell_message,
        payment_gateway:      (profile as any)?.payment_gateway      ?? DEFAULT_AGENT_CONFIG.payment_gateway,
        payment_webhook_url:  (profile as any)?.payment_webhook_url  ?? DEFAULT_AGENT_CONFIG.payment_webhook_url,
        payment_webhook_secret:(profile as any)?.payment_webhook_secret ?? DEFAULT_AGENT_CONFIG.payment_webhook_secret,

        custom_variables: (profile as any)?.custom_variables ?? DEFAULT_AGENT_CONFIG.custom_variables,

        // Camada 7 — Fluxo de Venda
        sales_flow: (profile as any)?.sales_flow ?? DEFAULT_AGENT_CONFIG.sales_flow,
      };
    },

    /**
     * Salva configuração: campos de ai_profile via PUT /ai-profiles/me,
     * campos extras via offer_pack no mesmo payload.
     */
    saveConfig: async (config: import('../types/agente').AgentConfig): Promise<void> => {
      const offer_pack = {
        // Camada 1 — Contexto de abertura
        handoff_custom_text:     config.handoff_custom_text,
        origin_inbound_opener:   config.origin_inbound_opener,
        origin_outbound_opener:  config.origin_outbound_opener,
        warming_social_proof:    config.warming_social_proof,
        warming_session_preview: config.warming_session_preview,

        // Camada 2
        ticket_range:        config.ticket_range,
        main_pain:           config.main_pain,
        main_objection:      config.main_objection,
        f1_questions:        config.f1_questions,
        f2_questions:        config.f2_questions,
        f3_questions:        config.f3_questions,

        // Camada 2 — Qualificação avançada
        qualification_score_threshold: config.qualification_score_threshold,
        buying_signal_keywords:         config.buying_signal_keywords,
        qualification_required_fields:  config.qualification_required_fields,

        // Camada 3
        media_fallback:      config.media_fallback,
        media_fallback_msg:  config.media_fallback_msg,
        opt_out_keywords:    config.opt_out_keywords,
        opt_out_disable:     config.opt_out_disable,
        opt_out_notify:      config.opt_out_notify,
        opt_out_confirm:     config.opt_out_confirm,
        opt_out_confirm_msg: config.opt_out_confirm_msg,
        lgpd_mode:           config.lgpd_mode,
        lgpd_msg:            config.lgpd_msg,
        reactivation_mode:   config.reactivation_mode,
        reactivation_msg:    config.reactivation_msg,
        daily_limit:         config.daily_limit,
        interval_min:        config.interval_min,
        interval_max:        config.interval_max,

        // Apresentação e agendamento
        calendar_integration:    config.calendar_integration,

        // Oferta e pagamento
        media_url:      config.offer_media_url,
        media_type:     config.offer_media_type,
        anchor_price:   config.offer_anchor_price,
        guarantee_text: config.offer_guarantee_text,
        upsell_message: config.offer_upsell_message,
      };

      // Derivar qualification_required_fields a partir de qualification_fields (Fase 3)
      const derivedRequiredFields = config.qualification_fields.length > 0
        ? config.qualification_fields.filter(f => f.mode === 'required').map(f => f.key)
        : config.qualification_required_fields;

      // agent_mode direto/closer não tem UI para appointment_mode (aba "Apresentação"
      // fica oculta — ver isDirectMode em AiProfile.tsx), então nunca deve derivar
      // presentation_variant dele: fica sempre "sales".
      const isDirectAgent = config.agent_mode === 'direto' || config.agent_mode === 'closer';

      await coreClient.put('/ai-profiles/me', {
        name:                config.name,
        brand_name:          config.brand_name,
        tone_of_voice:       config.tone_of_voice,
        agent_mode:          config.agent_mode,
        identity_mode:       config.identity_mode,
        llm_provider:        config.llm_provider,
        llm_provider_model:  config.llm_provider === 'openrouter' ? config.llm_provider_model : null,
        // So vai quando tem valor. Uma conta nova tem `template_key: ""`,
        // escrito pelo proprio backend-core no GET /ai-profiles/me, e o
        // `_validate_template_key` do PUT recusa tudo o que nao esteja em
        // AI_TEMPLATES -- ou seja, enviar o vazio de volta dava 400 e a conta
        // nova nao conseguia gravar nada ate escolher um tipo.
        ...(config.template_key ? { template_key: config.template_key } : {}),
        handoff_policy:      config.handoff_policy,
        requires_handoff:    config.requires_handoff,
        human_in_loop:       config.human_in_loop,
        timezone:            config.timezone,
        custom_instructions: config.custom_instructions,
        response_style:      config.response_style,
        response_creativity: config.response_creativity,
        qualification_price_disclosure: config.qualification_price_disclosure,
        appointment_mode:     config.appointment_mode,
        // presentation_variant acompanha appointment_mode só para agentes de agenda/consultivo;
        // direto/closer sempre "sales" (ver isDirectAgent acima)
        presentation_variant: isDirectAgent
          ? 'sales'
          : (config.appointment_mode === 'commercial' ? 'sales' : 'scheduler'),
        niche:               config.niche,
        target_audience:     config.target_audience,
        offer_description:   config.offer_description,
        goals:               config.goals,
        payment_gateway:     config.payment_gateway,
        qualification_fields: config.qualification_fields.length > 0 ? config.qualification_fields : undefined,
        qualification_required_fields: derivedRequiredFields,
        custom_variables: config.custom_variables,
        first_reply_delay_min_seconds: config.first_reply_delay_min_seconds,
        first_reply_delay_max_seconds: config.first_reply_delay_max_seconds,
        reply_delay_min_seconds:       config.reply_delay_min_seconds,
        reply_delay_max_seconds:       config.reply_delay_max_seconds,
        multi_message_buffer_seconds:  config.multi_message_buffer_seconds,
        audio_transcription_enabled:   config.audio_transcription_enabled,
        availability_mode:             config.availability_mode,
        availability_schedule:         config.availability_schedule,
        professional_availability:     config.professional_availability,
        scheduling_offer_style:        config.scheduling_offer_style,
        default_session_duration_minutes: config.default_session_duration_minutes,
        session_buffer_minutes:        config.session_buffer_minutes,
        meeting_management_enabled:    config.meeting_management_enabled,
        nurture_vs_discard_rule:       config.nurture_vs_discard_rule,
        qualification_extraction_tolerance: config.qualification_extraction_tolerance,
        followup_max_attempts:         config.followup_max_attempts,
        followup_first_offset:         config.followup_first_offset,
        followup_cadence:              (() => {
          const parsed = config.followup_cadence
            .split(',')
            .map((s) => parseInt(s.trim(), 10))
            .filter((n) => !isNaN(n));
          return parsed.length > 0 ? parsed : null;
        })(),
        followup_allowed_hours:        config.followup_allowed_hours,
        followup_auto_trigger_enabled:          config.followup_auto_trigger_enabled,
        followup_auto_trigger_inactivity_days:  config.followup_auto_trigger_inactivity_days,
        followup_checkin_auto_trigger_enabled:  config.followup_checkin_auto_trigger_enabled,
        followup_checkin_inactivity_days:       config.followup_checkin_inactivity_days,
        briefing_enabled:              config.briefing_enabled,
        briefing_channel:              config.briefing_channel,
        briefing_lead_time:            config.briefing_lead_time,
        operator_whatsapp:             config.operator_whatsapp,
        appointment_reminder_offsets: [
          -(config.appointment_reminder_h1 * 60),
          -(config.appointment_reminder_h2 * 60),
        ],
        followup_sdr_instructions:             config.followup_sdr_instructions,
        followup_recovery_instructions:        config.followup_recovery_instructions,
        followup_postsession_instructions:     config.followup_postsession_instructions,
        followup_checkin_instructions:         config.followup_checkin_instructions,
        followup_goal_instructions:            config.followup_goal_instructions,
        cart_recovery_attempt_instructions:    config.cart_recovery_attempt_instructions,
        followup_outcome_instructions:         config.followup_outcome_instructions,
        offer_pack,
        sales_flow:                    config.sales_flow,
      });
    },

    generateQualificationFields: async (): Promise<{
      fields: import('../types/agente').QualificationField[];
      explanation: string;
    }> => {
      return apiClient.post('/qualification/generate-fields', {});
    },

    generateFieldsForFilter: async (
      group: 'f1' | 'f2' | 'f3',
      existingKeys: string[],
    ): Promise<{
      fields: import('../types/agente').QualificationField[];
      explanation: string;
    }> => {
      return apiClient.post('/qualification/generate-fields-for-filter', {
        group,
        existing_keys: existingKeys,
      });
    },
  },

  notifications: {
    getUnread: () => apiClient.get<AppNotification[]>("/notifications/unread"),
    markRead: (id: number) => apiClient.post(`/notifications/${id}/read`, {}),
    markAllRead: () => apiClient.post("/notifications/read-all", {}),
  },

  playground: {
    chat: async (payload: {
      ai_profile_id: number;
      message: string;
      lead_id?: number | null;
      reset?: boolean;
      scenario_type?: "inbound" | "outbound" | "followup";
      followup_context?: Record<string, unknown> | null;
      is_opener?: boolean;
      message_type?: string;
      audio_filename?: string;
      wa_display_name?: string | null;
    }) =>
      apiClient.post<PlaygroundChatResponse>("/playground/chat", payload),

    skipWait: async (leadId: number) =>
      apiClient.post<{
        category: string;
        qualification_state?: PlaygroundQualificationState | null;
        sales_flow_wait?: PlaygroundSalesFlowWait | null;
      }>(`/playground/leads/${leadId}/skip-wait`, {}),

    uploadAudio: async (blob: Blob): Promise<{ filename: string; audio_url: string }> => {
      const form = new FormData();
      form.append("audio", blob, "recording.ogg");
      return apiClient.post<{ filename: string; audio_url: string }>(
        "/playground/upload-audio",
        form,
      );
    },

    transcribeAudio: async (
      filename: string,
      aiProfileId: number,
    ): Promise<{ transcription: string | null; audio_enabled: boolean }> =>
      apiClient.post<{ transcription: string | null; audio_enabled: boolean }>(
        `/playground/audio/${filename}/transcribe`,
        { ai_profile_id: aiProfileId },
      ),

    feedbackAssist: async (payload: FeedbackAssistRequest) =>
      apiClient.post<FeedbackAssistResponse>("/playground/feedback-assist", payload),

    exportTraining: async (): Promise<{ items: import('../types/agente').TrainingItem[] }> =>
      apiClient.get<{ items: import('../types/agente').TrainingItem[] }>("/playground/training/export"),

    resetTraining: async (): Promise<{ deleted: number }> =>
      apiClient.delete<{ deleted: number }>("/playground/training"),

    importTraining: async (
      items: import('../types/agente').TrainingItem[]
    ): Promise<{ imported: number; deleted: number }> =>
      apiClient.post<{ imported: number; deleted: number }>(
        "/playground/training/import",
        { items }
      ),

    training: async (payload: {
      ai_profile_id: number;
      lead_id?: number | null;
      agent_mode?: string | null;
      phase?: string | null;
      mother_route?: string | null;
      lead_message?: string | null;
      bot_message: string;
      rating: "ruim" | "regular" | "boa" | "excelente";
      comment?: string | null;
    }) =>
      apiClient.post<{ id: number }>("/playground/training", payload),
  },

  followUps: {
    listActive: () => apiClient.get<FollowUpLead[]>("/leads/followups/active"),
    pause: (id: number) => apiClient.post(`/leads/${id}/followup/pause`),
    resume: (id: number) =>
      apiClient.post<{ next_followup_at?: string | null }>(`/leads/${id}/followup/resume`),
    cancel: (id: number) => apiClient.post(`/leads/${id}/followup/cancel`),
    saveScheduledMessage: (
      id: number,
      payload: { content: string; media_url?: string | null; media_type?: string | null }
    ) => apiClient.put(`/leads/${id}/followup/scheduled-message`, payload),
    /** `generated` é falso quando a IA não escreveu e `content` é um texto padrão. */
    regenerate: (id: number) =>
      apiClient.post<{ content: string; generated: boolean; attempts: number; max_attempts: number }>(
        `/leads/${id}/followup/regenerate`
      ),
  },

  spyAgent: {
    getSession: () => apiClient.get<SpyAgentSession>("/spy-agent/session"),
    getConversationSample: () => apiClient.get<SpyAgentSample>("/spy-agent/conversation-sample"),
    start: (payload: SpyAgentStartRequest) =>
      apiClient.post<SpyAgentSession>("/spy-agent/start", payload),
    apply: (payload: SpyAgentApplyRequest) =>
      apiClient.post<SpyAgentApplyResponse>("/spy-agent/apply", payload),
    getRuns: () => apiClient.get<SpyAgentRun[]>("/spy-agent/runs"),
    getInstanceConfig: () =>
      apiClient.get<SpyAgentInstanceConfig>("/spy-agent/instance-config"),
    setInstanceConfig: (spy_instance_id: string) =>
      apiClient.post<{ ok: boolean; spy_instance_id: string }>("/spy-agent/instance-config", {
        spy_instance_id,
      }),
    removeInstanceConfig: () =>
      apiClient.delete<{ ok: boolean }>("/spy-agent/instance-config"),
    dismissSession: () =>
      apiClient.delete<{ ok: boolean }>("/spy-agent/session"),
    connect: (payload?: { phone?: string }) =>
      apiClient.post<WhatsappConnectResponse>("/spy-agent/connect", payload ?? {}),
    reconnect: () =>
      apiClient.post<WhatsappConnectResponse>("/spy-agent/reconnect"),
    reconnectStatus: () =>
      apiClient.get<{ instance_id: string; status: string }>("/spy-agent/reconnect/status"),
  },

  // -------- GOOGLE CALENDAR --------
  googleCalendar: {
    getStatus: () =>
      coreClient.get<GoogleCalendarStatus>("/auth/google/calendar/status"),
    disconnect: () =>
      coreClient.delete<{ disconnected: boolean }>("/auth/google/calendar"),
    /** URL para iniciar o fluxo OAuth — abrir directamente no browser (redirect). */
    connectUrl: () =>
      coreClient.get<{ url: string }>("/auth/google/calendar/url").then((r) => r.url),
    /** Importa eventos do Google Calendar para o período e retorna todos os appointments. */
    sync: (start: string, end: string) =>
      apiClient.post<unknown[]>(`/appointments/google-sync?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
  },
};

// ── Spy Agent Types ──────────────────────────────────────────────────────────

export type SpyAgentModule = "facts" | "identity" | "strategy" | "sales_pipeline";

export type SpyAgentInstanceConfig = {
  configured: boolean;
  spy_instance_id: string | null;
  phone_e164: string | null;
  connection_status: string | null;
  updated_at: string | null;
};

export type SpyAgentStartRequest = {
  modules: SpyAgentModule[];
  observation_days: number;
  use_optimized_strategy: boolean;
  spy_instance_id?: string;
};

export type SpyAgentSample = {
  leads_count: number;
  messages_count: number;
  date_range: { from: string | null; to: string | null };
  media_counts: { audio: number; image: number; video: number; text: number };
  has_enough_data: boolean;
};

export type SpyAgentSuggestion = {
  field: string;
  current_value: unknown;
  suggested_value: unknown;
  rationale: string;
};

export type SpyAgentModuleResult = {
  module: SpyAgentModule;
  suggestions: SpyAgentSuggestion[];
  confidence: number;
  analysis: string;
};

export type CompatibilityFeature = {
  feature: string;
  mapped_field: string;
  notes: string;
};

export type CompatibilityGap = {
  feature: string;
  reason: string;
  workaround: string;
};

export type CompatibilityReport = {
  pipeline_stages_detected: string[];
  features_supported: CompatibilityFeature[];
  features_unsupported: CompatibilityGap[];
  recommended_agent_mode: string;
};

export type SpyAgentSession = {
  run_id: number;
  status: "observing" | "analyzing" | "completed" | "failed";
  modules_requested: SpyAgentModule[];
  use_optimized_strategy: boolean;
  observation_start_at: string;
  observation_end_at: string;
  days_remaining: number;
  days_elapsed: number;
  days_total: number;
  progress_pct: number;
  leads_collected_so_far: number;
  messages_collected_so_far: number;
  module_results: SpyAgentModuleResult[] | null;
  compatibility_report: CompatibilityReport | null;
};

export type SpyAgentRun = {
  run_id: number;
  status: SpyAgentSession["status"];
  modules_requested: SpyAgentModule[];
  observation_start_at: string;
  observation_end_at: string;
  completed_at: string | null;
};

export type SpyAgentApplyRequest = {
  run_id: number;
  accepted_suggestions: { module: SpyAgentModule; field: string; value: unknown }[];
};

export type SpyAgentApplyResponse = {
  ok: boolean;
  fields_updated: string[];
};
