import { useEffect, type RefObject } from "react";

/** Abaixo disto é um clique, não um arrasto. */
const DRAG_THRESHOLD_PX = 4;

const INTERACTIVE_SELECTOR =
  "a, button, input, textarea, select, label, [role='button'], [contenteditable='true']";

/** Pressionar a barra de scroll acerta no próprio elemento, mas fora da sua área útil. */
function isOnScrollbar(event: PointerEvent, board: HTMLElement): boolean {
  let el = event.target as HTMLElement | null;
  while (el && board.contains(el)) {
    const rect = el.getBoundingClientRect();
    const onVertical =
      el.offsetWidth > el.clientWidth && event.clientX >= rect.left + el.clientLeft + el.clientWidth;
    const onHorizontal =
      el.offsetHeight > el.clientHeight && event.clientY >= rect.top + el.clientTop + el.clientHeight;
    const scrolls = el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight;
    if (scrolls && (onVertical || onHorizontal)) return true;
    el = el.parentElement;
  }
  return false;
}

/**
 * Desliza um contentor na horizontal ao arrastar uma zona livre com o rato.
 * `ignoreSelector` exclui o que tem o seu próprio arrasto (ex.: cartões). O toque fica de
 * fora: o deslize nativo já o cobre.
 *
 * Os listeners são nativos, no contentor: eventos de menus e diálogos em portal borbulham
 * pela árvore do React, mas não passam por este elemento.
 */
export function useDragScroll(
  ref: RefObject<HTMLElement>,
  { enabled, ignoreSelector }: { enabled: boolean; ignoreSelector: string }
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let pointerId: number | null = null;
    let startX = 0;
    let startScroll = 0;
    let dragging = false;

    const end = () => {
      if (pointerId !== null && el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      pointerId = null;
      dragging = false;
      el.removeAttribute("data-drag-scrolling");
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      if (el.scrollWidth <= el.clientWidth) return;
      const target = event.target as HTMLElement;
      if (target.closest(`${INTERACTIVE_SELECTOR}, ${ignoreSelector}`)) return;
      if (isOnScrollbar(event, el)) return;

      pointerId = event.pointerId;
      startX = event.clientX;
      startScroll = el.scrollLeft;
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      // O botão foi largado fora do quadro antes de haver captura.
      if (!(event.buttons & 1)) {
        end();
        return;
      }
      const delta = event.clientX - startX;
      if (!dragging) {
        if (Math.abs(delta) < DRAG_THRESHOLD_PX) return;
        dragging = true;
        el.setPointerCapture(event.pointerId);
        el.setAttribute("data-drag-scrolling", "");
      }
      el.scrollLeft = startScroll - delta;
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (event.pointerId === pointerId) end();
    };

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerEnd);
    el.addEventListener("pointercancel", onPointerEnd);
    el.addEventListener("lostpointercapture", onPointerEnd);

    return () => {
      end();
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerEnd);
      el.removeEventListener("pointercancel", onPointerEnd);
      el.removeEventListener("lostpointercapture", onPointerEnd);
    };
  }, [ref, enabled, ignoreSelector]);
}
