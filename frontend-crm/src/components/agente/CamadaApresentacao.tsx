import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
import { FieldHelp } from './FieldHelp';
import { EditCard, DrawerBase, ModalBase, OptCard, SectionHeader, SliderField, ToggleRow } from './ui';
import { SuggestInput } from './SuggestField';
import type { AgentConfig } from '@/types/agente';
import { CALENDAR_INTEGRATION_LABELS, BRIEFING_CHANNEL_LABELS, SCHEDULING_OFFER_STYLE_LABELS } from '@/types/agente';

interface CamadaApresentacaoProps {
  config: AgentConfig;
  onUpdate: (partial: Partial<AgentConfig>) => void;
}

// ─── Drawer: Dossiê pré-reunião ───────────────────────────────
function DrawerBriefing({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [enabled, setEnabled]     = useState(config.briefing_enabled);
  const [channel, setChannel]     = useState(config.briefing_channel);
  const [leadTime, setLeadTime]   = useState(config.briefing_lead_time);
  const [whatsapp, setWhatsapp]   = useState(config.operator_whatsapp);

  return (
    <DrawerBase title="Dossiê pré-reunião" sub="Resumo do lead enviado automaticamente ao operador antes da reunião" onClose={onClose}
      onSave={() => onSave({ briefing_enabled: enabled, briefing_channel: channel, briefing_lead_time: leadTime, operator_whatsapp: whatsapp })}>
      <ToggleRow
        label={enabled ? 'Envio automático ativo' : 'Envio automático desligado'}
        desc="O agente prepara um resumo do lead e envia-o ao operador antes da reunião"
        value={enabled}
        onChange={setEnabled}
      />

      {enabled && (
        <>
          <div className="o-field">
            <label className="o-field-label">Canal de entrega</label>
            <select className="o-select" value={channel} onChange={e => setChannel(e.target.value)}>
              <option value="whatsapp">WhatsApp</option>
              <option value="internal">Interno (CRM)</option>
            </select>
          </div>
          <SliderField label="Horas antes da reunião" value={leadTime} min={1} max={24} step={1} format={v => `${v}h antes`} onChange={setLeadTime} valueWidth={56} />
          {channel === 'whatsapp' && (
            <div className="o-field">
              <label className="o-field-label">Número do operador (WhatsApp)</label>
              <div className="o-field-hint">Formato internacional: +5511999999999</div>
              <SuggestInput
                className="o-input"
                type="tel"
                value={whatsapp}
                onChange={e => setWhatsapp(e.target.value)}
                placeholder="+5511999999999"
              />
            </div>
          )}
        </>
      )}
    </DrawerBase>
  );
}

// ─── Modal: Modo de operação do agendamento ──────────────────
function ModalAppointmentMode({ value, onSave, onClose }: { value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [local, setLocal] = useState(value);
  const opts = [
    {
      v: 'exploratory',
      label: 'Agendamento Exploratório',
      desc: 'O lead agenda uma sessão de diagnóstico ou consulta sem compromisso de compra. O pagamento (se houver) acontece presencialmente na marcação após a sessão.',
    },
    {
      v: 'commercial',
      label: 'Compromisso Comercial',
      desc: 'O agente apresenta serviços e preços, trata objeções e fecha a escolha de um pacote antes de agendar. O pagamento é sempre presencial na marcação — nenhum link de checkout é enviado.',
    },
  ];
  return (
    <ModalBase title="Modo de operação" sub="Como o agente conduz o lead após a qualificação" onClose={onClose} onSave={() => onSave(local)}>
      {opts.map(o => (
        <OptCard key={o.v} selected={local === o.v} onClick={() => setLocal(o.v)} label={o.label} desc={o.desc} />
      ))}
    </ModalBase>
  );
}

// ─── Modal: Integração de calendário ─────────────────────────
function ModalCalendario({ value, onSave, onClose }: { value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [local, setLocal] = useState(value);
  const opts = [
    { v: 'none',            label: 'Sem integração',    desc: 'O agente não sincroniza com nenhum calendário.' },
    { v: 'google_calendar', label: 'Google Calendar',   desc: 'Consulta disponibilidade e cria eventos automaticamente.' },
    { v: 'calendly',        label: 'Calendly',          desc: 'Compartilha link do Calendly e aguarda confirmação.' },
  ];
  return (
    <ModalBase title="Integração de calendário" sub="Como o agente verifica disponibilidade e agenda reuniões" onClose={onClose} onSave={() => onSave(local)}>
      {opts.map(o => (
        <OptCard key={o.v} selected={local === o.v} onClick={() => setLocal(o.v)} label={o.label} desc={o.desc} />
      ))}
      {local === 'google_calendar' && <GoogleCalendarConnectionNote />}
      {local === 'calendly' && (
        <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--o-b0)', borderRadius: 4, border: '1px solid var(--o-b1)', fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)' }}>
          ℹ A configuração detalhada da integração está em desenvolvimento. Selecione para reservar a configuração.
        </div>
      )}
    </ModalBase>
  );
}

// A ligação ao Google é da conta (Minha Conta), não do AI Profile — aqui só se mostra o estado dela
function GoogleCalendarConnectionNote() {
  const { data: status, isLoading } = useQuery({
    queryKey: ['googleCalendarStatus'],
    queryFn: () => api.googleCalendar.getStatus(),
    staleTime: 60_000,
  });
  const ok = status?.connected && !status.last_error;
  return (
    <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--o-b0)', borderRadius: 4, border: `1px solid ${ok ? 'var(--o-b1)' : 'var(--o-warn)'}`, fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)' }}>
      {isLoading
        ? 'A verificar a ligação ao Google…'
        : ok
          ? `✓ Google Calendar ligado${status?.email ? ` (${status.email})` : ''}. O agente consulta esta agenda antes de oferecer horários.`
          : status?.connected
            ? '⚠ O Google Calendar está ligado mas sem acesso ao calendário. '
            : '⚠ O Google Calendar ainda não está ligado — escolher esta opção não liga a conta. '}
      {!isLoading && !ok && (
        <Link to="/minha-conta" style={{ color: 'var(--o-active)', textDecoration: 'underline' }}>
          Ligar em Minha Conta
        </Link>
      )}
    </div>
  );
}

// ─── Modal: Estilo de oferta de horário ───────────────────────
function ModalSchedulingOfferStyle({ value, onSave, onClose }: { value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [local, setLocal] = useState(value);
  const opts = [
    {
      v: 'offer_alternatives',
      label: 'Sempre oferecer alternativas',
      desc: 'O agente nunca confirma de imediato o horário exato pedido — propõe sempre 2-3 opções próximas, mesmo que o horário esteja livre. Pode funcionar como gatilho comercial de escassez.',
    },
    {
      v: 'confirm_exact',
      label: 'Confirmar horário exato quando disponível',
      desc: 'Se o horário pedido pelo lead estiver livre, o agente confirma diretamente. Só propõe alternativas quando o horário pedido realmente não está disponível.',
    },
  ];
  return (
    <ModalBase title="Estilo de oferta de horário" sub="Como o agente responde quando o lead pede um horário específico" onClose={onClose} onSave={() => onSave(local)}>
      {opts.map(o => (
        <OptCard key={o.v} selected={local === o.v} onClick={() => setLocal(o.v)} label={o.label} desc={o.desc} />
      ))}
    </ModalBase>
  );
}

// ─── Modal: Duração da sessão ─────────────────────────────────
function ModalDuracaoIntervalo({ duration, buffer, onSave, onClose }: {
  duration: number; buffer: number;
  onSave: (duration: number, buffer: number) => void; onClose: () => void;
}) {
  const [localDuration, setLocalDuration] = useState(duration || 30);
  const [localBuffer, setLocalBuffer] = useState(buffer || 0);
  return (
    <ModalBase
      title="Duração e intervalo"
      sub="Quanto tempo cada sessão ocupa na agenda e quanto fica livre entre duas marcações"
      onClose={onClose}
      onSave={() => onSave(localDuration, localBuffer)}
    >
      <SliderField
        label="Duração da sessão"
        value={localDuration} min={15} max={180} step={15}
        format={v => `${v} min`} onChange={setLocalDuration} valueWidth={56}
      />
      <SliderField
        label="Intervalo entre sessões"
        value={localBuffer} min={0} max={60} step={5}
        format={v => (v ? `${v} min` : 'Sem intervalo')} onChange={setLocalBuffer} valueWidth={56}
      />
      <div className="o-field-hint" style={{ marginTop: 4 }}>
        Com 60 min de duração e 15 de intervalo, uma sessão das 15h às 16h faz o agente
        só propor a seguinte a partir das 16h15. Vale também para os eventos do Google
        Calendar; marcações feitas à mão na Agenda não bloqueiam horário.
      </div>
    </ModalBase>
  );
}

// ─── Modal: Gestão pós-confirmação (cancelamento/reagendamento) ──
function ModalMeetingManagement({ value, onSave, onClose }: { value: boolean; onSave: (v: boolean) => void; onClose: () => void }) {
  const [local, setLocal] = useState(value);
  const opts = [
    {
      v: true,
      label: 'Bot continua disponível',
      desc: 'Depois de confirmar a reunião, o bot volta a responder o lead só para cancelar ou reagendar — qualquer outra mensagem recebe uma resposta mínima, sem reabrir venda.',
    },
    {
      v: false,
      label: 'Desativar bot e aguardar handoff manual',
      desc: 'Depois de confirmar a reunião, o bot fica mudo para esse lead (mesmo comportamento de uma desativação manual). Um cancelamento ou pedido de remarcação só é atendido se o operador reativar o bot.',
    },
  ];
  return (
    <ModalBase title="Gestão pós-confirmação" sub="O que o bot faz se o lead pedir para cancelar ou remarcar depois de confirmar a reunião" onClose={onClose} onSave={() => onSave(local)}>
      {opts.map(o => (
        <OptCard key={String(o.v)} selected={local === o.v} onClick={() => setLocal(o.v)} label={o.label} desc={o.desc} />
      ))}
    </ModalBase>
  );
}

// ─────────────────────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────────────────────

type DrawerKey = 'briefing' | null;
type ModalKey  = 'calendario' | 'modoOperacao' | 'ofertaHorario' | 'duracaoIntervalo' | 'gestaoPosConfirmacao' | null;

const APPOINTMENT_MODE_LABELS: Record<string, string> = {
  exploratory: 'Agendamento Exploratório',
  commercial:  'Compromisso Comercial',
};

export function CamadaApresentacao({ config, onUpdate }: CamadaApresentacaoProps) {
  const [drawer, setDrawer] = useState<DrawerKey>(null);
  const [modal, setModal]   = useState<ModalKey>(null);

  const apptModeLabel = APPOINTMENT_MODE_LABELS[config.appointment_mode] || 'Agendamento Exploratório';
  const briefingLabel = config.briefing_enabled
    ? `${BRIEFING_CHANNEL_LABELS[config.briefing_channel] || config.briefing_channel} · ${config.briefing_lead_time}h antes`
    : 'Desativado';
  const calLabel = CALENDAR_INTEGRATION_LABELS[config.calendar_integration] || 'Sem integração';
  const offerStyleLabel = SCHEDULING_OFFER_STYLE_LABELS[config.scheduling_offer_style] || 'Sempre oferecer alternativas';
  const meetingManagementLabel = config.meeting_management_enabled !== false
    ? 'Bot continua disponível'
    : 'Desativado (handoff manual)';

  const sessionLabel = `${config.default_session_duration_minutes || 30} min`
    + (config.session_buffer_minutes ? ` · ${config.session_buffer_minutes} min livres` : ' · sem intervalo');
  const briefingNeedsNumber = !!config.briefing_enabled
    && config.briefing_channel === 'whatsapp'
    && !config.operator_whatsapp;
  const hasCalendar = !!config.calendar_integration && config.calendar_integration !== 'none';

  return (
    <>
      <SectionHeader title="Agendamento" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 }}>
        <EditCard
          label="Objetivo do agendamento"
          value={apptModeLabel}
          sub="Como o agente conduz o lead após qualificar"
          onClick={() => setModal('modoOperacao')}
          help="Exploratório: o lead agenda uma sessão de diagnóstico sem compromisso. Comercial: o agente apresenta preços e trata objeções antes de agendar — maior conversão, maior resistência inicial."
        />
        <EditCard
          label="Estilo de oferta de horário"
          value={offerStyleLabel}
          sub="Resposta a um horário específico pedido pelo lead"
          onClick={() => setModal('ofertaHorario')}
          help="Sempre oferecer alternativas: o agente propõe 2–3 opções mesmo quando o horário pedido está livre. Confirmar horário exato: aceita direto o que o lead pediu, se estiver livre."
        />
        <EditCard
          label="Duração e intervalo"
          value={sessionLabel}
          sub="Tempo que cada sessão ocupa na agenda"
          onClick={() => setModal('duracaoIntervalo')}
          help="Se o profissional tiver sessões de durações diferentes, use aqui a mais comum — o suporte a várias durações por serviço ainda não existe."
        />
        <EditCard
          label="Cancelamento e reagendamento"
          value={meetingManagementLabel}
          sub="O que o bot faz se o lead pedir mudança após confirmar"
          onClick={() => setModal('gestaoPosConfirmacao')}
          help="Bot continua disponível: trata cancelamento e remarcação sozinho, sem reabrir a venda. Desativado: fica mudo depois de confirmar e só volta se o operador o reativar."
        />
      </div>

      <div style={{ marginBottom: 24 }}>
        <label className="o-field-label">Horários de atendimento do profissional</label>
        <div className="o-field-hint">
          Dias e horas em que o profissional atende — é com isto que o bot propõe horários ao lead.
          Não é o horário em que o agente responde mensagens, que fica em Pipeline → Janela de horário.
        </div>
        {!config.professional_availability?.trim() && (
          <div style={{ marginBottom: 8 }}>
            <span className="o-badge o-badge-warn">Sem horários — o bot pergunta ao lead que horário prefere</span>
          </div>
        )}
        <textarea
          className="o-textarea"
          style={{ minHeight: 80, fontSize: 'var(--o-fs-base)' }}
          placeholder={'Seg-Sex: 14h, 16h, 18h\nSábado: 10h, 12h'}
          value={config.professional_availability || ''}
          onChange={e => onUpdate({ professional_availability: e.target.value })}
        />
      </div>

      <SectionHeader title="Preparação da reunião" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 }}>
        <EditCard
          label="Dossiê pré-reunião"
          value={briefingLabel}
          sub={briefingNeedsNumber ? 'Falta o número do operador' : 'Resumo do lead para quem vai atender'}
          status={!config.briefing_enabled ? undefined : briefingNeedsNumber ? 'miss' : 'ok'}
          onClick={() => setDrawer('briefing')}
          help="O operador chega à reunião com o contexto, o histórico e a qualificação do lead já resumidos."
        />
        <EditCard
          label="Integração de calendário"
          value={calLabel}
          sub={hasCalendar ? 'Verifica disponibilidade e cria eventos' : 'O agendamento é registado só no CRM'}
          status={hasCalendar ? 'ok' : undefined}
          onClick={() => setModal('calendario')}
          help="Google Calendar cria os eventos e confere a disponibilidade automaticamente. Calendly partilha o link e deixa a marcação com o lead."
        />
      </div>

      {/* Drawers */}
      {drawer === 'briefing' && (
        <DrawerBriefing config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />
      )}

      {/* Modais */}
      {modal === 'modoOperacao' && (
        <ModalAppointmentMode
          value={config.appointment_mode || 'exploratory'}
          onClose={() => setModal(null)}
          onSave={v => { onUpdate({ appointment_mode: v as 'commercial' | 'exploratory' }); setModal(null); }}
        />
      )}
      {modal === 'calendario' && (
        <ModalCalendario
          value={config.calendar_integration}
          onClose={() => setModal(null)}
          onSave={v => { onUpdate({ calendar_integration: v }); setModal(null); }}
        />
      )}
      {modal === 'ofertaHorario' && (
        <ModalSchedulingOfferStyle
          value={config.scheduling_offer_style || 'offer_alternatives'}
          onClose={() => setModal(null)}
          onSave={v => { onUpdate({ scheduling_offer_style: v as 'offer_alternatives' | 'confirm_exact' }); setModal(null); }}
        />
      )}
      {modal === 'duracaoIntervalo' && (
        <ModalDuracaoIntervalo
          duration={config.default_session_duration_minutes || 30}
          buffer={config.session_buffer_minutes || 0}
          onClose={() => setModal(null)}
          onSave={(duration, buffer) => {
            onUpdate({ default_session_duration_minutes: duration, session_buffer_minutes: buffer });
            setModal(null);
          }}
        />
      )}
      {modal === 'gestaoPosConfirmacao' && (
        <ModalMeetingManagement
          value={config.meeting_management_enabled !== false}
          onClose={() => setModal(null)}
          onSave={v => { onUpdate({ meeting_management_enabled: v }); setModal(null); }}
        />
      )}
    </>
  );
}
