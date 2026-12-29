import {
  measureSelectionOffset, resolveOffsetToDomPosition, restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection,
} from './contentEditablePrompt';
const DELETE_BATCH_GAP_MS = 100;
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
  function reset() {
    origin = boundary = null;
  }

  function keydown(event: KeyboardEvent) {
    boundary = null;
    if (event.isComposing || event.ctrlKey || event.metaKey || /^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Delete|Escape|Tab)$/.test(event.key)) {
      reset();
      return;
    }
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === 'Backspace') boundary = null;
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

  function input(event: Event) {
    const { inputType, isComposing } = event as InputEvent;
    if (isComposing) return reset();
    if (inputType === 'deleteContentBackward') return deletion(event.timeStamp);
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
