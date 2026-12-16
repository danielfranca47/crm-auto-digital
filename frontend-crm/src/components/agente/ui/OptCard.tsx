export interface OptCardProps {
  selected: boolean;
  onClick: () => void;
  /** Nome da opção. */
  label: string;
  /** O que acontece ao escolher esta opção. */
  desc: string;
  /** Nota secundária, em itálico — ex.: "recomendado para alto ticket". */
  sub?: string;
}

/** Uma opção numa lista de escolha única. Use em vez de radio button cru. */
export function OptCard({ selected, onClick, label, desc, sub }: OptCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      className={`o-opt-card ${selected ? 'selected' : ''}`}
      onClick={onClick}
    >
      <div style={{
        width: 16, height: 16, borderRadius: '50%', flexShrink: 0, marginTop: 2,
        border: `2px solid ${selected ? 'var(--o-active)' : 'var(--o-b1)'}`,
        background: selected ? 'var(--o-active)' : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {selected && <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff' }} />}
      </div>
      <div>
        <div style={{ fontSize: 'var(--o-fs-base)', fontWeight: 500, marginBottom: 3, color: 'var(--o-text)' }}>{label}</div>
        <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', lineHeight: 1.55 }}>{desc}</div>
        {sub && <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-dim)', marginTop: 4, fontStyle: 'italic' }}>{sub}</div>}
      </div>
    </button>
  );
}
