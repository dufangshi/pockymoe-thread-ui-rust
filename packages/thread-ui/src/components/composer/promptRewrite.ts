import {
  measureSelectionOffset, resolveOffsetToDomPosition, restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection,
} from './contentEditablePrompt';
import { traceInput } from './inputTrace';

const DELETE_BATCH_GAP_MS = 100;
const REPLACEMENT_WINDOW_MS = 1000;

function normalizeClause(text: string) {
  return text.replace(/^[。，,]/, '').replace(/([\p{Script=Han}]) +(?=[a-zA-Z])/gu, '$1')
    .replace(/([a-zA-Z]) +(?=\p{Script=Han})/gu, '$1');
}

function matchesDictationCommit(removed: string, pending: string, key: string) {
  const joined = key.replace(/\n/g, '');
  if (!joined.startsWith(removed)) return false;
  const rest = joined.slice(removed.length);
  const clause = rest.replace(/[。！？.!?]$/, '');
  if (rest === pending || clause === pending) return true;
  const before = normalizeClause(pending);
  const after = normalizeClause(clause);
  if (after.length < 4) return false;
  if (before === after) return true;
  const filler = /^(.{2,}?)(?:那个|嗯|呃)(.{2,})$/u.exec(before);
  return !!filler && filler[1]! + filler[2]! === after;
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
  let overlap: { pending: string; prefix: string; suffix: string; offset: number; time: number } | null = null;
  let replay: { removed: string; text: string; prefix: string; suffix: string; previous: string; time: number; received: number } | null = null;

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
      overlap = null;
      if (offset !== null) {
        const prompt = serializeEditorPrompt(editor);
        overlap = { pending: pendingKey, prefix: prompt.slice(0, offset), suffix: prompt.slice(offset), offset, time: event.timeStamp };
        rememberBoundary(offset, event.timeStamp);
        traceInput(editor, 'rewrite-overlap', `pending=${pendingKey.length}`);
      }
      pendingKey = '';
      replay = null;
    } else {
      pendingKey = event.key.length > 1 && !/^(Shift|Alt|Enter|CapsLock|Process|Unidentified|Dead)$/.test(event.key) ? event.key : '';
      if (replay) acceptCommitKey();
    }
  }

  function acceptCommitKey() {
    if (!replay) return;
    const key = pendingKey.replace(/\r\n?/g, '\n');
    if (replay.text || !matchesDictationCommit(replay.removed, replay.previous, key)) {
      traceInput(editor, 'rewrite-skip', `key=${key.length}`);
      replay = null;
    } else replay.text = key;
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === 'Backspace') boundary = null;
    if (event.key === overlap?.pending) overlap = null;
    if (replay?.received && event.key === replay.text) replay = null;
    if (event.key === pendingKey) pendingKey = '';
  }

  function beforeInput(event: InputEvent) {
    if (event.isComposing || !window.getSelection()?.isCollapsed) return reset();
    if (event.inputType === 'insertText') {
      if (origin === null) origin = caret(editor);
    } else if (event.inputType === 'deleteContentBackward') {
      if (overlap && caret(editor) !== overlap.offset) overlap = null;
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
    if (overlap) {
      if (offset === null || offset >= overlap.offset || time - overlap.time >= REPLACEMENT_WINDOW_MS) overlap = null;
      else overlap.offset = offset;
    }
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
      if (caret(editor) === committed.length && serializeEditorPrompt(editor) === committed + echo.suffix) {
        deleteRange(editor, echo.prefix.length, echo.prefix.length + echo.previous.length);
        const offset = echo.prefix.length + echo.text.length;
        restoreEditorSelection(editor, { start: offset, end: offset });
        traceInput(editor, 'rewrite-commit', `replaced=${echo.previous.length}:final=${echo.text.length}`);
      } else traceInput(editor, 'rewrite-skip', 'position');
    } else if (echo) traceInput(editor, 'rewrite-skip', time - echo.time >= REPLACEMENT_WINDOW_MS ? 'timeout' : 'input');
    if (overlap && time - overlap.time < REPLACEMENT_WINDOW_MS && data === overlap.pending) {
      const { offset: start, suffix } = overlap;
      const removed = overlap.prefix.slice(start);
      const prefix = overlap.prefix.slice(0, start);
      if (removed && caret(editor) === start + data.length && serializeEditorPrompt(editor) === prefix + data + suffix) {
        replay = { removed, text: '', prefix, suffix, previous: data, time, received: 0 };
        traceInput(editor, 'rewrite-candidate', `deleted=${removed.length}`);
        if (pendingKey) acceptCommitKey();
      }
    }
  }

  function input(event: Event) {
    const { inputType, data, isComposing } = event as InputEvent;
    if (isComposing) return reset();
    if (inputType === 'deleteContentBackward') return deletion(event.timeStamp);
    if (inputType === 'insertText' && data) insertion(data, event.timeStamp);
    else if (replay && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) insertion('\n', event.timeStamp);
    else replay = null;
    pendingKey = '';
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
