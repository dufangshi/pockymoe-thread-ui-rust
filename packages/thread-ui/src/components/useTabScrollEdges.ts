import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Edge hints describe the actual scroll range, including after resize or a
 * tab title changes. The hints never intercept a swipe, click or close button. */
export function useTabScrollEdges(ref: RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ start: false, end: false });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const start = element.scrollLeft > 2;
      const end = element.scrollWidth - element.clientWidth - element.scrollLeft > 2;
      setEdges(current => current.start === start && current.end === end ? current : { start, end });
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(element);
    const mutation = new MutationObserver(update);
    mutation.observe(element, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', update);
    return () => { element.removeEventListener('scroll', update); resize?.disconnect(); mutation.disconnect(); window.removeEventListener('resize', update); };
  }, [ref]);
  return { 'data-overflow-start': edges.start, 'data-overflow-end': edges.end };
}

/** Scrolls a strip sideways just enough to show `item` whole; a wider item
 * shows from its start. Only the strip moves, never the page around it. */
export function scrollIntoStrip(strip: HTMLElement, item: HTMLElement) {
  const box = strip.getBoundingClientRect(), at = item.getBoundingClientRect();
  const left = at.left - box.left - strip.clientLeft + strip.scrollLeft;
  const view = strip.clientWidth;
  let next = strip.scrollLeft;
  if (at.width >= view || left < next) next = left;
  else if (left + at.width > next + view) next = left + at.width - view;
  if (Math.abs(next - strip.scrollLeft) >= 1) strip.scrollLeft = next;
}

/**
 * Keeps the selected tab whole in view, with its ×: when the selection changes,
 * and when a tab gets keyboard focus. The paging buttons take room of their own
 * once the strip overflows, which narrows it after the first scroll, so the
 * reveal is checked again as the edges settle. A scroll the reader starts
 * (swipe, wheel, ‹ ›) ends that: the strip is never pulled back to the tab.
 */
export function useRevealSelectedTab(
  ref: RefObject<HTMLElement | null>,
  edges: { 'data-overflow-start': boolean; 'data-overflow-end': boolean },
  itemSelector: string,
  selectedSelector: string,
  selection: unknown,
) {
  const pending = useRef<{ item: HTMLElement | null; passes: number } | null>(null);
  const selectors = useRef({ itemSelector, selectedSelector });
  selectors.current = { itemSelector, selectedSelector };
  const reveal = useRef(() => {});
  reveal.current = () => {
    const strip = ref.current, state = pending.current;
    if (!strip || !state) return;
    const item = state.item?.isConnected ? state.item
      : strip.querySelector(selectors.current.selectedSelector)?.closest<HTMLElement>(selectors.current.itemSelector) ?? null;
    if (!item) { pending.current = null; return; }
    scrollIntoStrip(strip, item);
    if (++state.passes >= 3) pending.current = null;
  };
  // The strip can mount later than the hook (no tabs yet): listen on the one shown.
  const [strip, setStrip] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setStrip(ref.current);
    pending.current = { item: null, passes: 0 };
    reveal.current();
  }, [ref, selection]);
  const overflowStart = edges['data-overflow-start'], overflowEnd = edges['data-overflow-end'];
  useLayoutEffect(() => {
    reveal.current();
  }, [overflowStart, overflowEnd]);
  useEffect(() => {
    const surface = strip?.parentElement;
    if (!strip || !surface) return;
    let timer = 0;
    const stop = () => { pending.current = null; };
    const focus = (event: FocusEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      // A pressed tab stays under the pointer; keyboard focus brings it whole into view.
      if (!target?.matches(':focus-visible')) return;
      const item = target.closest<HTMLElement>(selectors.current.itemSelector);
      if (!item || !strip.contains(item)) return;
      pending.current = { item, passes: 0 };
      reveal.current();
      window.clearTimeout(timer);
      timer = window.setTimeout(stop, 600);
    };
    surface.addEventListener('pointerdown', stop, true);
    surface.addEventListener('wheel', stop, { capture: true, passive: true });
    surface.addEventListener('touchstart', stop, { capture: true, passive: true });
    strip.addEventListener('focusin', focus);
    return () => {
      window.clearTimeout(timer);
      surface.removeEventListener('pointerdown', stop, true);
      surface.removeEventListener('wheel', stop, true);
      surface.removeEventListener('touchstart', stop, true);
      strip.removeEventListener('focusin', focus);
    };
  }, [strip]);
}
