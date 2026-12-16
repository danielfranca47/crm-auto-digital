import { ChevronRight } from 'lucide-react';
import { FieldHelp } from '../FieldHelp';

/**
 * Estado de preenchimento de um card.
 * Indefinido = o card não mostra selo (use isto quando o estado não é aferível).
 */
export type EditCardStatus = 'ok' | 'warn' | 'miss';

const BADGE_CLASS: Record<EditCardStatus, string> = {
  ok: 'o-badge-ok',
  warn: 'o-badge-warn',
  miss: 'o-badge-miss',
};

export interface EditCardProps {
  /** Nome do campo, em maiúsculas pequenas. */
  label: string;
  /** Valor atual, já formatado para leitura. */
  value: string;
  /** Uma linha a dizer o que o campo faz. */
  sub?: string;
  /** Só passar quando reflete o valor real — nunca fixo. */
  status?: EditCardStatus;
  /** Valor em itálico, para pré-visualizações de texto escrito pelo utilizador. */
  italic?: boolean;
  /** Destaca o card e muda o selo de "Pendente" para "Crítico". */
  critical?: boolean;
  /** Só quando acrescenta algo que o `sub` não diz. */
  help?: string;
  /** Sem isto o card é só leitura: não recebe foco nem mostra a seta. */
  onClick?: () => void;
}

export function EditCard({
  label, value, sub, status, italic, critical, help, onClick,
}: EditCardProps) {
  const valueColor =
    status === 'miss' ? 'var(--o-hot)' :
    status === 'warn' ? 'var(--o-warn)' :
    'var(--o-text)';

  const badgeText =
    status === 'ok' ? 'Configurado' :
    status === 'warn' ? 'Parcial' :
    critical ? 'Crítico' : 'Pendente';

  const highlighted = critical || status === 'miss';

  const content = (
    <>
      <div className="font-data-orion o-card-label">
        {label}{help && <FieldHelp text={help} />}
      </div>
      {/* O valor e dado: sans, com algarismos tabulares para as contagens
          alinharem. A linha `sub` por baixo fica na serifada, por ser
          explicacao e nao dado. */}
      <div className={italic ? undefined : 'font-data-orion'} style={{ fontSize: 'var(--o-fs-lg)', fontWeight: 500, color: valueColor, marginBottom: 4, fontStyle: italic ? 'italic' : 'normal' }}>
        {value}
      </div>
      {sub !== undefined && (
        <div style={{ fontSize: 'var(--o-fs-sm)', color: 'var(--o-sub)', marginBottom: status ? 8 : 0 }}>
          {sub}
        </div>
      )}
      {status && (
        <span
          className={`o-badge ${BADGE_CLASS[status]}`}
          style={sub === undefined ? { marginTop: 8 } : undefined}
        >
          {badgeText}
        </span>
      )}
      {onClick && <ChevronRight className="o-edit-arrow" size={16} strokeWidth={1.75} aria-hidden="true" />}
    </>
  );

  const style = highlighted ? { borderColor: 'var(--o-hot-b)' } : undefined;

  if (!onClick) {
    return <div className="o-edit-card" style={{ ...style, cursor: 'default' }}>{content}</div>;
  }

  // O conteúdo vai dentro de um <div>: um <button> centra na vertical o que tem
  // dentro, e com uma só caixa a ocupar a altura toda o texto fica em cima,
  // como num <div>.
  return (
    <button type="button" className="o-edit-card" style={style} onClick={onClick}>
      <div className="o-edit-card-body">{content}</div>
    </button>
  );
}
