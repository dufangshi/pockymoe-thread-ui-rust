// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import { GraphChatUserMessageBody } from '../graph-chat/GraphChatMessageBody';
import { composeQuotedPrompt } from '../composer/promptQuotes';
import { QuoteScopeContext, type QuoteScope } from './QuoteScope';
import { QuoteNotes } from './quoteNotes';

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setLocale('en', false);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals(); });

it('shows a quoting prompt as its own words with a mark where each quote is, going to the passage', () => {
  const quote = { text: 'Use a queue per device.', from: 'assistant' as const, turn: 4, turnId: 't4', itemId: 'm1', comment: 'why?' };
  const text = composeQuotedPrompt('Why [QUOTE 1]?', new Map([['[QUOTE 1]', quote]]));
  const reveal = vi.fn();
  const scope: QuoteScope = { connect: () => () => {}, insert: () => false, reveal, notes: new QuoteNotes() };
  act(() => root.render(<QuoteScopeContext.Provider value={scope}><GraphChatUserMessageBody text={text} /></QuoteScopeContext.Provider>));
  expect(host.textContent).toBe('Why 1?');
  expect(host.textContent).not.toContain('pockymoe-quotes');
  const mark = host.querySelector<HTMLButtonElement>('button.quote-tile')!;
  expect(mark.getAttribute('aria-label')).toBe('Go to quote 1');
  act(() => mark.click());
  expect(reveal).toHaveBeenCalledWith(quote, 1, mark);
  // No card of its own: the passage is marked where it was.
  expect(document.querySelector('.quote-card')).toBeNull();
});

it('opens the quote card outside a conversation pane', () => {
  const quote = { text: 'Use a queue per device.', from: 'assistant' as const, turn: 4, turnId: 't4', itemId: 'm1' };
  const text = composeQuotedPrompt('Why [QUOTE 1]?', new Map([['[QUOTE 1]', quote]]));
  act(() => root.render(<GraphChatUserMessageBody text={text} />));
  act(() => host.querySelector<HTMLButtonElement>('button.quote-tile')!.click());
  const card = document.querySelector('.quote-card')!;
  expect(card.textContent).toContain('Use a queue per device.');
  expect(card.textContent).toContain('Agent · turn 4');
  expect(card.textContent).not.toContain('Show where it was');
});
