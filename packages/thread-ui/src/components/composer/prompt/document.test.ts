/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import { readDocument, toDomPosition } from './engine/domModel';
import { measureSelectionOffset, serializeEditorPrompt, snapshotEditorSelection, textFromClipboardHtml } from './document';

function resolveOffsetToDomPosition(editor: HTMLElement, offset: number) {
  return toDomPosition(editor, readDocument(editor), offset);
}

function restoreEditorSelection(editor: HTMLElement, range: {start: number; end: number}) {
  const start = resolveOffsetToDomPosition(editor, range.start);
  const end = resolveOffsetToDomPosition(editor, range.end);
  getSelection()!.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
}

describe('prompt serialization and clipboard', () => {
  it('extracts plain text from clipboard HTML', () => {
    expect(
      textFromClipboardHtml('<div>Hello&nbsp;<strong>world</strong></div>'),
    ).toBe('Hello\u00a0world');
    expect(textFromClipboardHtml('')).toBe('');
  });

  it('serializes attachment chips using their hidden placeholder text', () => {
    const editor = document.createElement('div');
    editor.append(document.createTextNode('Attach '));
    const chip = document.createElement('span');
    chip.dataset.segmentType = 'attachment';
    chip.dataset.placeholder = '[PHOTO cat.png]';
    chip.textContent = 'cat.png';
    editor.append(chip, document.createTextNode('\u00a0done'));

    expect(serializeEditorPrompt(editor)).toBe('Attach [PHOTO cat.png] done');
  });

  it('preserves line breaks created by contenteditable block nodes and br tags', () => {
    const editor = document.createElement('div');
    editor.append(document.createTextNode('first line'));
    const secondLine = document.createElement('div');
    secondLine.textContent = 'second line';
    const blankLine = document.createElement('div');
    blankLine.append(document.createElement('br'));
    const fourthLine = document.createElement('div');
    fourthLine.textContent = 'fourth line';
    editor.append(secondLine, blankLine, fourthLine);

    expect(serializeEditorPrompt(editor)).toBe(
      'first line\nsecond line\n\nfourth line',
    );
  });

  it('preserves line breaks when converting pasted HTML to text', () => {
    expect(
      textFromClipboardHtml('<div>alpha</div><div>beta<br>gamma</div>'),
    ).toBe('alpha\nbeta\ngamma');
  });

  it('measures selection offsets across text and attachment chips', () => {
    const editor = document.createElement('div');
    const before = document.createTextNode('A ');
    const chip = document.createElement('span');
    chip.dataset.segmentType = 'attachment';
    chip.dataset.placeholder = '[FILE report.pdf]';
    chip.textContent = 'report.pdf';
    const after = document.createTextNode(' done');
    editor.append(before, chip, after);

    expect(measureSelectionOffset(editor, before, 1)).toBe(1);
    expect(measureSelectionOffset(editor, editor, 2)).toBe(
      'A [FILE report.pdf]'.length,
    );

    const endPosition = resolveOffsetToDomPosition(
      editor,
      'A [FILE report.pdf]'.length,
    );
    expect(endPosition.node).toBe(after);
    expect(endPosition.offset).toBe(0);
  });

  it('snapshots and restores editor selections by serialized offsets', () => {
    const editor = document.createElement('div');
    const text = document.createTextNode('hello world');
    editor.append(text);
    document.body.append(editor);

    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 5);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);

    expect(snapshotEditorSelection(editor)).toEqual({ start: 1, end: 5 });

    restoreEditorSelection(editor, { start: 6, end: 11 });
    expect(window.getSelection()?.toString()).toBe('world');

    editor.remove();
  });

  it('preserves selections in dictation wrappers and multiline text around attachments', () => {
    const editor = document.createElement('div');
    editor.innerHTML = 'first<div><span style="color:inherit">hello world</span><span data-segment-type="attachment" data-placeholder="[FILE a.txt]" contenteditable="false">a.txt</span> tail</div>';
    document.body.append(editor);
    const wrapped = editor.querySelector('span')!.firstChild!;
    expect(measureSelectionOffset(editor, wrapped, 6)).toBe('first\nhello '.length);
    restoreEditorSelection(editor, { start: 'first\nhello '.length, end: 'first\nhello world'.length });
    expect(window.getSelection()?.toString()).toBe('world');
    expect(snapshotEditorSelection(editor)).toEqual({ start: 12, end: 17 });
    const after = editor.lastChild!.lastChild!;
    expect(measureSelectionOffset(editor, after, 2)).toBe('first\nhello world[FILE a.txt] t'.length);
    editor.remove();
  });
});
