import type { ReactNode } from 'react';

export interface DrawerBaseProps {
  title: string;
  /** O que este painel configura, numa frase. */
  sub: string;
  onClose: () => void;
  onSave: () => void;
  /** Bloqueia o guardar enquanto a configuração atual for inválida ou arriscada. */
  saveDisabled?: boolean;
  children: ReactNode;
}

/** Painel lateral de edição de um ou mais campos relacionados. */
export function DrawerBase({ title, sub, onClose, onSave, saveDisabled, children }: DrawerBaseProps) {
  return (
    <>
      <div className="o-drawer-overlay open" onClick={onClose} />
      <div className="o-drawer open">
        <div className="o-drawer-header">
          <div>
            <div className="font-display" style={{ fontSize: 20, fontWeight: 400, color: 'var(--o-text)' }}>{title}</div>
            <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)', marginTop: 4, lineHeight: 1.55 }}>{sub}</div>
          </div>
          <button className="o-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="o-drawer-body">{children}</div>
        <div className="o-drawer-footer">
          <button
            className="o-btn o-btn-primary"
            onClick={onSave}
            disabled={saveDisabled}
            style={saveDisabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
          >
            Salvar
          </button>
          <button className="o-btn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </>
  );
}
