import { useId, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';

export interface TagFieldProps {
  /** As etiquetas já escolhidas. */
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}

/** Lista de palavras ou frases curtas. Use em vez de um campo de texto com vírgulas. */
export function TagField({ value, onChange, placeholder = 'Adicionar…' }: TagFieldProps) {
  const [input, setInput] = useState('');
  const inputId = useId();

  function add() {
    const v = input.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setInput('');
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !input && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  function remove(tag: string, e: MouseEvent) {
    e.stopPropagation();
    onChange(value.filter(t => t !== tag));
  }

  return (
    <div className="o-tag-wrap" onClick={() => document.getElementById(inputId)?.focus()}>
      {value.map(tag => (
        <span key={tag} className="o-kw-tag">
          {tag}
          <button type="button" aria-label={`Remover ${tag}`} onClick={e => remove(tag, e)}>×</button>
        </span>
      ))}
      <input
        id={inputId}
        className="o-tag-input"
        placeholder={placeholder}
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={add}
      />
    </div>
  );
}
