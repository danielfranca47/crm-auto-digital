import type { ReactNode } from 'react';

export interface ModalBaseProps {
  title: string;
  /** O que esta escolha decide, numa frase. */
  sub: string;
  onClose: () => void;
  /** Sem isto o modal é só de leitura e o botão passa a "Fechar". */
  onSave?: () => void;
  saveLabel?: string;
  /** Modal largo, para tabelas e formulários com várias colunas. */
  wide?: boolean;
  /** Largura exata, quando nem o padrão nem `wide` servem. Ganha a `wide`. */
  maxWidth?: number;
  /** Impede fechar por clique fora — para formulários com dados por gravar. */
  disableBackdropClose?: boolean;
  children: ReactNode;
}

/** Caixa centrada para escolher entre opções ou editar um conjunto de campos. */
export function ModalBase({
  title, sub, onClose, onSave, children,
  saveLabel = 'Salvar alterações', wide = false, maxWidth, disableBackdropClose = false,
}: ModalBaseProps) {
  const width = maxWidth ?? (wide ? 720 : undefined);
  return (
    <div
      className="o-modal-overlay open"
      onClick={e => { if (!disableBackdropClose && e.target === e.currentTarget) onClose(); }}
    >
      <div className="o-modal" style={width ? { maxWidth: width } : undefined}>
        <div className="o-modal-header">
          <div>
            <div className="font-display" style={{ fontSize: 22, fontWeight: 400, color: 'var(--o-text)' }}>{title}</div>
            <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)', marginTop: 3, lineHeight: 1.55 }}>{sub}</div>
          </div>
          <button className="o-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="o-modal-body">{children}</div>
        <div className="o-modal-footer">
          {onSave && <button className="o-btn o-btn-primary" onClick={onSave}>{saveLabel}</button>}
          <button className="o-btn" onClick={onClose}>{onSave ? 'Cancelar' : 'Fechar'}</button>
        </div>
      </div>
    </div>
  );
}
