/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installViewportLinkTaps } from './viewportLinkTaps';

afterEach(() => { document.body.innerHTML = ''; });

function setup(linkAt?: (event: MouseEvent) => Promise<void> | null) {
  const host = document.body.appendChild(document.createElement('div'));
  const viewport = host.appendChild(document.createElement('div'));
  const screen = host.appendChild(document.createElement('div'));
  const seen: string[] = [];
  for (const type of ['mousemove', 'mousedown', 'mouseup']) screen.addEventListener(type, () => seen.push(type));
  const clicked = vi.fn();
  // xterm takes focus on mousedown, the pane on click.
  host.addEventListener('mousedown', clicked);
  host.addEventListener('click', clicked);
  installViewportLinkTaps(viewport, screen, linkAt);
  const tap = () => {
    for (const type of ['pointerdown', 'pointerup']) viewport.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    for (const type of ['mousedown', 'click']) viewport.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
  };
  return { tap, seen, clicked };
}

const FORWARDED = ['mousemove', 'mousemove', 'mousedown', 'mouseup'];

describe('installViewportLinkTaps', () => {
  it('passes a tap on to the screen, which knows its links', () => {
    const { tap, seen, clicked } = setup(() => null);
    tap();
    expect(seen).toEqual(FORWARDED);
    expect(clicked).toHaveBeenCalledTimes(2);
  });

  it('waits for a link that is being checked, and keeps the keyboard down', async () => {
    let settle = () => {};
    const { tap, seen, clicked } = setup(() => new Promise<void>(resolve => { settle = resolve; }));
    tap();
    expect(seen).toEqual([]);
    expect(clicked).not.toHaveBeenCalled();
    settle();
    await vi.waitFor(() => expect(seen).toEqual(FORWARDED));
  });
});
