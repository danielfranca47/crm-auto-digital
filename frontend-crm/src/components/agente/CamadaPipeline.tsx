import { useState } from 'react';
import { FieldHelp } from './FieldHelp';
import type { AgentConfig } from '@/types/agente';
import { MEDIA_FALLBACK_LABELS } from '@/types/agente';
import { buildVariableList } from '@/types/variables';
import { VariableTextarea } from './VariableTextarea';

interface CamadaPipelineProps {
  config: AgentConfig;
  onUpdate: (partial: Partial<AgentConfig>) => void;
  /** Número do agente conectado (exibido no card de conexão) */
  phoneNumber?: string | null;
}

// ─── Presets de delay ─────────────────────────────────────────
const FIRST_REPLY_PRESETS = [
  { key: 'imediato', label: 'Imediato',      desc: 'Responde assim que a mensagem chega',        min: 0,   max: 0    },
  { key: 'rapido',   label: 'Rápido',        desc: '1–3 minutos de delay',                       min: 60,  max: 180  },
  { key: 'normal',   label: 'Normal',        desc: '5–15 minutos — padrão recomendado',          min: 300, max: 900  },
  { key: 'lento',    label: 'Lento',         desc: '15–60 minutos — máxima humanização',         min: 900, max: 3600 },
  { key: 'custom',   label: 'Personalizado', desc: 'Defina o intervalo manualmente com sliders', min: -1,  max: -1   },
];
const REPLY_PRESETS = [
  { key: 'imediato', label: 'Imediato',      desc: 'Responde sem delay',                         min: 0,  max: 0   },
  { key: 'rapido',   label: 'Rápido',        desc: '5–15 segundos',                              min: 5,  max: 15  },
  { key: 'normal',   label: 'Normal',        desc: '15 segundos a 1 minuto — padrão recomendado',min: 15, max: 60  },
  { key: 'lento',    label: 'Lento',         desc: '1–3 minutos',                                min: 60, max: 180 },
  { key: 'custom',   label: 'Personalizado', desc: 'Defina o intervalo manualmente com sliders', min: -1, max: -1  },
];
function detectPreset(presets: typeof FIRST_REPLY_PRESETS, min: number, max: number): string {
  return presets.find(p => p.min === min && p.max === max)?.key ?? 'custom';
}

// ─── Drawer: Delay de resposta ────────────────────────────────
function DrawerDelayResposta({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [frPreset, setFrPreset] = useState(() => detectPreset(FIRST_REPLY_PRESETS, config.first_reply_delay_min_seconds, config.first_reply_delay_max_seconds));
  const [frMin, setFrMin] = useState(config.first_reply_delay_min_seconds);
  const [frMax, setFrMax] = useState(config.first_reply_delay_max_seconds);
  const [rPreset, setRPreset]   = useState(() => detectPreset(REPLY_PRESETS, config.reply_delay_min_seconds, config.reply_delay_max_seconds));
  const [rMin,  setRMin]  = useState(config.reply_delay_min_seconds);
  const [rMax,  setRMax]  = useState(config.reply_delay_max_seconds);
  const [bufSecs, setBufSecs] = useState(config.multi_message_buffer_seconds ?? 8);

  function selectFrPreset(p: typeof FIRST_REPLY_PRESETS[number]) {
    setFrPreset(p.key);
    if (p.key !== 'custom') { setFrMin(p.min); setFrMax(p.max); }
  }
  function selectRPreset(p: typeof REPLY_PRESETS[number]) {
    setRPreset(p.key);
    if (p.key !== 'custom') { setRMin(p.min); setRMax(p.max); }
  }

  const fmtFirst = (v: number) => v === 0 ? 'imediato' : v < 60 ? `${v}s` : `${Math.round(v / 60)}min`;
  const fmtReply = (v: number) => v === 0 ? 'imediato' : `${v}s`;
  const fmtBuf = (v: number) => {
    if (v === 0) return 'Desabilitado';
    if (v < 60) return `${v}s`;
    const h = Math.floor(v / 3600);
    const m = Math.floor((v % 3600) / 60);
    const s = v % 60;
    if (h > 0) return m === 0 ? `${h}h` : `${h}h ${m}min`;
    return s === 0 ? `${m}min` : `${m}min ${s}s`;
  };

  return (
    <DrawerBase title="Delay de resposta" sub="Simula tempo de leitura e digitação humana — aumenta taxa de abertura" onClose={onClose}
      onSave={() => onSave({ first_reply_delay_min_seconds: frMin, first_reply_delay_max_seconds: frMax, reply_delay_min_seconds: rMin, reply_delay_max_seconds: rMax, multi_message_buffer_seconds: bufSecs })}>

      <div className="o-field">
        <label className="o-field-label">Absorção de mensagens consecutivas</label>
        <div className="o-field-hint">
          Quando o lead envia várias mensagens em sequência, o agente aguarda este período antes de responder,
          acumulando todas as mensagens em uma única resposta. Evita respostas fragmentadas e dá uma sensação mais natural.
          Defina 0 para desabilitar.
        </div>
        <SliderField label={fmtBuf(bufSecs)} value={bufSecs} min={0} max={7200} step={30} format={fmtBuf} onChange={setBufSecs} />
      </div>

      <div className="o-field" style={{ marginTop: 8 }}>
        <label className="o-field-label">Primeira mensagem (novo lead)</label>
        <div className="o-field-hint">Delay antes de responder o primeiro contato. Aplicado quando buffer está desabilitado ou não há mensagens acumuladas. O lead verá "Digitando..." durante o período.</div>
        {FIRST_REPLY_PRESETS.map(p => (
          <OptCard key={p.key} selected={frPreset === p.key} onClick={() => selectFrPreset(p)} label={p.label} desc={p.desc} />
        ))}
        {frPreset === 'custom' && (
          <>
            <SliderField label="Mínimo" value={frMin} min={0} max={7200} step={60} format={fmtFirst} onChange={setFrMin} />
            <SliderField label="Máximo" value={frMax} min={0} max={7200} step={60} format={fmtFirst} onChange={setFrMax} />
          </>
        )}
      </div>

      <div className="o-field" style={{ marginTop: 8 }}>
        <label className="o-field-label">Dentro da conversa</label>
        <div className="o-field-hint">Delay antes de cada resposta subsequente. Aplicado quando buffer está desabilitado.</div>
        {REPLY_PRESETS.map(p => (
          <OptCard key={p.key} selected={rPreset === p.key} onClick={() => selectRPreset(p)} label={p.label} desc={p.desc} />
        ))}
        {rPreset === 'custom' && (
          <>
            <SliderField label="Mínimo" value={rMin} min={0} max={300} step={5} format={fmtReply} onChange={setRMin} />
            <SliderField label="Máximo" value={rMax} min={0} max={300} step={5} format={fmtReply} onChange={setRMax} />
          </>
        )}
      </div>
    </DrawerBase>
  );
}

// ─── Drawer: Mídia inválida ───────────────────────────────────
function DrawerMidia({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [fallback, setFallback] = useState(config.media_fallback);
  const [msg, setMsg] = useState(config.media_fallback_msg);
  const variables = buildVariableList(config.custom_variables || {});
  return (
    <DrawerBase title="Mídia inválida" sub="O que fazer quando o lead envia vídeo, figurinha, reação ou áudio sem transcrição ativa" onClose={onClose} onSave={() => onSave({ media_fallback: fallback, media_fallback_msg: msg })}>
      <div className="o-field">
        <label className="o-field-label">Comportamento</label>
        <select className="o-select" value={fallback} onChange={e => setFallback(e.target.value)}>
          <option value="continuar">Responder e continuar o fluxo</option>
          <option value="pausar">Responder e pausar o bot</option>
          <option value="ignorar">Ignorar silenciosamente</option>
        </select>
      </div>
      {fallback !== 'ignorar' && (
        <div className="o-field">
          <label className="o-field-label">Mensagem ao lead</label>
          <VariableTextarea value={msg} onChange={setMsg} variables={variables} />
        </div>
      )}
    </DrawerBase>
  );
}

// ─── Drawer: Janela de horário ────────────────────────────────
const DAYS = [
  { key: 'mon', label: 'Seg' }, { key: 'tue', label: 'Ter' },
  { key: 'wed', label: 'Qua' }, { key: 'thu', label: 'Qui' },
  { key: 'fri', label: 'Sex' }, { key: 'sat', label: 'Sáb' },
  { key: 'sun', label: 'Dom' },
];
type DaySchedule  = { enabled: boolean; start: string; end: string };
type WeekSchedule = Record<string, DaySchedule>;

const DAY_DEFAULTS: WeekSchedule = {
  mon: { enabled: true,  start: '09:00', end: '18:00' },
  tue: { enabled: true,  start: '09:00', end: '18:00' },
  wed: { enabled: true,  start: '09:00', end: '18:00' },
  thu: { enabled: true,  start: '09:00', end: '18:00' },
  fri: { enabled: true,  start: '09:00', end: '18:00' },
  sat: { enabled: false, start: '09:00', end: '18:00' },
  sun: { enabled: false, start: '09:00', end: '18:00' },
};

function parseCustomSchedule(json: string): WeekSchedule {
  const result: WeekSchedule = JSON.parse(JSON.stringify(DAY_DEFAULTS));
  try {
    const data = JSON.parse(json);
    for (const [k, val] of Object.entries(data)) {
      if (k in result && typeof val === 'string') {
        if (val) {
          const parts = val.split('-');
          result[k] = parts.length === 2
            ? { enabled: true, start: parts[0], end: parts[1] }
            : { ...result[k], enabled: false };
        } else {
          result[k] = { ...result[k], enabled: false };
        }
      }
    }
  } catch { /* usa defaults */ }
  return result;
}

function serializeCustomSchedule(s: WeekSchedule): string {
  const obj: Record<string, string> = {};
  for (const [k, v] of Object.entries(s)) obj[k] = v.enabled ? `${v.start}-${v.end}` : '';
  return JSON.stringify(obj);
}

function DrawerHorarioTrabalho({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [mode, setMode] = useState(config.availability_mode);
  const [schedule, setSchedule] = useState<WeekSchedule>(() => parseCustomSchedule(config.availability_schedule));

  function toggleDay(key: string) {
    setSchedule(prev => ({ ...prev, [key]: { ...prev[key], enabled: !prev[key].enabled } }));
  }
  function setTime(key: string, field: 'start' | 'end', value: string) {
    setSchedule(prev => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
  }

  return (
    <DrawerBase title="Janela de horário" sub="Define quando o agente está disponível para responder — mensagens fora do horário são agendadas para a próxima janela" onClose={onClose}
      onSave={() => onSave({ availability_mode: mode, availability_schedule: mode === 'custom' ? serializeCustomSchedule(schedule) : config.availability_schedule })}>

      <div className="o-field">
        <label className="o-field-label">Disponibilidade</label>
        <OptCard selected={mode === '24h'}            onClick={() => setMode('24h')}            label="24 horas"           desc="O agente responde a qualquer hora, todos os dias." />
        <OptCard selected={mode === 'business_hours'} onClick={() => setMode('business_hours')} label="Horário comercial"  desc="Segunda a sexta, 09:00–18:00 — fuso configurado na Camada 1." />
        <OptCard selected={mode === 'custom'}         onClick={() => setMode('custom')}         label="Personalizado"      desc="Defina dias e horários específicos manualmente." />
      </div>

      {mode === 'custom' && (
        <div className="o-field" style={{ marginTop: 8 }}>
          <label className="o-field-label">Agenda personalizada</label>
          <div className="o-field-hint">Fuso horário configurado na Camada 1. Mensagens fora do horário são agendadas para a próxima abertura.</div>
          {DAYS.map(({ key, label }) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div className={`o-toggle ${schedule[key].enabled ? 'on' : ''}`} onClick={() => toggleDay(key)} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: 'var(--o-sub)', width: 28, flexShrink: 0 }}>{label}</span>
              {schedule[key].enabled ? (
                <>
                  <input type="time" className="o-input" style={{ width: 90, padding: '3px 8px', fontSize: 12 }}
                    value={schedule[key].start} onChange={e => setTime(key, 'start', e.target.value)} />
                  <span style={{ fontSize: 12, color: 'var(--o-sub)' }}>–</span>
                  <input type="time" className="o-input" style={{ width: 90, padding: '3px 8px', fontSize: 12 }}
                    value={schedule[key].end} onChange={e => setTime(key, 'end', e.target.value)} />
                </>
              ) : (
                <span style={{ fontSize: 11, color: 'var(--o-dim)' }}>Indisponível</span>
              )}
            </div>
          ))}
        </div>
      )}
    </DrawerBase>
  );
}

// ─────────────────────────────────────────────────────────────
// Componente principal
// ─────────────────────────────────────────────────────────────

type DrawerKey = 'midia' | 'delay_resposta' | 'horario_trabalho' | null;

export function CamadaPipeline({ config, onUpdate, phoneNumber }: CamadaPipelineProps) {
  const [drawer, setDrawer] = useState<DrawerKey>(null);

  const mediaConfigured    = !!config.media_fallback;

  const fmtDelayFirst = (v: number) => v === 0 ? 'imediato' : v < 60 ? `${v}s` : `${Math.round(v / 60)}min`;
  const delayFirstLabel = config.first_reply_delay_max_seconds > 0
    ? `${fmtDelayFirst(config.first_reply_delay_min_seconds)}–${fmtDelayFirst(config.first_reply_delay_max_seconds)}`
    : 'Imediato';
  const delayReplyLabel = config.reply_delay_max_seconds > 0
    ? `${config.reply_delay_min_seconds}–${config.reply_delay_max_seconds}s`
    : 'Imediato';
  const fmtBufLabel = (v: number) => {
    if (!v || v <= 0) return 'buffer off';
    if (v < 60) return `buffer ${v}s`;
    const h = Math.floor(v / 3600);
    const m = Math.floor((v % 3600) / 60);
    if (h > 0) return m === 0 ? `buffer ${h}h` : `buffer ${h}h ${m}min`;
    return `buffer ${m}min`;
  };
  const bufferLabel = fmtBufLabel(config.multi_message_buffer_seconds ?? 0);
  const availabilityLabel = config.availability_mode === 'business_hours'
    ? 'Seg–Sex · 09–18h'
    : config.availability_mode === 'custom'
    ? 'Personalizado'
    : '24h (sempre ativo)';

  return (
    <>
      {/* Seção 0: Conexão */}
      <div className="o-section-hdr">
        <span className="font-mono-orion" style={{ fontSize: 9, letterSpacing: '2.5px', textTransform: 'uppercase', color: 'var(--o-sub)' }}>
          Seção 0 · Conexão do número
        </span>
        <span style={{ fontSize: 8, color: 'var(--o-active)', fontFamily: '"DM Mono"', border: '1px solid var(--o-act-b)', padding: '1px 6px', borderRadius: 2 }}>
          {phoneNumber ? 'Sessão ativa' : 'Verificar'}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 }}>
        <InfoCard label="Número conectado" value={phoneNumber ?? '—'} sub="Sessão QR via WhatsApp Web" status="ok" />
        <EditCard
          label="Delay de resposta" sub="Tempo antes de responder o lead"
          value={`${bufferLabel} · 1ª msg: ${delayFirstLabel} · conversa: ${delayReplyLabel}`}
          onClick={() => setDrawer('delay_resposta')} status="ok"
          help="Buffer acumula mensagens consecutivas do lead antes de responder (evita respostas fragmentadas). Delays simulam tempo humano de leitura e digitação — o lead vê 'Digitando...' durante o período."
        />
        <EditCard
          label="Janela de horário" sub="Período em que o agente responde"
          value={availabilityLabel}
          onClick={() => setDrawer('horario_trabalho')} status="ok"
          help="Controla quando o agente está disponível para responder. Mensagens recebidas fora do horário são agendadas para a próxima abertura da janela (não são descartadas). Não são os horários de atendimento do profissional — esses ficam em Apresentação."
        />
      </div>

      {/* Seção 1: Comportamento por evento */}
      <div className="o-section-hdr">
        <span className="font-mono-orion" style={{ fontSize: 9, letterSpacing: '2.5px', textTransform: 'uppercase', color: 'var(--o-sub)' }}>
          Seção 1 · Comportamento por evento
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 }}>
        <div className="o-edit-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div className="font-mono-orion" style={{ fontSize: 8, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--o-dim)', marginBottom: 6 }}>Receber áudio</div>
            <div style={{ fontSize: 13, color: 'var(--o-text)', marginBottom: 4 }}>
              {config.audio_transcription_enabled ? 'Transcrição ativa' : 'Desativado'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--o-sub)', fontWeight: 300, marginBottom: 8 }}>
              Transcreve o áudio do lead via IA e responde normalmente. Se desativado, segue Mídia inválida.
            </div>
          </div>
          <ToggleRow
            label="Ativar transcrição de áudio"
            desc="Usa Whisper (OpenAI) — requer OPENAI_API_KEY no servidor"
            value={config.audio_transcription_enabled ?? false}
            onChange={v => onUpdate({ audio_transcription_enabled: v })}
          />
        </div>
        <EditCard
          label="Mídia inválida" sub="Vídeo, figurinha, reação e áudio sem transcrição"
          value={MEDIA_FALLBACK_LABELS[config.media_fallback] || config.media_fallback || '—'}
          onClick={() => setDrawer('midia')} status={mediaConfigured ? 'ok' : 'warn'}
          help="O que fazer quando o lead envia mídia não processável. Áudio com 'Receber áudio' ativo é transcrito e não cai neste fluxo."
        />
        <OptOutCard />
      </div>

      {/* Drawers */}
      {drawer === 'midia'             && <DrawerMidia           config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'delay_resposta'    && <DrawerDelayResposta   config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'horario_trabalho'  && <DrawerHorarioTrabalho config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
    </>
  );
}

// ─── Componentes internos ─────────────────────────────────────

// Só leitura: a regra é fixa no CRM (services/opt_out.py) e não se configura
function OptOutCard() {
  const text = { fontSize: 11, color: 'var(--o-sub)', fontWeight: 300, lineHeight: 1.55, marginBottom: 8 };
  return (
    <div className="o-edit-card" style={{ cursor: 'default' }}>
      <div className="font-mono-orion" style={{ fontSize: 8, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--o-dim)', marginBottom: 6 }}>Pedido para parar (opt-out)</div>
      <div style={{ fontSize: 13, color: 'var(--o-text)', marginBottom: 4 }}>Automático — não precisa configurar</div>
      <div style={text}>
        Quando o lead escreve “parar”, “pare”, “stop”, “sair” ou “descadastrar”, ou diz claramente que não quer
        mais mensagens, o agente deixa de responder, o CRM para os envios automáticos para esse número e você é
        avisado no cartão do lead. Frases vagas podem não ser reconhecidas.
      </div>
      <div style={text}>
        Se o bot estava ativo, o lead recebe uma única confirmação: “Entendido! Removemos este número da nossa
        lista e não enviaremos mais mensagens. Se quiser retomar, é só responder aqui.”
      </div>
      <div style={text}>
        Só você reativa, no cartão do lead. As mensagens que você envia manualmente pelo CRM continuam saindo.
      </div>
    </div>
  );
}

function EditCard({ label, value, sub, onClick, status, help }: {
  label: string; value: string; sub: string; onClick: () => void;
  status: 'ok' | 'warn'; help?: string;
}) {
  const valueColor = status === 'warn' ? 'var(--o-warn)' : 'var(--o-text)';
  return (
    <div className="o-edit-card" style={{ borderColor: 'var(--o-b0)' }} onClick={onClick}>
      <div className="font-mono-orion" style={{ fontSize: 8, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--o-dim)', marginBottom: 6, display: 'flex', alignItems: 'center' }}>{label}{help && <FieldHelp text={help} />}</div>
      <div style={{ fontSize: 13, color: valueColor, marginBottom: 4 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--o-sub)', fontWeight: 300, marginBottom: 8 }}>{sub}</div>
      <span className={`o-badge ${status === 'ok' ? 'o-badge-ok' : 'o-badge-warn'}`}>
        {status === 'ok' ? 'Configurado' : 'Parcial'}
      </span>
      <span className="o-edit-arrow">›</span>
    </div>
  );
}

function InfoCard({ label, value, sub, status }: { label: string; value: string; sub: string; status: 'ok' | 'miss' }) {
  return (
    <div className="o-edit-card" style={{ borderColor: status === 'ok' ? 'var(--o-act-b)' : 'var(--o-b0)' }}>
      <div className="font-mono-orion" style={{ fontSize: 8, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--o-dim)', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 13, color: 'var(--o-text)', marginBottom: 4 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--o-sub)', fontWeight: 300, marginBottom: 8 }}>{sub}</div>
      <span className={`o-badge ${status === 'ok' ? 'o-badge-ok' : 'o-badge-miss'}`}>
        {status === 'ok' ? 'Conectado' : 'Desconectado'}
      </span>
    </div>
  );
}

function SliderField({ label, value, min, max, step, format, onChange }: {
  label: string; value: number; min: number; max: number; step: number;
  format: (v: number) => string; onChange: (v: number) => void;
}) {
  return (
    <div className="o-field">
      {label && <label className="o-field-label">{label}</label>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <input
          type="range" className="o-slider"
          min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
        />
        <span className="font-mono-orion" style={{ fontSize: 11, color: 'var(--o-text)', minWidth: 36, textAlign: 'right' }}>
          {format(value)}
        </span>
      </div>
    </div>
  );
}

function ToggleRow({ label, desc, value, onChange }: { label: string; desc: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="o-toggle-row">
      <div>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--o-text)' }}>{label}</div>
        <div style={{ fontSize: 11, color: 'var(--o-sub)', fontWeight: 300, marginTop: 2 }}>{desc}</div>
      </div>
      <div className={`o-toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)} />
    </div>
  );
}

function OptCard({ selected, onClick, label, desc }: { selected: boolean; onClick: () => void; label: string; desc: string }) {
  return (
    <div className={`o-opt-card ${selected ? 'selected' : ''}`} onClick={onClick}>
      <div style={{
        width: 16, height: 16, borderRadius: '50%', flexShrink: 0, marginTop: 2,
        border: `2px solid ${selected ? 'var(--o-active)' : 'var(--o-b1)'}`,
        background: selected ? 'var(--o-active)' : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {selected && <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />}
      </div>
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 3, color: 'var(--o-text)' }}>{label}</div>
        <div style={{ fontSize: 12, color: 'var(--o-sub)', fontWeight: 300, lineHeight: 1.55 }}>{desc}</div>
      </div>
    </div>
  );
}

function DrawerBase({ title, sub, onClose, onSave, children }: {
  title: string; sub: string; onClose: () => void; onSave: () => void; children: React.ReactNode;
}) {
  return (
    <>
      <div className="o-drawer-overlay open" onClick={onClose} />
      <div className="o-drawer open">
        <div className="o-drawer-header">
          <div>
            <div className="font-display" style={{ fontSize: 20, fontWeight: 400, color: 'var(--o-text)' }}>{title}</div>
            <div style={{ fontSize: 11.5, color: 'var(--o-sub)', marginTop: 4, fontWeight: 300 }}>{sub}</div>
          </div>
          <button className="o-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="o-drawer-body">{children}</div>
        <div className="o-drawer-footer">
          <button className="o-btn o-btn-primary" onClick={onSave}>Salvar</button>
          <button className="o-btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </>
  );
}
