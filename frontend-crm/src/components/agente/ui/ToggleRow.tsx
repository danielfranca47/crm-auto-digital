export interface ToggleRowProps {
  /** O que o interruptor liga, escrito como estado e não como ordem. */
  label: string;
  /** O que muda no comportamento do agente quando está ligado. */
  desc: string;
  value: boolean;
  onChange: (v: boolean) => void;
}

/** Interruptor para um campo booleano. Use em vez de caixa de seleção crua. */
export function ToggleRow({ label, desc, value, onChange }: ToggleRowProps) {
  return (
    <div className="o-toggle-row">
      <div>
        <div style={{ fontSize: 'var(--o-fs-base)', fontWeight: 500, color: 'var(--o-text)' }}>{label}</div>
        <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', marginTop: 2, lineHeight: 1.5 }}>{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        /* O campo chega do backend como 0/1; aria-checked só aceita true/false. */
        aria-checked={!!value}
        aria-label={label}
        className={`o-toggle ${value ? 'on' : ''}`}
        onClick={() => onChange(!value)}
      />
    </div>
  );
}
