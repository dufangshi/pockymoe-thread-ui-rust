import { useEffect, useRef, type RefObject } from 'react';
import { inPromptLayer, isPromptOpen } from '../layers/promptLayer';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal window's focus (see docs/ui-principles.md §4): it moves in when the
 * window opens (to `initial`, else the first control), Tab and Shift+Tab stay
 * inside, Esc closes it, and focus returns to what had it before. While a prompt
 * window is open above it (the prompt layer), it leaves focus and keys to it.
 */
export function useModalFocus(windowRef: RefObject<HTMLElement | null>, open: boolean, onClose?: () => void, initial?: string) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const root = windowRef.current;
    if (!root) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const visible = (element: HTMLElement) => element.offsetParent !== null || element.getClientRects().length > 0;
    const focusables = () => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
    // A window under an open prompt never takes focus or keys from it.
    const underPrompt = () => !inPromptLayer(root) && isPromptOpen();
    const moveInitialFocus = () => {
      if (root.contains(document.activeElement) || underPrompt()) return;
      const target = (initial ? root.querySelector<HTMLElement>(initial) : null) ?? focusables()[0] ?? root;
      target.focus();
    };
    moveInitialFocus();
    const frame = requestAnimationFrame(moveInitialFocus);
    const key = (event: KeyboardEvent) => {
      if (underPrompt()) return;
      // Only yield to a dialog/menu stacked ABOVE this window (never an underlying parent dialog).
      const active = document.activeElement;
      const activeLayer = active && !root.contains(active)
        ? active.closest('[role="dialog"], [role="alertdialog"], [role="menu"]')
        : null;
      if (activeLayer) {
        const rootIsConfirm = Boolean(root.closest('[data-confirm-dialog]'));
        const activeIsConfirm = Boolean(activeLayer.closest('[data-confirm-dialog]'));
        const rootIsPrompt = inPromptLayer(root), activeIsPrompt = inPromptLayer(activeLayer);
        const later = Boolean(root.compareDocumentPosition(activeLayer) & Node.DOCUMENT_POSITION_FOLLOWING);
        // The prompt layer is above everything; inside it the newer prompt is.
        const activeIsAbove = rootIsPrompt !== activeIsPrompt ? activeIsPrompt
          : rootIsPrompt ? later
          : (activeIsConfirm && !rootIsConfirm) || (rootIsConfirm === activeIsConfirm && later);
        if (activeIsAbove) return;
      }
      // An open ErrorMark bubble takes Esc first: it closes, the window stays.
      if (event.key === 'Escape' && document.querySelector('.error-mark-bubble')) return;
      if (event.key === 'Escape' && close.current) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) { event.preventDefault(); return; }
      const first = list[0]!, last = list[list.length - 1]!;
      const inside = root.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !inside)) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', key, true);
      if (before?.isConnected && (!underPrompt() || inPromptLayer(before))) before.focus({ preventScroll: true });
    };
  }, [windowRef, open, initial]);
}
