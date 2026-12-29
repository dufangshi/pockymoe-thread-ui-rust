import type { DomPosition } from './domModel';

interface VerticalSpan {
  readonly top: number;
  readonly bottom: number;
}

function measurePosition({ node, offset }: DomPosition): VerticalSpan | null {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const rects = range.getClientRects?.() ?? [];
  const rect = rects[rects.length - 1];
  if (rect !== undefined && rect.height > 0) return rect;
  const neighbor = node.childNodes[offset] ?? node.childNodes[offset - 1];
  return neighbor instanceof Element ? neighbor.getBoundingClientRect() : null;
}

export function revealCaret(scroller: HTMLElement, position: DomPosition, isAtEnd: boolean): void {
  if (scroller.scrollHeight <= scroller.clientHeight) return;
  if (isAtEnd) {
    scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight;
    return;
  }
  const caret = measurePosition(position);
  if (caret === null) return;
  const viewport = scroller.getBoundingClientRect();
  if (caret.top < viewport.top) scroller.scrollTop -= viewport.top - caret.top;
  else if (caret.bottom > viewport.bottom) scroller.scrollTop += caret.bottom - viewport.bottom;
}

export function trackViewport(editor: HTMLElement, signal: AbortSignal) {
  const options = { signal };
  let followUntil = 0;
  let frame = 0;
  const atEnd = () => {
    const selection = editor.ownerDocument.getSelection();
    if (!selection?.isCollapsed || !selection.focusNode || !editor.contains(selection.focusNode)) return false;
    const tail = editor.ownerDocument.createRange();
    tail.selectNodeContents(editor);
    tail.setStart(selection.focusNode, selection.focusOffset);
    return !tail.toString().trim() && !tail.cloneContents().querySelector('[data-placeholder]');
  };
  const release = () => editor.style.removeProperty('--prompt-edit-height');
  const stop = () => {
    release();
    followUntil = 0;
    cancelAnimationFrame(frame);
  };
  const follow = () => {
    const gap = editor.scrollHeight - editor.clientHeight - editor.scrollTop;
    if (gap > 1 && performance.now() < followUntil && atEnd()) editor.scrollTop += gap;
  };
  const reserve = () => {
    const height = editor.scrollHeight;
    if (height <= editor.clientHeight || height - editor.clientHeight - editor.scrollTop > 1) return;
    if (editor.dataset.imeComposing === 'true') editor.style.setProperty('--prompt-edit-height', `${height}px`);
    followUntil = performance.now() + 400;
  };
  const after = (event: Event) => {
    if (!(event instanceof InputEvent && event.isComposing)) release();
    if (editor.scrollHeight <= editor.clientHeight) return;
    if (event instanceof InputEvent && event.inputType.startsWith('insert')) followUntil = performance.now() + 400;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(follow);
  };
  for (const type of ['compositionstart', 'compositionupdate', 'beforeinput']) editor.addEventListener(type, reserve, options);
  for (const type of ['input', 'compositionend']) editor.addEventListener(type, after, options);
  for (const type of ['wheel', 'pointerdown', 'touchstart', 'blur']) editor.addEventListener(type, stop, options);
  editor.addEventListener('keydown', event => { if (/^(Arrow|Home|End|Page)/.test(event.key)) stop(); }, options);
  editor.addEventListener('scroll', () => {
    editor.toggleAttribute('data-scrolled', editor.scrollTop > 1);
    follow();
  }, options);
  signal.addEventListener('abort', stop, { once: true });
}
