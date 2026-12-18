import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { shellThemeProps, surfaceBehind } from '../../themeHooks';

const HOVER_DELAY_MS = 400;
const PRESS_DELAY_MS = 400;
const MOVE_SLOP_PX = 10;
// One name bubble at a time: arrowing away from a row the pointer still rests on
// shows the focused row's name, neither under the other bubble nor replaced by
// it when the pointer's wait ends.
let hideShown: (() => void) | null = null;
// Both hold a row's own stable `hide`, and let go of it when that row hides or
// unmounts: nothing outlives its row.
let cancelWaiting: (() => void) | null = null;

/** A shortened name shown in full: after a pointer rests on it (desktop), while
    the keyboard is on its row, or while a finger holds it (touch; it goes when
    the finger lifts). It sits above
    the row (below when there is no room), from the name's start, and never
    reaches the ⋯ column at the rows' end. Names that fit show nothing, unless the
    floating ⋯ covers their end (`underMenu`). */
export function useExplorerNameBubble(name: string) {
  const label = useRef<HTMLSpanElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const press = useRef<{ x: number; y: number } | null>(null);
  const shown = useRef(false);
  const [place, setPlace] = useState<{ style: CSSProperties; theme: ReturnType<typeof shellThemeProps> } | null>(null);
  const clear = () => window.clearTimeout(timer.current);
  const hide = useCallback(() => {
    clear(); press.current = null; shown.current = false; setPlace(null);
    if (hideShown === hide) hideShown = null;
    if (cancelWaiting === hide) cancelWaiting = null;
  }, []);
  // The click that follows a hold comes after touchend has hidden the bubble;
  // remember the hold until that click is swallowed (or briefly, if none comes).
  const held = useRef<number | undefined>(undefined);
  const release = useCallback(() => {
    if (shown.current) {
      window.clearTimeout(held.current);
      held.current = window.setTimeout(() => { held.current = undefined; }, 600);
    }
    hide();
  }, [hide]);
  useEffect(() => () => window.clearTimeout(held.current), []);
  useEffect(() => hide, [hide]);
  const show = () => {
    const element = label.current;
    if (!element) return;
    const row = element.closest<HTMLElement>('[role="treeitem"]');
    const menu = row?.querySelector<HTMLElement>('.thread-graph-tree-actions') ?? null;
    if (!truncated(element) && !underMenu(element, menu)) return;
    const rowBox = (row ?? element).getBoundingClientRect();
    const start = element.getBoundingClientRect().left;
    const actions = menu?.getBoundingClientRect();
    const end = Math.min(actions && actions.width > 0 ? actions.left : rowBox.right, window.innerWidth) - 6;
    const left = Math.max(6, Math.min(start - 6, end - 160));
    const above = rowBox.top > 64;
    // In the inks of the tree it names, whatever the theme paints there: the
    // bubble lives on the page's body, outside the tree's own palette.
    const ink = getComputedStyle(element).color;
    if (hideShown && hideShown !== hide) hideShown();
    if (cancelWaiting && cancelWaiting !== hide) cancelWaiting();
    hideShown = hide; cancelWaiting = null;
    shown.current = true;
    setPlace({
      theme: shellThemeProps(element),
      style: {
        color: ink, background: surfaceBehind(element), borderColor: `color-mix(in srgb, ${ink} 22%, transparent)`,
        position: 'fixed', left, maxWidth: Math.max(160, end - left), zIndex: 1000,
        ...(above ? { bottom: window.innerHeight - rowBox.top + 4 } : { top: rowBox.bottom + 4 }),
      },
    });
  };
  const handlers = {
    onMouseEnter: () => { clear(); timer.current = window.setTimeout(show, HOVER_DELAY_MS); cancelWaiting = hide; },
    onMouseLeave: hide,
    onTouchStart: (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1) return;
      press.current = { x: touch.clientX, y: touch.clientY };
      clear();
      timer.current = window.setTimeout(() => { if (press.current) show(); }, PRESS_DELAY_MS);
      cancelWaiting = hide;
    },
    onTouchMove: (event: TouchEvent) => {
      const touch = event.touches[0];
      if (press.current && touch && Math.hypot(touch.clientX - press.current.x, touch.clientY - press.current.y) > MOVE_SLOP_PX) hide();
    },
    onTouchEnd: release,
    onTouchCancel: release,
    // A hold that showed the name is only a look: no tap, no system menu.
    onClickCapture: (event: MouseEvent) => {
      if (!shown.current && held.current === undefined) return;
      window.clearTimeout(held.current); held.current = undefined;
      event.preventDefault(); event.stopPropagation();
    },
    onContextMenu: (event: MouseEvent) => { if (press.current) event.preventDefault(); },
  };
  // The keyboard on the row reads the name too (ui-principles §14: pointed at
  // or focused), at once: arrowing onto a row is already a deliberate stop.
  const rowFocus = {
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.target === event.currentTarget && focusVisible(event.currentTarget)) { clear(); show(); } },
    onBlur: (event: FocusEvent<HTMLElement>) => { if (event.target === event.currentTarget) hide(); },
  };
  const bubble = place ? createPortal(
    <div role="tooltip" className={`thread-ui-shell explorer-name-bubble ${place.theme.themeClass}`}
      data-theme-effective={place.theme['data-theme-effective']} style={place.style}>{name}</div>,
    document.body,
  ) : null;
  return { label, handlers, rowFocus, bubble };
}

function focusVisible(element: HTMLElement) {
  try { return element.matches(':focus-visible'); } catch { return false; }
}

/** A name that fits but whose end lies under the ⋯ that floats over the row's end
    with a pointer (history-markdown.css): its last character's own box reaches past
    the ⋯'s fade into its solid part. Touch and phone widths keep the ⋯ in a column
    of its own, after the name, so nothing there is ever under it. */
export function underMenu(label: HTMLElement, menu: HTMLElement | null) {
  if (!menu) return false;
  const box = menu.getBoundingClientRect();
  if (box.width <= 0) return false;
  let last: Text | null = null;
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if ((node as Text).length) last = node as Text;
  if (!last) return false;
  const range = document.createRange();
  if (typeof range.getBoundingClientRect !== 'function') return false;
  // A whole last character: an emoji's two halves stay together.
  range.setStart(last, Math.max(0, last.length - (/[\udc00-\udfff]/.test(last.data[last.length - 1] ?? '') ? 2 : 1)));
  range.setEnd(last, last.length);
  const solid = box.left + (parseFloat(getComputedStyle(menu).paddingLeft) || 0);
  return range.getBoundingClientRect().right > solid + 0.5;
}

/** Any cut at all, however small: browsers paint the `…` for a cut of 1/64px, while
    scrollWidth and clientWidth are whole pixels (48 and 47 for a 1px cut, equal for
    less). So each clipping box also compares its text's own width (a Range keeps
    the cut-off letters) with its box. */
export function truncated(element: HTMLElement) {
  return [element, ...element.querySelectorAll<HTMLElement>('*')].some(node => {
    if (node.scrollWidth > node.clientWidth) return true;
    if (!/^(?:hidden|clip|auto|scroll)$/.test(getComputedStyle(node).overflowX)) return false;
    const range = document.createRange();
    if (typeof range.getBoundingClientRect !== 'function') return false;
    range.selectNodeContents(node);
    return range.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.01;
  });
}
