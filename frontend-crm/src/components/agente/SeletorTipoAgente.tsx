import { AGENT_PRESETS, getActivePreset } from '@/types/agente';

/**
 * Escolha do tipo de agente — os três presets de `AGENT_PRESETS`.
 *
 * Vive à parte por ser usado em dois sítios: a Camada 1, onde é um campo entre
 * outros, e o primeiro passo do Resumo, onde é a única coisa a fazer. Uma cópia
 * local em cada um deixaria os dois a divergir à primeira alteração.
 *
 * Não grava nada: devolve a escolha ao painel, que a põe no rascunho. Quem
 * publica é o `DraftBanner` da página, como em todos os outros campos.
 */
export interface SeletorTipoAgenteProps {
  /** `template_key` actual. Vazio = nenhum escolhido: nenhum cartão fica marcado. */
  templateKey: string;
  /** `agent_mode` actual — entra no par que identifica o preset activo. */
  agentMode: string;
  /** Recebe o par a aplicar ao rascunho. */
  onSelect: (patch: { template_key: string; agent_mode: string }) => void;
  /** Rótulo por cima da lista. */
  label?: string;
  /** Margem inferior do bloco, para o chamador encaixar no seu espaçamento. */
  marginBottom?: number;
}

export function SeletorTipoAgente({
  templateKey, agentMode, onSelect, label = 'Tipo de agente', marginBottom = 24,
}: SeletorTipoAgenteProps) {
  // Devolve `null` para uma combinação que não é preset — e para a string vazia
  // de uma conta nova. Em qualquer dos casos nenhum cartão fica marcado, que é
  // o correcto: marcar um seria inventar uma escolha que ninguém fez.
  const activePreset = getActivePreset(templateKey, agentMode);

  return (
    <div style={{ marginBottom }}>
      <div className="font-data-orion" style={{ fontSize: 'var(--o-fs-xs)', color: 'var(--o-sub)', marginBottom: 12 }}>
        {label}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {AGENT_PRESETS.map(preset => {
          const selected = activePreset?.key === preset.key;
          return (
            <button
              key={preset.key}
              onClick={() => onSelect({ template_key: preset.template_key, agent_mode: preset.agent_mode })}
              style={{
                width: '100%',
                textAlign: 'left',
                background: selected ? 'var(--o-act-dim)' : 'var(--o-s1)',
                border: `1.5px solid ${selected ? 'var(--o-active)' : 'var(--o-b1)'}`,
                borderRadius: 12,
                padding: '14px 16px',
                cursor: 'pointer',
                transition: 'border-color 0.15s, background 0.15s',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 'var(--o-fs-xs)', color: 'var(--o-sub)', marginBottom: 2, letterSpacing: 0.5 }}>{preset.chip}</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--o-text)', marginBottom: 1 }}>{preset.title}</div>
                <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', marginBottom: 6, fontWeight: 300 }}>{preset.subtitle}</div>
                <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-text)', lineHeight: 1.5, marginBottom: 8 }}>{preset.desc}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {preset.useCases.map(uc => (
                    <span key={uc} style={{ fontSize: 'var(--o-fs-xs)', background: 'var(--o-s3)', borderRadius: 6, padding: '2px 8px', color: 'var(--o-sub)' }}>{uc}</span>
                  ))}
                </div>
              </div>
              <div style={{
                width: 18, height: 18, borderRadius: '50%', flexShrink: 0, marginTop: 2,
                border: `2px solid ${selected ? 'var(--o-active)' : 'var(--o-b1)'}`,
                background: selected ? 'var(--o-active)' : 'transparent',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {/* O ponto era `#fff`. Uma cor literal não sabe em que tema está:
                    sobre o `--o-active` do tema escuro (menta clara) ficava quase
                    invisível. `--o-bg` é escuro no tema escuro e claro no claro,
                    por isso contrasta com o verde nos dois. */}
                {selected && <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--o-bg)' }} />}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
