import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';

/** Closing a tab while focus is in its strip (its ✕ pressed with the keyboard)
    moves focus to the tab that takes its place, or to the one before it when
    it was the last, as an editor does. Without this the focused ✕ left the page
    and focus fell back to the page itself, so a keyboard user started over from
    the top. Focus that something else took on purpose (a confirmation window,
    the composer) is left alone.

    `remember()` is called as the close is asked for: it notes the tab holding
    focus. The move happens only once that very tab has left the strip, so a
    close that waits (a save first, a slow host) still lands, and one that is
    called off (Keep editing) or a reorder never moves anything; `forget()`
    drops a close that was called off. `tabs` names the tabs shown, so the strip
    is looked at again when one goes, also when another takes its place at once. */
export function useTabCloseFocus(ref: RefObject<HTMLElement | null>, itemSelector: string, focusSelector: string, tabs: string | number) {
  const pending = useRef<{ item: Element; at: number } | null>(null);
  const remember = useCallback(() => {
    const strip = ref.current, focused = document.activeElement;
    if (!strip || !focused || !strip.contains(focused)) return;
    const item = focused.closest(itemSelector);
    const at = item && strip.contains(item) ? [...strip.querySelectorAll(itemSelector)].indexOf(item) : -1;
    pending.current = item && at >= 0 ? { item, at } : null;
  }, [ref, itemSelector]);
  const forget = useCallback(() => { pending.current = null; }, []);
  useLayoutEffect(() => {
    const close = pending.current;
    if (!close || close.item.isConnected) return;
    pending.current = null;
    const strip = ref.current;
    const focused = document.activeElement;
    if (!strip || (focused && focused !== document.body && focused.isConnected)) return;
    const items = strip.querySelectorAll<HTMLElement>(itemSelector);
    const item = items[Math.min(close.at, items.length - 1)];
    (item?.querySelector<HTMLElement>(focusSelector) ?? item)?.focus();
  }, [ref, itemSelector, focusSelector, tabs]);
  return useMemo(() => ({ remember, forget }), [remember, forget]);
}
