import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Lead, KanbanColumn, NewLeadForm, LeadStatus, LeadAppointment } from '@/types/crm';
import { ProspectionLead, ProspectionColumn, ProspectionMethod } from '@/types/prospection';
import { KANBAN_COLUMNS, ARCHIVED_COLUMNS } from '@/data/mockData';
import { parseUtcTimestamp } from '@/lib/leadCardDates';
import { api } from '../services/api';
import { clearAuthToken, readAuthToken } from '../lib/auth-token';
import { isPublicPath } from '../lib/public-routes';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { ApiError } from '@/lib/api-client';
import { useToast } from '@/hooks/use-toast';

export type AddLeadResult =
  | { kind: 'created'; leadId: string }
  | { kind: 'exists'; existingLeadId: string; existingLead?: Lead }
  | { kind: 'error' };

interface LeadsContextType {
  columns: KanbanColumn[];
  archivedColumns: KanbanColumn[];
  prospectionColumns: ProspectionColumn[];
  appointmentsByLead: Record<string, LeadAppointment[]>;
  leadsError: string | null;
  /** true até o primeiro carregamento de leads terminar (sucesso ou erro). Os refreshes
   *  seguintes (polling, mutações) não voltam a ligá-lo — ver reloadAllLeads. */
  leadsLoading: boolean;

  updateLead: (leadId: string, updates: Partial<Lead>) => void;
  setLeadNextAction: (leadId: string, next?: Lead['nextScheduledAction']) => void;
  moveLead: (leadId: string, newCategory: LeadStatus) => void;
  archiveLead: (leadId: string, archiveCategory: LeadStatus) => void;
  addLead: (leadData: NewLeadForm) => Promise<AddLeadResult>;
  deleteLead: (leadId: string) => Promise<void>;

  loadAppointments: (leadId: string) => Promise<LeadAppointment[]>;
  createAppointment: (leadId: string, payload: { description: string; startAt: Date; endAt?: Date | null }) => Promise<LeadAppointment>;
  updateAppointment: (
    leadId: string,
    appointmentId: string,
    payload: { description?: string; startAt?: Date; endAt?: Date | null }
  ) => Promise<LeadAppointment>;
  deleteAppointment: (leadId: string, appointmentId: string) => Promise<void>;

  moveProspectionLead: (leadId: string, newStatus: 'to-prospect' | 'in-progress' | 'qualification') => void;
  bulkProspection: (leadIds: string[], methods: ProspectionMethod[]) => void;
  updateProspectionLead: (leadId: string, patch: Partial<Lead>) => Promise<void>;
  reloadAllLeads: () => Promise<void>;

  botGlobalPaused: boolean;
  botGlobalPausedAt: string | null;
  pauseAllBots: () => Promise<number>;
  resumeAllBots: (mode: 'previously_paused' | 'all') => Promise<{ resumed: number; skippedOptOut: number }>;
}

const LeadsContext = createContext<LeadsContextType | undefined>(undefined);

export function useLeads() {
  const context = useContext(LeadsContext);
  if (context === undefined) {
    throw new Error('useLeads must be used within a LeadsProvider');
  }
  return context;
}

interface LeadsProviderProps {
  children: ReactNode;
}

// ---------- helpers ----------
function mapRawLead(raw: any): Lead {
  const nextRaw = raw?.nextScheduledAction;
  const nextScheduledAction = nextRaw && nextRaw.date
    ? {
        date: nextRaw.date instanceof Date ? nextRaw.date : new Date(nextRaw.date),
        description: nextRaw.description ?? '',
      }
    : undefined;

  let phasesTriggered: string[] | undefined;
  const rawPhasesTriggered = raw?.phases_triggered ?? raw?.phasesTriggered;
  if (Array.isArray(rawPhasesTriggered)) {
    phasesTriggered = rawPhasesTriggered;
  } else if (typeof rawPhasesTriggered === 'string' && rawPhasesTriggered.trim()) {
    try {
      const parsed = JSON.parse(rawPhasesTriggered);
      phasesTriggered = Array.isArray(parsed) ? parsed : undefined;
    } catch {
      phasesTriggered = undefined;
    }
  }

  let followupContract: Record<string, any> | null = null;
  const rawContract = raw?.followup_contract ?? raw?.followupContract;
  if (rawContract && typeof rawContract === 'object') {
    followupContract = rawContract as Record<string, any>;
  } else if (typeof rawContract === 'string') {
    try {
      const parsed = JSON.parse(rawContract);
      followupContract = parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      followupContract = null;
    }
  }

  return {
    id: String(raw.id),
    companyName: raw.companyName || '',
    contactName: raw.contactName || '',
    phone: raw.phone || '',
    email: raw.email || '',
    origin: raw.origin || '',
    acquisition_channel: raw.acquisition_channel ?? null,
    category: raw.category || 'to-prospect',
    customMessage: raw.customMessage || '',
    observations: raw.observations || '',
    agent_type: raw.agent_type ?? null,
    phasesTriggered,
    followup_contract: followupContract,
    bot_disabled: Boolean(raw.bot_disabled ?? raw.botDisabled),
    bot_disabled_reason: raw.bot_disabled_reason ?? raw.botDisabledReason ?? null,
    collabMonitorInstanceId: raw.collab_monitor_instance_id ?? raw.collabMonitorInstanceId ?? null,
    createdAt: raw.createdAt ? new Date(raw.createdAt) : new Date(),
    lastMovement: raw.lastMovement ? parseUtcTimestamp(raw.lastMovement) : new Date(),
    nextScheduledAction,
  };
}

function mapRawAppointment(raw: any): LeadAppointment {
  return {
    id: String(raw.id),
    leadId: String(
      raw.lead_id ?? raw.leadId ?? raw.leadID ?? raw.lead?.id ?? raw.lead ?? ''
    ),
    description: raw.description ?? '',
    startAt: raw.start_at
      ? new Date(raw.start_at)
      : raw.startAt instanceof Date
        ? raw.startAt
        : raw.startAt
          ? new Date(raw.startAt)
          : new Date(),
    endAt: raw.end_at
      ? new Date(raw.end_at)
      : raw.endAt instanceof Date
        ? raw.endAt
        : raw.endAt
          ? new Date(raw.endAt)
          : raw.end_at ?? raw.endAt ?? null,
    createdAt: raw.created_at
      ? new Date(raw.created_at)
      : raw.createdAt instanceof Date
        ? raw.createdAt
        : raw.createdAt
          ? new Date(raw.createdAt)
          : raw.created_at ?? raw.createdAt ?? null,
    updatedAt: raw.updated_at
      ? new Date(raw.updated_at)
      : raw.updatedAt instanceof Date
        ? raw.updatedAt
        : raw.updatedAt
          ? new Date(raw.updatedAt)
          : raw.updated_at ?? raw.updatedAt ?? null,
  };
}

function toProspectionLead(l: Lead): ProspectionLead {
  const prospectionStatus: 'to-prospect' | 'in-progress' | 'qualification' =
    l.category === 'in-progress' ? 'in-progress'
    : l.category === 'qualification' ? 'qualification'
    : 'to-prospect';

  return {
    ...l,
    prospectionTasks: [],
    prospectionStatus,
  };
}

export function LeadsProvider({ children }: LeadsProviderProps) {
  const { handleError } = useApiErrorHandler();
  const { hasAccess, isLoading: subscriptionLoading } = useSubscriptionStatus();
  const { pathname } = useLocation();
  const onPublicRoute = isPublicPath(pathname);
  const { toast } = useToast();
  const [columns, setColumns] = useState<KanbanColumn[]>([]);
  const [archivedColumns, setArchivedColumns] = useState<KanbanColumn[]>([]);
  const [prospectionColumns, setProspectionColumns] = useState<ProspectionColumn[]>([
    { id: 'to-prospect', title: 'À Prospectar', leads: [], color: '#6366f1' },
    { id: 'in-progress', title: 'Em Andamento', leads: [], color: '#f59e0b' },
    { id: 'qualification', title: 'Qualificação', leads: [], color: '#22c55e' },
  ]);
  const [appointmentsByLead, setAppointmentsByLead] = useState<Record<string, LeadAppointment[]>>({});
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [leadsLoading, setLeadsLoading] = useState(true);
  const [botGlobalPaused, setBotGlobalPaused] = useState(false);
  const [botGlobalPausedAt, setBotGlobalPausedAt] = useState<string | null>(null);

  // --------- persistência de cópia no lead e atualização visual do card ----------
  const updateProspectionLead = async (leadId: string, patch: Partial<Lead>) => {
    const { nextScheduledAction: _ignore, ...payload } = patch as Partial<Lead> & {
      nextScheduledAction?: Lead['nextScheduledAction'];
    };
    if (Object.keys(payload).length === 0) {
      setProspectionColumns((cols) =>
        cols.map((col) => ({
          ...col,
          leads: col.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
        }))
      );
      return;
    }
    try {
      await api.updateLead(leadId, payload);
      setProspectionColumns((cols) =>
        cols.map((col) => ({
          ...col,
          leads: col.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
        }))
      );
    } catch (error) {
      handleError(error, { fallbackMessage: 'Não foi possível atualizar o lead.' });
    }
  };

  // --------- 401 no polling: só é sessão expirada se o core confirmar ----------
  // O backend-crm também devolve 401 quando não consegue falar com o core — isso não pode
  // deslogar ninguém. Sessão expirada de facto: apaga o token e segue para o login, o que
  // também pára o polling (o effect abaixo depende da rota).
  const confirmSessionExpired = async (): Promise<void> => {
    try {
      await api.auth.me();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearAuthToken();
        // resposta atrasada, já numa rota pública: sem aviso nem redirect
        if (!isPublicPath(window.location.pathname)) handleError(error);
      }
    }
  };

  // --------- recarregar tudo do backend e reconstruir quadros ----------
  const reloadAllLeads = async (): Promise<void> => {
    setLeadsError(null);
    try {
      const response = await api.getLeads();
      const rawLeads = response?.data ?? response;
      const allLeads: Lead[] = (Array.isArray(rawLeads) ? rawLeads : []).map(mapRawLead);

      // CRM: colunas principais e arquivadas (o board principal NÃO tem 'in-progress' mesmo que exista no DB)
      const nextColumns: KanbanColumn[] = KANBAN_COLUMNS.map((column) => ({
        ...column,
        leads: allLeads.filter((lead) => lead.category === column.id),
      }));

      const nextArchived: KanbanColumn[] = ARCHIVED_COLUMNS.map((column) => ({
        ...column,
        leads: allLeads.filter((lead) => lead.category === column.id),
      }));

      setColumns(nextColumns);
      setArchivedColumns(nextArchived);

      // Prospecção: derivado do status do CRM (inclui 'in-progress')
      const toProspectLeads = allLeads.filter((l) => l.category === 'to-prospect').map(toProspectionLead);
      const inProgressLeads = allLeads.filter((l) => l.category === 'in-progress').map(toProspectionLead);
      const qualificationLeads = allLeads.filter((l) => l.category === 'qualification').map(toProspectionLead);

      setProspectionColumns((prev) =>
        prev.map((col) => {
          if (col.id === 'to-prospect') return { ...col, leads: toProspectLeads };
          if (col.id === 'in-progress') return { ...col, leads: inProgressLeads };
          if (col.id === 'qualification') return { ...col, leads: qualificationLeads };
          return col;
        })
      );
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        // 403 a meio do uso costuma ser plano que caducou: o handler revalida a assinatura
        // e o SubscriptionGate reage.
        if (error.status === 403) handleError(error, { silent: true });
        else void confirmSessionExpired();
        return;
      }
      const result = handleError(error, {
        silent: true,
        fallbackMessage: 'Não foi possível carregar os leads.',
      });
      setLeadsError(result.message);
    } finally {
      // Só desliga — nunca volta a ligar. Assim o esqueleto aparece no primeiro
      // carregamento e nunca pisca nos refreshes (polling de 30 s, moveLead, addLead…).
      setLeadsLoading(false);
    }
  };

  // --------- pausa geral do bot (kill switch do Kanban) ----------
  const loadBotPauseStatus = async (): Promise<void> => {
    try {
      const status = await api.getBotPauseStatus();
      setBotGlobalPaused(!!status.is_paused);
      setBotGlobalPausedAt(status.paused_at ?? null);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return; // sem aviso aqui — o 401/403 do reloadAllLeads, pedido em conjunto, trata
      }
      handleError(error, { fallbackMessage: 'Não foi possível carregar o estado da pausa do bot.' });
    }
  };

  const pauseAllBots = async (): Promise<number> => {
    const result = await api.pauseAllBots();
    setBotGlobalPaused(true);
    await reloadAllLeads();
    return result.paused_count;
  };

  const resumeAllBots = async (mode: 'previously_paused' | 'all') => {
    const result = await api.resumeAllBots(mode);
    setBotGlobalPaused(false);
    setBotGlobalPausedAt(null);
    await reloadAllLeads();
    return { resumed: result.resumed_count, skippedOptOut: result.skipped_opt_out_count };
  };

  // carregamento inicial — só em rotas privadas e se existir token (o provider envolve também
  // as rotas públicas, onde não há nada para carregar)
  // + polling leve: reflete mudanças feitas pelo bot em segundo plano (categoria, bot_disabled)
  // sem precisar de F5 — o board não tinha nenhum mecanismo de auto-refresh antes.
  // Sem plano activo o backend-crm responde 403 a tudo — não vale a pena pedir.
  useEffect(() => {
    // Nos casos em que nada é carregado, o esqueleto não pode ficar preso para sempre.
    // Excepção: subscriptionLoading — aí ainda se vai carregar, mantém o esqueleto.
    if (onPublicRoute || !readAuthToken() || (!subscriptionLoading && !hasAccess)) {
      setLeadsLoading(false);
      return;
    }
    if (subscriptionLoading) return;
    reloadAllLeads();
    loadBotPauseStatus();
    const intervalId = setInterval(() => {
      reloadAllLeads();
      loadBotPauseStatus();
    }, 30_000);
    return () => clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPublicRoute, subscriptionLoading, hasAccess]);

  // --------- operações no CRM (columns) ----------
  const updateLead = async (leadId: string, updates: Partial<Lead>) => {
    // Atualiza no front (CRM)
    setColumns((prev) =>
      prev.map((column) => ({
        ...column,
        leads: column.leads.map((lead) => (lead.id === leadId ? { ...lead, ...updates } : lead)),
      }))
    );

    // Atualiza no back
    try {
      const { nextScheduledAction: _ignore, bot_disabled: _bd, bot_disabled_reason: _bdr, ...payload } = updates as Partial<Lead> & {
        nextScheduledAction?: Lead['nextScheduledAction'];
      };
      if (Object.keys(payload).length === 0) {
        return;
      }
      await api.updateLead(leadId, payload);
    } catch (error) {
      handleError(error, { fallbackMessage: 'Não foi possível atualizar o lead.' });
    }

    // Sincroniza quadro de prospecção quando category mudar
    if (updates.category) {
      syncProspectionStatus(leadId, updates.category as LeadStatus);
    }
  };

  const setLeadNextAction = (leadId: string, next?: Lead['nextScheduledAction']) => {
    updateLead(leadId, { nextScheduledAction: next });
  };

  const moveLead = async (leadId: string, newCategory: LeadStatus) => {
    const allLeads = [...columns, ...archivedColumns].flatMap((col) => col.leads);
    const lead = allLeads.find((l) => l.id === leadId);
    if (!lead) return;

    const lastMovement = new Date();
    const updatedLead = { ...lead, category: newCategory, lastMovement };

    // Snapshot para revert em caso de erro
    const previousColumns = columns;
    const previousArchivedColumns = archivedColumns;

    // Atualiza colunas principais (CRM)
    setColumns((prev) =>
      prev.map((column) => {
        const filtered = column.leads.filter((l) => l.id !== leadId);
        if (column.id === newCategory) {
          return { ...column, leads: [...filtered, updatedLead] };
        }
        return { ...column, leads: filtered };
      })
    );

    // Remove dos arquivados (se existir lá)
    setArchivedColumns((prev) =>
      prev.map((column) => ({ ...column, leads: column.leads.filter((l) => l.id !== leadId) }))
    );

    // Backend
    try {
      await api.updateLead(leadId, { category: newCategory, lastMovement });
    } catch (error) {
      // Reverte o estado local para evitar inconsistência com o backend
      setColumns(previousColumns);
      setArchivedColumns(previousArchivedColumns);
      const detail = (error as any)?.data?.detail;
      if (detail?.error === 'qualification_incomplete') {
        toast({
          title: 'Qualificação incompleta',
          description: 'Abra o card do lead e preencha os Critérios de Qualificação antes de avançar.',
          variant: 'destructive',
        });
      } else {
        handleError(error, { fallbackMessage: 'Não foi possível mover o lead.' });
      }
      return;
    }

    // Sincroniza prospecção
    syncProspectionStatus(leadId, newCategory);
  };

  const archiveLead = async (leadId: string, archiveCategory: LeadStatus) => {
    const allLeads = [...columns, ...archivedColumns].flatMap((col) => col.leads);
    const lead = allLeads.find((l) => l.id === leadId);
    if (!lead) return;

    const lastMovement = new Date();
    const updatedLead = { ...lead, category: archiveCategory, lastMovement };

    // Tira das colunas normais
    setColumns((prev) =>
      prev.map((column) => ({ ...column, leads: column.leads.filter((l) => l.id !== leadId) }))
    );

    // Coloca na coluna arquivada correspondente
    setArchivedColumns((prev) =>
      prev.map((column) => {
        if (column.id === archiveCategory) {
          return { ...column, leads: [...column.leads, updatedLead] };
        }
        return column;
      })
    );

    // Backend
    try {
      await api.updateLead(leadId, { category: archiveCategory, lastMovement });
    } catch (error) {
      handleError(error, { fallbackMessage: 'Não foi possível arquivar o lead.' });
    }

    // Sincroniza prospecção
    syncProspectionStatus(leadId, archiveCategory);
  };

  const addLead = async (leadData: NewLeadForm): Promise<AddLeadResult> => {
    try {
      const created = await api.createLead({
        companyName: leadData.companyName?.trim() || null,
        contactName: leadData.contactName?.trim() || null,
        phone: leadData.phone ?? null,
        country_code: (leadData.country_code || "BR").toUpperCase(),
        email: leadData.email ?? null,
        origin: leadData.origin ?? "Manual",
        acquisition_channel: leadData.acquisition_channel ?? null,
        category: leadData.category,
        customMessage: leadData.customMessage ?? null,
        observations: leadData.observations ?? null,
        priority: 1, // backend espera "priority" (int)
      });

      if (created?.status === 'exists' && (created?.lead_id || created?.id)) {
        const existingLead = mapRawLead(created);
        await reloadAllLeads();
        return {
          kind: 'exists',
          existingLeadId: String(created.lead_id ?? created.id),
          existingLead,
        };
      }

      // Use o que o backend devolveu (id, datas etc.)
      const newLead = mapRawLead(created);

      setColumns((prev) =>
        prev.map((column) =>
          column.id === newLead.category
            ? { ...column, leads: [...column.leads, newLead] }
            : column
        )
      );

      // mantém a visão de prospecção coerente, se necessário
      syncProspectionStatus(newLead.id, newLead.category as LeadStatus);
      return { kind: 'created', leadId: newLead.id };
    } catch (error) {
      handleError(error, { fallbackMessage: 'Não foi possível criar o lead.' });
      return { kind: 'error' };
    }
  };

  const deleteLead = async (leadId: string): Promise<void> => {
    await api.deleteLead(leadId);

    setColumns((prev) =>
      prev.map((column) => ({
        ...column,
        leads: column.leads.filter((lead) => lead.id !== leadId),
      }))
    );

    setArchivedColumns((prev) =>
      prev.map((column) => ({
        ...column,
        leads: column.leads.filter((lead) => lead.id !== leadId),
      }))
    );

    setProspectionColumns((prev) =>
      prev.map((column) => ({
        ...column,
        leads: column.leads.filter((lead) => lead.id !== leadId),
      }))
    );

    setAppointmentsByLead((prev) => {
      const { [leadId]: _removed, ...rest } = prev;
      return rest;
    });
  };


  // --------- Appointments (CRUD) ----------
  const loadAppointments = async (leadId: string): Promise<LeadAppointment[]> => {
    const data = await api.getAppointments(leadId);
    const appointments = (Array.isArray(data) ? data : [])
      .map(mapRawAppointment)
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    setAppointmentsByLead((prev) => ({ ...prev, [leadId]: appointments }));
    return appointments;
  };

  const createAppointment = async (
    leadId: string,
    payload: { description: string; startAt: Date; endAt?: Date | null }
  ): Promise<LeadAppointment> => {
    const appointment = await api.createAppointment(leadId, payload);
    const mapped = mapRawAppointment(appointment);
    setAppointmentsByLead((prev) => ({
      ...prev,
      [leadId]: [...(prev[leadId] ?? []), mapped].sort((a, b) => a.startAt.getTime() - b.startAt.getTime()),
    }));
    await reloadAllLeads();
    return mapped;
  };

  const updateAppointment = async (
    leadId: string,
    appointmentId: string,
    payload: { description?: string; startAt?: Date; endAt?: Date | null }
  ): Promise<LeadAppointment> => {
    const appointment = await api.updateAppointment(leadId, appointmentId, payload);
    const mapped = mapRawAppointment(appointment);
    setAppointmentsByLead((prev) => ({
      ...prev,
      [leadId]: (prev[leadId] ?? [])
        .map((item) => (item.id === mapped.id ? mapped : item))
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime()),
    }));
    await reloadAllLeads();
    return mapped;
  };

  const deleteAppointment = async (leadId: string, appointmentId: string): Promise<void> => {
    await api.deleteAppointment(leadId, appointmentId);
    setAppointmentsByLead((prev) => ({
      ...prev,
      [leadId]: (prev[leadId] ?? []).filter((item) => item.id !== appointmentId),
    }));
    await reloadAllLeads();
  };

  // --------- prospecção (UI + persistência) ----------
  const moveProspectionLead = (leadId: string, newStatus: 'to-prospect' | 'in-progress' | 'qualification') => {
    // 1) Atualiza quadro de prospecção (UI)
    setProspectionColumns((prev) => {
      const allLeads = prev.flatMap((col) => col.leads);
      const lead = allLeads.find((l) => l.id === leadId);
      if (!lead) return prev;

      const updatedLead = { ...lead, prospectionStatus: newStatus };
      return prev.map((column) => {
        const filtered = column.leads.filter((l) => l.id !== leadId);
        if (column.id === newStatus) {
          return { ...column, leads: [...filtered, updatedLead] };
        }
        return { ...column, leads: filtered };
      });
    });

    // 2) Persistir no CRM (DB): agora 1:1 com o status de prospecção
    updateLead(leadId, { category: newStatus } as Partial<Lead>);
  };

  const bulkProspection = (leadIds: string[], methods: ProspectionMethod[]) => {
    try {
      if (methods.includes('whatsapp')) {
        // mover para “Em andamento” (persistido no DB) assim que entrar no fluxo
        leadIds.forEach((id) => {
          moveProspectionLead(id, 'in-progress');
        });
      }
      // (Futuro) e-mail/ligação – apenas UI também.
    } catch (err) {
      console.error('Erro na prospecção em massa (UI):', err);
    }
  };

  // Mantém a visão de prospecção sincronizada com o CRM (inclui 'in-progress')
  const syncProspectionStatus = (leadId: string, crmCategory: LeadStatus) => {
    if (
      crmCategory === 'to-prospect' ||
      crmCategory === 'in-progress' ||
      crmCategory === 'qualification'
    ) {
      const prospectionStatus = crmCategory as 'to-prospect' | 'in-progress' | 'qualification';

      setProspectionColumns((prev) => {
        const allLeads = prev.flatMap((col) => col.leads);
        const existing = allLeads.find((l) => l.id === leadId);

        if (!existing) {
          // injeta a partir do CRM
          const crmLead = [...columns, ...archivedColumns].flatMap((c) => c.leads).find((l) => l.id === leadId);
          if (crmLead) {
            const pLead: ProspectionLead = { ...crmLead, prospectionTasks: [], prospectionStatus: prospectionStatus };
            return prev.map((col) => (col.id === prospectionStatus ? { ...col, leads: [...col.leads, pLead] } : col));
          }
          return prev;
        }

        // já existe: move de coluna
        return prev.map((col) => {
          const filtered = col.leads.filter((l) => l.id !== leadId);
          if (col.id === prospectionStatus) {
            const updated = { ...existing, prospectionStatus };
            return { ...col, leads: [...filtered, updated] };
          }
          return { ...col, leads: filtered };
        });
      });
    } else {
      // Outras categorias tiram o lead do quadro de prospecção
      setProspectionColumns((prev) =>
        prev.map((col) => ({ ...col, leads: col.leads.filter((l) => l.id !== leadId) }))
      );
    }
  };

  const value: LeadsContextType = {
    columns,
    archivedColumns,
    prospectionColumns,
    appointmentsByLead,
    leadsError,
    leadsLoading,
    updateLead,
    setLeadNextAction,
    moveLead,
    archiveLead,
    addLead,
    deleteLead,
    loadAppointments,
    createAppointment,
    updateAppointment,
    deleteAppointment,
    moveProspectionLead,
    bulkProspection,
    updateProspectionLead,
    reloadAllLeads,
    botGlobalPaused,
    botGlobalPausedAt,
    pauseAllBots,
    resumeAllBots,
  };

  return <LeadsContext.Provider value={value}>{children}</LeadsContext.Provider>;
}
