// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { ThreadComposer } from '../ThreadComposer';
import { DiffDetail } from '../DiffDetail';
import type { PromptQuote } from '../composer/promptQuotes';
import { notesAtLine, QuoteNotes, type QuoteNote } from './quoteNotes';
import { QuoteScopeContext, type InsertQuoteOptions, type QuoteMenu, type QuoteScope } from './QuoteScope';

vi.mock('../graph-chat/graphChatShiki', () => ({ getGraphChatHighlighter: async () => null }));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  setLocale('en', false);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals(); });

/** One pane's scope over its real composer, as the conversation panel wires them. */
function pane(menu?: QuoteMenu) {
  const notes = new QuoteNotes();
  let sink: ((quote: PromptQuote, options?: InsertQuoteOptions) => void) | null = null;
  const scope: QuoteScope = {
    connect: (insert) => { sink = insert; notes.connect(true); return () => { sink = null; notes.connect(false); }; },
    insert: (quote, options) => { if (!sink) return false; sink(quote, options); return true; },
    reveal: vi.fn(), notes, ...(menu ? { menu } : {}),
  };
  return scope;
}
const composer = <ThreadComposer activeView="chat" onSubmit={() => true} />;
const patch = ['--- a/src/app.ts', '+++ b/src/app.ts', '@@ -1,3 +1,3 @@', ' const a = 1;', '-const b = 2;', '+const b = 3;', ' const c = 4;'].join('\n');
const show = (scope: QuoteScope, text = patch, withComposer = true) => act(async () => root.render(
  <QuoteScopeContext.Provider value={scope}><DiffDetail text={text} compact quotePath="src/app.ts" />{withComposer ? composer : null}</QuoteScopeContext.Provider>));
const adds = () => [...host.querySelectorAll<HTMLButtonElement>('.thread-diff-add')];
const field = () => host.querySelector<HTMLTextAreaElement>('.line-note textarea');
const press = (element: Element, init: MouseEventInit = {}) => act(async () => { element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })); });
const key = (element: Element, name: string) => act(async () => { element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
const type = (element: HTMLTextAreaElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
});
const chip = () => host.querySelector('.composer-quote-stack-open')?.textContent;

it('writes comments under the lines of a diff, which wait in the composer as one chip', async () => {
  const scope = pane();
  await show(scope);
  expect(adds().map((button) => button.getAttribute('aria-label'))).toEqual(['Comment on line 1', 'Comment on line 2', 'Comment on line 2', 'Comment on line 3']);
  await press(adds()[2]!);
  expect(document.activeElement).toBe(field());
  expect(host.querySelector('[data-row][data-quoting] code')?.textContent).toBe('const b = 3;');
  await type(field()!, 'Why three?');
  await key(field()!, 'Enter');
  // Back on the line for the next one; the composer did not take the focus.
  expect(document.activeElement).toBe(adds()[2]);
  expect(host.querySelector('.line-note-text')?.textContent).toBe('Why three?');
  expect(host.querySelector('.line-notes')!.previousElementSibling!.querySelector('code')!.textContent).toBe('const b = 3;');
  expect(chip()).toBe('1 annotation');

  // The removed line has the same number; it says which side it is on.
  await press(adds()[1]!);
  await key(field()!, 'Enter');
  expect(chip()).toBe('2 annotations');
  expect(scope.notes.get().notes.map(({ n, quote }) => [n, quote.path, quote.startLine, quote.side, quote.text, quote.comment])).toEqual([
    ['1', 'src/app.ts', 2, undefined, 'const b = 3;', 'Why three?'],
    ['2', 'src/app.ts', 2, 'old', 'const b = 2;', undefined],
  ]);

  await press(host.querySelector('.line-note button[aria-label="Remove quote 1"]')!);
  expect(chip()).toBe('1 annotation');
  expect([...host.querySelectorAll('.line-note-text')].map((node) => node.textContent)).toEqual(['Quoted, no comment']);
});

it('has one Tab stop, moves by arrow keys, and takes a range with Shift', async () => {
  const scope = pane();
  await show(scope);
  expect(adds().map((button) => button.tabIndex)).toEqual([0, -1, -1, -1]);
  adds()[0]!.focus();
  await key(adds()[0]!, 'ArrowDown');
  expect(document.activeElement).toBe(adds()[1]);
  expect(adds().map((button) => button.tabIndex)).toEqual([-1, 0, -1, -1]);

  await press(adds()[0]!);
  // Esc puts the writing away and stays at the line.
  await key(field()!, 'Escape');
  expect(field()).toBeNull();
  expect(document.activeElement).toBe(adds()[0]);
  // A tap on the line's number is the same press.
  await press(host.querySelectorAll('.thread-diff-line.is-context')[0]!.querySelector('.thread-diff-number')!);
  await press(adds()[3]!, { shiftKey: true });
  await key(field()!, 'Enter');
  expect(scope.notes.get().notes[0]!.quote).toMatchObject({ startLine: 1, endLine: 3, text: 'const a = 1;\nconst b = 3;\nconst c = 4;' });
});

it('offers no comments where nothing would take them', async () => {
  await show(pane(), patch, false);
  expect(adds()).toEqual([]);
  await act(async () => root.render(<DiffDetail text={patch} compact quotePath="src/app.ts" />));
  expect(adds()).toEqual([]);
});

it('adds every quote when several arrive at once', async () => {
  const scope = pane();
  await show(scope);
  const quote = (text: string): PromptQuote => ({ text, from: 'user', turn: null, turnId: null, itemId: null, path: 'src/app.ts', startLine: 1, endLine: 1 });
  await act(async () => { scope.insert(quote('one')); scope.insert(quote('two')); scope.insert(quote('three')); });
  expect(scope.notes.get().notes.map((note) => [note.n, note.quote.text])).toEqual([['1', 'one'], ['2', 'two'], ['3', 'three']]);
});

it('gives the host menu the note it is about, and every note in the composer list', async () => {
  const seen: Parameters<QuoteMenu>[0][] = [];
  const scope = pane((input) => { seen.push(input); return <button type="button" className="host-menu" onClick={input.onAct}>⋯</button>; });
  await show(scope);
  for (const index of [0, 3]) { await press(adds()[index]!); await key(field()!, 'Enter'); }
  expect(host.querySelectorAll('.line-note .host-menu')).toHaveLength(2);
  expect(seen.at(-1)!.all).toBeUndefined();
  await press(host.querySelector('.composer-quote-stack-open')!);
  const menus = document.querySelectorAll('.quote-stack .host-menu');
  expect(menus).toHaveLength(2);
  expect(seen.at(-1)!.notes.map((note) => note.n)).toEqual(['2']);
  expect(seen.at(-1)!.all!.map((note) => note.n)).toEqual(['1', '2']);
  // The list goes once something was chosen.
  await press(menus[0]!);
  expect(document.querySelector('.quote-stack')).toBeNull();
});

it('shows a note only under the line it quotes', () => {
  const note = (quote: Partial<PromptQuote>) => ({ id: 'a', n: '1', quote: { text: 'x = 1', from: 'user', turn: null, turnId: null, itemId: null, path: 'a.ts', startLine: 4, endLine: 5, ...quote } }) as QuoteNote;
  const notes = [note({ text: 'y\n  x = 1' })];
  expect(notesAtLine(notes, 'a.ts', 'new', 5, '  x = 1')).toHaveLength(1);
  expect(notesAtLine(notes, 'a.ts', 'new', 4, 'y')).toHaveLength(0);
  expect(notesAtLine(notes, 'a.ts', 'old', 5, '  x = 1')).toHaveLength(0);
  // The same number in another version of the file is another line.
  expect(notesAtLine(notes, 'a.ts', 'new', 5, '  x = 2')).toHaveLength(0);
});
