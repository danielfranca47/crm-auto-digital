import { KNOWLEDGE_IMPORTANCE_LABELS, type KnowledgeCategory } from '@/types/agente';

export type KnowledgeImportance = KnowledgeCategory['importance'];

/**
 * Cada grau de importância tem a sua própria cor, e é sempre a mesma em todos
 * os ecrãs: vermelho (`o-badge-miss`) para o que falta mesmo, âmbar
 * (`o-badge-warn`) para o recomendado, azul (`o-badge-cold`) para o opcional.
 * As classes vêm do `orion.css` — não repetir os tokens em linha.
 */
const IMPORTANCE_CLASS: Record<KnowledgeImportance, string> = {
  critical:    'o-badge-miss',
  recommended: 'o-badge-warn',
  optional:    'o-badge-cold',
};

/** Selo do grau de importância de uma categoria de conhecimento. */
export function ImportanceTag({ importance }: { importance: KnowledgeImportance }) {
  const cls = IMPORTANCE_CLASS[importance] ?? 'o-badge-neutral';
  return (
    <span className={`o-badge ${cls}`} style={{ flexShrink: 0 }}>
      {KNOWLEDGE_IMPORTANCE_LABELS[importance]}
    </span>
  );
}
