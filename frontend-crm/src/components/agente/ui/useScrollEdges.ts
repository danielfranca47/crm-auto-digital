import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';

/** De que lado é que a caixa continua para lá do que se vê. */
export type ScrollEdges = 'none' | 'start' | 'end' | 'both';

/**
 * Diz de que lados uma caixa com deslocamento horizontal tem conteúdo
 * escondido, para a interface o poder admitir (ex.: esbater essa ponta).
 *
 * A barra de navegação do Agente tem `overflow-x: auto` com a barra de
 * deslocamento escondida: sem isto, os separadores que não cabem no ecrã não
 * deixavam sinal nenhum de que existiam.
 *
 * Reage ao deslocamento, ao redimensionar a janela e à própria caixa mudar de
 * tamanho — o que acontece nesta página quando o modo do agente troca e dois
 * separadores entram ou saem.
 */
export function useScrollEdges(ref: RefObject<HTMLElement>): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>('none');

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    // Uma folga de 1px: com zoom do browser, scrollLeft e as larguras ficam
    // fracionários e um `=== 0` nunca dava verdadeiro no início da barra.
    const atStart = el.scrollLeft <= 1;
    const atEnd   = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    setEdges(atStart && atEnd ? 'none' : atStart ? 'end' : atEnd ? 'start' : 'both');
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [ref, measure]);

  return edges;
}
