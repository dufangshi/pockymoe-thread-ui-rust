// @vitest-environment jsdom
import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { serializeEditorPrompt } from './contentEditablePrompt';
import { useComposerPromptDomSync } from './useComposerPromptDomSync';
import type { PromptSegment } from './composerUtils';

it('updates native attachment tiles without a new preview URL or resetting the caret', () => {
  const host = document.createElement('div');
  const editor = document.createElement('textarea');
  const tiles = document.createElement('div');
  tiles.dataset.promptTiles = '';
  host.append(tiles, editor);
  document.body.append(host);
  const preview = { current: '' };
  const marker = '[FILE a.txt]';
  function Harness({ attached }: { attached: boolean }) {
    const segments: PromptSegment[] = attached ? [
      { type: 'attachment', key: 'file', attachment: { clientId: 'file', placeholder: marker, kind: 'file', originalName: 'a.txt', file: new File([], 'a.txt') } },
    ] : [];
    useComposerPromptDomSync({ promptRef: { current: editor }, isShellView: false,
      prompt: attached ? marker : '', promptSegments: segments, attachmentPreviewUrls: {}, previewSignature: '',
      pendingSelectionRef: { current: null }, pendingInsertedAttachmentIdsRef: { current: [] },
      selectionSnapshotRef: { current: null }, renderedPreviewSignatureRef: preview,
      serializeEditorPrompt: () => serializeEditorPrompt(editor), restoreSelection: vi.fn(),
      editorTextRef: { current: null }, adoptEditorText: vi.fn(),
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  const render = (attached: boolean) => flushSync(() => root.render(<Harness attached={attached} />));
  render(false);
  render(true);
  expect(tiles.querySelector('[data-client-id=file]')).not.toBeNull();
  editor.focus();
  editor.setSelectionRange(0, 0);
  render(true);
  expect(editor.selectionStart).toBe(0);
  render(false);
  expect(tiles.childElementCount).toBe(0);
  flushSync(() => root.unmount());
  host.remove();
});

it('updates an asynchronous image preview without replacing dictation text or moving its selection', () => {
  const editor = document.createElement('div');
  editor.tabIndex = 0;
  editor.innerHTML = '<span style="color:inherit">dictated text</span><span data-segment-type="attachment" data-client-id="photo" data-placeholder="[PHOTO a.png]" contenteditable="false"></span> tail';
  document.body.append(editor);
  const dictated = editor.firstChild!.firstChild!;
  const editorRef = createRef<HTMLDivElement>();
  editorRef.current = editor;
  const segments: PromptSegment[] = [
    { type: 'text', key: 'before', text: 'dictated text' },
    { type: 'attachment', key: 'photo', attachment: { clientId: 'photo', placeholder: '[PHOTO a.png]', kind: 'photo', originalName: 'a.png', file: new File([], 'a.png') } },
    { type: 'text', key: 'after', text: ' tail' },
  ];
  const pending = { current: null };
  const inserted = { current: [] };
  const preview = { current: '' };
  function Harness({ url }: { url: string }) {
    useComposerPromptDomSync({ promptRef: editorRef, isShellView: false,
      prompt: 'dictated text[PHOTO a.png] tail', promptSegments: segments,
      attachmentPreviewUrls: url ? { photo: url } : {}, previewSignature: url,
      pendingSelectionRef: pending, pendingInsertedAttachmentIdsRef: inserted,
      selectionSnapshotRef: pending, renderedPreviewSignatureRef: preview,
      serializeEditorPrompt: () => serializeEditorPrompt(editor), restoreSelection: () => { throw new Error('Native selection must not be restored'); },
      editorTextRef: { current: null }, adoptEditorText: () => {},
    });
    return null;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(<Harness url="" />));
  editor.focus();
  const range = document.createRange();
  range.setStart(dictated, 3); range.collapse(true);
  window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range);
  flushSync(() => root.render(<Harness url="blob:preview" />));
  expect(editor.firstChild!.firstChild).toBe(dictated);
  expect(window.getSelection()?.anchorNode).toBe(dictated);
  expect(window.getSelection()?.anchorOffset).toBe(3);
  expect(editor.querySelector('img')?.getAttribute('src')).toBe('blob:preview');
  expect(serializeEditorPrompt(editor)).toBe('dictated text[PHOTO a.png] tail');
  flushSync(() => root.unmount());
  editor.remove();
});

function mountSync(editor: HTMLDivElement, options: { editorText: string | null; adopt?: () => void; restore?: (selection: unknown) => void; snapshot?: { start: number; end: number } | null }) {
  const editorRef = createRef<HTMLDivElement>();
  editorRef.current = editor;
  const editorTextRef = { current: options.editorText };
  const snapshot = { current: options.snapshot ?? null };
  function Harness({ prompt }: { prompt: string }) {
    useComposerPromptDomSync({ promptRef: editorRef, isShellView: false, prompt,
      promptSegments: prompt ? [{ type: 'text', key: 'text', text: prompt }] : [], attachmentPreviewUrls: {}, previewSignature: '',
      pendingSelectionRef: { current: null }, pendingInsertedAttachmentIdsRef: { current: [] },
      selectionSnapshotRef: snapshot, renderedPreviewSignatureRef: { current: '' },
      serializeEditorPrompt: () => serializeEditorPrompt(editor), restoreSelection: options.restore ?? (() => {}),
      editorTextRef, adoptEditorText: options.adopt ?? (() => {}),
    });
    return null;
  }
  const root = createRoot(document.createElement('div'));
  return { render: (prompt: string) => flushSync(() => root.render(<Harness prompt={prompt} />)), unmount: () => { flushSync(() => root.unmount()); editor.remove(); }, editorTextRef };
}

it('leaves the editor alone when a keyboard has moved past the text the state came from', () => {
  // A voice keyboard wrote "raw words", the editor reported it, and the keyboard
  // is now deleting it to insert the tidied text: the state is one step behind.
  const editor = document.createElement('div');
  editor.tabIndex = 0;
  editor.textContent = 'earlier. raw wo';
  document.body.append(editor);
  editor.focus();
  const node = editor.firstChild!;
  const adopt = vi.fn();
  const sync = mountSync(editor, { editorText: 'earlier. raw words', adopt, restore: () => { throw new Error('The caret must stay where the keyboard has it'); } });
  sync.render('earlier. raw words');
  expect(editor.firstChild).toBe(node);
  expect(editor.textContent).toBe('earlier. raw wo');
  // The newer text is taken into the state instead.
  expect(adopt).toHaveBeenCalledTimes(1);
  sync.unmount();
});

it.each([true, false])('keeps a mid-sentence dictation edit in a restored draft (focused=%s)', focused => {
  const editor = document.createElement('div');
  editor.tabIndex = 0;
  document.body.append(editor);
  const restore = vi.fn();
  const adopt = vi.fn();
  const sync = mountSync(editor, { editorText: null, adopt, restore });
  const draft = '开头🙂\n请帮我看看后面的报告。';
  sync.render(draft);
  editor.focus();
  const text = editor.firstChild as Text;
  const start = draft.indexOf('看看');
  text.deleteData(start, 2);
  window.getSelection()!.collapse(text, start);
  if (!focused) editor.blur();
  sync.render(draft);
  expect(editor.firstChild).toBe(text);
  expect(restore).not.toHaveBeenCalled();
  expect(adopt).toHaveBeenCalledOnce();
  if (focused) expect(window.getSelection()!.anchorOffset).toBe(start);
  text.insertData(start, '仔细检查');
  expect(serializeEditorPrompt(editor)).toBe('开头🙂\n请帮我仔细检查后面的报告。');
  sync.unmount();
});

it('still applies a change that did not come from the editor, and never leaves the caret at the start', () => {
  const editor = document.createElement('div');
  editor.tabIndex = 0;
  editor.textContent = 'typed text';
  document.body.append(editor);
  editor.focus();
  const restore = vi.fn();
  const sync = mountSync(editor, { editorText: 'typed text', restore });
  sync.render('typed text');
  expect(restore).not.toHaveBeenCalled();
  // Sent: the host clears the draft. That is not the editor's own text.
  sync.render('');
  expect(editor.textContent).toBe('');
  // A quote added from outside, with no caret position known: it goes to the end.
  sync.render('typed text and a quote');
  expect(editor.textContent).toBe('typed text and a quote');
  expect(restore).toHaveBeenLastCalledWith({ start: 22, end: 22 });
  expect(sync.editorTextRef.current).toBeNull();
  sync.unmount();
});

it('rebuilds an unfocused editor from the state even when the text came from it', () => {
  const editor = document.createElement('div');
  editor.textContent = 'stale';
  document.body.append(editor);
  const adopt = vi.fn();
  const sync = mountSync(editor, { editorText: 'current', adopt });
  sync.render('current');
  expect(editor.textContent).toBe('current');
  expect(adopt).not.toHaveBeenCalled();
  sync.unmount();
});

it('marks photo chips as unsupported before send and clears the mark when switched to a vision model', () => {
  const editor = document.createElement('div');
  document.body.append(editor);
  const editorRef = createRef<HTMLDivElement>();
  editorRef.current = editor;
  const segments: PromptSegment[] = [
    { type: 'attachment', key: 'photo', attachment: { clientId: 'photo', placeholder: '[PHOTO shot.png]', kind: 'photo', originalName: 'shot.png', file: new File([], 'shot.png', { type: 'image/png' }) } },
    { type: 'text', key: 'sp', text: ' ' },
    { type: 'attachment', key: 'doc', attachment: { clientId: 'doc', placeholder: '[FILE notes.txt]', kind: 'file', originalName: 'notes.txt', file: new File([], 'notes.txt', { type: 'text/plain' }) } },
  ];
  const previewRef = { current: '' };
  function Harness({ imageSupported }: { imageSupported: boolean }) {
    useComposerPromptDomSync({
      promptRef: editorRef,
      isShellView: false,
      prompt: '[PHOTO shot.png] [FILE notes.txt]',
      promptSegments: segments,
      attachmentPreviewUrls: {},
      previewSignature: imageSupported ? 'img:1' : 'img:0',
      imageSupported,
      pendingSelectionRef: { current: null },
      pendingInsertedAttachmentIdsRef: { current: [] },
      selectionSnapshotRef: { current: null },
      renderedPreviewSignatureRef: previewRef,
      serializeEditorPrompt: () => serializeEditorPrompt(editor),
      restoreSelection: () => {},
      editorTextRef: { current: null },
      adoptEditorText: () => {},
    });
    return null;
  }
  const host = document.createElement('div');
  const root = createRoot(host);
  flushSync(() => root.render(<Harness imageSupported={false} />));
  const photoChip = editor.querySelector<HTMLElement>('[data-client-id="photo"]')!;
  const fileChip = editor.querySelector<HTMLElement>('[data-client-id="doc"]')!;
  expect(photoChip.dataset.imageUnsupported).toBe('true');
  expect(photoChip.getAttribute('aria-label')).toContain('not sent');
  expect(photoChip.querySelector('.attachment-tile-warning')?.textContent).toBe('Not sent');
  expect(fileChip.dataset.imageUnsupported).toBeUndefined();
  expect(fileChip.querySelector('.attachment-tile-warning')).toBeNull();

  // Switching to a vision model updates the photo chip in place without disturbing text.
  flushSync(() => root.render(<Harness imageSupported={true} />));
  const updatedPhotoChip = editor.querySelector<HTMLElement>('[data-client-id="photo"]')!;
  expect(updatedPhotoChip.dataset.imageUnsupported).toBeUndefined();
  expect(updatedPhotoChip.querySelector('.attachment-tile-warning')).toBeNull();
  expect(serializeEditorPrompt(editor)).toBe('[PHOTO shot.png] [FILE notes.txt]');
  flushSync(() => root.unmount());
  editor.remove();
});
