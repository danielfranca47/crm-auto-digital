import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

/** Aviso de que há alterações por publicar, com as ações para resolver isso. */
export function DraftBanner({
  title, message, saveLabel, onSave, saving, cancelLabel, onCancel,
}: {
  /** O que está a ser editado — ex.: "Editando Camada 1". */
  title: string;
  message: string;
  saveLabel: string;
  onSave: () => void;
  saving: boolean;
  cancelLabel: string;
  onCancel: () => void;
}) {
  return (
    <div className="o-draft-banner">
      <span>●</span>
      <span><strong>{title}.</strong> {message}</span>
      <button className="o-btn o-btn-primary" style={{ marginLeft: 'auto' }} onClick={onSave} disabled={saving}>
        {saving ? 'Salvando…' : saveLabel}
      </button>
      <button className="o-btn" onClick={onCancel}>{cancelLabel}</button>
    </div>
  );
}

/** Título e uma frase a dizer o que esta camada configura. */
export function PanelHeader({ title, description, eyebrow }: {
  title: string;
  description: string;
  /** Só quando acrescenta contexto que o título não dá — ex.: o nome do agente. */
  eyebrow?: ReactNode;
}) {
  return (
    <>
      {eyebrow && (
        <div className="font-data-orion o-panel-eyebrow">{eyebrow}</div>
      )}
      <div className="font-display o-panel-title">{title}</div>
      <div style={{ fontSize: 'var(--o-fs-base)', color: 'var(--o-sub)', marginBottom: 24, maxWidth: '68ch', lineHeight: 1.6 }}>
        {description}
      </div>
    </>
  );
}

/** Ações no fim de um painel: publicar o que mudou e voltar ao resumo. */
export function PanelFooter({ saveLabel, onSave, saving, dirty, onBack }: {
  saveLabel?: string;
  onSave?: () => void;
  saving?: boolean;
  dirty?: boolean;
  onBack: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
      {dirty && onSave && (
        <button className="o-btn o-btn-primary" onClick={onSave} disabled={saving}>
          {saving ? 'Salvando…' : saveLabel}
        </button>
      )}
      <button className="o-btn" onClick={onBack}>
        <ArrowLeft size={14} aria-hidden="true" />
        Voltar
      </button>
    </div>
  );
}
