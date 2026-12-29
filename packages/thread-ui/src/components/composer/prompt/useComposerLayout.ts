import { useCallback, useId, useLayoutEffect, useReducer, useRef, type RefObject, type SyntheticEvent } from 'react';
import { translate } from '../../../i18n';
import { trackViewport } from './engine/caretViewport';
import { createLayoutState, reduceLayout } from './layoutState';

export function useComposerLayout(formRef: RefObject<HTMLFormElement | null>, enabled: boolean) {
  const focusOwner = useId();
  const insidePressRef = useRef<Event | null>(null);
  const [{ mode }, dispatch] = useReducer(reduceLayout, false, createLayoutState);
  const expand = useCallback(() => dispatch({ type: 'expand' }), []);
  const fold = useCallback(() => dispatch({ type: 'fold' }), []);
  const noteInside = useCallback((event: SyntheticEvent) => {
    insidePressRef.current = event.nativeEvent;
  }, []);
  const measure = useCallback(() => {
    const form = formRef.current;
    const editable = form?.querySelector<HTMLElement>('[role="textbox"]');
    if (!form || !editable || !editable.parentElement || !editable.clientWidth) return;
    const lineHeight = Number.parseFloat(getComputedStyle(editable).lineHeight);
    if (!(lineHeight > 0)) return;
    const hiddenLines = Math.max(0, Math.round(editable.scrollHeight / lineHeight) - 1);
    form.toggleAttribute('data-composer-overflow', hiddenLines > 0);
    if (hiddenLines > 0) editable.parentElement.dataset.moreLines = translate('chat.moreLines', { value1: hiddenLines });
    else delete editable.parentElement.dataset.moreLines;
  }, [formRef]);

  useLayoutEffect(() => {
    if (!enabled) return;
    if (mode !== 'open') {
      const editor = formRef.current?.querySelector<HTMLElement>('[role="textbox"]');
      if (editor) editor.scrollTop = 0;
    }
    measure();
  }, [enabled, mode, formRef, measure]);

  useLayoutEffect(() => {
    const form = formRef.current;
    const editor = form?.querySelector<HTMLElement>('[role="textbox"]');
    if (!enabled || !editor || !form) return;
    const scope = new AbortController();
    const { signal } = scope;
    const capture = { signal, capture: true };
    const owns = (event: Event) => event === insidePressRef.current || (event.target instanceof Element &&
      (form.contains(event.target) || event.target.closest('[data-composer-focus-owner]')?.getAttribute('data-composer-focus-owner') === focusOwner));
    const hasText = () => Boolean(editor.textContent || editor.querySelector('[data-placeholder]'));
    const menuOpen = () => Boolean(form.querySelector('[data-composer-menu-surface]'));
    const noteContent = () => dispatch({ type: 'content', hasText: hasText(), origin: 'input' });
    dispatch({ type: 'content', hasText: hasText(), origin: 'load' });
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    resize?.observe(form);
    resize?.observe(editor);
    const changes = new MutationObserver(() => {
      if (form.dataset.composerLayout !== 'expanded') measure();
      if (!hasText()) noteContent();
    });
    changes.observe(editor, { childList: true, subtree: true, characterData: true });
    trackViewport(editor, signal);
    editor.addEventListener('input', noteContent, { signal });
    editor.addEventListener('compositionstart', expand, { signal });
    document.addEventListener('focusin', event => {
      if (owns(event)) expand();
      else if (!hasText() && !menuOpen()) fold();
    }, { signal });
    let opening = false;
    document.addEventListener('pointerdown', event => {
      opening = false;
      if (!(event.target instanceof Element) || !form.contains(event.target)) return;
      if (event.target.closest('button[type=submit], .thread-graph-composer-stop-button')) return;
      opening = form.dataset.composerLayout !== 'expanded' && editor.contains(event.target);
      expand();
    }, capture);
    const guard = (event: MouseEvent) => {
      if (!opening || !(event.target instanceof Element)) return;
      if (event.type === 'click') opening = false;
      if (!form.contains(event.target) || editor.contains(event.target) || !event.target.closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      editor.focus({ preventScroll: true });
    };
    document.addEventListener('mousedown', guard, capture);
    document.addEventListener('click', guard, capture);
    document.addEventListener('click', event => {
      if (owns(event) || menuOpen() || !(event.target instanceof Element) || !event.target.closest('[data-thread-transcript]')) return;
      if (document.activeElement === editor) editor.blur();
      fold();
    }, capture);
    return () => {
      scope.abort();
      resize?.disconnect();
      changes.disconnect();
      form.removeAttribute('data-composer-overflow');
    };
  }, [enabled, expand, focusOwner, fold, formRef, measure]);

  return { mode, expanded: mode === 'open', focusOwner, onFocusCapture: noteInside, onPointerDownCapture: noteInside };
}
