import {
  measureSelectionOffset, resolveOffsetToDomPosition, restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection,
} from './contentEditablePrompt';

const DELETE_BATCH_GAP_MS = 100;
const REPLACEMENT_WINDOW_MS = 1000;

function matchesDictationCommit(expected: string, key: string) {
  const joined = key.replace(/\n/g, '');
  return joined === expected || (/[。！？.!?]$/.test(joined) && joined.slice(0, -1) === expected);
}

function caret(editor: HTMLDivElement) {
  const selection = snapshotEditorSelection(editor);
  return selection && selection.start === selection.end ? selection.start : null;
}

function attachmentBoundary(editor: HTMLDivElement, start: number, end: number) {
  const prompt = serializeEditorPrompt(editor);
  if (!prompt.slice(Math.max(0, start - 2), end).includes(']')) return 0;
  const range = document.createRange();
  const tiles = editor.querySelectorAll('[data-segment-type="attachment"]');
  for (let index = tiles.length - 1; index >= 0; index--) {
    range.setStartAfter(tiles[index]!);
    const offset = measureSelectionOffset(editor, range.startContainer, range.startOffset);
    if (offset <= end) return offset < end && prompt[offset] === ' ' ? offset + 1 : offset;
  }
  return 0;
}

function deleteRange(editor: HTMLDivElement, from: number, to: number) {
  const start = resolveOffsetToDomPosition(editor, from);
  const stop = resolveOffsetToDomPosition(editor, to);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(stop.node, stop.offset);
  range.deleteContents();
}

export function guardPromptRewrites(editor: HTMLDivElement) {
  let origin: number | null = null;
  let boundary: { offset: number; copy: HTMLDivElement; time: number } | null = null;
  let pendingKey = '';
  let overlap: { pending: string; prefix: string } | null = null;
  let replay: { text: string; prefix: string; previous: string; time: number; received: number } | null = null;

  function reset() {
    origin = boundary = overlap = replay = null;
    pendingKey = '';
  }

  function keydown(event: KeyboardEvent) {
    boundary = null;
    if (event.isComposing || event.ctrlKey || event.metaKey || /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Delete|Escape|Tab)$/.test(event.key)) {
      reset();
      return;
    }
    if (event.key === 'Backspace') {
      const offset = pendingKey ? caret(editor) : null;
      overlap = offset === null ? null : { pending: pendingKey, prefix: serializeEditorPrompt(editor).slice(0, offset) };
      if (offset !== null) rememberBoundary(offset, event.timeStamp);
      pendingKey = '';
      replay = null;
    } else {
      pendingKey = event.key.length > 1 && !/^(Shift|Alt|Enter|CapsLock|Process|Unidentified|Dead)$/.test(event.key) ? event.key : '';
      if (replay) {
        const key = pendingKey.replace(/\r\n?/g, '\n');
        if (replay.received || !matchesDictationCommit(replay.text, key)) replay = null;
        else replay.text = key;
      }
    }
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === 'Backspace') boundary = overlap = null;
    if (replay?.received) replay = null;
    if (event.key === pendingKey) pendingKey = '';
  }

  function beforeInput(event: InputEvent) {
    if (event.isComposing || !window.getSelection()?.isCollapsed) return reset();
    if (event.inputType === 'insertText') {
      if (origin === null) origin = caret(editor);
    } else if (event.inputType === 'deleteContentBackward') {
      if (!boundary) {
        const target = event.getTargetRanges?.()[0];
        if (!target || !editor.contains(target.startContainer) || !editor.contains(target.endContainer)) return;
        const start = measureSelectionOffset(editor, target.startContainer, target.startOffset);
        const end = measureSelectionOffset(editor, target.endContainer, target.endOffset);
        if (end - start <= 1 || end !== caret(editor)) return;
        const offset = Math.max(origin !== null && origin < end ? origin : 0, attachmentBoundary(editor, start, end));
        if (start < offset && offset < end) {
          const copy = editor.cloneNode(true) as HTMLDivElement;
          deleteRange(copy, offset, end);
          boundary = { offset, copy, time: event.timeStamp };
        }
        return;
      }
      if (event.timeStamp - boundary.time > DELETE_BATCH_GAP_MS || caret(editor) !== boundary.offset) return reset();
      boundary.time = event.timeStamp;
      event.preventDefault();
    } else if (!['insertLineBreak', 'insertParagraph'].includes(event.inputType)) reset();
  }

  function rememberBoundary(offset: number, time: number) {
    if (offset === origin || (offset > 0 && attachmentBoundary(editor, offset, offset) === offset)) {
      boundary = { offset, copy: editor.cloneNode(true) as HTMLDivElement, time };
    }
  }

  function deletion(time: number) {
    const offset = caret(editor);
    if (boundary && time - boundary.time <= DELETE_BATCH_GAP_MS && (offset === null || offset < boundary.offset)) {
      const copy = boundary.copy.cloneNode(true) as HTMLDivElement;
      editor.replaceChildren(...copy.childNodes);
      restoreEditorSelection(editor, { start: boundary.offset, end: boundary.offset });
      boundary.time = time;
      return;
    }
    boundary = null;
    if (offset !== null) rememberBoundary(offset, time);
  }

  function insertion(data: string, time: number) {
    const echo = replay;
    replay = null;
    if (echo && time - echo.time < REPLACEMENT_WINDOW_MS && echo.text.startsWith(data, echo.received)) {
      echo.received += data.length;
      if (echo.received < echo.text.length) {
        replay = echo;
        return;
      }
      const committed = echo.prefix + echo.previous + echo.text;
      if (caret(editor) === committed.length && serializeEditorPrompt(editor).startsWith(committed)) {
        deleteRange(editor, echo.prefix.length, echo.prefix.length + echo.previous.length);
        const offset = echo.prefix.length + echo.text.length;
        restoreEditorSelection(editor, { start: offset, end: offset });
      }
    }
    if (overlap && boundary && data === overlap.pending) {
      const start = boundary.offset;
      const removed = overlap.prefix.slice(start);
      const prefix = overlap.prefix.slice(0, start);
      if (removed && caret(editor) === start + data.length && serializeEditorPrompt(editor).startsWith(prefix + data)) {
        replay = { text: removed + data, prefix, previous: data, time, received: 0 };
      }
    }
  }

  function input(event: Event) {
    const { inputType, data, isComposing } = event as InputEvent;
    if (isComposing) return reset();
    pendingKey = '';
    if (inputType === 'deleteContentBackward') return deletion(event.timeStamp);
    if (inputType === 'insertText' && data) insertion(data, event.timeStamp);
    else if (replay && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) insertion('\n', event.timeStamp);
    else replay = null;
    boundary = overlap = null;
  }

  const controller = new AbortController();
  const options = { signal: controller.signal };
  editor.addEventListener('keydown', keydown, options);
  editor.addEventListener('keyup', keyup, options);
  editor.addEventListener('beforeinput', beforeInput, options);
  editor.addEventListener('input', input, options);
  for (const name of ['pointerdown', 'blur', 'compositionstart']) editor.addEventListener(name, reset, options);
  return () => controller.abort();
}
