// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { truncated, useExplorerNameBubble } from './ExplorerNameBubble';

let root: Root;
let host: HTMLDivElement;
function Row({ name }: { name: string }) {
  const bubble = useExplorerNameBubble(name);
  return (
    <div role="treeitem">
      <span ref={bubble.label} className="label" {...bubble.handlers}>{name}</span>
      <div className="thread-graph-tree-actions"><button type="button">⋯</button></div>
      {bubble.bubble}
    </div>
  );
}
const tooltip = () => document.querySelector('[role="tooltip"]');
function render(truncated: boolean) {
  act(() => root.render(<Row name="screenshot-classic-dark-phone-confirm.png" />));
  const label = host.querySelector<HTMLElement>('.label')!;
  Object.defineProperty(label, 'scrollWidth', { configurable: true, value: truncated ? 300 : 100 });
  Object.defineProperty(label, 'clientWidth', { configurable: true, value: 100 });
  return label;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows a shortened name in full after the pointer rests on it, and hides it on leave', () => {
  const label = render(true);
  act(() => { label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(450); });
  expect(tooltip()?.textContent).toBe('screenshot-classic-dark-phone-confirm.png');
  act(() => { label.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); });
  expect(tooltip()).toBeNull();
});

it('shows nothing for a name that fits', () => {
  const label = render(false);
  act(() => { label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(450); });
  expect(tooltip()).toBeNull();
});

it('shows the name while a finger holds it and hides it when the finger lifts, without a tap', () => {
  const label = render(true);
  const tapped = vi.fn();
  host.querySelector('[role="treeitem"]')!.addEventListener('click', tapped);
  const touch = (type: string) => label.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: type === 'touchend' ? [] : [{ clientX: 10, clientY: 10 }] }));
  act(() => { touch('touchstart'); vi.advanceTimersByTime(450); });
  expect(tooltip()?.textContent).toBe('screenshot-classic-dark-phone-confirm.png');
  // Browsers send the click after touchend, when the bubble is already gone.
  act(() => { touch('touchend'); });
  expect(tooltip()).toBeNull();
  act(() => { label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  expect(tapped).not.toHaveBeenCalled();
  // The next, ordinary tap goes through.
  act(() => { label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  expect(tapped).toHaveBeenCalledTimes(1);
});

it('lets a short tap through', () => {
  const label = render(true);
  const tapped = vi.fn();
  host.querySelector('[role="treeitem"]')!.addEventListener('click', tapped);
  const touch = (type: string) => label.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: type === 'touchend' ? [] : [{ clientX: 10, clientY: 10 }] }));
  act(() => { touch('touchstart'); vi.advanceTimersByTime(100); touch('touchend'); });
  act(() => { label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  expect(tapped).toHaveBeenCalledTimes(1);
});

it('keeps one bubble: a second row’s name replaces the first, so the keyboard’s is never under the pointer’s', () => {
  act(() => root.render(<><Row name="notes-04-release-checklist.md" /><Row name="notes-05-sidebar-review.md" /></>));
  const [first, second] = [...host.querySelectorAll<HTMLElement>('.label')];
  for (const label of [first!, second!]) {
    Object.defineProperty(label, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(label, 'clientWidth', { configurable: true, value: 100 });
  }
  act(() => { first!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(450); });
  act(() => { second!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(450); });
  const shown = [...document.querySelectorAll('[role="tooltip"]')].map(node => node.textContent);
  expect(shown).toEqual(['notes-05-sidebar-review.md']);
});

it('does not let a pointer’s pending wait replace the name the keyboard just showed', () => {
  function FocusRow({ name }: { name: string }) {
    const bubble = useExplorerNameBubble(name);
    return (
      <div role="treeitem" tabIndex={0} onFocus={bubble.rowFocus.onFocus} onBlur={bubble.rowFocus.onBlur}>
        <span ref={bubble.label} className="label" {...bubble.handlers}>{name}</span>
        {bubble.bubble}
      </div>
    );
  }
  act(() => root.render(<><FocusRow name="notes-04-release-checklist.md" /><FocusRow name="notes-05-sidebar-review.md" /></>));
  const labels = [...host.querySelectorAll<HTMLElement>('.label')];
  for (const label of labels) {
    Object.defineProperty(label, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(label, 'clientWidth', { configurable: true, value: 100 });
  }
  const rows = [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  // jsdom has no :focus-visible; a keyboard focus is what the row checks for.
  for (const row of rows) row.matches = ((selector: string) => selector === ':focus-visible' || Element.prototype.matches.call(row, selector)) as typeof row.matches;
  act(() => { labels[0]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(100); });
  act(() => { rows[1]!.focus(); });
  act(() => { vi.advanceTimersByTime(500); });
  expect([...document.querySelectorAll('[role="tooltip"]')].map(node => node.textContent)).toEqual(['notes-05-sidebar-review.md']);
});

it('leaves no wait or bubble behind once its row is gone', () => {
  const label = render(true);
  act(() => { label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(100); });
  act(() => root.render(<></>));
  expect(vi.getTimerCount()).toBe(0);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(tooltip()).toBeNull();
});

it('counts a cut of a pixel or less, and nothing for a name that fits', () => {
  // scrollWidth and clientWidth are whole pixels: 48 and 47 for a 1px cut.
  const label = document.createElement('span');
  const part = document.createElement('span');
  part.style.overflowX = 'hidden';
  part.textContent = 'report-01a';
  label.append(part);
  host.append(label);
  const size = (node: HTMLElement, scroll: number, client: number, width: number) => {
    Object.defineProperty(node, 'scrollWidth', { configurable: true, value: scroll });
    Object.defineProperty(node, 'clientWidth', { configurable: true, value: client });
    node.getBoundingClientRect = () => ({ width } as DOMRect);
  };
  size(label, 47, 47, 47.2);
  size(part, 48, 47, 47.2);
  expect(truncated(label)).toBe(true);
  // A cut under a pixel: equal whole pixels, but the text runs past its box.
  const text = vi.fn(() => ({ width: 47.5 } as DOMRect));
  const proto = Range.prototype as unknown as { getBoundingClientRect?: () => DOMRect };
  const had = proto.getBoundingClientRect;
  proto.getBoundingClientRect = text;
  try {
    size(part, 47, 47, 47.2);
    expect(truncated(label)).toBe(true);
    // The text fits its box exactly: no cut, no bubble.
    text.mockReturnValue({ width: 47.2 } as DOMRect);
    expect(truncated(label)).toBe(false);
    // A box that does not clip never counts, whatever its text measures.
    part.style.overflowX = 'visible';
    text.mockReturnValue({ width: 60 } as DOMRect);
    expect(truncated(label)).toBe(false);
  } finally {
    if (had) proto.getBoundingClientRect = had; else delete proto.getBoundingClientRect;
    label.remove();
  }
});

it('shows a name that fits when the floating ⋯ covers its end, and only then', () => {
  // The ⋯ box starts at 100 and fades in over its first 14px; its solid part starts at 114.
  const label = render(false);
  const menu = host.querySelector<HTMLElement>('.thread-graph-tree-actions')!;
  menu.style.paddingLeft = '14px';
  menu.getBoundingClientRect = () => ({ left: 100, right: 140, width: 40, top: 0, bottom: 20, height: 20 } as DOMRect);
  // The last character's own box, not the row's or the label's.
  const lastChar = vi.fn(() => ({ right: 120 } as DOMRect));
  const proto = Range.prototype as unknown as { getBoundingClientRect?: () => DOMRect };
  const had = proto.getBoundingClientRect;
  proto.getBoundingClientRect = lastChar;
  const hover = () => act(() => { label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); vi.advanceTimersByTime(450); });
  const leave = () => act(() => { label.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); });
  try {
    hover();
    expect(tooltip()?.textContent).toBe('screenshot-classic-dark-phone-confirm.png');
    leave();
    // Only under the fade: still readable, nothing shows.
    lastChar.mockReturnValue({ right: 110 } as DOMRect);
    hover();
    expect(tooltip()).toBeNull();
    leave();
    // Clear of the ⋯ (a column of its own on touch and phones): nothing shows.
    lastChar.mockReturnValue({ right: 96 } as DOMRect);
    hover();
    expect(tooltip()).toBeNull();
    leave();
    // A ⋯ with no box (not laid out): nothing shows.
    lastChar.mockReturnValue({ right: 120 } as DOMRect);
    menu.getBoundingClientRect = () => ({ left: 0, right: 0, width: 0 } as DOMRect);
    hover();
    expect(tooltip()).toBeNull();
  } finally {
    if (had) proto.getBoundingClientRect = had; else delete proto.getBoundingClientRect;
  }
});
