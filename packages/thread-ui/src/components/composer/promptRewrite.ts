import {
  measureSelectionOffset, resolveOffsetToDomPosition, restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection,
} from './contentEditablePrompt';
import { traceInput } from './inputTrace';

const DELETE_BATCH_GAP_MS = 100;
const REPLACEMENT_WINDOW_MS = 1000;
const MAX_REWRITE_KEYS = 8;
const REVISION_END_LENGTH = 8;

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

function matchesCandidates(removed: string, candidates: string[], key: string) {
  if (matchesDictationCommit(removed, candidates.join(''), key)) return true;
  if (candidates.length < 2) return false;
  const joined = key.replace(/\n/g, '');
  if (!joined.startsWith(removed)) return false;
  const clause = (value: string) => normalizeClause(value).replace(/[。，,！？.!?]$/, '');
  const latest = clause(candidates.at(-1)!);
  if (!latest || clause(joined.slice(removed.length)) !== latest) return false;
  const ending = latest.slice(-REVISION_END_LENGTH);
  const opening = latest.slice(0, -REVISION_END_LENGTH);
  return candidates.slice(0, -1).every(candidate => {
    const earlier = clause(candidate);
    if (earlier === latest) return true;
    const head = earlier.slice(0, -REVISION_END_LENGTH);
    return head.length >= 2 && opening.length >= 2 && earlier.endsWith(ending)
      && head.includes(opening.slice(0, 2)) && opening.includes(head.slice(0, 2));
  });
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
  const pending: string[] = [];
  let overlap: { prefix: string; suffix: string; offset: number; time: number; received: number; keys: string[] } | null = null;

  function endRewrite() {
    overlap = null;
    pending.length = 0;
  }

  function reset() {
    origin = boundary = null;
    endRewrite();
  }

  function keydown(event: KeyboardEvent) {
    boundary = null;
    if (event.isComposing || event.ctrlKey || event.metaKey || /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Delete|Escape|Tab)$/.test(event.key)) {
      reset();
      return;
    }
    if (event.key !== 'Backspace') {
      if (event.key.length <= 1 || /^(Shift|Alt|Enter|CapsLock|Process|Unidentified|Dead)$/.test(event.key)) return endRewrite();
      if (pending.length + (overlap?.keys.length ?? 0) >= MAX_REWRITE_KEYS) return endRewrite();
      pending.push(event.key.replace(/\r\n?/g, '\n'));
      return;
    }
    const offset = pending.length ? caret(editor) : null;
    if (offset === null || overlap?.received) return endRewrite();
    if (overlap?.keys.length) overlap = null;
    if (overlap && overlap.offset !== offset) return endRewrite();
    if (!overlap) {
      const prompt = serializeEditorPrompt(editor);
      overlap = { prefix: prompt.slice(0, offset), suffix: prompt.slice(offset), offset, time: event.timeStamp, received: 0, keys: [] };
      traceInput(editor, 'rewrite-overlap', `pending=${pending[0]!.length}`);
    }
    rememberBoundary(offset, event.timeStamp);
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === 'Backspace') boundary = null;
    if (pending.includes(event.key.replace(/\r\n?/g, '\n'))) endRewrite();
  }

  function beforeInput(event: InputEvent) {
    if (event.isComposing || !window.getSelection()?.isCollapsed) return reset();
    if (event.inputType === 'insertText') {
      if (origin === null) origin = caret(editor);
    } else if (event.inputType === 'deleteContentBackward') {
      if (overlap && (overlap.received || overlap.keys.length || caret(editor) !== overlap.offset)) endRewrite();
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
      if (offset === null || offset >= overlap.offset || time - overlap.time >= REPLACEMENT_WINDOW_MS) endRewrite();
      else overlap.offset = offset;
    }
    if (offset !== null) rememberBoundary(offset, time);
  }

  function insertion(data: string, time: number) {
    if (!overlap || overlap.offset === overlap.prefix.length) return endRewrite();
    const { offset, prefix, suffix, received, keys } = overlap;
    if (time - overlap.time >= REPLACEMENT_WINDOW_MS || !pending.join('').startsWith(data, received)) {
      traceInput(editor, 'rewrite-skip', time - overlap.time >= REPLACEMENT_WINDOW_MS ? 'timeout' : 'input');
      return endRewrite();
    }
    overlap.received += data.length;
    if (!received && !keys.length) overlap.time = time;
    while (pending.length && overlap.received >= pending[0]!.length) {
      const next = pending.shift()!;
      keys.push(next);
      overlap.received -= next.length;
    }
    if (pending.length) return;
    const announced = keys.join('');
    if (caret(editor) !== offset + announced.length || serializeEditorPrompt(editor) !== prefix.slice(0, offset) + announced + suffix) {
      traceInput(editor, 'rewrite-skip', 'position');
      return endRewrite();
    }
    const removed = prefix.slice(offset);
    traceInput(editor, 'rewrite-candidate', `deleted=${removed.length}:keys=${keys.length}`);
    if (keys.length < 2) return;
    const final = keys.at(-1)!;
    if (!matchesCandidates(removed, keys.slice(0, -1), final)) return;
    const replaced = announced.length - final.length;
    endRewrite();
    deleteRange(editor, offset, offset + replaced);
    restoreEditorSelection(editor, { start: offset + final.length, end: offset + final.length });
    traceInput(editor, 'rewrite-commit', `replaced=${replaced}:final=${final.length}`);
  }

  function input(event: Event) {
    const { inputType, data, isComposing } = event as InputEvent;
    if (isComposing) return reset();
    if (inputType === 'deleteContentBackward') return deletion(event.timeStamp);
    if (inputType === 'insertText' && data) insertion(data, event.timeStamp);
    else if (overlap && (inputType === 'insertParagraph' || inputType === 'insertLineBreak')) insertion('\n', event.timeStamp);
    else endRewrite();
    boundary = null;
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
