// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { serializeEditorPrompt, snapshotEditorSelection } from './document';
import { createCard } from './engine/cardView';
import {
  readDocument,
  toDomPosition,
  toTextOffset,
  writeDocument,
} from './engine/domModel';
import { EditorController } from './engine/editorController';
import { tokenizePrompt } from './engine/markers';
import { collapsedAt } from './engine/text';
import type { CardDescriptor, EditorLabels } from './engine/types';

const photo: CardDescriptor = {
  clientId: 'photo-1',
  kind: 'photo',
  placeholder: '[PHOTO sky.png]',
  originalName: 'sky.png',
};
const quote: CardDescriptor = {
  clientId: 'quote-1',
  kind: 'quote',
  placeholder: '[QUOTE 1]',
  originalName: 'Passage',
  ordinal: 1,
};
const labels: EditorLabels = {
  editorName: 'editor',
  openCard: (card) => `open ${card.originalName}`,
  removeCard: (card) => `remove ${card.originalName}`,
  cardArmed: (card) => `armed ${card.originalName}`,
  cardRemoved: (card) => `removed ${card.originalName}`,
};

function createRoot(): HTMLDivElement {
  const root = document.createElement('div');
  root.tabIndex = 0;
  document.body.append(root);
  return root;
}

interface NativeEdit {
  readonly inputType: string;
  readonly mutate: () => void;
  readonly cancelable?: boolean;
  readonly isComposing?: boolean;
}

function mount(text: string, cards: readonly CardDescriptor[] = []) {
  const root = createRoot();
  const changes: string[] = [];
  const announcements: string[] = [];
  const pastedFiles: File[] = [];
  const openedCards: string[] = [];
  let now = 1000;
  const controller = new EditorController(root, {
    text,
    cards,
    labels,
    clock: () => now,
    scheduleFrame: () => undefined,
    callbacks: {
      onChange: (snapshot) => changes.push(snapshot.text),
      onSelectionChange: () => undefined,
      onKeyDown: () => undefined,
      onPasteFiles: (files) => {
        pastedFiles.push(...files);
        return true;
      },
      onFocus: () => undefined,
      onBlur: () => undefined,
      onCardOpen: (event) => openedCards.push(event.clientId),
      onCardMenu: () => false,
      onAnnounce: (message) => announcements.push(message),
    },
  });

  const wait = (duration: number): void => {
    now += duration;
  };

  const edit = ({ inputType, mutate, cancelable = true, isComposing = false }: NativeEdit) => {
    const init = { inputType, isComposing, bubbles: true };
    const proceeds = root.dispatchEvent(new InputEvent('beforeinput', { ...init, cancelable }));
    if (!proceeds) return;
    mutate();
    root.dispatchEvent(new InputEvent('input', init));
  };

  const type = (insertion: string, inputType = 'insertText', isComposing = false): void => {
    const mutate = (): void => {
      const selection = document.getSelection();
      const node = selection?.focusNode;
      const offset = selection?.focusOffset ?? 0;
      if (node instanceof Text) {
        node.insertData(offset, insertion);
        selection?.collapse(node, offset + insertion.length);
      } else if (node) {
        const inserted = document.createTextNode(insertion);
        node.insertBefore(inserted, node.childNodes[offset] ?? null);
        selection?.collapse(inserted, insertion.length);
      }
    };
    edit({ inputType, mutate, isComposing });
  };

  const backspace = (): void => {
    const mutate = (): void => {
      const selection = document.getSelection();
      const node = selection?.focusNode;
      const offset = selection?.focusOffset ?? 0;
      if (!(node instanceof Text) || offset === 0) return;
      node.deleteData(offset - 1, 1);
      selection?.collapse(node, offset - 1);
    };
    edit({ inputType: 'deleteContentBackward', mutate });
  };

  const selectByUser = (start: number, end: number): void => {
    controller.select({ start, end });
    document.dispatchEvent(new Event('selectionchange'));
  };

  const read = (): string => controller.snapshot().text;

  return {
    root,
    controller,
    changes,
    announcements,
    pastedFiles,
    openedCards,
    wait,
    edit,
    type,
    backspace,
    selectByUser,
    read,
  };
}

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

describe('document model', () => {
  const samples = [
    '',
    '\n',
    'one line',
    'one\n\ntwo\n',
    '[QUOTE 1]',
    '[QUOTE 1]\n',
    'see [PHOTO sky.png] after [QUOTE 1] now',
    '[QUOTE 1][PHOTO sky.png]中文 😀 e\u0301',
  ];

  it.each(samples)('round trips %j with stable offsets', (text) => {
    const root = createRoot();
    const cards = [photo, quote];
    writeDocument(root, tokenizePrompt(text, cards), (card) => createCard(card, labels), true);
    const content = readDocument(root);
    expect(content.text).toBe(text);
    for (let offset = 0; offset <= text.length; offset += 1) {
      if (content.cards.some((card) => card.start < offset && offset < card.end)) continue;
      const position = toDomPosition(root, content, offset);
      expect(toTextOffset(content, position.node, position.offset)).toBe(offset);
    }
  });

  it.each([
    ['abc<div>def</div><div><br></div><div>ghi</div>', 'abc\ndef\n\nghi'],
    ['<div>one</div><div>two<br></div>', 'one\ntwo'],
    ['one<br><br>', 'one\n'],
    ['one\n\n', 'one\n'],
    ['one\n', 'one'],
    ['<span>one</span><b> two</b>', 'one two'],
  ])('reads foreign markup %j as visible lines', (markup, expected) => {
    const root = createRoot();
    root.innerHTML = markup;
    expect(readDocument(root).text).toBe(expected);
  });

  it('keeps the transport label out of the rendered text', () => {
    const { root } = mount('see [PHOTO sky.png] now', [photo]);
    expect(root.textContent).toBe('see  now');
    expect(root.querySelector('[data-text]')?.getAttribute('data-text')).toBe('sky.png');
  });
});

describe('native editing', () => {
  it('never replaces the text node the keyboard is editing', () => {
    const editor = mount('hello');
    editor.controller.focus();
    const node = editor.root.firstChild;
    editor.type(' hello');
    editor.type(' hello');
    expect(editor.root.firstChild).toBe(node);
    expect(editor.read()).toBe('hello hello hello');
  });

  it('keeps only the final sentence when dictation deletes and rewrites', () => {
    const editor = mount('');
    editor.controller.focus();
    editor.type('so um meet tuesday');
    for (let count = 0; count < 18; count += 1) {
      editor.wait(4);
      editor.backspace();
    }
    editor.type("Let's meet on Tuesday.");
    expect(editor.read()).toBe("Let's meet on Tuesday.");
  });

  it('follows composition updates without touching the composed node', () => {
    const editor = mount('');
    editor.controller.focus();
    editor.root.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    editor.type('ni', 'insertCompositionText', true);
    const node = document.getSelection()?.focusNode;
    expect(node).toBeInstanceOf(Text);
    editor.edit({
      inputType: 'insertCompositionText',
      cancelable: false,
      isComposing: true,
      mutate: () => {
        (node as Text).data = '你好';
        document.getSelection()?.collapse(node ?? null, 2);
      },
    });
    editor.root.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    expect(node?.isConnected).toBe(true);
    expect(editor.read()).toBe('你好');
    expect(editor.changes).toEqual(['你好']);
  });
});

describe('card protection', () => {
  it('stops a rewriting keyboard at the quote and keeps older text', () => {
    const editor = mount('old [QUOTE 1] rough', [quote]);
    editor.controller.focus();
    for (let count = 0; count < 30; count += 1) {
      editor.wait(4);
      editor.backspace();
    }
    expect(editor.read()).toBe('old [QUOTE 1]');
    editor.type(' clean');
    expect(editor.read()).toBe('old [QUOTE 1] clean');
  });

  it('removes a card after two separate presses and restores it with undo', () => {
    const editor = mount('see [QUOTE 1]', [quote]);
    editor.controller.focus();
    editor.backspace();
    expect(editor.root.querySelector('[data-armed]')).not.toBeNull();
    expect(editor.announcements).toEqual(['armed Passage']);
    editor.wait(300);
    editor.backspace();
    expect(editor.read()).toBe('see ');
    editor.controller.undo();
    expect(editor.read()).toBe('see [QUOTE 1]');
    expect(editor.root.querySelectorAll('.composer-card')).toHaveLength(1);
  });

  it('restores a card swallowed by a non-cancelable replacement', () => {
    const editor = mount('see [PHOTO sky.png] after that', [photo]);
    editor.controller.focus();
    editor.edit({
      inputType: 'insertReplacementText',
      cancelable: false,
      mutate: () => {
        const replacement = document.createTextNode('view after that');
        editor.root.replaceChildren(replacement);
        document.getSelection()?.collapse(replacement, replacement.length);
      },
    });
    expect(editor.read()).toBe('view[PHOTO sky.png] after that');
    const end = editor.read().length;
    expect(editor.controller.snapshot().selection).toEqual(collapsedAt(end));
  });

  it('deletes cards inside a selection the user made', () => {
    const editor = mount('a [QUOTE 1] b', [quote]);
    editor.controller.focus();
    editor.selectByUser(0, 13);
    editor.edit({ inputType: 'deleteContentBackward', mutate: () => undefined });
    expect(editor.read()).toBe('');
  });

  it('opens and removes a card through its own controls', () => {
    const editor = mount('a [QUOTE 1] b', [quote]);
    const open = editor.root.querySelector('[data-card-action="open"]');
    const remove = editor.root.querySelector('[data-card-action="remove"]');
    expect(open?.getAttribute('aria-label')).toBe('open Passage');
    open?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    remove?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(editor.openedCards).toEqual(['quote-1']);
    expect(editor.read()).toBe('a  b');
  });
});

describe('host operations', () => {
  it('restores the original file on undo when the new file reuses its name', () => {
    const { controller } = mount('see [PHOTO sky.png]', [photo]);
    const replacement = { ...photo, clientId: 'next' };
    controller.removeCard(photo.clientId);
    controller.replace('see [PHOTO sky.png]', { cards: [replacement] });
    expect(controller.snapshot().cards).toEqual([replacement]);
    expect(controller.undo()).toBe(true);
    expect(controller.snapshot().cards).toEqual([]);
    expect(controller.undo()).toBe(true);
    expect(controller.snapshot().cards).toEqual([photo]);
    controller.redo();
    controller.redo();
    expect(controller.snapshot().cards).toEqual([replacement]);
  });

  it('inserts at the last caret without taking focus', () => {
    const editor = mount('before after');
    editor.controller.select(collapsedAt(7));
    editor.controller.insert('[QUOTE 1] ', { cards: [quote] });
    expect(editor.read()).toBe('before [QUOTE 1] after');
    expect(editor.controller.snapshot().selection).toEqual(collapsedAt(17));
    expect(document.activeElement).not.toBe(editor.root);
  });

  it('rejects a late clear once the user has typed more', () => {
    const editor = mount('first');
    editor.controller.focus();
    const { revision } = editor.controller.snapshot();
    editor.type(' second');
    expect(editor.controller.replace('', { ifRevision: revision })).toBe(false);
    expect(editor.read()).toBe('first second');
    const latest = editor.controller.snapshot().revision;
    expect(editor.controller.replace('', { ifRevision: latest, resetHistory: true })).toBe(true);
    expect(editor.read()).toBe('');
    expect(editor.controller.undo()).toBe(false);
  });

  it('does not let a late clear cross into another draft with the same text', () => {
    const editor = mount('same');
    const { revision } = editor.controller.snapshot();
    editor.controller.load('same');
    expect(editor.controller.replace('', { ifRevision: revision })).toBe(false);
    expect(editor.read()).toBe('same');
  });

  it('keeps cards and their elements through descriptor refreshes', () => {
    const editor = mount('see [PHOTO sky.png] now', [photo]);
    const card = editor.root.querySelector('.composer-card');
    editor.controller.setCards([{ ...photo, previewUrl: 'blob:sky', warning: 'No vision' }]);
    editor.controller.setCards([]);
    expect(editor.root.querySelector('.composer-card')).toBe(card);
    expect(card?.querySelector('img')?.getAttribute('src')).toBe('blob:sky');
    expect(editor.read()).toBe('see [PHOTO sky.png] now');
    expect(editor.changes).toEqual([]);
  });

  it('turns existing text into a card when its descriptor arrives later', () => {
    const editor = mount('see [QUOTE 1] now');
    expect(editor.root.querySelector('.composer-card')).toBeNull();
    editor.controller.setCards([quote]);
    expect(editor.root.querySelector('.composer-card')).not.toBeNull();
    expect(editor.changes).toEqual([]);
  });

  it('undoes and redoes typing from the keyboard', () => {
    const editor = mount('one');
    editor.controller.focus();
    editor.type(' two');
    const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent);
    const modifier = isApple ? { metaKey: true } : { ctrlKey: true };
    expect(press(editor.root, 'z', modifier).defaultPrevented).toBe(true);
    expect(editor.read()).toBe('one');
    press(editor.root, 'Z', { ...modifier, shiftKey: true });
    expect(editor.read()).toBe('one two');
  });

  it('leaves Enter to the browser when the host does not handle it', () => {
    const editor = mount('one');
    editor.controller.focus();
    expect(press(editor.root, 'Enter').defaultPrevented).toBe(false);
  });
});

function resolveOffsetToDomPosition(editor: HTMLElement, offset: number) {
  return toDomPosition(editor, readDocument(editor), offset);
}

function restoreEditorSelection(editor: HTMLElement, range: {start: number; end: number}) {
  const start = resolveOffsetToDomPosition(editor, range.start);
  const end = resolveOffsetToDomPosition(editor, range.end);
  getSelection()!.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
}

function setup(prefix: string, tile = '', suffix = '') {
  const prior = tile ? prefix + tile + ' ' : prefix;
  const cards: CardDescriptor[] = tile ? [{ ...quote, placeholder: tile, kind: tile.startsWith('[QUOTE') ? 'quote' : tile.startsWith('[FILE') ? 'file' : 'photo' }] : [];
  const { root: editor, controller } = mount(prior + suffix, cards);
  controller.focus();
  const start = prior.length;
  controller.select(collapsedAt(start));
  const caret = (offset: number) => restoreEditorSelection(editor, collapsedAt(offset));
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
  return { editor, key, start, text, insert, erase, edit, caret, controller };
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

it.each(['', '[QUOTE 1]', '[PHOTO x.png]', '[FILE notes.txt]'])('retracts a streamed sentence after a partial rewrite following %s', marker => {
  const { editor, key, text, insert, erase, start, controller } = setup('已有文字', marker, '后文');
  const prefix = text().slice(0, start);
  const type = (chunk: string) => {
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: chunk, keyCode: 229 }));
    insert(chunk);
    key(chunk, 'keyup');
  };
  const retract = (count: number) => {
    key('Backspace');
    for (let index = 0; index < count; index++) expect(erase(1)).toBe(true);
    key('Backspace', 'keyup');
  };
  for (const letter of '先试一句') type(letter);
  retract(4);
  type('先试一句。');
  for (const letter of '再试第二句，对吧') type(letter);
  retract(3);
  type('对吧？');
  retract(8);
  expect(text()).toBe(prefix + '先试一句。后文');
  type('再试第二句，对吧？');
  expect(text()).toBe(prefix + '先试一句。再试第二句，对吧？后文');
  expect(controller.snapshot().selection.start).toBe(text().length - 2);
});

it('keeps earlier text when an outstanding key is retracted before delivery', () => {
  const { key, text, insert, erase } = setup('');
  insert('保留。');
  insert('临时');
  key('待写');
  key('Backspace');
  for (let index = 0; index < 8; index++) erase(1);
  insert('待写');
  expect(text()).toBe('保留。');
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
  document.dispatchEvent(new Event('selectionchange'));
  edit(null, () => window.getSelection()!.getRangeAt(0).deleteContents());
  expect(text()).toBe('保留');
  insert('重复');
  insert('重复');
  expect(text()).toBe('保留重复重复');
});


it.each(['[QUOTE 1]', '[PHOTO x.png]', '[FILE notes.txt]', ''])('protects both boundaries with fragmented dictation after %s', marker => {
  const { key, text, start, insert, erase, controller } = setup('原文', marker, '后文');
  const prefix = text().slice(0, start);
  insert('前句');
  key('待写入');
  key('Backspace');
  for (let index = 0; index < 3; index++) erase(1);
  expect(text()).toBe(prefix + '前句后文');
  for (let index = 0; index < 8; index++) erase(1);
  insert('待');
  insert('写入');
  key('待写入', 'keyup');
  key('Backspace', 'keyup');
  expect(text()).toBe(prefix + '后文');
  insert('完全不同的文字\n');
  expect(text()).toBe(prefix + '完全不同的文字\n后文');
  expect(controller.snapshot().selection.start).toBe(text().length - 2);
});

it.each(['pointerdown', 'compositionstart', 'blur', 'replace', 'paste'])('abandons queued edits on %s', event => {
  const { editor, key, erase, insert, text, controller } = setup('原文');
  key('重复');
  key('Backspace');
  erase(1);
  if (event === 'replace') controller.replace('原文');
  else editor.dispatchEvent(new Event(event));
  insert('重复');
  insert('重复');
  expect(text()).toBe('原文重复重复');
});

it('counts backspaces against pending keys, including punctuation and whole emoji', () => {
  const { key, insert, erase, text, controller } = setup('原文', '', '后文');
  key('，');
  key('Backspace');
  erase(1);
  insert('，');
  key('，', 'keyup');
  key('Backspace', 'keyup');
  key('第一段');
  key('第二👩‍💻');
  key('Backspace');
  erase(1);
  insert('第一段');
  insert('第二👩‍💻');
  expect(text()).toBe('原文第一段第二后文');
  expect(controller.snapshot().selection).toEqual(collapsedAt(7));
});

it('keeps the caret where an attachment between two passages was removed', () => {
  const { controller, read } = mount('before[PHOTO sky.png] after', [photo]);
  controller.focus();
  controller.removeCard(photo.clientId);
  expect(read()).toBe('before after');
  expect(controller.snapshot().selection).toEqual(collapsedAt(6));
  expect(controller.undo()).toBe(true);
  expect(read()).toBe('before[PHOTO sky.png] after');
});

it('keeps selection and provisional text through a preview arriving before a host echo', () => {
  const { root, controller, read } = mount('first[PHOTO sky.png] tail', [photo]);
  controller.focus();
  const text = root.firstChild as Text;
  text.appendData(' new');
  getSelection()!.collapse(text, 9);
  controller.setCards([{ ...photo, previewUrl: 'blob:new' }]);
  expect(root.firstChild).toBe(text);
  expect(root.querySelector('img')?.getAttribute('src')).toBe('blob:new');
  expect(read()).toBe('first new[PHOTO sky.png] tail');
  expect(controller.snapshot().selection).toEqual(collapsedAt(9));
});

describe('multiline dictation', () => {
  const prefix = '第一段\n第二段\n';

  it.each(['Backspace', 'Process', 'input only'])('bounds a burst at the last line with %s', key => {
    const s = setup('', '', '后文');
    s.insert(prefix + '原稿');
    if (key === 'Backspace') s.key(key);
    if (key === 'Process') press(s.editor, key, { keyCode: 229 });
    for (let i = 0; i < prefix.length + 2; i++) s.erase(1);
    expect(s.text()).toBe(prefix + '后文');
    expect(s.controller.snapshot().selection).toEqual(collapsedAt(prefix.length));
    s.insert('第三段');
    expect(s.text()).toBe(prefix + '第三段后文');
  });

  it.each(['normal', 'missing', 'uncancelable'])('keeps the caret on the edited line after a native reset (%s)', mode => {
    const s = setup(prefix, '', '结尾');
    s.insert('初稿');
    const last = getSelection()!.focusNode as Text;
    s.edit(null, () => {
      last.deleteData(1, 1);
      getSelection()!.collapse(s.editor, 0);
    }, mode);
    document.dispatchEvent(new Event('selectionchange'));
    s.insert('版');
    expect(last.isConnected).toBe(true);
    expect(s.text()).toBe(prefix + '初版结尾');
    expect(s.controller.snapshot().selection).toEqual(collapsedAt(prefix.length + 2));
  });

  it.each([true, false])('keeps a stale text target out of the first paragraph (cancelable %s)', cancelable => {
    const s = setup(prefix);
    s.insert('第三');
    const range = document.createRange();
    range.setStart(s.editor.firstChild!, 0);
    range.collapse(true);
    const options = { inputType: 'insertText', data: '段', cancelable };
    const before = new InputEvent('beforeinput', options);
    Object.defineProperty(before, 'getTargetRanges', { value: () => [range] });
    if (s.editor.dispatchEvent(before)) {
      const node = document.createTextNode(options.data);
      range.insertNode(node);
      getSelection()!.collapse(node, node.length);
      s.editor.dispatchEvent(new InputEvent('input', options));
    }
    expect(s.text()).toBe(prefix + '第三段');
    expect(s.controller.snapshot().selection).toEqual(collapsedAt(prefix.length + 3));
  });

  it('clips a cross-line replacement after a quote without removing the quote', () => {
    const s = setup(prefix, '[QUOTE 1]', '后文');
    s.insert('临时词');
    const range = getSelection()!.getRangeAt(0).cloneRange();
    range.setStart(s.editor, 0);
    const before = new InputEvent('beforeinput', {
      inputType: 'insertReplacementText', data: '最终词', cancelable: true,
    });
    Object.defineProperty(before, 'getTargetRanges', { value: () => [range] });
    expect(s.editor.dispatchEvent(before)).toBe(false);
    expect(s.text()).toBe(prefix + '[QUOTE 1] 最终词后文');
    expect(s.controller.snapshot().cards).toHaveLength(1);
    expect(s.controller.undo()).toBe(true);
    expect(s.text()).toBe(prefix + '[QUOTE 1] 临时词后文');
  });

  it('expires a keyboard-only delete burst so a later delete can join lines', () => {
    const s = mount(prefix + '末尾');
    s.controller.focus();
    s.backspace();
    s.backspace();
    s.wait(300);
    s.edit({ inputType: 'deleteContentBackward', mutate: () => {
      s.root.textContent = prefix.slice(0, -1);
      getSelection()!.collapse(s.root, 1);
    } });
    expect(s.read()).toBe(prefix.slice(0, -1));
  });

  it('keeps the active words when an unrelated native delete lands in the first line', () => {
    const s = setup(prefix);
    s.insert('第三段');
    s.key('Backspace');
    s.edit(null, () => {
      (s.editor.firstChild as Text).deleteData(0, 1);
      getSelection()!.collapse(s.editor, 0);
    }, 'uncancelable');
    expect(s.text()).toBe(prefix + '第三段');
    expect(s.controller.snapshot().selection).toEqual(collapsedAt(prefix.length + 3));
  });

  it('allows a new backspace or held repeat to join lines', () => {
    for (const repeat of [true, false]) {
      const s = setup('', '', '后文');
      s.insert(prefix + '字');
      s.key('Backspace');
      s.erase(1);
      expect(s.erase(1)).toBe(false);
      if (!repeat) s.key('Backspace', 'keyup');
      press(s.editor, 'Backspace', { repeat });
      expect(s.erase(1)).toBe(true);
      expect(s.text()).toBe(prefix.slice(0, -1) + '后文');
    }
  });

  it('lets the user replace a selection across paragraphs before selectionchange', () => {
    const s = setup(prefix);
    s.insert('第三段');
    restoreEditorSelection(s.editor, { start: 1, end: prefix.length + 1 });
    s.edit(null, () => getSelection()!.getRangeAt(0).deleteContents());
    expect(s.text()).toBe('第三段');
  });

  it('does not redirect a deliberate edit at the beginning', () => {
    const s = setup(prefix);
    s.insert('第三段');
    s.editor.dispatchEvent(new Event('pointerdown'));
    s.caret(0);
    document.dispatchEvent(new Event('selectionchange'));
    s.insert('新');
    expect(s.text()).toBe('新' + prefix + '第三段');
  });
});

describe('mixed-language dictation', () => {
  const prefix = '第一段\n第二段\n';
  const lead = '我发现这个 bug 在中英混说时，特别';
  const interim = lead + '容易';
  const final = interim + '触发。';

  it.each(['insertReplacementText', 'insertCompositionText'])('can retract the entire phrase after %s', inputType => {
    const s = setup(prefix, '', '后文');
    s.insert(lead);
    const composing = inputType === 'insertCompositionText';
    if (composing) s.editor.dispatchEvent(new CompositionEvent('compositionstart'));
    const node = getSelection()!.focusNode as Text;
    s.edit('容易', () => {
      node.appendData('容易');
      getSelection()!.collapse(node, node.length);
    }, 'uncancelable', inputType);
    if (composing) s.editor.dispatchEvent(new CompositionEvent('compositionend'));
    s.insert('触');
    s.key('Backspace');
    for (let i = 0; i < interim.length + 1; i++) s.erase(1);
    s.key('Backspace', 'keyup');
    s.insert(final);
    expect(s.text()).toBe(prefix + final + '后文');
  });

  it('preserves the edit start after an inline English spelling correction', () => {
    const s = setup(prefix);
    s.insert('我发现这个 ');
    s.insert('Bug');
    const word = getSelection()!.focusNode as Text;
    s.edit('bug', () => {
      word.data = 'bug';
      getSelection()!.collapse(word, 3);
    }, 'uncancelable', 'insertReplacementText');
    s.insert(' 在中英混说时，特别容易');
    s.key('Backspace');
    for (let i = 0; i < interim.length; i++) s.erase(1);
    s.key('Backspace', 'keyup');
    s.insert(final);
    expect(s.text()).toBe(prefix + final);
  });

  it('orders delayed text-bearing 229 keys split at a space and preserves repetition', () => {
    const s = setup(prefix, '', '后文');
    press(s.editor, interim, { keyCode: 229 });
    s.key('Backspace');
    for (let i = 0; i < interim.length; i++) s.erase(1);
    s.insert('我发现这个\u00a0');
    s.insert('bug 在中英混说时，特别容易');
    s.key(interim, 'keyup');
    s.key('Backspace', 'keyup');
    s.insert(final);
    s.insert(final);
    expect(s.text()).toBe(prefix + final + final + '后文');
  });
});
