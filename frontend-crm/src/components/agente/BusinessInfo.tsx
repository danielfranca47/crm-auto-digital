import { useState, useEffect, useCallback, type ReactNode, type CSSProperties } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { api, type BusinessInfoField } from '@/services/api';

// ─── Tipos ────────────────────────────────────────────────────
type HoursDay = {
  day: string;
  label: string;
  open: string;
  close: string;
  closed: boolean;
};

const DAYS_TEMPLATE: HoursDay[] = [
  { day: 'seg', label: 'Segunda',  open: '09:00', close: '18:00', closed: false },
  { day: 'ter', label: 'Terça',    open: '09:00', close: '18:00', closed: false },
  { day: 'qua', label: 'Quarta',   open: '09:00', close: '18:00', closed: false },
  { day: 'qui', label: 'Quinta',   open: '09:00', close: '18:00', closed: false },
  { day: 'sex', label: 'Sexta',    open: '09:00', close: '18:00', closed: false },
  { day: 'sab', label: 'Sábado',   open: '09:00', close: '13:00', closed: false },
  { day: 'dom', label: 'Domingo',  open: '09:00', close: '13:00', closed: true  },
];

/** Nome curto para o resumo. Recorre ao rótulo guardado se a chave for outra. */
const SHORT_DAY: Record<string, string> = {
  seg: 'Seg', ter: 'Ter', qua: 'Qua', qui: 'Qui', sex: 'Sex', sab: 'Sáb', dom: 'Dom',
};

function shortLabel(d: HoursDay): string {
  return SHORT_DAY[d.day] ?? d.label.slice(0, 3);
}

function parseDays(value: string): HoursDay[] {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length === 7) return parsed as HoursDay[];
  } catch { /* valor ainda não é JSON de horário */ }
  return DAYS_TEMPLATE.map(d => ({ ...d }));
}

/**
 * Resumo do horário com dias seguidos iguais juntos num só intervalo —
 * "Seg–Qui 09:00–18:00, Sex 09:00–19:30, Dom fechado". É a forma como o
 * horário aparece na porta de um negócio, e é o que o agente recebe.
 */
function summarizeHours(days: HoursDay[]): string {
  if (!days.length) return '';
  const runs: { from: HoursDay; to: HoursDay }[] = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    const mesmoHorario = last
      && last.from.closed === day.closed
      && (day.closed || (last.from.open === day.open && last.from.close === day.close));
    if (mesmoHorario) last.to = day;
    else runs.push({ from: day, to: day });
  }
  return runs
    .map(({ from, to }) => {
      const nome = from === to ? shortLabel(from) : `${shortLabel(from)}–${shortLabel(to)}`;
      return from.closed ? `${nome} fechado` : `${nome} ${from.open}–${from.close}`;
    })
    .join(', ');
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || `custom_${Date.now()}`;
}

// ─── Medidas e vozes ──────────────────────────────────────────
/* A secção vive numa coluna estreita: um telefone não precisa de 1000px de
   caixa, e o horário só se lê como grelha se as horas ficarem ao lado do dia. */
const COL = 560;        // largura da coluna de conteúdo
const LABEL_COL = 120;  // coluna dos rótulos — a mesma para campos fixos e personalizados
const VALUE_MAX = 420;  // medida máxima de um valor
const TIME_W = 112;     // caixa de hora (o seletor nativo precisa de espaço para o ícone)

/* Literata para os valores que o utilizador escreve; IBM Plex Sans para tudo
   o que é rótulo, controlo ou contagem — é a regra escrita no orion.css. */
const PLEX = "'IBM Plex Sans', system-ui, -apple-system, sans-serif";

const labelStyle: CSSProperties = {
  fontFamily: PLEX,
  fontSize: 'var(--o-fs-sm)',
  fontWeight: 400,
  color: 'var(--o-dim)',
  lineHeight: 'var(--o-lh-snug)',
  /* Rótulos de campos personalizados são escritos pelo utilizador: partem a
     linha em vez de serem cortados com reticências. */
  overflowWrap: 'break-word',
};

const countStyle: CSSProperties = {
  fontFamily: PLEX,
  fontSize: 'var(--o-fs-xs)',
  fontVariantNumeric: 'tabular-nums',
  color: 'var(--o-dim)',
  whiteSpace: 'nowrap',
};

/* Botão pequeno sobre a base .o-btn, que é desenhada para toda a largura. */
const smallBtnStyle: CSSProperties = { padding: '6px 10px', fontSize: 'var(--o-fs-xs)' };

// ─── Cabeçalho de grupo ───────────────────────────────────────
function GroupHeader({
  title, count, action, collapsible, expanded, onToggle,
}: {
  title: string;
  /** Contagem do grupo — só quando há mais do que um campo para contar. */
  count?: string;
  action?: ReactNode;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const titleStyle: CSSProperties = {
    fontFamily: PLEX,
    fontSize: 'var(--o-fs-sm)',
    fontWeight: 600,
    color: 'var(--o-text)',
    lineHeight: 'var(--o-lh-snug)',
  };

  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        maxWidth: COL, paddingBottom: 8, marginBottom: 14,
        borderBottom: '1px solid var(--o-b0)',
      }}
    >
      {collapsible ? (
        <button
          type="button"
          className="o-focusable"
          aria-expanded={!!expanded}
          onClick={onToggle}
          style={{
            ...titleStyle,
            display: 'flex', alignItems: 'center', gap: 7,
            background: 'none', border: 'none', padding: 0, cursor: 'pointer',
          }}
        >
          <ChevronDown
            size={13}
            aria-hidden="true"
            style={{
              color: 'var(--o-faint)',
              transform: expanded ? 'rotate(0deg)' : 'rotate(-90deg)',
              transition: 'transform 0.15s',
            }}
          />
          {title}
        </button>
      ) : (
        <span style={titleStyle}>{title}</span>
      )}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
        {count && <span style={countStyle}>{count}</span>}
        {action}
      </div>
    </div>
  );
}

// ─── Linha de campo ───────────────────────────────────────────
/** Rótulo à esquerda, valor à direita — a mesma grelha para todos os campos. */
function FactRow({
  htmlFor, label, align = 'center', children,
}: {
  htmlFor: string;
  label: string;
  align?: 'center' | 'start';
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `minmax(0, ${LABEL_COL}px) minmax(0, 1fr)`,
        gap: 14,
        alignItems: align === 'center' ? 'center' : 'start',
        maxWidth: COL,
        marginBottom: 10,
      }}
    >
      <label htmlFor={htmlFor} style={{ ...labelStyle, paddingTop: align === 'start' ? 11 : 0 }}>
        {label}
      </label>
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  );
}

// ─── Campo simples (controlado pelo pai) ─────────────────────
function SimpleField({
  fieldKey,
  label,
  value,
  inputType = 'text',
  placeholder,
  onChange,
  multiline = false,
}: {
  fieldKey: string;
  label: string;
  value: string;
  inputType?: string;
  placeholder?: string;
  onChange: (v: string) => void;
  multiline?: boolean;
}) {
  const id = `bi-${fieldKey}`;
  return (
    <FactRow htmlFor={id} label={label} align={multiline ? 'start' : 'center'}>
      {multiline ? (
        <textarea
          id={id}
          className="o-textarea"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          rows={2}
          style={{ maxWidth: VALUE_MAX, minHeight: 68 }}
        />
      ) : (
        <input
          id={id}
          type={inputType}
          className="o-input"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          style={{ maxWidth: VALUE_MAX }}
        />
      )}
    </FactRow>
  );
}

// ─── Horário estruturado ──────────────────────────────────────
function HoursEditor({
  value,
  onSave,
  onChange,
}: {
  value: string;
  onSave: (v: string) => Promise<void>;
  onChange?: (v: string) => void;
}) {
  const [days, setDays] = useState<HoursDay[]>(() => parseDays(value));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed) && parsed.length === 7) setDays(parsed);
    } catch { /* valor ainda não é JSON de horário */ }
  }, [value]);

  const save = useCallback(async (updated: HoursDay[]) => {
    onChange?.(JSON.stringify(updated));
    setSaving(true);
    try { await onSave(JSON.stringify(updated)); } finally { setSaving(false); }
  }, [onSave, onChange]);

  function toggle(idx: number) {
    const next = days.map((d, i) => i === idx ? { ...d, closed: !d.closed } : d);
    setDays(next);
    save(next);
  }

  function setTime(idx: number, field: 'open' | 'close', v: string) {
    setDays(prev => prev.map((d, i) => i === idx ? { ...d, [field]: v } : d));
  }

  function commitTime() {
    save(days);
  }

  /* Plex Sans com algarismos tabulares em estilo em linha, e não pela classe
     .font-data-orion: as duas regras têm a mesma especificidade e a .o-input
     está declarada depois no orion.css, por isso ganharia a Literata. */
  const timeStyle: CSSProperties = {
    width: TIME_W,
    flex: 'none',
    padding: '6px 10px',
    fontFamily: PLEX,
    fontVariantNumeric: 'tabular-nums',
    fontSize: 'var(--o-fs-sm)',
  };

  return (
    <div>
      <div style={{ maxWidth: COL }}>
        {days.map((d, idx) => (
          <div
            key={d.day}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              minHeight: 44, flexWrap: 'wrap',
              borderBottom: idx < days.length - 1 ? '1px solid var(--o-b0)' : 'none',
            }}
          >
            <button
              type="button"
              role="switch"
              aria-checked={!d.closed}
              aria-label={`${d.label} — ${d.closed ? 'fechado' : 'aberto'}`}
              className={`o-toggle ${!d.closed ? 'on' : ''}`}
              onClick={() => toggle(idx)}
            />
            <span
              style={{
                fontFamily: PLEX, fontSize: 'var(--o-fs-sm)',
                width: 72, flexShrink: 0,
                color: d.closed ? 'var(--o-dim)' : 'var(--o-text)',
              }}
            >
              {d.label}
            </span>
            {d.closed ? (
              <span style={{ fontFamily: PLEX, fontSize: 'var(--o-fs-sm)', color: 'var(--o-dim)' }}>
                Fechado
              </span>
            ) : (
              <>
                <input
                  type="time"
                  className="o-input"
                  value={d.open}
                  aria-label={`${d.label} — abre às`}
                  onChange={e => setTime(idx, 'open', e.target.value)}
                  onBlur={commitTime}
                  style={timeStyle}
                />
                <span aria-hidden="true" style={{ color: 'var(--o-faint)' }}>–</span>
                <input
                  type="time"
                  className="o-input"
                  value={d.close}
                  aria-label={`${d.label} — fecha às`}
                  onChange={e => setTime(idx, 'close', e.target.value)}
                  onBlur={commitTime}
                  style={timeStyle}
                />
              </>
            )}
          </div>
        ))}
      </div>

      <div style={{ maxWidth: COL, marginTop: 12 }}>
        <div
          style={{
            fontFamily: PLEX, fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)',
            fontVariantNumeric: 'tabular-nums', lineHeight: 'var(--o-lh-body)',
          }}
        >
          O agente recebe: {summarizeHours(days)}
        </div>
        <div
          style={{
            fontFamily: PLEX, fontSize: 'var(--o-fs-xs)', marginTop: 6,
            lineHeight: 'var(--o-lh-snug)',
            color: saving ? 'var(--o-active)' : 'var(--o-dim)',
          }}
        >
          {saving
            ? 'Salvando horário…'
            : 'O horário é salvo automaticamente. Os outros campos precisam do botão Salvar informações.'}
        </div>
      </div>
    </div>
  );
}

// ─── Campo personalizado (row) ────────────────────────────────
function CustomFieldRow({
  field,
  onSave,
  onDelete,
}: {
  field: BusinessInfoField;
  onSave: (id: number, v: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState(field.value ?? '');
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => { setDraft(field.value ?? ''); }, [field.value]);

  async function commit() {
    if (draft === (field.value ?? '')) return;
    setSaving(true);
    try { await onSave(field.id, draft.trim()); } finally { setSaving(false); }
  }

  const id = `bi-custom-${field.id}`;

  return (
    <FactRow htmlFor={id} label={field.label}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <input
          id={id}
          className="o-input"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
          placeholder="Ainda por preencher"
          style={{
            flex: '1 1 auto', minWidth: 0, maxWidth: VALUE_MAX,
            borderColor: saving ? 'var(--o-active)' : undefined,
          }}
        />
        {confirming ? (
          <>
            <button
              type="button"
              className="o-btn o-btn-danger"
              style={smallBtnStyle}
              onClick={() => onDelete(field.id)}
            >
              Remover
            </button>
            <button
              type="button"
              className="o-btn"
              style={smallBtnStyle}
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </button>
          </>
        ) : (
          <button
            type="button"
            className="o-btn"
            style={{ ...smallBtnStyle, flexShrink: 0 }}
            aria-label={`Remover ${field.label}`}
            onClick={() => setConfirming(true)}
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    </FactRow>
  );
}

// ─── Modal de novo campo personalizado ───────────────────────
function AddCustomModal({ onClose, onAdd }: { onClose: () => void; onAdd: (label: string, value: string) => Promise<void> }) {
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!label.trim()) return;
    setSaving(true);
    try { await onAdd(label.trim(), value.trim()); onClose(); } finally { setSaving(false); }
  }

  return (
    <div className="o-modal-overlay open" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="o-modal" style={{ maxWidth: 460 }}>
        <div className="o-modal-header">
          <div>
            <div className="font-display" style={{ fontSize: 20, fontWeight: 400, color: 'var(--o-text)' }}>
              Novo campo personalizado
            </div>
            <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)', marginTop: 3 }}>
              Adicione qualquer informação relevante do seu negócio
            </div>
          </div>
          <button className="o-close-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        <div className="o-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label htmlFor="bi-novo-nome" className="o-field-label">Nome do campo</label>
            <input
              id="bi-novo-nome"
              autoFocus
              className="o-input"
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="Ex: Link do Calendly, Cupom de desconto…"
              onKeyDown={e => e.key === 'Enter' && handleSave()}
            />
          </div>
          <div>
            <label htmlFor="bi-novo-valor" className="o-field-label">Valor</label>
            <input
              id="bi-novo-valor"
              className="o-input"
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder="Preencha agora ou depois"
              onKeyDown={e => e.key === 'Enter' && handleSave()}
            />
          </div>
        </div>
        <div className="o-modal-footer">
          <button className="o-btn o-btn-primary" onClick={handleSave} disabled={!label.trim() || saving}>
            {saving ? 'Salvando…' : 'Adicionar campo'}
          </button>
          <button className="o-btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────
const DEFAULT_KEYS = new Set(['horario', 'telefone', 'email', 'website', 'endereco', 'instagram', 'facebook', 'youtube', 'whatsapp']);

const SIMPLE_KEYS = ['telefone', 'email', 'website', 'whatsapp', 'endereco', 'instagram', 'facebook', 'youtube', 'horario'] as const;
const SIMPLE_SET = new Set<string>(SIMPLE_KEYS);

const CONTATO_KEYS = ['telefone', 'email', 'website', 'whatsapp'];
const SOCIAL_KEYS = ['instagram', 'facebook', 'youtube'];

export function BusinessInfo() {
  const [fields, setFields] = useState<BusinessInfoField[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSocial, setShowSocial] = useState(true);

  useEffect(() => {
    api.crm.getBusinessInfo()
      .then(data => {
        setFields(data);
        const initial: Record<string, string> = {};
        for (const f of data) initial[f.field_key] = f.value ?? '';
        setDrafts(initial);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  function getField(key: string): BusinessInfoField | undefined {
    return fields.find(f => f.field_key === key);
  }

  function setDraft(key: string, val: string) {
    setDrafts(prev => ({ ...prev, [key]: val }));
    setSavedAt(null);
    setSaveError(null);
  }

  const isDirty = SIMPLE_KEYS.some(key => {
    const field = getField(key);
    const serverVal = field?.value ?? '';
    return (drafts[key] ?? '') !== serverVal;
  });

  async function handleSaveAll() {
    setSaving(true);
    setSaveError(null);
    try {
      for (const key of SIMPLE_KEYS) {
        const f = getField(key);
        if (!f) continue;
        const draft = drafts[key] ?? '';
        const serverVal = f.value ?? '';
        if (draft !== serverVal) {
          const updated = await api.crm.updateBusinessInfoField(f.id, { value: draft.trim() || null });
          setFields(prev => prev.map(x => x.id === f.id ? updated : x));
        }
      }
      setSavedAt(new Date());
      setTimeout(() => setSavedAt(null), 4000);
    } catch {
      setSaveError('Erro ao salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveHorario(val: string) {
    const f = getField('horario');
    if (!f) return;
    const updated = await api.crm.updateBusinessInfoField(f.id, { value: val || null });
    setFields(prev => prev.map(x => x.id === f.id ? updated : x));
  }

  async function handleUpdateCustom(id: number, value: string) {
    const updated = await api.crm.updateBusinessInfoField(id, { value: value || null });
    setFields(prev => prev.map(x => x.id === id ? updated : x));
  }

  async function handleDeleteCustom(id: number) {
    await api.crm.deleteBusinessInfoField(id);
    setFields(prev => prev.filter(x => x.id !== id));
  }

  async function handleAddCustom(label: string, value: string) {
    const field_key = slugify(label);
    const created = await api.crm.createBusinessInfoField({ field_key, label, value: value || null });
    setFields(prev => [...prev, created]);
    setDrafts(prev => ({ ...prev, [field_key]: value }));
  }

  const customFields = fields.filter(f => !DEFAULT_KEYS.has(f.field_key));
  const d = (key: string) => drafts[key] ?? '';

  /* Contagens a partir do que está no ecrã: os campos fixos vêm dos rascunhos
     (mudam antes de gravar), os personalizados do servidor (gravam ao sair). */
  const isFilled = (key: string) => d(key).trim() !== '';
  const contatoCount = CONTATO_KEYS.filter(isFilled).length;
  const socialCount = SOCIAL_KEYS.filter(isFilled).length;
  const openDays = parseDays(d('horario')).filter(day => !day.closed).length;

  const activeCount = fields.filter(f => {
    if (!f.enabled) return false;
    const v = SIMPLE_SET.has(f.field_key) ? (drafts[f.field_key] ?? '') : (f.value ?? '');
    return v.trim() !== '';
  }).length;

  if (loading) {
    return (
      <div style={{ padding: '20px 0', color: 'var(--o-dim)', fontSize: 'var(--o-fs-base)' }}>
        Carregando…
      </div>
    );
  }

  return (
    <div>
      {/* Cabeçalho */}
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)', maxWidth: '68ch', lineHeight: 'var(--o-lh-body)' }}>
          Informações disponíveis para o agente em qualquer fase do funil. Apenas campos preenchidos são injetados no prompt.
        </div>
        {activeCount > 0 && (
          <div className="o-status-pill" style={{ marginTop: 10 }}>
            <Check size={12} aria-hidden="true" />
            {activeCount} campo{activeCount !== 1 ? 's' : ''} no prompt
          </div>
        )}
      </div>

      {/* CONTATO */}
      <div style={{ marginBottom: 28 }}>
        <GroupHeader title="Contato" count={`${contatoCount} de ${CONTATO_KEYS.length}`} />
        <SimpleField
          fieldKey="telefone"
          label="Telefone"
          value={d('telefone')}
          inputType="tel"
          placeholder="+351 912 345 678"
          onChange={val => setDraft('telefone', val)}
        />
        <SimpleField
          fieldKey="email"
          label="E-mail"
          value={d('email')}
          inputType="email"
          placeholder="contato@exemplo.com"
          onChange={val => setDraft('email', val)}
        />
        <SimpleField
          fieldKey="website"
          label="Website"
          value={d('website')}
          inputType="url"
          placeholder="https://exemplo.com"
          onChange={val => setDraft('website', val)}
        />
        <SimpleField
          fieldKey="whatsapp"
          label="WhatsApp"
          value={d('whatsapp')}
          inputType="tel"
          placeholder="+351 912 345 678"
          onChange={val => setDraft('whatsapp', val)}
        />
      </div>

      {/* LOCALIZAÇÃO */}
      <div style={{ marginBottom: 28 }}>
        <GroupHeader title="Localização" />
        <SimpleField
          fieldKey="endereco"
          label="Endereço"
          value={d('endereco')}
          placeholder="Rua Exemplo, 123 — Cidade"
          onChange={val => setDraft('endereco', val)}
          multiline
        />
      </div>

      {/* HORÁRIO */}
      <div style={{ marginBottom: 28 }}>
        <GroupHeader
          title="Horário de funcionamento"
          count={`${openDays} ${openDays === 1 ? 'dia aberto' : 'dias abertos'}`}
        />
        <HoursEditor
          value={getField('horario')?.value ?? ''}
          onSave={handleSaveHorario}
          onChange={val => setDraft('horario', val)}
        />
      </div>

      {/* REDES SOCIAIS (colapsável) */}
      <div style={{ marginBottom: 28 }}>
        <GroupHeader
          title="Redes sociais"
          count={`${socialCount} de ${SOCIAL_KEYS.length}`}
          collapsible
          expanded={showSocial}
          onToggle={() => setShowSocial(s => !s)}
        />
        {showSocial && (
          <>
            <SimpleField fieldKey="instagram" label="Instagram" value={d('instagram')} placeholder="@usuario" onChange={val => setDraft('instagram', val)} />
            <SimpleField fieldKey="facebook"  label="Facebook"  value={d('facebook')}  placeholder="facebook.com/pagina" onChange={val => setDraft('facebook', val)} />
            <SimpleField fieldKey="youtube"   label="YouTube"   value={d('youtube')}   placeholder="youtube.com/@canal" onChange={val => setDraft('youtube', val)} />
          </>
        )}
      </div>

      {/* CAMPOS PERSONALIZADOS */}
      <div style={{ marginBottom: 28 }}>
        <GroupHeader
          title="Campos personalizados"
          count={customFields.length > 0
            ? `${customFields.length} ${customFields.length === 1 ? 'campo' : 'campos'}`
            : undefined}
          action={
            <button
              type="button"
              className="o-btn"
              style={smallBtnStyle}
              onClick={() => setShowAddModal(true)}
            >
              Adicionar
            </button>
          }
        />
        {customFields.length === 0 ? (
          <div
            style={{
              fontSize: 'var(--o-fs-sm)', color: 'var(--o-dim)', maxWidth: COL,
              lineHeight: 'var(--o-lh-body)', paddingBottom: 4,
            }}
          >
            Nada aqui ainda. Adicione o que mais o agente deva saber — um link de
            agendamento, um cupom, uma condição de entrega.
          </div>
        ) : (
          customFields.map(f => (
            <CustomFieldRow
              key={f.id}
              field={f}
              onSave={handleUpdateCustom}
              onDelete={handleDeleteCustom}
            />
          ))
        )}
      </div>

      {/* BOTÃO DE SALVAR — só aparece quando há alterações pendentes ou feedback */}
      {(isDirty || saving || savedAt || saveError) && (
        <div style={{ marginTop: 4, marginBottom: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
          {(isDirty || saving) && (
            <button className="o-btn o-btn-primary" onClick={handleSaveAll} disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar informações'}
            </button>
          )}
          {savedAt && !isDirty && (
            <span style={{ fontFamily: PLEX, fontSize: 'var(--o-fs-sm)', color: 'var(--o-active)' }}>
              Salvo às {savedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {saveError && (
            <span style={{ fontFamily: PLEX, fontSize: 'var(--o-fs-sm)', color: 'var(--o-hot)' }}>{saveError}</span>
          )}
        </div>
      )}

      {showAddModal && (
        <AddCustomModal
          onClose={() => setShowAddModal(false)}
          onAdd={handleAddCustom}
        />
      )}
    </div>
  );
}
