// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { guardNativePrompt } from './nativePrompt';
import { removeEditorAttachment, restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection } from './contentEditablePrompt';

afterEach(() => document.body.replaceChildren());

function setup(before: string, after = '') {
  const editor = document.createElement('textarea');
  const tiles = document.createElement('div');
  tiles.dataset.promptTiles = '';
  document.body.append(tiles, editor);
  editor.value = before + after;
  editor.focus();
  restoreEditorSelection(editor, { start: before.length, end: before.length });
  guardNativePrompt(editor);
  const key = (key: string, type = 'keydown') => editor.dispatchEvent(new KeyboardEvent(type, { key }));
  const edit = (data: string | null, inputType = data === null ? 'deleteContentBackward' : 'insertText') => {
    const init = { inputType, data };
    if (!editor.dispatchEvent(new InputEvent('beforeinput', { ...init, cancelable: true }))) return;
    const { selectionStart, selectionEnd } = editor;
    const start = data === null && selectionStart === selectionEnd ? Math.max(0, selectionStart - 1) : selectionStart;
    editor.setRangeText(data ?? '', start, selectionEnd, 'end');
    editor.dispatchEvent(new InputEvent('input', init));
  };
  return { editor, tiles, key, edit };
}

it.each(['[QUOTE 1]', '[PHOTO x.png]', '[FILE notes.txt]', ''])('orders delayed insert and backspaces without comparing the replacement: %s', marker => {
  const prefix = `原文${marker} `;
  const { editor, tiles, key, edit } = setup(prefix, '后文');
  if (marker) {
    const tile = document.createElement('span');
    tile.dataset.placeholder = marker;
    tiles.append(tile);
  }
  edit('前句');
  key('待写入');
  key('Backspace');
  for (let index = 0; index < 3; index++) edit(null);
  expect(editor.value).toBe(prefix + '前句后文');
  for (let index = 0; index < 8; index++) edit(null);
  edit('待写入');
  key('待写入', 'keyup');
  key('Backspace', 'keyup');
  expect(editor.value).toBe(prefix + '后文');
  edit('完全不同的文字\n');
  expect(serializeEditorPrompt(editor)).toBe(prefix + '完全不同的文字\n后文');
  expect(snapshotEditorSelection(editor)?.start).toBe(editor.value.length - 2);
});

it('orders a single delayed punctuation key before a backspace', () => {
  const { editor, key, edit } = setup('保留');
  key('，');
  key('Backspace');
  edit(null);
  edit('，');
  key('，', 'keyup');
  key('Backspace', 'keyup');
  edit('。');
  expect(editor.value).toBe('保留。');
});

it('consumes only the backspaces actually issued, including a whole emoji', () => {
  const { editor, key, edit } = setup('原文', '后文');
  key('第一段');
  key('第二👩‍💻');
  key('Backspace');
  edit(null);
  edit('第一段');
  edit('第二👩‍💻');
  expect(editor.value).toBe('原文第一段第二后文');
  expect(editor.selectionStart).toBe(7);
});

it.each(['pointerdown', 'compositionstart', 'blur', 'prompt-sync', 'paste'])('abandons pending edits on %s', event => {
  const { editor, key, edit } = setup('原文');
  key('重复');
  key('Backspace');
  edit(null);
  editor.dispatchEvent(new Event(event));
  edit('重复');
  edit('重复');
  expect(editor.value).toBe('原文重复重复');
});

it('does not discard candidate-like inserts that were not backspaced', () => {
  const { editor, edit } = setup('');
  edit('我们如果想给我们现在的项目扩展出来一个Mac桌面APP');
  edit('，如果我们想给现在的项目扩展出一个 Mac 桌面 APP');
  edit('很好，现在来研究一下，如果我们想给现在的项目扩展出一个 Mac 桌面 APP');
  expect(editor.value.match(/APP/g)).toHaveLength(3);
});

it('keeps file markers atomic and allows explicit removal', () => {
  const { editor, tiles, key, edit } = setup('前[FILE a][FILE b]', '后');
  const first = document.createElement('span');
  first.dataset.placeholder = '[FILE a]';
  const second = document.createElement('span');
  second.dataset.placeholder = '[FILE b]';
  tiles.append(first, second);
  key('Backspace');
  edit(null);
  expect(editor.value).toBe('前[FILE a]后');
  removeEditorAttachment(editor, first);
  expect(editor.value).toBe('前后');
});
