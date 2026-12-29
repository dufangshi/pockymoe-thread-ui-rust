// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection } from './contentEditablePrompt';
import { guardPromptRewrites } from './promptRewrite';
afterEach(() => document.body.replaceChildren());

function setup(prefix: string, tile = '', suffix = '') {
  const editor = document.createElement('div');
  document.body.append(editor);
  editor.append(prefix);
  if (tile) {
    const chip = document.createElement('span');
    chip.dataset.segmentType = 'attachment';
    chip.dataset.placeholder = tile;
    chip.contentEditable = 'false';
    chip.textContent = '1';
    editor.append(chip, ' ');
  }
  const start = serializeEditorPrompt(editor).length;
  editor.append(suffix);
  const caret = (offset: number) => restoreEditorSelection(editor, { start: offset, end: offset });
  caret(start);
  guardPromptRewrites(editor);
  const text = () => serializeEditorPrompt(editor);
  const key = (key: string, type = 'keydown') => editor.dispatchEvent(new KeyboardEvent(type, { key }));
  const edit = (data: string | null, mutate: () => void, mode = 'normal', inputType = data === null ? 'deleteContentBackward' : 'insertText') => {
    const options = { inputType, data };
    if (mode !== 'missing' && !editor.dispatchEvent(new InputEvent('beforeinput', { ...options, cancelable: mode === 'normal' }))) return false;
    mutate();
    editor.dispatchEvent(new InputEvent('input', options));
    return true;
  };
  const insert = (data: string) => edit(data, () => {
    const range = window.getSelection()!.getRangeAt(0);
    const node = document.createTextNode(data);
    range.insertNode(node);
    window.getSelection()!.collapse(node, data.length);
  });
  const erase = (count: number) => edit(null, () => {
    const end = snapshotEditorSelection(editor)!.end;
    restoreEditorSelection(editor, { start: end - count, end });
    window.getSelection()!.getRangeAt(0).deleteContents();
    caret(end - count);
  });
  return { editor, key, start, text, insert, erase, edit, caret };
}

it.each(['missing', 'uncancelable'])('repairs deletion before the draft reads it when beforeinput is %s', mode => {
  const { editor, key, start, text, insert, erase, edit } = setup('', '[QUOTE 1]');
  insert('临时');
  key('Backspace');
  erase(1);
  erase(1);
  const observed: string[] = [];
  editor.addEventListener('input', () => observed.push(text()));
  edit(null, () => { editor.replaceChildren(); window.getSelection()!.collapse(editor, 0); }, mode);
  expect(observed).toEqual(['[QUOTE 1] ']);
  expect(snapshotEditorSelection(editor)?.start).toBe(start);
  insert('新文字');
  expect(text()).toBe('[QUOTE 1] 新文字');
});

it.each(['[QUOTE 1]', ''])('clips a single backward replacement spanning the insertion boundary: %s', tile => {
  const { editor, key, start, text, insert } = setup('上文', tile, '下文');
  const prefix = text().slice(0, start);
  insert('临时词');
  if (tile) editor.dispatchEvent(new Event('pointerdown'));
  key('Backspace');
  const range = window.getSelection()!.getRangeAt(0).cloneRange();
  range.setStart(editor, 0);
  const options = { inputType: 'deleteContentBackward' };
  const before = new InputEvent('beforeinput', options);
  Object.defineProperty(before, 'getTargetRanges', { value: () => [range] });
  editor.dispatchEvent(before);
  range.deleteContents();
  window.getSelection()!.collapse(editor, 0);
  editor.dispatchEvent(new InputEvent('input', options));
  expect(text()).toBe(prefix + '下文');
  expect(snapshotEditorSelection(editor)?.start).toBe(start);
  insert('最终词');
  expect(text()).toBe(prefix + '最终词下文');
});

it('allows fresh backspaces, selected deletion and deliberate repeated text', () => {
  const { editor, key, start, text, insert, erase, edit } = setup('保留', '[QUOTE 1]');
  insert('字');
  key('Backspace');
  erase(1);
  key('Backspace', 'keyup');
  key('Backspace');
  expect(erase(1)).toBe(true);
  restoreEditorSelection(editor, { start: 2, end: start - 1 });
  edit(null, () => window.getSelection()!.getRangeAt(0).deleteContents());
  expect(text()).toBe('保留');
  insert('重复');
  insert('重复');
  expect(text()).toBe('保留重复重复');
});
