// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { observeTurnRendering } from './turnRendering';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('measures only long settled history, releases stale heights and preserves all text', async () => {
  vi.useFakeTimers();
  let resized!: () => void;
  vi.stubGlobal('CSS', { supports: () => true });
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect() {}
  });
  const viewport = document.createElement('div');
  const content = document.createElement('div');
  viewport.append(content);
  document.body.append(viewport);
  content.innerHTML = '<div class="thread-graph-message-list"><div data-timeline-turn data-settled-turn style="height:500px">History</div><div data-timeline-turn>Live</div></div>';
  const [history, live] = Array.from(content.querySelectorAll<HTMLElement>('[data-timeline-turn]'));
  let height = 800;
  let width = 900;
  Object.defineProperties(viewport, { clientHeight: { value: 400 }, scrollHeight: { get: () => height } });
  Object.defineProperty(content, 'clientWidth', { get: () => width });
  const stop = observeTurnRendering(viewport, content, () => false);
  resized();
  vi.runAllTimers();
  expect(history!.hasAttribute('data-measured-turn')).toBe(false);
  height = 10000;
  resized();
  vi.runAllTimers();
  expect(history!.hasAttribute('data-measured-turn')).toBe(true);
  expect(live!.hasAttribute('data-measured-turn')).toBe(false);
  expect(content.textContent).toBe('HistoryLive');
  history!.append(' expanded');
  await Promise.resolve();
  expect(history!.hasAttribute('data-measured-turn')).toBe(false);
  vi.runAllTimers();
  expect(history!.hasAttribute('data-measured-turn')).toBe(true);
  width = 500;
  resized();
  expect(history!.hasAttribute('data-measured-turn')).toBe(false);
  stop!();
  vi.runAllTimers();
  expect(history!.hasAttribute('data-measured-turn')).toBe(false);
});
