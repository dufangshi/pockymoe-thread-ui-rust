import { useCallback, useEffect, useRef, useState, type Dispatch, type KeyboardEvent, type RefObject, type SetStateAction } from 'react';
import { type PromptEditor, serializeEditorPrompt, snapshotEditorSelection } from './contentEditablePrompt';
import { insertMention, mentionAt, stillMatching, type ComposerFileMatch, type ComposerFileSearch, type FileMention } from './fileMentions';
import type { SettingsMenu } from './types';

export const MENTION_SEARCH_DELAY_MS = 100;

export interface ComposerMentions {
  open: boolean;
  files: ComposerFileMatch[];
  query: string;
  active: number;
  setActive: (index: number) => void;
  /** The text or the caret changed; call it from input events. */
  onInput: () => void;
  /** The caret moved without typing: follows an open mention, never opens one. */
  onSelection: () => void;
  onBlur: () => void;
  /** True when the key belonged to the list. */
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => boolean;
  pick: (path: string) => void;
}

/** The `@` file list. It only reads the prompt: focus and every typed character
    stay there, and the list follows (docs/ui-principles.md §12). */
export function useComposerMentions({ promptRef, onSearchFiles, enabled, touchKeyboard, openMenu, setOpenMenu, replacePrompt }: {
  promptRef: RefObject<PromptEditor | null>;
  onSearchFiles: ComposerFileSearch | undefined;
  enabled: boolean;
  touchKeyboard: boolean;
  openMenu: SettingsMenu;
  setOpenMenu: Dispatch<SetStateAction<SettingsMenu>>;
  replacePrompt: (prompt: string, caret: number) => void;
}): ComposerMentions {
  const [mention, setMention] = useState<FileMention | null>(null);
  const [found, setFound] = useState<{ query: string; files: ComposerFileMatch[] }>({ query: '', files: [] });
  const [active, setActive] = useState(0);
  // Closed by the reader: this `@` stays plain text until another is typed.
  const dismissed = useRef<number | null>(null);
  const latest = useRef({ mention, onSearchFiles });
  latest.current = { mention, onSearchFiles };

  const clear = useCallback(() => { setMention(null); setFound({ query: '', files: [] }); }, []);
  const read = useCallback((typed: boolean) => {
    const editor = promptRef.current;
    if (!editor || !latest.current.onSearchFiles) return;
    const current = latest.current.mention;
    if (!typed && !current) return;
    // A desktop input method shows its own candidates and takes the arrows: the
    // list waits for the committed text. Phone keyboards compose every word, so
    // there the list follows along. Either way the composition is only read.
    if (editor.dataset.imeComposing === 'true' && !touchKeyboard) return;
    const selection = snapshotEditorSelection(editor);
    const next = selection && selection.start === selection.end ? mentionAt(serializeEditorPrompt(editor), selection.end) : null;
    if (!next) {
      if (typed) dismissed.current = null;
      if (current) clear();
      return;
    }
    if (dismissed.current === next.start) return;
    dismissed.current = null;
    if (!typed && current?.start !== next.start) { clear(); return; }
    if (current?.start === next.start && current.query === next.query) return;
    setMention(next);
    setActive(0);
  }, [clear, promptRef, touchKeyboard]);

  useEffect(() => { if (!enabled) clear(); }, [clear, enabled]);

  const query = mention?.query ?? null;
  useEffect(() => {
    const search = latest.current.onSearchFiles;
    if (query === null || !search) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      Promise.resolve(search(query, request.signal)).then(
        files => { if (!request.signal.aborted) { setFound({ query, files: files ?? [] }); setActive(0); } },
        () => { if (!request.signal.aborted) setFound({ query, files: [] }); },
      );
    }, query ? MENTION_SEARCH_DELAY_MS : 0);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [query]);

  const files = query === null ? [] : found.query === query ? found.files : stillMatching(found.files, query);
  const wanted = files.length > 0;
  useEffect(() => {
    setOpenMenu(current => wanted ? current ?? 'mention' : current === 'mention' ? null : current);
  }, [setOpenMenu, wanted]);
  const wasOpen = useRef(false);
  useEffect(() => {
    const isOpen = openMenu === 'mention';
    // Esc, a press outside, or another menu closed the list.
    if (wasOpen.current && !isOpen && wanted && latest.current.mention) {
      dismissed.current = latest.current.mention.start;
      clear();
    }
    wasOpen.current = isOpen;
  }, [clear, openMenu, wanted]);

  const open = openMenu === 'mention' && wanted;
  const at = Math.min(active, files.length - 1);
  function pick(path: string) {
    const editor = promptRef.current;
    if (!editor || !mention) return;
    // A phone keyboard may still be composing the typed letters. Leaving the
    // field commits them; the caret comes back with the inserted path.
    if (editor.dataset.imeComposing === 'true') editor.blur();
    const text = serializeEditorPrompt(editor);
    const next = insertMention(text, mention.start + 1 + mention.query.length, mention, path);
    clear();
    replacePrompt(next.prompt, next.caret);
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!open || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((at + (event.key === 'ArrowDown' ? 1 : files.length - 1)) % files.length);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      event.preventDefault();
      const file = files[at];
      if (file) pick(file.path);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpenMenu(null);
      return true;
    }
    return false;
  }
  return {
    open, files, query: query ?? '', active: at, setActive, pick, onKeyDown,
    onInput: () => read(true),
    onSelection: () => read(false),
    onBlur: () => { if (latest.current.mention && promptRef.current?.dataset.imeComposing !== 'true') clear(); },
  };
}
