// @vitest-environment jsdom
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { QuoteMark } from './QuoteReveal';
import { QuoteScopeContext, type QuoteScope } from './QuoteScope';
import { QuoteNotes } from './quoteNotes';
import { QuoteSelectionPill } from './QuoteSelectionPill';

let root: Root;
let host: HTMLDivElement;
const frame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setLocale('en', false);
  Range.prototype.getBoundingClientRect = () => new DOMRect(100, 300, 120, 18);
  Range.prototype.getClientRects = () => [new DOMRect(100, 300, 120, 18)] as unknown as DOMRectList;
  // The conversation fills the window.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 800));
  host = document.createElement('div');
  host.innerHTML = `<div class="thread-timeline-surface"><div data-turn-id="t1">
    <div data-testid="chat-message" data-message-id="m1" data-role="assistant"><p>Use a queue per device, then retry twice.</p></div>
  </div></div><div class="composer"></div>`;
  document.body.append(host);
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => { act(() => root.unmount()); window.getSelection()?.removeAllRanges(); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function select(text: string) {
  const node = host.querySelector('p')!.firstChild as Text;
  const at = node.data.indexOf(text);
  const range = document.createRange();
  range.setStart(node, at);
  range.setEnd(node, at + text.length);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

function renderPill(scope: Partial<QuoteScope>) {
  const onQuote = vi.fn();
  const pane = createRef<HTMLElement>();
  (pane as { current: HTMLElement }).current = host;
  const composer = { current: host.querySelector<HTMLElement>('.composer') };
  const full: QuoteScope = { connect: () => () => {}, insert: () => true, reveal: vi.fn(), notes: new QuoteNotes(), ...scope };
  act(() => root.render(
    <QuoteScopeContext.Provider value={full}>
      <QuoteSelectionPill root={pane} composerRef={composer} turnNumber={() => 7} onQuote={onQuote} />
    </QuoteScopeContext.Provider>,
  ));
  return onQuote;
}

it('offers Add to chat above a selection in one message', async () => {
  const onQuote = renderPill({});
  select('a queue per device');
  await frame();
  const pill = document.querySelector<HTMLElement>('[role="toolbar"].quote-selection-pill')!;
  expect(pill.dataset.place).toBe('above');
  // Without a side chat there is one part only.
  expect([...pill.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Add to chat']);
  act(() => pill.querySelector('button')!.click());
  expect(onQuote).toHaveBeenCalledWith({ text: 'a queue per device', from: 'assistant', turn: 7, turnId: 't1', itemId: 'm1' });
  expect(document.querySelector('.quote-selection-pill')).toBeNull();
});

it('offers Ask in side chat when the scope has one, with the passage and where it is', async () => {
  const onAskInSideChat = vi.fn();
  renderPill({ onAskInSideChat });
  select('retry twice');
  await frame();
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.quote-selection-pill button')];
  expect(buttons.map((button) => button.textContent)).toEqual(['Add to chat', 'Ask in side chat']);
  // ←/→ move between the parts; Tab from the selection reaches the first.
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })); });
  expect(document.activeElement).toBe(buttons[0]);
  act(() => { buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  expect(document.activeElement).toBe(buttons[1]);
  act(() => buttons[1]!.click());
  expect(onAskInSideChat).toHaveBeenCalledWith({ text: 'retry twice', turnId: 't1', itemId: 'm1', ref: 't1/m1' });
});

it('offers Ask aside in the second part when the scope has a quick ask, in place of the side chat', async () => {
  const onQuickAsk = vi.fn();
  const onAskInSideChat = vi.fn();
  renderPill({ onQuickAsk, onAskInSideChat });
  select('retry twice');
  await frame();
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.quote-selection-pill button')];
  expect(buttons.map((button) => button.textContent)).toEqual(['Add to chat', 'Ask aside']);
  act(() => buttons[1]!.click());
  expect(onQuickAsk).toHaveBeenCalledWith({ text: 'retry twice', turnId: 't1', itemId: 'm1', ref: 't1/m1' });
  expect(onAskInSideChat).not.toHaveBeenCalled();
  expect(document.querySelector('.quote-selection-pill')).toBeNull();
});

it('puts the pill away with Esc until the selection changes', async () => {
  renderPill({});
  select('a queue');
  await frame();
  const button = document.querySelector<HTMLButtonElement>('.quote-selection-pill button')!;
  act(() => button.focus());
  act(() => { button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(document.querySelector('.quote-selection-pill')).toBeNull();
  select('retry');
  await frame();
  expect(document.querySelector('.quote-selection-pill')).not.toBeNull();
});

it('marks a passage in its message with its number and offers its comment there', async () => {
  const highlights = new Map<string, { ranges: Range[] }>();
  vi.stubGlobal('Highlight', class { ranges: Range[]; constructor(...ranges: Range[]) { this.ranges = ranges; } });
  vi.stubGlobal('CSS', { highlights, escape: (value: string) => value });
  const message = host.querySelector<HTMLElement>('[data-testid="chat-message"]')!;
  const annotation = { save: vi.fn(), remove: vi.fn() };
  const onClose = vi.fn();
  const quote = { text: 'queue per\n device', from: 'assistant' as const, turn: 7, turnId: 't1', itemId: 'm1', comment: 'old' };
  act(() => root.render(<QuoteMark message={message} quote={quote} n={2} from={null} annotation={annotation} onClose={onClose} />));
  await frame();
  expect(highlights.get('pockymoe-quote')?.ranges[0]?.toString()).toBe('queue per device');
  expect(document.querySelector('.quote-mark-badge')?.textContent).toBe('2');
  const input = document.querySelector<HTMLTextAreaElement>('.quote-mark-card textarea')!;
  expect(input.value).toBe('old');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'new note');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  expect(annotation.save).toHaveBeenCalledWith('new note');
  expect(onClose).toHaveBeenCalled();
});
