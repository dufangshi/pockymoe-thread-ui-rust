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
  const paragraph = () => edit(null, () => {
    const range = window.getSelection()!.getRangeAt(0);
    const node = document.createElement('br');
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
  }, 'normal', 'insertParagraph');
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
  return { editor, key, start, text, insert, paragraph, erase, edit, caret };
}

it.each(['[QUOTE 1]', '[PHOTO x.png]', '[FILE a.txt]', ''])('contains overlapping keyboard rewrites at the insertion point: %s', tile => {
  const { editor, key, start, text, insert, erase } = setup('上文', tile, '下文');
  const before = text().slice(0, start);
  insert('开头临时词');
  key('Backspace');
  erase(3);
  key('Backspace', 'keyup');
  key('开头，修改后');
  key('Backspace');
  erase(1);
  erase(1);
  for (let index = 0; index < 9; index++) expect(erase(1)).toBe(false);
  expect(text()).toBe(before + '下文');
  insert('开头，修改后');
  key('开头，修改后', 'keyup');
  key('Backspace', 'keyup');
  key('开头开头，修改后');
  insert('开头开头，修改后');
  expect(text()).toBe(before + '开头开头，修改后下文');
  expect(snapshotEditorSelection(editor)?.start).toBe(start + '开头开头，修改后'.length);
});

function overlappingDictation() {
  const controls = setup('上文', '[QUOTE 1]', '后文');
  const { key, insert, erase, start, text } = controls;
  const prefix = text().slice(0, start);
  const first = '新输入区有个问题';
  const pending = '。有时文字会重复。请看看';
  insert(first);
  key(pending);
  key('Backspace');
  erase(first.length);
  insert(pending);
  key(pending, 'keyup');
  key('Backspace', 'keyup');
  return { ...controls, first, pending, prefix };
}

it('waits for the entire multiline keyboard commit before removing the interim candidate', () => {
  const { key, insert, paragraph, editor, start, text, first, pending, prefix } = overlappingDictation();
  const final = first + '。\n有时文字会重复。\n请看看。';
  key(final);
  insert(first + '。');
  paragraph();
  insert('有时文字会重复。');
  paragraph();
  expect(text()).toBe(prefix + pending + first + '。\n有时文字会重复。\n后文');
  insert('请看看。');
  expect(text()).toBe(prefix + final + '后文');
  expect(snapshotEditorSelection(editor)?.start).toBe(start + final.length);
  insert('继续');
  expect(text()).toBe(prefix + final + '继续后文');
});

it.each(['different words', 'interrupted', 'changed input'])('preserves unmatched dictation: %s', variant => {
  const { key, insert, paragraph, editor, text, first, pending, prefix } = overlappingDictation();
  const last = variant === 'different words' ? '请再看看。' : '请看看。';
  key(first + '。\n有时文字会重复。' + last);
  insert(first + '。');
  paragraph();
  if (variant === 'interrupted') editor.dispatchEvent(new Event('pointerdown'));
  const tail = variant === 'changed input' ? '别的内容' : '有时文字会重复。' + last;
  insert(tail);
  expect(text()).toBe(prefix + pending + first + '。\n' + tail + '后文');
});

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
