import { traceInput } from './inputTrace';

type PendingKey = { text: string; keep: number; breaks?: number[] };

function reserveBackspace(keys: PendingKey[]) {
  const pending = keys.findLast(key => key.keep > 0);
  if (!pending) return false;
  pending.breaks ??= Array.from(new Intl.Segmenter().segment(pending.text), part => part.index);
  pending.keep = pending.breaks.pop() ?? 0;
  return true;
}

function tileRanges(editor: HTMLTextAreaElement) {
  const tiles = editor.parentElement?.querySelectorAll<HTMLElement>('[data-prompt-tiles] [data-placeholder]') ?? [];
  return Array.from(tiles).flatMap(tile => {
    const placeholder = tile.dataset.placeholder!;
    const start = editor.value.indexOf(placeholder);
    return start < 0 ? [] : [{ start, end: start + placeholder.length }];
  });
}

export function guardNativePrompt(editor: HTMLTextAreaElement) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const pending: PendingKey[] = [];
  let origin: number | null = null;
  let barrier: number | null = null;
  let offset = 0;

  function reset() {
    pending.length = 0;
    origin = barrier = null;
  }

  editor.addEventListener('keydown', event => {
    barrier = null;
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.keyCode === 229 ||
        editor.selectionStart !== editor.selectionEnd) return reset();
    const caret = editor.selectionStart;
    if (event.key === 'Backspace') {
      if (caret !== offset) pending.length = 0;
      barrier = origin !== null && (origin < caret || (pending.length && origin === caret)) ? origin : 0;
      for (const { end } of tileRanges(editor)) {
        if (end < caret) barrier = Math.max(barrier, end + Number(editor.value[end] === ' ' && end + 1 < caret));
      }
      return;
    }
    if (/^(?:Arrow\w+|Home|End|PageUp|PageDown|Delete|Escape|Tab|Enter|Dead|Unidentified|Process|Shift|CapsLock)$/.test(event.key)) return reset();
    if (event.repeat || !event.key || /^F\d+$/.test(event.key)) return;
    if (offset !== caret) pending.length = 0;
    offset = caret;
    pending.push({ text: event.key, keep: event.key.length });
  }, options);

  editor.addEventListener('keyup', event => {
    if (event.key === 'Backspace') barrier = null;
    if (pending[0]?.text === event.key) pending.shift();
  }, options);

  editor.addEventListener('beforeinput', event => {
    if (event.isComposing || !event.cancelable || event.defaultPrevented || editor.dataset.imeComposing) return reset();
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const backward = event.inputType === 'deleteContentBackward';
    const forward = event.inputType === 'deleteContentForward';
    if (start !== end) reset();
    else if (backward && barrier !== null) {
      if (start === offset && reserveBackspace(pending)) {
        event.preventDefault();
        traceInput(editor, 'backspace-deferred');
        return;
      }
      if (start <= barrier) {
        event.preventDefault();
        return;
      }
    } else if (event.inputType === 'insertText') {
      origin ??= start;
      const key = pending[0];
      if (key && key.keep === 0 && key.text === event.data && offset === start) {
        event.preventDefault();
        pending.shift();
        traceInput(editor, 'backspace-applied');
        return;
      }
    } else reset();

    if (!backward && !forward && !event.inputType.startsWith('insert')) return;
    for (const tile of tileRanges(editor)) {
      if (start === end && !backward && !forward && start > tile.start && start < tile.end) {
        editor.setSelectionRange(tile.end, tile.end);
      } else if ((start < tile.end && end > tile.start) ||
          (backward && start === tile.end) || (forward && end === tile.start)) {
        editor.setSelectionRange(Math.min(editor.selectionStart, tile.start), Math.max(editor.selectionEnd, tile.end));
      }
    }
  }, options);

  editor.addEventListener('input', event => {
    const input = event as InputEvent;
    if (input.isComposing || editor.dataset.imeComposing) return reset();
    if (input.inputType === 'deleteContentBackward') {
      offset = editor.selectionStart;
      return;
    }
    barrier = null;
    if (input.inputType !== 'insertText') return reset();
    const key = pending.shift();
    if (!key) return;
    if (input.data !== key.text || editor.selectionStart !== offset + key.text.length ||
        editor.selectionEnd !== editor.selectionStart || editor.value.slice(offset, editor.selectionEnd) !== key.text) {
      pending.length = 0;
      return;
    }
    if (key.keep < key.text.length) {
      editor.setRangeText('', offset + key.keep, editor.selectionEnd, 'end');
      traceInput(editor, 'backspace-applied');
    }
    offset = editor.selectionEnd;
  }, options);
  for (const name of ['pointerdown', 'blur', 'compositionstart', 'paste', 'cut', 'drop', 'prompt-sync']) {
    editor.addEventListener(name, reset, options);
  }
  return () => controller.abort();
}
