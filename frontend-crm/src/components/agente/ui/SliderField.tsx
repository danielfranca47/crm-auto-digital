export interface SliderFieldProps {
  /** Rótulo acima do slider. Vazio esconde o rótulo. */
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** Transforma o número no texto com unidade que o utilizador lê. */
  format: (v: number) => string;
  onChange: (v: number) => void;
  /** Largura reservada ao valor, para o slider não saltar ao mudar de texto. */
  valueWidth?: number;
}

/** Número dentro de um intervalo conhecido, sempre mostrado com a unidade. */
export function SliderField({
  label, value, min, max, step, format, onChange, valueWidth = 48,
}: SliderFieldProps) {
  return (
    <div className="o-field">
      {label && <label className="o-field-label">{label}</label>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <input
          type="range" className="o-slider"
          min={min} max={max} step={step} value={value}
          aria-label={label || undefined}
          onChange={e => onChange(Number(e.target.value))}
        />
        <span
          className="font-data-orion"
          style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-text)', minWidth: valueWidth, textAlign: 'right' }}
        >
          {format(value)}
        </span>
      </div>
    </div>
  );
}
