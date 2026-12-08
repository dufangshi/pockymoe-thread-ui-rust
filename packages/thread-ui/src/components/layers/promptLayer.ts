import { useSyncExternalStore } from 'react';

/**
 * The prompt layer (docs/ui-principles.md §4 "层级"): a window that an action
 * already running waits for (unlock, re-verification, grant review,
 * `confirmAsync`) renders here, above every window, sheet, menu, popover and the
 * tour, so the window that started the action can never cover it.
 *
 * One element at the end of <body>, on the browser's top layer as a manual
 * popover (above any z-index, including top-layer menus), with a z-index
 * fallback where popovers are missing. While it holds a window:
 * - a window or menu that opens later is drawn under it; if it took focus,
 *   the prompt's window is mounted again so Radix's focus trap and Esc stack
 *   put it back on top;
 * - other windows' focus traps and Esc handlers yield to it (`isPromptOpen`);
 * - `aria-hidden`/`inert` that another modal sets on the layer is taken off;
 * - among prompts, the newest is on top (document order, not z-index).
 */
export const PROMPT_LAYER_ATTR = 'data-prompt-layer';
const ID = 'pockymoe-prompt-layer';
const WINDOW = '[role="dialog"], [role="alertdialog"], [data-confirm-dialog]';
// Above every z-index in the app (the highest elsewhere is a 1400 bubble).
const FALLBACK_Z = '2147483000';

let generation = 0;
const listeners = new Set<() => void>();
const bump = () => { generation += 1; for (const listener of listeners) listener(); };

const hasPopover = (root: HTMLElement) => typeof root.showPopover === 'function';
const holdsWindow = (root: HTMLElement) => Boolean(root.querySelector(WINDOW));

const isOpen = (root: HTMLElement) => { try { return root.matches(':popover-open'); } catch { return false; } };
function show(root: HTMLElement, again = false) {
  if (!hasPopover(root)) return;
  try {
    // Shown again so a popover that opened after it no longer sits above.
    if (again && isOpen(root)) root.hidePopover();
    if (!isOpen(root)) root.showPopover();
  } catch { /* not connected yet; the next change shows it */ }
}
function hide(root: HTMLElement) {
  if (!hasPopover(root)) return;
  try { if (isOpen(root)) root.hidePopover(); } catch { /* already gone */ }
}

/** Keep the layer last in <body> and on top; called when something opened after it. */
function raise(root: HTMLElement) {
  if (document.body.lastElementChild !== root) document.body.append(root);
  show(root, true);
  bump();
}

/** The layer's element, created on first use. Portal prompt windows into it. */
export function promptLayerRoot(): HTMLElement {
  const existing = document.getElementById(ID);
  if (existing) return existing;
  const root = document.createElement('div');
  root.id = ID;
  root.setAttribute(PROMPT_LAYER_ATTR, '');
  if (hasPopover(root)) root.setAttribute('popover', 'manual');
  // Zero-sized so it never takes a pointer itself; its windows are `fixed`
  // against the viewport (no transform here). Inline, so no stylesheet can
  // undo it; the popover's own UA box (border, padding, Canvas) is cleared.
  // Always displayed, not only while on the top layer: a window mounting in it
  // takes focus at once, before the layer is promoted.
  root.setAttribute('style', [
    'display:block', 'position:fixed', 'inset:0 auto auto 0', 'width:0', 'height:0', 'margin:0', 'padding:0', 'border:0',
    'overflow:visible', 'background:transparent', 'color:inherit', 'pointer-events:auto',
    `z-index:${FALLBACK_Z}`, 'max-width:none', 'max-height:none',
  ].join(';'));
  document.body.append(root);

  const sync = () => {
    // Inside the layer the newest prompt is on top: its windows' own z-indexes
    // (written for the page) give way to document order.
    for (const child of root.children) {
      if (child instanceof HTMLElement && child.style.getPropertyPriority('z-index') !== 'important') child.style.setProperty('z-index', 'auto', 'important');
    }
    if (holdsWindow(root)) { reveal(); show(root); } else hide(root);
  };
  // Another modal hides everything but itself, before or after the prompt
  // opened; the prompt stays reachable.
  const reveal = () => {
    if (!holdsWindow(root)) return;
    if (root.hasAttribute('aria-hidden')) root.removeAttribute('aria-hidden');
    if (root.hasAttribute('inert')) root.removeAttribute('inert');
  };
  new MutationObserver(sync).observe(root, { childList: true, subtree: true });
  new MutationObserver(reveal).observe(root, { attributes: true, attributeFilter: ['aria-hidden', 'inert'] });
  // A window that opens later and takes focus (its own trap, its Esc) gives
  // it back: checked once its focus has moved, after its effects ran.
  new MutationObserver((records) => {
    if (!holdsWindow(root)) return;
    const opened = records.some(record => [...record.addedNodes].some(node =>
      node !== root && node instanceof Element && !node.matches('.error-mark-bubble')
      && (node.matches(WINDOW) || Boolean(node.querySelector(WINDOW)))));
    if (opened) window.setTimeout(() => { if (holdsWindow(root) && !inPromptLayer(document.activeElement)) raise(root); }, 0);
  }).observe(document.body, { childList: true });
  return root;
}

/** True while a prompt window is open: windows under it leave keys and focus alone. */
export function isPromptOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.getElementById(ID);
  return Boolean(root && holdsWindow(root));
}

/** Whether a node is in the prompt layer. */
export function inPromptLayer(node: EventTarget | null | undefined): boolean {
  return node instanceof Element && Boolean(node.closest(`[${PROMPT_LAYER_ATTR}]`));
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => generation;

/**
 * Changes when a window opened after the prompt: key the prompt's Radix content
 * with it so its focus trap and Esc handling are again the newest.
 */
export function usePromptGeneration(enabled: boolean): number {
  const value = useSyncExternalStore(subscribe, snapshot, () => 0);
  return enabled ? value : 0;
}

/** The generation now; a closing handler compares it with the one it opened with. */
export function promptGeneration(): number { return generation; }
