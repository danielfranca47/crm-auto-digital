import type { CSSProperties, ReactNode } from 'react';

export interface SectionHeaderProps {
  /** Nome do grupo de campos. Só use quando agrupa mais do que um card. */
  title: string;
  /** Contagem, percentagem ou estado do grupo, alinhado à direita. */
  aside?: ReactNode;
  /**
   * Marca visual do grupo, antes do título. Só quando esse glifo identifica o
   * grupo também noutro sítio do ecrã — ex.: o ícone de uma camada, que é o
   * mesmo da barra de navegação. Um ícone que só aparece aqui é decoração.
   */
  icon?: ReactNode;
  style?: CSSProperties;
}

/** Cabeçalho de um grupo de campos dentro de uma camada. */
export function SectionHeader({ title, aside, icon, style }: SectionHeaderProps) {
  return (
    <div className="o-section-hdr" style={style}>
      {/* O .o-section-hdr alinha pela linha de base, que deixaria o ícone
          descaído: o título e o ícone alinham entre si pelo centro. */}
      <span
        className="font-data-orion o-eyebrow"
        style={icon ? { display: 'flex', alignItems: 'center', gap: 9 } : undefined}
      >
        {icon}
        {title}
      </span>
      {aside}
    </div>
  );
}

/** Tom do selo de estado ao lado do titulo da seccao. */
export type SectionTagTone = 'ok' | 'warn' | 'hot';

const TAG_CLASS: Record<SectionTagTone, string> = {
  ok: 'o-badge-ok',
  warn: 'o-badge-warn',
  hot: 'o-badge-miss',
};

/**
 * Contagem/estado ao lado de um `SectionHeader`, com o mesmo selo cheio dos
 * cards. Sem `tone` fica neutro (contagens); com `tone` ganha a cor do estado
 * — so passar quando reflete o estado real do grupo, nunca fixo.
 */
export function SectionTag({ children, tone }: { children: ReactNode; tone?: SectionTagTone }) {
  return (
    <span className={`o-badge ${tone ? TAG_CLASS[tone] : 'o-badge-neutral'}`}>
      {children}
    </span>
  );
}
