import type { CSSProperties, ReactNode } from 'react';

export interface SectionHeaderProps {
  /** Nome do grupo de campos. Só use quando agrupa mais do que um card. */
  title: string;
  /** Contagem, percentagem ou estado do grupo, alinhado à direita. */
  aside?: ReactNode;
  style?: CSSProperties;
}

/** Cabeçalho de um grupo de campos dentro de uma camada. */
export function SectionHeader({ title, aside, style }: SectionHeaderProps) {
  return (
    <div className="o-section-hdr" style={style}>
      <span className="font-data-orion o-eyebrow">{title}</span>
      {aside}
    </div>
  );
}

/** Contagem/estado ao lado de um `SectionHeader`, com a moldura fina do Orion. */
export function SectionTag({ children, tone }: { children: ReactNode; tone?: 'hot' }) {
  return (
    <span
      className="font-data-orion"
      style={{
        fontSize: 'var(--o-fs-xs)',
        padding: '2px 8px',
        borderRadius: 2,
        border: `1px solid ${tone === 'hot' ? 'var(--o-hot-b)' : 'var(--o-b1)'}`,
        color: tone === 'hot' ? 'var(--o-hot)' : 'var(--o-dim)',
      }}
    >
      {children}
    </span>
  );
}
