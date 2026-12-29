// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { restoreEditorSelection, serializeEditorPrompt, snapshotEditorSelection } from './contentEditablePrompt';
import { guardPromptRewrites } from './promptRewrite';
import { clearInputTrace, inputTraceReport } from './inputTrace';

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

function overlappingDictation(first = '新输入区有个问题', pending = '。有时文字会重复。请看看', lead = '') {
  const controls = setup('上文', '[QUOTE 1]', '后文');
  const { key, insert, erase, start, text } = controls;
  const prefix = text().slice(0, start) + lead;
  if (lead) insert(lead);
  insert(first);
  key(pending);
  key('Backspace');
  erase(first.length);
  insert(pending);
  key(pending, 'keyup');
  key('Backspace', 'keyup');
  return { ...controls, first, pending, prefix };
}

const introduction = '很好，现在来研究一下';
const rough = '我们如果想给我们现在的项目扩展出来一个Mac桌面APP';
const revised = '，如果我们想给现在的项目扩展出一个 Mac 桌面 APP';
const complete = introduction + revised;

it.each(['sequential', 'queued', 'early final', 'split', 'coalesced', 'another backspace'])('replaces both interrupted dictation candidates: %s', order => {
  const { editor, start, key, insert, erase, text } = setup('前文', '[QUOTE 1]', '后文');
  const prefix = text().slice(0, start);
  insert(introduction);
  key(rough);
  if (order === 'queued') key(revised);
  key('Backspace');
  erase(2);
  if (order === 'another backspace') {
    key(revised);
    key('Backspace');
  }
  erase(introduction.length - 2);
  if (order === 'early final' || order === 'coalesced') {
    key(revised);
    key(complete);
  }
  if (order === 'coalesced') insert(rough + revised);
  else if (order === 'split') { insert(rough.slice(0, 4)); insert(rough.slice(4)); }
  else insert(rough);
  key(rough, 'keyup');
  key('Backspace', 'keyup');
  if (order === 'sequential' || order === 'split') key(revised);
  if (order !== 'coalesced') insert(revised);
  key(revised, 'keyup');
  if (order !== 'early final' && order !== 'coalesced') key(complete);
  insert(introduction);
  expect(text()).toBe(prefix + rough + revised + introduction + '后文');
  insert(revised);
  expect(text()).toBe(prefix + complete + '后文');
  expect(snapshotEditorSelection(editor)?.start).toBe(prefix.length + complete.length);
  insert('继续');
  expect(text()).toBe(prefix + complete + '继续后文');
});

it('accepts punctuation on the earlier version and keeps a preceding unmatched edit', () => {
  const { key, insert, erase, text, prefix, pending } = overlappingDictation();
  key(introduction);
  insert(introduction);
  key(rough + '，');
  key('Backspace');
  erase(introduction.length);
  insert(rough + '，');
  key(revised.slice(1));
  insert(revised.slice(1));
  key(complete);
  insert(complete);
  expect(text()).toBe(prefix + pending + complete + '后文');
});

it.each(['other text', 'same ending', 'missing key', 'pointer', 'paste', 'different final', 'no overlap', 'timeout'])('keeps unrelated or interrupted candidate sequences: %s', variant => {
  const { editor, key, insert, erase, text, edit } = setup('');
  const initial = variant === 'other text' ? '请先保存我的更改' : variant === 'same ending' ? '不要开发一个 Mac 桌面 APP' : rough;
  insert(introduction);
  if (variant !== 'no overlap') key(initial);
  key('Backspace');
  erase(introduction.length);
  insert(initial);
  key(initial, 'keyup');
  key('Backspace', 'keyup');
  if (variant === 'pointer') editor.dispatchEvent(new Event('pointerdown'));
  if (variant === 'timeout') {
    const delayed = new InputEvent('input', { inputType: 'insertText', data: revised });
    Object.defineProperty(delayed, 'timeStamp', { value: delayed.timeStamp + 5000 });
    key(revised);
    editor.append(revised);
    window.getSelection()!.collapse(editor, editor.childNodes.length);
    editor.dispatchEvent(delayed);
    key(complete);
    insert(complete);
    expect(text()).toBe(initial + revised + complete);
    return;
  }
  if (variant !== 'missing key') key(revised);
  if (variant === 'paste') edit(revised, () => {
    editor.append(revised);
    window.getSelection()!.collapse(editor, editor.childNodes.length);
  }, 'normal', 'insertFromPaste');
  else insert(revised);
  key(revised, 'keyup');
  const final = variant === 'different final' ? introduction + '，不要修改这个项目' : complete;
  key(final);
  insert(final);
  expect(text()).toBe(initial + revised + final);
});

it.each([
  ['。自动去做那个review', '，自动去做 review。'],
  ['，自动去做review', '，自动去做 review。'],
  ['，自动去做审核', '，自动去做审核。'],
])('reconciles a rewrite of just the last clause: %s', (candidate, polished) => {
  const { key, insert, editor, text, first, prefix } = overlappingDictation('自动审批就是调一个小模型', candidate, '是不是应当把它也加上啊？');
  const final = first + polished;
  key(final);
  insert(first);
  expect(text()).toBe(prefix + candidate + first + '后文');
  insert(polished);
  expect(text()).toBe(prefix + final + '后文');
  expect(snapshotEditorSelection(editor)?.start).toBe(prefix.length + final.length);
});

it.each(['，不要自动去做review', '，自动去做review2', '，自动去做re view'])('keeps meaningful differences in an interim clause: %s', candidate => {
  const { key, insert, text, first, prefix } = overlappingDictation('调用一个小模型', candidate, '前一句。');
  const final = first + '，自动去做 review。';
  key(final);
  insert(final);
  expect(text()).toBe(prefix + candidate + final + '后文');
});

it('does not infer a keyboard commit from a second insertText alone', () => {
  const { insert, text, first, prefix, pending } = overlappingDictation();
  insert(first + pending);
  expect(text()).toBe(prefix + pending + first + pending + '后文');
});

it('handles the final key arriving before the interim input, without logging either phrase', () => {
  const { key, insert, erase, text } = setup('上文');
  const pending = '，候选词';
  const final = '需要保留，候选词。';
  sessionStorage.setItem('pockymoe-input-trace', '1');
  try {
    insert('前一句。需要保留');
    key(pending);
    key('Backspace');
    for (let count = 0; count < 4; count++) erase(1);
    key('Backspace', 'keyup');
    key(final);
    insert(pending);
    key(pending, 'keyup');
    insert(final);
    expect(text()).toBe('上文前一句。' + final);
    expect(inputTraceReport()).toContain('rewrite-commit');
    expect(inputTraceReport()).not.toMatch(/上文|需要保留|候选词/);
  } finally {
    sessionStorage.removeItem('pockymoe-input-trace');
    clearInputTrace();
  }
});

it('abandons the rewrite if the text after the caret changed', () => {
  const { key, insert, text, first, prefix, pending, editor } = overlappingDictation();
  const final = first + pending;
  key(final);
  editor.append('更新');
  insert(final);
  expect(text()).toBe(prefix + pending + final + '后文更新');
});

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
