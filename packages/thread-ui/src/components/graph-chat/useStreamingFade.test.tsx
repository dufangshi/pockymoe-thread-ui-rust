// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendedPiece, rangesFromEnd, STREAM_FADE_MS, useStreamingFade } from './useStreamingFade';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class FakeRange {
  startContainer!: Text; startOffset!: number; endContainer!: Text; endOffset!: number;
  constructor(init: object) { Object.assign(this, init); }
  toString() { return this.startContainer.data.slice(this.startOffset, this.endOffset); }
}
const highlights = new Map<string, Set<FakeRange>>();
const faded = () => [...highlights.values()].flatMap((highlight) => [...highlight].map(String)).join('|');
let now = 0;
let frames: FrameRequestCallback[] = [];
const tick = (ms: number) => { now += ms; const due = frames; frames = []; due.forEach((run) => run(now)); };

describe('appendedPiece', () => {
  it('is what the text grew by, at its end', () => {
    expect(appendedPiece('one', 'one two')).toEqual({ start: 3, end: 7 });
    // The markers became bold: the text got shorter, nothing is new.
    expect(appendedPiece('a **bo', 'a bold'.slice(0, 4))).toBeNull();
    expect(appendedPiece('same', 'same')).toBeNull();
  });
  it('is nothing for a catch-up', () => {
    expect(appendedPiece('', 'x'.repeat(5_000))).toBeNull();
  });
});

describe('useStreamingFade', () => {
  let root: Root, host: HTMLDivElement;
  function Message({ html, streaming }: { html: string; streaming: boolean }) {
    const ref = useRef<HTMLDivElement>(null);
    useStreamingFade(ref, streaming);
    return <div ref={ref}><div dangerouslySetInnerHTML={{ __html: html }} /></div>;
  }
  const show = async (html: string, streaming = true) => { await act(async () => { root.render(<Message html={html} streaming={streaming} />); await Promise.resolve(); }); };

  beforeEach(() => {
    now = 1_000; frames = []; for (const set of highlights.values()) set.clear();
    vi.stubGlobal('StaticRange', FakeRange);
    vi.stubGlobal('Highlight', class extends Set<FakeRange> {});
    vi.stubGlobal('CSS', { highlights });
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('fades only appended words, across elements, and lets go of them', async () => {
    await show('<p>Hello</p>');
    expect(faded()).toBe('');
    await show('<p>Hello there <strong>friend</strong></p>');
    expect(faded().split('|').sort()).toEqual([' there ', 'friend'].sort());
    expect(host.innerHTML).toBe('<div><div><p>Hello there <strong>friend</strong></p></div></div>');
    tick(STREAM_FADE_MS + 1);
    expect(faded()).toBe('');
    expect(frames).toHaveLength(0);
  });

  it('keeps an earlier piece fading when the text nodes are replaced', async () => {
    await show('<p>a</p>');
    await show('<p>a b</p>');
    now += STREAM_FADE_MS / 3;
    await show('<p>a b c</p>');
    expect(faded().split('|').sort()).toEqual([' b', ' c']);
  });

  it('leaves finished text and reduced motion alone', async () => {
    await show('<p>a</p>', false);
    await show('<p>a b</p>', false);
    expect(faded()).toBe('');
    await show('<p>a b</p>');
    await show('<p>a b c</p>');
    expect(faded()).toBe(' c');
    await show('<p>a b c d</p>', false);
    expect(faded()).toBe('');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await show('<p>a b c d</p>');
    await show('<p>a b c d e</p>');
    expect(faded()).toBe('');
  });
});

it('reads only the end of a long text', () => {
  vi.stubGlobal('StaticRange', FakeRange);
  const root = document.createElement('div');
  root.innerHTML = Array.from({ length: 500 }, (_, index) => `<p>word ${index}</p>`).join('');
  const length = root.textContent!.length;
  const visited = vi.spyOn(TreeWalker.prototype, 'previousNode');
  expect(rangesFromEnd(root, length, [{ start: length - 3, end: length, at: 0 }])[0]!.map(String)).toEqual(['499']);
  expect(visited.mock.calls.length).toBeLessThan(3);
  visited.mockRestore();
  vi.unstubAllGlobals();
});
