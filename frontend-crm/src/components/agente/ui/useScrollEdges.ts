import { useCallback, useEffect, useState } from 'react';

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
 * Devolve uma função para pôr em `ref=`, e não um objeto de referência: a
 * página mostra um estado de carregamento antes da barra, por isso no primeiro
 * render o elemento ainda não existe. Com um `useRef` a medição corria uma vez,
 * com `current` a null, e nunca mais voltava a correr. Assim é a própria
 * chegada do elemento que dispara a medição.
 */
export function useScrollEdges(): {
  ref: (el: HTMLElement | null) => void;
  edges: ScrollEdges;
} {
  const [node, setNode]   = useState<HTMLElement | null>(null);
  const [edges, setEdges] = useState<ScrollEdges>('none');

  const measure = useCallback(() => {
    if (!node) return;
    // Uma folga de 1px: com zoom do browser, scrollLeft e as larguras ficam
    // fracionários e um `=== 0` nunca dava verdadeiro no início da barra.
    const atStart = node.scrollLeft <= 1;
    const atEnd   = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1;
    setEdges(atStart && atEnd ? 'none' : atStart ? 'end' : atEnd ? 'start' : 'both');
  }, [node]);

  useEffect(() => {
    if (!node) return;
    measure();
    node.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      node.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [node, measure]);

  // Sem lista de dependências, de propósito: o ResizeObserver vê a caixa mudar
  // de tamanho, mas não vê o conteúdo dela crescer dentro de uma caixa que
  // continua com a mesma largura — que é o que acontece aqui quando o modo do
  // agente troca e um separador entra ou sai.
  useEffect(measure);

  return { ref: setNode, edges };
}
