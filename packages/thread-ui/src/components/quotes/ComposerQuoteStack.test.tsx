// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n';
import type { ComposerQuoteDraft } from '../composer/composerUtils';
import { ComposerQuoteStack } from './ComposerQuoteStack';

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

const draft = (n: number, text: string, comment?: string): ComposerQuoteDraft => ({
  kind: 'quote', clientId: `q${n}`, originalName: `❝${n}`, placeholder: `[QUOTE ${n}]`,
  quote: { text, from: 'assistant', turn: 3, turnId: 't3', itemId: `m${n}`, ...(comment ? { comment } : {}) },
});

function render(quotes: ComposerQuoteDraft[]) {
  const handlers = { onReveal: vi.fn(), onComment: vi.fn(), onRemove: vi.fn(), onClearAll: vi.fn() };
  act(() => root.render(<ComposerQuoteStack quotes={quotes} {...handlers} />));
  return handlers;
}
const click = (element: Element | null | undefined) => act(() => (element as HTMLElement).click());

it('counts the quotes and lists them numbered, each going to its passage', () => {
  const handlers = render([draft(1, 'Use a queue\nper device.'), draft(2, 'Retry twice', 'too few?')]);
  const open = host.querySelector('.composer-quote-stack-open')!;
  expect(open.textContent).toBe('2 annotations');
  click(open);
  const rows = [...document.querySelectorAll('.quote-stack-item')];
  expect(rows.map((row) => row.querySelector('.quote-stack-n')?.textContent)).toEqual(['1', '2']);
  expect(rows[0]!.querySelector('.quote-stack-text')?.textContent).toBe('Use a queue per device.');
  expect(rows[1]!.querySelector('.quote-stack-comment')?.textContent).toBe('too few?');
  click(rows[1]!.querySelector('.quote-stack-go'));
  expect(handlers.onReveal).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'q2' }), open);
  // Going to a quote puts the list away.
  expect(document.querySelector('.quote-stack')).toBeNull();
});

it('writes a comment in place and removes a quote', () => {
  const handlers = render([draft(1, 'Use a queue per device.')]);
  click(host.querySelector('.composer-quote-stack-open'));
  click(document.querySelector('button[aria-label="Comment on quote 1"]'));
  const input = document.querySelector<HTMLTextAreaElement>('.quote-comment-editor textarea')!;
  expect(input.placeholder).toBe('Add an optional comment…');
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(input, 'why not one per thread?');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  click([...document.querySelectorAll('.quote-text-button')].find((button) => button.textContent === 'Save'));
  expect(handlers.onComment).toHaveBeenCalledWith('q1', 'why not one per thread?');
  expect(document.querySelector('.quote-comment-editor')).toBeNull();
  click(document.querySelector('.quote-stack-row button[aria-label="Remove quote 1"]'));
  expect(handlers.onRemove).toHaveBeenCalledWith('q1');
});

it('clears all at once, asking first only when a comment would be lost', async () => {
  let handlers = render([draft(1, 'a'), draft(2, 'b')]);
  click(host.querySelector('.composer-quote-stack-clear'));
  await act(async () => {});
  expect(handlers.onClearAll).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();

  handlers = render([draft(1, 'a', 'keep this')]);
  click(host.querySelector('.composer-quote-stack-clear'));
  await act(async () => {});
  expect(handlers.onClearAll).not.toHaveBeenCalled();
  const confirm = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Remove');
  expect(confirm).toBeTruthy();
  await act(async () => { confirm!.click(); });
  expect(handlers.onClearAll).toHaveBeenCalledTimes(1);
});
