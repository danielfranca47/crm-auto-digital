import { useState } from 'react';
import type { CSSProperties } from 'react';
import { EditCard, DrawerBase, ToggleRow, SliderField, SectionHeader, preview } from './ui';
import type { AgentConfig } from '@/types/agente';

interface CamadaFollowupProps {
  config: AgentConfig;
  onUpdate: (partial: Partial<AgentConfig>) => void;
}

// ─── Leitura dos formatos gravados (não mudam: CSV de minutos e "HH:MM-HH:MM") ─

/** "60,1440,4320" → "1h · 1 dia · 3 dias". Devolve null quando o texto não é válido. */
function describeCadence(csv: string): string | null {
  const parts = (csv || '').split(',').map(s => s.trim()).filter(Boolean);
  const nums = parts.map(Number);
  if (!nums.length || nums.some(n => !Number.isFinite(n) || n <= 0)) return null;
  return nums
    .map(min => {
      if (min < 60) return `${min}min`;
      if (min < 1440) return `${Math.round(min / 60)}h`;
      const d = Math.round(min / 1440);
      return `${d} dia${d === 1 ? '' : 's'}`;
    })
    .join(' · ');
}

/** "08:00-20:00" → ["08:00", "20:00"]. Devolve null quando o texto não é válido. */
function parseWindow(v: string): [string, string] | null {
  const m = /^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/.exec(v || '');
  if (!m) return null;
  const pad = (t: string) => (t.length === 4 ? `0${t}` : t);
  return [pad(m[1]), pad(m[2])];
}

// ─── Drawer: Cadência e tentativas ────────────────────────────
function DrawerFollowupAvancado({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const janela = parseWindow(config.followup_allowed_hours);
  const [maxAttempts, setMaxAttempts] = useState(config.followup_max_attempts);
  const [firstOffset, setFirstOffset] = useState(config.followup_first_offset);
  const [cadence, setCadence]         = useState(config.followup_cadence);
  const [start, setStart]             = useState(janela ? janela[0] : '');
  const [end, setEnd]                 = useState(janela ? janela[1] : '');
  const [cadenceError, setCadenceError] = useState<string | null>(null);

  function validateCadence(v: string) {
    setCadence(v);
    const parts = v.split(',').map(s => s.trim());
    if (parts.some(p => isNaN(Number(p)) || Number(p) <= 0)) {
      setCadenceError('Formato inválido — use números separados por vírgula. Ex: 60,1440,4320');
    } else {
      setCadenceError(null);
    }
  }

  const cadencePreview = describeCadence(cadence);

  return (
    <DrawerBase title="Cadência e tentativas" sub="Quantas mensagens o agente envia, com que intervalo e dentro de que horário" onClose={onClose}
      saveDisabled={!start || !end || !!cadenceError}
      onSave={() => onSave({ followup_max_attempts: maxAttempts, followup_first_offset: firstOffset, followup_cadence: cadence, followup_allowed_hours: `${start}-${end}` })}>
      <SliderField label="Máx. tentativas de follow-up" value={maxAttempts} min={1} max={10} step={1} format={v => String(v)} onChange={setMaxAttempts} />
      <SliderField label="Primeiro offset (minutos após silêncio)" value={firstOffset} min={5} max={1440} step={5} format={v => v < 60 ? `${v}min` : `${Math.round(v/60)}h`} onChange={setFirstOffset} />
      <div className="o-field">
        <label className="o-field-label">Cadência completa</label>
        <div className="o-field-hint">Minutos de silêncio até cada tentativa, separados por vírgula. Ex: 60,1440,4320</div>
        <input
          className={`o-input${cadenceError ? ' o-input-error' : ''}`}
          value={cadence}
          inputMode="numeric"
          onChange={e => validateCadence(e.target.value)}
          placeholder="60,1440,4320"
        />
        {cadenceError
          ? <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-hot)', marginTop: 4 }}>{cadenceError}</div>
          : cadencePreview && <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', marginTop: 4 }}>{cadencePreview} depois do silêncio</div>}
      </div>
      <div className="o-field">
        <label className="o-field-label">Horário permitido para enviar</label>
        <div className="o-field-hint">Fuso horário: {config.timezone}, o configurado na Camada 1. Fora desta janela, a mensagem espera pela abertura seguinte.</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="time" className="o-input" style={{ width: 110 }} value={start} onChange={e => setStart(e.target.value)} />
          <span style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)' }}>até</span>
          <input type="time" className="o-input" style={{ width: 110 }} value={end} onChange={e => setEnd(e.target.value)} />
        </div>
      </div>
    </DrawerBase>
  );
}

// ─── Drawer: Lembrete de reunião (ao lead) ────────────────────
function DrawerLembretes({ h1, h2, onSave, onClose }: {
  h1: number; h2: number; onSave: (h1: number, h2: number) => void; onClose: () => void;
}) {
  const [localH1, setH1] = useState(h1);
  const [localH2, setH2] = useState(h2);
  return (
    <DrawerBase title="Lembretes de reunião" sub="Mensagens automáticas enviadas antes da reunião agendada" onClose={onClose} onSave={() => onSave(localH1, localH2)}>
      <SliderField label="1º lembrete — horas antes" value={localH1} min={1} max={72} step={1} format={v => `${v}h antes`} onChange={setH1} />
      <SliderField label="2º lembrete — horas antes" value={localH2} min={1} max={24} step={1} format={v => `${v}h antes`} onChange={setH2} />
      <div className="o-alert" style={{ marginTop: 12, padding: '10px 12px', background: 'var(--o-b0)', borderRadius: 4, border: '1px solid var(--o-b1)', display: 'flex', gap: 8, fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)' }}>
        <span style={{ flexShrink: 0 }}>ℹ</span>
        <span>Os lembretes são enviados pelo WhatsApp conectado ao agente no horário configurado. O fuso horário é o definido na Camada 1.</span>
      </div>
    </DrawerBase>
  );
}

// ─── Drawer: Follow-up automático (gatilho por inatividade) ───────────────
function DrawerFollowupAutomatico({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [enabled, setEnabled] = useState(config.followup_auto_trigger_enabled);
  const [days, setDays] = useState(config.followup_auto_trigger_inactivity_days);

  return (
    <DrawerBase title="Follow-up automático" sub="Inicia o follow-up sozinho quando o lead fica em silêncio" onClose={onClose}
      onSave={() => onSave({ followup_auto_trigger_enabled: enabled, followup_auto_trigger_inactivity_days: days })}>
      <ToggleRow
        label="Ativar disparo automático"
        desc="Sem isto, o follow-up só começa quando você arrasta o card manualmente para a coluna Follow-up"
        value={enabled}
        onChange={setEnabled}
      />
      <SliderField label="Dias de silêncio antes de disparar" value={days} min={1} max={14} step={1} format={v => `${v} dia${v === 1 ? '' : 's'}`} onChange={setDays} />
    </DrawerBase>
  );
}

// ─── Drawer: Check-in automático de clientes (client-list) ────────────────
function DrawerFollowupCheckin({ config, onSave, onClose }: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const [enabled, setEnabled] = useState(config.followup_checkin_auto_trigger_enabled);
  const [days, setDays] = useState(config.followup_checkin_inactivity_days);
  const [instructions, setInstructions] = useState(config.followup_checkin_instructions ?? '');

  return (
    <DrawerBase title="Check-in automático de clientes" sub="Envia um check-in sem pressão de venda quando um cliente (Lista de Clientes) fica inativo" onClose={onClose}
      onSave={() => onSave({
        followup_checkin_auto_trigger_enabled: enabled,
        followup_checkin_inactivity_days: days,
        followup_checkin_instructions: instructions.trim() || null,
      })}>
      <ToggleRow
        label="Ativar check-in automático"
        desc="Sem isto, clientes que já compraram (Lista de Clientes) nunca recebem contato automático depois disso"
        value={enabled}
        onChange={setEnabled}
      />
      <SliderField label="Dias de inatividade antes de disparar" value={days} min={7} max={90} step={1} format={v => `${v} dia${v === 1 ? '' : 's'}`} onChange={setDays} />
      <div className="o-field">
        <label className="o-field-label">Instrução personalizada (opcional)</label>
        <div className="o-field-hint">Deixar vazio usa o tom padrão: agradecer por ser cliente, sem pressão de venda, perguntar se quer agendar a próxima sessão.</div>
        <textarea className="o-textarea" rows={3}
          value={instructions} onChange={e => setInstructions(e.target.value)}
          placeholder="Ex.: mencionar sempre o nome do serviço/pacote que o cliente comprou."
        />
      </div>
    </DrawerBase>
  );
}

// ─── Drawer: Follow-up goal instructions (Agente 1) ──────────────────────────
function DrawerFollowupGoalInstructions({
  config, onSave, onClose,
}: { config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void }) {
  const goals = [
    { key: 'advance_closing', label: 'Avançar fechamento', hint: 'Lead saiu quente ou morno e o objetivo é fechar.' },
    { key: 'nurture', label: 'Nutrir relacionamento', hint: 'Lead precisa de mais tempo — sem pressão comercial.' },
    { key: 'reschedule_conversation', label: 'Reagendar conversa', hint: 'Reunião não aconteceu ou lead pediu recontato.' },
  ] as const;
  const init = config.followup_goal_instructions ?? {};
  const [vals, setVals] = useState<Record<string, string>>({
    advance_closing: init.advance_closing ?? '',
    nurture: init.nurture ?? '',
    reschedule_conversation: init.reschedule_conversation ?? '',
  });
  function handleSave() {
    const result: Record<string, string> = {};
    for (const { key } of goals) { if (vals[key].trim()) result[key] = vals[key].trim(); }
    onSave({ followup_goal_instructions: Object.keys(result).length ? result : null });
  }
  return (
    <DrawerBase title="Instrução por objetivo de follow-up" sub="Agente 1 — personaliza a abordagem conforme o objetivo escolhido no modal de transição" onClose={onClose} onSave={handleSave}>
      {goals.map(({ key, label, hint }) => (
        <div key={key} className="o-field">
          <label className="o-field-label">{label}</label>
          <div className="o-field-hint">{hint}</div>
          <textarea className="o-textarea" rows={3}
            value={vals[key]} onChange={e => setVals(v => ({ ...v, [key]: e.target.value }))}
            placeholder="Deixar vazio usa o comportamento padrão do agente."
          />
        </div>
      ))}
    </DrawerBase>
  );
}

// ─── Drawer: Cart recovery attempt instructions (Agente 2) ────────────────────
function DrawerCartRecoveryAttempts({
  config, onSave, onClose,
}: { config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void }) {
  const defaults = [
    { label: '1ª tentativa', hint: 'Padrão: lembrete neutro — pedido reservado, sem pressão.' },
    { label: '2ª tentativa', hint: 'Padrão: reforçar benefício e antecipar a objeção mais comum.' },
    { label: '3ª tentativa', hint: 'Padrão: urgência máxima — oferta expira hoje, convite direto.' },
  ];
  const init = config.cart_recovery_attempt_instructions ?? [null, null, null];
  const [vals, setVals] = useState<[string, string, string]>([
    init[0] ?? '', init[1] ?? '', init[2] ?? '',
  ]);
  function handleSave() {
    const result: [string | null, string | null, string | null] = [
      vals[0].trim() || null, vals[1].trim() || null, vals[2].trim() || null,
    ];
    onSave({ cart_recovery_attempt_instructions: result.some(Boolean) ? result : null });
  }
  return (
    <DrawerBase title="Instrução por tentativa — recuperação de carrinho" sub="Agente 2 — personaliza o que o bot diz em cada tentativa de recuperação" onClose={onClose} onSave={handleSave}>
      {defaults.map(({ label, hint }, i) => (
        <div key={i} className="o-field">
          <label className="o-field-label">{label}</label>
          <div className="o-field-hint">{hint}</div>
          <textarea className="o-textarea" rows={3}
            value={vals[i]} onChange={e => setVals(prev => { const n = [...prev] as [string,string,string]; n[i] = e.target.value; return n; })}
            placeholder="Deixar vazio usa o comportamento padrão do agente."
          />
        </div>
      ))}
    </DrawerBase>
  );
}

// ─── Drawer: Follow-up outcome instructions (Agente 3) ────────────────────────
function DrawerFollowupOutcomeInstructions({
  config, onSave, onClose,
}: { config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void }) {
  const outcomes = [
    { key: 'interested_not_closed', label: 'Interessado, mas não fechou', hint: 'Padrão: retomar contexto, remover objeção, propor nova data.' },
    { key: 'reschedule_needed', label: 'Precisa remarcar', hint: 'Padrão: oferecer 2 ou 3 horários diretamente, pergunta fechada.' },
    { key: 'converted', label: 'Convertido', hint: 'Padrão: boas-vindas, confirmar próximo passo, link de pagamento.' },
  ] as const;
  const init = config.followup_outcome_instructions ?? {};
  const [vals, setVals] = useState<Record<string, string>>({
    interested_not_closed: init.interested_not_closed ?? '',
    reschedule_needed: init.reschedule_needed ?? '',
    converted: init.converted ?? '',
  });
  function handleSave() {
    const result: Record<string, string> = {};
    for (const { key } of outcomes) { if (vals[key].trim()) result[key] = vals[key].trim(); }
    onSave({ followup_outcome_instructions: Object.keys(result).length ? result : null });
  }
  return (
    <DrawerBase title="Instrução por resultado da sessão" sub="Agente 3 — personaliza o que o bot diz conforme o resultado da sessão" onClose={onClose} onSave={handleSave}>
      {outcomes.map(({ key, label, hint }) => (
        <div key={key} className="o-field">
          <label className="o-field-label">{label}</label>
          <div className="o-field-hint">{hint}</div>
          <textarea className="o-textarea" rows={3}
            value={vals[key]} onChange={e => setVals(v => ({ ...v, [key]: e.target.value }))}
            placeholder="Deixar vazio usa o comportamento padrão do agente."
          />
        </div>
      ))}
    </DrawerBase>
  );
}

// ─── Drawer: Instrução genérica de follow-up por template ─────────────────────
function DrawerFollowUpInstructions({
  config, onSave, onClose,
}: {
  config: AgentConfig; onSave: (v: Partial<AgentConfig>) => void; onClose: () => void;
}) {
  const isCloser = config.template_key?.includes('closer');
  const isHybrid = config.template_key?.includes('hybrid');
  const fieldKey = isCloser
    ? 'followup_recovery_instructions'
    : isHybrid
    ? 'followup_postsession_instructions'
    : 'followup_sdr_instructions';
  const title = isCloser
    ? 'Instrução de recuperação de carrinho'
    : isHybrid
    ? 'Instrução de follow-up pós-sessão'
    : 'Instrução de follow-up pós-reunião';
  const hint = isCloser
    ? 'O bot já sabe em que tentativa está — pode referenciar isso.'
    : isHybrid
    ? 'O bot já conhece o resultado da sessão: interessado mas não fechou, remarcação, ou convertido.'
    : 'O bot já conhece o resultado da reunião (quente, morno ou frio) e o objetivo escolhido.';
  const [value, setValue] = useState<string>(config[fieldKey] ?? '');
  return (
    <DrawerBase title={title} sub="Personalização do negócio — injetada antes das regras genéricas" onClose={onClose}
      onSave={() => onSave({ [fieldKey]: value || null } as Partial<AgentConfig>)}>
      <div className="o-field">
        <label className="o-field-label">{title}</label>
        <div className="o-field-hint">{hint} Deixar vazio usa o comportamento padrão do agente.</div>
        <textarea
          className="o-textarea"
          rows={6}
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="Ex.: Nunca mencione preço — isso é papel do humano. Quando o lead estiver morno, referencie o caso do cliente X..."
        />
      </div>
    </DrawerBase>
  );
}

type DrawerKey =
  | 'lembretes'
  | 'followup_avancado'
  | 'followup_auto'
  | 'followup_checkin'
  | 'followup_instrucoes'
  | 'followup_goal_instrs'
  | 'cart_recovery_attempts'
  | 'followup_outcome_instrs'
  | null;

const GRID: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 24 };

export function CamadaFollowup({ config, onUpdate }: CamadaFollowupProps) {
  const [drawer, setDrawer] = useState<DrawerKey>(null);

  const isScheduleMode = config.agent_mode !== 'direto' && config.agent_mode !== 'closer';
  const isCloserAgent = config.template_key?.includes('closer');
  const isHybridAgent = config.template_key?.includes('hybrid');
  const fuInstrValue = isCloserAgent
    ? config.followup_recovery_instructions
    : isHybridAgent
    ? config.followup_postsession_instructions
    : config.followup_sdr_instructions;
  const fuInstrLabel = isCloserAgent
    ? 'Recuperação de carrinho'
    : isHybridAgent
    ? 'Pós-sessão'
    : 'Pós-reunião';

  const janela = parseWindow(config.followup_allowed_hours);
  const cadencia = describeCadence(config.followup_cadence);
  const nurtureOn = config.nurture_vs_discard_rule === 'nurture';

  return (
    <>
      <SectionHeader title="Quando o agente envia" />
      <div style={GRID}>
        {isScheduleMode && (
          <EditCard
            label="Lembretes de reunião"
            value={`${config.appointment_reminder_h1}h e ${config.appointment_reminder_h2}h antes`}
            sub="Mensagens enviadas ao lead antes da reunião agendada"
            onClick={() => setDrawer('lembretes')}
          />
        )}
        {!isCloserAgent && (
          <EditCard
            label="Follow-up automático"
            value={config.followup_auto_trigger_enabled ? `Ativo · ${config.followup_auto_trigger_inactivity_days} dia(s) de silêncio` : 'Desativado'}
            sub="Dispara sozinho quando o lead fica em silêncio em Apresentação"
            onClick={() => setDrawer('followup_auto')}
            status={config.followup_auto_trigger_enabled ? 'ok' : undefined}
            help="Desativado, o follow-up só começa quando alguém arrasta o card para a coluna Follow-up."
          />
        )}
        {!isCloserAgent && (
          <EditCard
            label="Check-in de clientes"
            value={config.followup_checkin_auto_trigger_enabled ? `Ativo · ${config.followup_checkin_inactivity_days} dia(s) de inatividade` : 'Desativado'}
            sub="Reengaja clientes da Lista de Clientes que ficaram inativos"
            onClick={() => setDrawer('followup_checkin')}
            status={config.followup_checkin_auto_trigger_enabled ? 'ok' : undefined}
            help="Tom de relacionamento, nunca de venda nova."
          />
        )}
        <EditCard
          label="Cadência e tentativas"
          value={cadencia ? `${cadencia} depois do silêncio` : 'Cadência por configurar'}
          sub={`Máx. ${config.followup_max_attempts} tentativas · ${janela ? `envia entre ${janela[0]} e ${janela[1]}` : 'janela de envio por definir'}`}
          status={cadencia && janela ? undefined : 'warn'}
          onClick={() => setDrawer('followup_avancado')}
          help="Esgotadas as tentativas, o lead é arquivado."
        />
        <div className="o-edit-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div className="font-data-orion o-card-label">Leads abaixo do score mínimo</div>
            <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', fontWeight: 300 }}>
              O score mínimo é o da Camada 2 · Qualificação.
            </div>
          </div>
          <ToggleRow
            label={nurtureOn ? 'Continuam em nutrição' : 'Arquivados de imediato'}
            desc="Ligado, o lead continua a receber follow-up e pode avançar mais tarde."
            value={nurtureOn}
            onChange={v => onUpdate({ nurture_vs_discard_rule: v ? 'nurture' : 'discard' })}
          />
        </div>
      </div>

      <SectionHeader title="O que o agente diz" />
      <div style={GRID}>
        <EditCard
          label={`Instrução de follow-up · ${fuInstrLabel}`}
          value={preview(fuInstrValue, 'Não configurado (usa padrão do agente)', 60)}
          sub="Texto livre que entra no prompt antes das regras genéricas"
          onClick={() => setDrawer('followup_instrucoes')}
          status={fuInstrValue ? 'ok' : undefined}
        />
        {!isCloserAgent && !isHybridAgent && (
          <EditCard
            label="Instrução por objetivo · Pós-reunião"
            value={config.followup_goal_instructions
              ? `${Object.keys(config.followup_goal_instructions).length} objetivo(s) configurado(s)`
              : 'Não configurado (usa padrão do agente)'}
            sub="Avançar fechamento, nutrir ou reagendar — um texto para cada"
            onClick={() => setDrawer('followup_goal_instrs')}
            status={config.followup_goal_instructions ? 'ok' : undefined}
          />
        )}
        {isCloserAgent && (
          <EditCard
            label="Instrução por tentativa · Carrinho"
            value={config.cart_recovery_attempt_instructions?.some(Boolean)
              ? `${config.cart_recovery_attempt_instructions.filter(Boolean).length} tentativa(s) personalizada(s)`
              : 'Não configurado (usa padrão do agente)'}
            sub="Lembrete, benefício e urgência — um texto para cada tentativa"
            onClick={() => setDrawer('cart_recovery_attempts')}
            status={config.cart_recovery_attempt_instructions?.some(Boolean) ? 'ok' : undefined}
          />
        )}
        {isHybridAgent && (
          <EditCard
            label="Instrução por resultado · Pós-sessão"
            value={config.followup_outcome_instructions
              ? `${Object.keys(config.followup_outcome_instructions).length} resultado(s) configurado(s)`
              : 'Não configurado (usa padrão do agente)'}
            sub="Interessado, precisa remarcar ou convertido — um texto para cada"
            onClick={() => setDrawer('followup_outcome_instrs')}
            status={config.followup_outcome_instructions ? 'ok' : undefined}
          />
        )}
      </div>

      {/* Drawers */}
      {drawer === 'lembretes' && (
        <DrawerLembretes
          h1={config.appointment_reminder_h1}
          h2={config.appointment_reminder_h2}
          onClose={() => setDrawer(null)}
          onSave={(h1, h2) => { onUpdate({ appointment_reminder_h1: h1, appointment_reminder_h2: h2 }); setDrawer(null); }}
        />
      )}
      {drawer === 'followup_avancado'      && <DrawerFollowupAvancado            config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'followup_auto'          && <DrawerFollowupAutomatico          config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'followup_checkin'       && <DrawerFollowupCheckin             config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'followup_instrucoes'    && <DrawerFollowUpInstructions        config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'followup_goal_instrs'   && <DrawerFollowupGoalInstructions    config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'cart_recovery_attempts' && <DrawerCartRecoveryAttempts        config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
      {drawer === 'followup_outcome_instrs'&& <DrawerFollowupOutcomeInstructions config={config} onClose={() => setDrawer(null)} onSave={v => { onUpdate(v); setDrawer(null); }} />}
    </>
  );
}
