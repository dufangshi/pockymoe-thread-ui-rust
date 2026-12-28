/** @vitest-environment jsdom */
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lastSentence } from './lastSentence';
import { ThreadGlanceCards, type LoadThreadGlance } from './ThreadGlance';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('lastSentence', () => {
  it('is how the answer ends, in plain words', () => {
    expect(lastSentence('## Result\n\nFixed it. All four tests pass, and `src/checkout.js` is **fixed** too.')).toBe('All four tests pass, and src/checkout.js is fixed too.');
    expect(lastSentence('折扣已经改好。四个测试都通过了，结算页也用同一个函数，所以一并修好了。')).toBe('四个测试都通过了，结算页也用同一个函数，所以一并修好了。');
  });
  it('takes the sentence before a bare "Done."', () => {
    expect(lastSentence('I moved the clamp into the shared helper. Done.')).toBe('I moved the clamp into the shared helper. Done.');
  });
  it('skips code, tables and rules', () => {
    expect(lastSentence('Run the tests again with this command:\n\n```sh\nnpm test\n```\n\n| a | b |\n| - | - |\n\n---')).toBe('Run the tests again with this command:');
    expect(lastSentence('```js\nx\n```')).toBe('');
  });
  it('takes the last item of a list, not the whole list', () => {
    expect(lastSentence('Changed:\n\n- the discount now clamps to zero\n- the checkout page shows the rounded total')).toBe('the checkout page shows the rounded total');
  });
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { vi.useFakeTimers(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

function List({ load }: { load: LoadThreadGlance }) {
  const list = useRef<HTMLDivElement>(null);
  return <><div ref={list}>
    {['a', 'b'].map(id => <a key={id} href={`#${id}`} data-thread-key={`local:${id}`} data-thread-title={`Thread ${id}`} data-thread-place="mac · shop">
      <span className="matter-status-dot" data-status="unread" aria-label="Finished, unread" />{id}
    </a>)}
    <button type="button">Other</button>
  </div><ThreadGlanceCards root={list} load={load} /></>;
}
const point = (element: Element, pointerType = 'mouse') => act(() => { element.dispatchEvent(Object.assign(new MouseEvent('pointerover', { bubbles: true }), { pointerType })); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const card = () => document.querySelector('.thread-glance');

describe('hover card of a thread row', () => {
  it('opens after a rest with the row’s own data and what the host adds, once per rest', async () => {
    const load = vi.fn(async () => ({ model: 'scripted-large', reasoningEffort: 'high', branch: 'fix/rounding', answer: 'All tests pass and the checkout page is fixed.', changes: { changedFiles: 2, addedLines: 8, removedLines: 3 } }));
    act(() => root.render(<List load={load} />));
    const [first, second] = [...host.querySelectorAll('a')];
    point(first!); await wait(100);
    // Passing over a row asks for nothing.
    point(host.querySelector('button')!); await wait(600);
    expect(card()).toBeNull();
    expect(load).not.toHaveBeenCalled();
    point(first!); await wait(500);
    expect(load).toHaveBeenLastCalledWith('local:a', 'unread');
    const text = card()!.textContent!;
    for (const part of ['Thread a', 'Finished, unread · mac · shop', 'fix/rounding', '+8', '−3', 'All tests pass']) expect(text).toContain(part);
    expect(first!.getAttribute('aria-describedby')).toBe(card()!.id);
    // The next row follows at once; the card itself is never in the pointer's way.
    point(second!); expect(card()).toBeNull(); await wait(80);
    expect(card()!.textContent).toContain('Thread b');
    expect(first!.hasAttribute('aria-describedby')).toBe(false);
  });

  it.each([
    ['a press', () => window.dispatchEvent(new Event('pointerdown'))],
    ['a scroll', () => host.dispatchEvent(new Event('scroll'))],
    ['Esc', () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
  ])('closes with %s', async (_name, close) => {
    act(() => root.render(<List load={async () => null} />));
    point(host.querySelector('a')!); await wait(500);
    expect(card()).not.toBeNull();
    act(() => { close(); });
    expect(card()).toBeNull();
  });

  it('opens on keyboard focus, not on touch, and shows the row’s data when the device does not answer', async () => {
    act(() => root.render(<List load={async () => { throw new Error('offline'); }} />));
    const row = host.querySelector('a')!;
    point(row, 'touch'); await wait(600);
    expect(card()).toBeNull();
    vi.spyOn(row, 'matches').mockImplementation(selector => selector === ':focus-visible');
    act(() => row.focus()); await wait(500);
    expect(card()!.textContent).toContain('Thread a');
    act(() => row.blur());
    expect(card()).toBeNull();
  });
});
