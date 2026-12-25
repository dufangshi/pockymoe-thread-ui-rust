// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WorkspaceFileTabs } from './graph-workspace/WorkspaceFileTabs';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// A strip laid out like the browser does: every tab is 100px wide, and the strip
// loses 22px on each side that overflows, where the paging buttons sit.
const TAB = 100, VIEW = 300, BUTTON = 22;
let host: HTMLDivElement, root: Root;
const strip = () => host.querySelector<HTMLElement>('[role="tablist"]')!;
const surface = () => strip().parentElement!;
const overflowing = (side: 'start' | 'end') => surface().getAttribute(`data-overflow-${side}`) === 'true';
const view = () => VIEW - (overflowing('start') ? BUTTON : 0) - (overflowing('end') ? BUTTON : 0);
const shown = (path: string) => {
  const tab = [...host.querySelectorAll<HTMLElement>('.thread-graph-editor-tab')].find(node => node.querySelector('[role="tab"]')!.getAttribute('title') === path)!;
  const left = tab.getBoundingClientRect().left - strip().getBoundingClientRect().left;
  return left >= 0 && left + TAB <= view();
};
const scroll = () => act(() => { strip().dispatchEvent(new Event('scroll')); });
const tabs = Array.from({ length: 8 }, (_, i) => ({ name: `file-${i}.ts`, path: `src/file-${i}.ts`, pinned: true }));
const render = (activePath: string) => act(() => root.render(
  <WorkspaceFileTabs activePath={activePath} dirtyPaths={new Set()} onClose={() => undefined} onSelect={() => undefined} tabs={tabs} />,
));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const isStrip = (node: Element) => node.getAttribute('role') === 'tablist';
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return isStrip(this) ? view() : 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) { return isStrip(this) ? tabs.length * TAB : 0; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const start = overflowing('start') ? BUTTON : 0;
    if (isStrip(this)) return DOMRect.fromRect({ x: start, y: 0, width: view(), height: 34 });
    if (this.classList.contains('thread-graph-editor-tab')) {
      const index = [...this.parentElement!.children].indexOf(this);
      return DOMRect.fromRect({ x: start + index * TAB - strip().scrollLeft, y: 0, width: TAB, height: 34 });
    }
    return DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('tab strip reveal', () => {
  it('shows the selected tab whole, again once the paging buttons take their room', () => {
    render('src/file-0.ts');
    render('src/file-5.ts');
    expect(shown('src/file-5.ts')).toBe(true);
    // That scroll shows the back button too, which narrows the strip by its width.
    scroll();
    expect(overflowing('start')).toBe(true);
    expect(overflowing('end')).toBe(true);
    expect(shown('src/file-5.ts')).toBe(true);
    expect(strip().scrollLeft).toBe(6 * TAB - (VIEW - 2 * BUTTON));
  });

  it('pages away from the selected tab without being pulled back to it', () => {
    render('src/file-0.ts');
    expect(strip().scrollLeft).toBe(0);
    // ›: the reader presses it, and the strip pages forward.
    act(() => { surface().dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    strip().scrollLeft = 240;
    scroll();
    expect(overflowing('start')).toBe(true);
    expect(strip().scrollLeft).toBe(240);
  });

  it('brings a tab reached with the keyboard whole into view', () => {
    render('src/file-0.ts');
    const tab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')][5]!;
    vi.spyOn(tab, 'matches').mockImplementation(selector => selector === ':focus-visible');
    act(() => { tab.focus(); });
    expect(shown('src/file-5.ts')).toBe(true);
    // A tab pressed with the pointer keeps its place under it.
    const pressed = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')][7]!;
    vi.spyOn(pressed, 'matches').mockReturnValue(false);
    const before = strip().scrollLeft;
    act(() => { pressed.focus(); });
    expect(strip().scrollLeft).toBe(before);
  });
});
