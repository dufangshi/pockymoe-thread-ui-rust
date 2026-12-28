/** @vitest-environment jsdom */
import { act, useContext, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadDetailDto, ThreadTurnDto, ThreadTurnOutlineDto } from '@pockymoe/shared';
import { GraphChatThreadChatPanel } from '../../graph-chat/GraphChatThreadChatPanel';
import { ComposerJumpLatestButton } from '../../composer/ComposerJumpLatestButton';
import { buildTurnOutline, outlineEntryLabel, outlineTicks, pageAround, type OutlineEntry } from './outlineModel';
import { TurnOutlineContext } from './TurnOutlineContext';
import { TurnOutlineRail } from './TurnOutlineRail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
const turn = (n: number, extra: ThreadTurnDto['items'] = []): ThreadTurnDto => ({
  id: `t${n}`, startedAt: at(n), status: 'completed', error: null,
  items: [{ id: `u${n}`, kind: 'userMessage', text: `Prompt ${n}`, createdAt: at(n) }, ...extra, { id: `a${n}`, kind: 'agentMessage', text: `Answer ${n}` }],
});
const listed = (count: number): ThreadTurnOutlineDto => ({
  totalTurnCount: count,
  turns: Array.from({ length: count }, (_, i) => ({ turnId: `t${i + 1}`, turnNumber: i + 1, startedAt: at(i + 1), status: 'completed' as const,
    prompts: [{ itemId: `u${i + 1}`, text: `Prompt ${i + 1}`, createdAt: at(i + 1) }] })),
});

describe('outline model', () => {
  it('lists what people and other threads asked, not what the Supervisor wrote', () => {
    const outline = buildTurnOutline(null, [
      turn(1, [{ id: 's1', kind: 'userMessage', text: 'Also check **rounding**' }]),
      { ...turn(2), items: [{ id: 'w', kind: 'userMessage', text: '[Pockymoe wake: thread turns]\n…' }] },
      { ...turn(3), items: [{ id: 'r', kind: 'userMessage', text: 'Goal continues', origin: 'system' }] },
      { ...turn(4), items: [{ id: 'q', kind: 'userMessage', text: '<pockymoe-quotes>\n[1] from this thread\n> Old words\n</pockymoe-quotes>\n\nWhy this?' }] },
    ]);
    expect(outline.entries.map(entry => [entry.turnId, entry.added])).toEqual([['t1', false], ['t1', true], ['t4', false]]);
    expect(outline.entries[1]!.text).toBe('Also check rounding');
    expect(outlineEntryLabel(outline.entries[1]!)).toBe('Added');
    expect(outline.entries[2]!.text).toContain('Why this?');
  });

  it('knows every turn and which are missing between loaded ones', () => {
    const outline = buildTurnOutline(listed(20), [turn(5), turn(6), turn(19), turn(20), turn(21)]);
    expect(outline.entries).toHaveLength(21);
    expect(outline.leading).toBe(4);
    expect([...outline.gaps]).toEqual([['t19', { count: 12, afterTurnId: 't6' }]]);
    expect(outline.index.get('t21')).toBe(20);
  });

  it('loads a page with turns on both sides of the target', () => {
    const outline = buildTurnOutline(listed(20), []);
    expect(pageAround(outline, 't10')).toEqual({ limit: 10, beforeTurnId: 't14' });
    expect(pageAround(outline, 't1')).toEqual({ limit: 4, beforeTurnId: 't5' });
    expect(pageAround(outline, 't20')).toEqual({ limit: 10 });
    expect(pageAround(outline, 'gone')).toBeNull();
  });

  it('shares ticks when there are more prompts than the height holds', () => {
    expect(outlineTicks(3, 700, 7)).toHaveLength(3);
    const ticks = outlineTicks(500, 700, 7);
    expect(ticks).toHaveLength(100);
    expect(ticks.at(-1)).toEqual({ from: 495, to: 500 });
  });
});

let host: HTMLDivElement;
let root: Root;
let mouse = true;
const flush = () => act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); });
beforeEach(() => {
  mouse = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: media.includes('pointer: fine') ? mouse : false, media, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('turn-outline') ? 700 : 0; } });
  HTMLElement.prototype.scrollTo = vi.fn();
  vi.stubGlobal('CSS', { escape: (value: string) => value });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const detail = (turns: ThreadTurnDto[], total: number) => ({
  thread: { id: 'main', workspaceId: 'w', title: 'Main', status: 'idle', activeTurnId: null, provider: 'acp' },
  workspace: { id: 'w', label: 'W', absPath: '/w' },
  turns, totalTurnCount: total, pendingRequests: [], pendingSteers: [],
} as unknown as ThreadDetailDto);

/** A host that loads pages as the Web does. */
function Host({ initial, count, loadTurnOutline, onPage }: { initial: ThreadTurnDto[]; count: number; loadTurnOutline: () => Promise<ThreadTurnOutlineDto>; onPage?: (page: { beforeTurnId?: string; limit: number }) => void }) {
  const [turns, setTurns] = useState(initial);
  const adapter = useMemo(() => ({
    openThread: vi.fn(), sendPrompt: vi.fn(), loadTurnOutline,
    loadTurnPage: async (page: { beforeTurnId?: string; limit: number }) => {
      onPage?.(page);
      const end = page.beforeTurnId ? Number(page.beforeTurnId.slice(1)) - 1 : count;
      const loaded = Array.from({ length: page.limit }, (_, i) => turn(end - page.limit + 1 + i));
      setTurns(current => [...current, ...loaded.filter(turn => current.every(known => known.id !== turn.id))].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))));
    },
  }), [loadTurnOutline, onPage, count]);
  return <GraphChatThreadChatPanel detail={detail(turns, count)} adapter={adapter} timelineAdapter={{}} transcriptItemCount={0} timelineProps={{ stateKey: 'x', onLoadEarlier: vi.fn() } as never} />;
}

describe('outline of a long conversation', () => {
  it('marks every prompt with a mouse, loads around the one pressed and shows what is still missing', async () => {
    const load = vi.fn(async () => listed(40)), onPage = vi.fn();
    act(() => root.render(<Host initial={[turn(38), turn(39), turn(40)]} count={40} loadTurnOutline={load} onPage={onPage} />));
    await flush();
    const ticks = [...host.querySelectorAll<HTMLButtonElement>('.turn-outline-tick')];
    expect(ticks).toHaveLength(40);
    expect(load).toHaveBeenCalledOnce();
    expect(host.querySelector('.thread-history-gap')).toBeNull();
    await act(async () => { ticks[9]!.click(); });
    await flush();
    expect(onPage).toHaveBeenCalledExactlyOnceWith({ limit: 10, beforeTurnId: 't14' });
    expect(host.querySelector('[data-timeline-turn][data-turn-id="t10"]')).not.toBeNull();
    expect(vi.mocked(HTMLElement.prototype.scrollTo)).toHaveBeenCalled();
    // Turns 14–37 are missing: said in place, and loadable from either end.
    const gap = host.querySelector('.thread-history-gap')!;
    expect(gap.textContent).toContain('24 turns not loaded');
    expect(gap.nextElementSibling?.getAttribute('data-turn-id')).toBe('t38');
    await act(async () => { gap.querySelectorAll('button')[1]!.click(); });
    await flush();
    expect(onPage).toHaveBeenLastCalledWith({ beforeTurnId: 't38', limit: 10 });
    await act(async () => { host.querySelector<HTMLButtonElement>('.thread-history-gap button')!.click(); });
    await flush();
    expect(onPage).toHaveBeenLastCalledWith({ beforeTurnId: 't24', limit: 10 });
    expect(host.querySelector('.thread-history-gap')!.textContent).toContain('4 turns not loaded');
    await act(async () => { host.querySelector<HTMLButtonElement>('.thread-history-gap button')!.click(); });
    await flush();
    expect(host.querySelector('.thread-history-gap')).toBeNull();
    expect(load).toHaveBeenCalledOnce();
  });

  it('is absent in a short conversation, and asks the device for nothing', async () => {
    const load = vi.fn(async () => listed(4));
    act(() => root.render(<Host initial={[turn(2), turn(3), turn(4)]} count={4} loadTurnOutline={load} />));
    await flush();
    expect(host.querySelector('.turn-outline')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('lists the prompts from the bottom by touch', async () => {
    mouse = false;
    const load = vi.fn(async () => listed(40)), onPage = vi.fn();
    act(() => root.render(<Host initial={[turn(38), turn(39), turn(40)]} count={40} loadTurnOutline={load} onPage={onPage} />));
    await flush();
    expect(host.querySelector('.turn-outline')).toBeNull();
    expect(load).not.toHaveBeenCalled();
    let open: (() => void) | undefined;
    // The arrows above the composer reach the list through the context.
    const Probe = () => { open = useContext(TurnOutlineContext)?.open; return null; };
    act(() => root.render(<GraphChatThreadChatPanel key="touch" detail={detail([turn(38), turn(39), turn(40)], 40)} adapter={{ openThread: vi.fn(), sendPrompt: vi.fn(), loadTurnOutline: load, loadTurnPage: async page => onPage(page) }}
      timelineAdapter={{}} transcriptItemCount={0} TimelineComponent={Probe} />));
    act(() => open!());
    await flush();
    const rows = [...document.querySelectorAll<HTMLButtonElement>('.turn-outline-list > li > button')];
    expect(rows).toHaveLength(40);
    expect(rows[0]!.textContent).toContain('Prompt 1');
    await act(async () => { rows[0]!.click(); });
    await flush();
    expect(onPage).toHaveBeenCalledWith({ limit: 4, beforeTurnId: 't5' });
    expect(document.querySelector('.turn-outline-list')).toBeNull();
  });
});

describe('outline ticks', () => {
  const entries: OutlineEntry[] = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, turnId: `t${i}`, itemId: null, text: `Prompt ${i}`, envelope: null, at: null, status: 'completed', added: false }));

  it('shows a prompt on hover and by the arrow keys, and stays with a failed jump', async () => {
    vi.useFakeTimers();
    const onJump = vi.fn(async () => { throw new Error('offline'); });
    act(() => root.render(<TurnOutlineRail entries={entries} bottom={0} onJump={onJump} />));
    const ticks = [...host.querySelectorAll<HTMLButtonElement>('.turn-outline-tick')];
    act(() => { ticks[2]!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })); });
    expect(host.querySelector('.turn-outline-card')).toBeNull();
    act(() => vi.advanceTimersByTime(120));
    expect(host.querySelector('.turn-outline-card')!.textContent).toContain('Prompt 2');
    act(() => { ticks[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(host.querySelector('.turn-outline-card')!.textContent).toContain('Prompt 3');
    expect(document.activeElement).toBe(ticks[3]);
    await act(async () => { ticks[3]!.click(); await vi.advanceTimersByTimeAsync(300); });
    expect(onJump).toHaveBeenCalledWith(entries[3]);
    expect(host.querySelector('.turn-outline-card .error-mark, .turn-outline-card [data-error-mark], .turn-outline-card button')).not.toBeNull();
    act(() => { ticks[3]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); vi.advanceTimersByTime(1); });
    expect(host.querySelector('.turn-outline-card')).toBeNull();
  });
});

describe('prompt list from the turn arrows', () => {
  it('opens from its own button and by holding an arrow, without also jumping', () => {
    vi.useFakeTimers();
    const open = vi.fn(), previous = vi.fn();
    act(() => root.render(<TurnOutlineContext.Provider value={{ open, expanded: false }}>
      <ComposerJumpLatestButton activeView="chat" followTail={false} onToggleFollow={vi.fn()} canJumpToPreviousTurn onJumpToPreviousTurn={previous} canJumpToNextTurn onJumpToNextTurn={vi.fn()} />
    </TurnOutlineContext.Provider>));
    act(() => host.querySelector<HTMLButtonElement>('[data-action="outline"]')!.click());
    expect(open).toHaveBeenCalledTimes(1);
    const arrow = host.querySelector<HTMLButtonElement>('[aria-label="Jump to previous turn"]')!;
    const touch = (type: string) => { const event = new Event(type, { bubbles: true, cancelable: true }); Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: 5, clientY: 5 }] }); act(() => { arrow.dispatchEvent(event); }); return event; };
    touch('touchstart');
    act(() => vi.advanceTimersByTime(600));
    expect(open).toHaveBeenCalledTimes(2);
    // The list under the finger must not receive the click of letting go.
    expect(touch('touchend').defaultPrevented).toBe(true);
    act(() => arrow.click());
    expect(previous).not.toHaveBeenCalled();
    touch('touchstart'); expect(touch('touchend').defaultPrevented).toBe(false);
    act(() => arrow.click());
    expect(previous).toHaveBeenCalledOnce();
  });
});
