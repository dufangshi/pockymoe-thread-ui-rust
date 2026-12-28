import { useCallback, useRef, type KeyboardEvent } from 'react';

/** ↑ in an empty prompt steps back through the reader's earlier prompts, ↓ forward
    and finally to empty again. A recalled prompt is not a draft yet: the first
    edit, or moving the caret in it, makes the arrows ordinary keys again. */
export function usePromptHistory({ getHistory, readText, caretAtEnd, show }: {
  /** Oldest first; read when the reader starts to step back. */
  getHistory: (() => string[]) | undefined;
  readText: () => string;
  caretAtEnd: (text: string) => boolean;
  show: (text: string) => void;
}) {
  const browsing = useRef<{ prompts: string[]; index: number } | null>(null);
  const forget = useCallback(() => { browsing.current = null; }, []);
  /** True when the arrow key stepped through the history. */
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if ((event.key !== 'ArrowUp' && event.key !== 'ArrowDown') || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return false;
    const up = event.key === 'ArrowUp';
    const text = readText();
    let current = browsing.current;
    if (current && (text !== current.prompts[current.index] || !caretAtEnd(text))) current = browsing.current = null;
    if (!current) {
      // A cleared editor may keep one empty line.
      if (!up || (text && text !== '\n')) return false;
      const prompts = getHistory?.() ?? [];
      if (!prompts.length) return false;
      current = { prompts, index: prompts.length };
    }
    event.preventDefault();
    const index = current.index + (up ? -1 : 1);
    if (index < 0) return true;
    browsing.current = index >= current.prompts.length ? null : { ...current, index };
    show(browsing.current ? current.prompts[index]! : '');
    return true;
  }
  return { onKeyDown, forget };
}
