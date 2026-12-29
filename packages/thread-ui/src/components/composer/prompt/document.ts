import { readDocument, toTextOffset } from './engine/domModel';

export type PromptEditor = HTMLDivElement;

export function serializeEditorPrompt(editor: PromptEditor) {
  return readDocument(editor).text;
}

export function measureSelectionOffset(editor: PromptEditor, node: Node, offset: number) {
  return toTextOffset(readDocument(editor), node, offset);
}

export function snapshotEditorSelection(editor: PromptEditor) {
  const selection = editor.ownerDocument.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
  const content = readDocument(editor);
  const start = toTextOffset(content, range.startContainer, range.startOffset);
  return { start, end: range.collapsed ? start : toTextOffset(content, range.endContainer, range.endOffset) };
}

export function textFromClipboardHtml(html: string) {
  if (!html) return '';
  const container = new DOMParser().parseFromString(html, 'text/html').body;
  container.querySelectorAll('[data-placeholder]').forEach(element => element.removeAttribute('data-placeholder'));
  return readDocument(container, false).text;
}
