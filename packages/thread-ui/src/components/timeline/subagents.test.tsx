// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ThreadHistoryItemDto } from '@pockymoe/shared';
import { AwaitingReaderContext, NOT_AWAITING } from '../requests/awaitingReader';
import { createSubagentDirectory, splitSubagentWork, SubagentDirectoryContext, SubagentWorkContext, type SubagentDirectory } from './subagents';
import { LogRun } from './TranscriptLog';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const at = (second: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
const item = (id: string, kind: ThreadHistoryItemDto['kind'], text: string, extra: Partial<ThreadHistoryItemDto> = {}): ThreadHistoryItemDto =>
  ({ id, kind, text, status: 'completed', createdAt: at(0), updatedAt: at(1), ...extra });
const agent = (id: string, text: string, extra: Partial<ThreadHistoryItemDto> = {}) => item(id, 'agentToolCall', text, { updatedAt: at(12), ...extra });
const by = (parentToolCallId: string, id: string, text: string, extra: Partial<ThreadHistoryItemDto> = {}) =>
  item(id, 'commandExecution', text, { parentToolCallId, ...extra });

describe('splitSubagentWork', () => {
  it('gives each operation to the agent that ran it, whatever the order', () => {
    const { items, work } = splitSubagentWork([
      agent('t1:a', 'Check'), agent('t1:b', 'Review'),
      by('a', 'a1', 'npm test'), by('b', 'b1', 'npm test'), item('own', 'commandExecution', 'ls'), by('a', 'a2', 'git diff'),
    ]);
    expect(items.map(({ id }) => id)).toEqual(['t1:a', 't1:b', 'own']);
    expect(work.get('t1:a')?.map(({ id }) => id)).toEqual(['a1', 'a2']);
    expect(work.get('t1:b')?.map(({ id }) => id)).toEqual(['b1']);
  });
  it('keeps an operation in place when its agent is not loaded, and never loses one that names itself', () => {
    const items = [by('gone', 'x', 'ls'), agent('self', 'Loop', { parentToolCallId: 'self' })];
    expect(splitSubagentWork(items)).toEqual({ items, work: new Map() });
  });
});

describe('a sub-agent in the transcript', () => {
  let root: Root;
  let host: HTMLDivElement;
  beforeEach(() => { localStorage.setItem('remote-codex.locale', 'en'); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  function draw(all: ThreadHistoryItemDto[], { directory = createSubagentDirectory(), live = false, waitsFor = [] as string[] }: { directory?: SubagentDirectory; live?: boolean; waitsFor?: string[] } = {}) {
    const { items, work } = splitSubagentWork(all);
    act(() => root.render(
      <AwaitingReaderContext.Provider value={{ ...NOT_AWAITING, items: waitsFor }}>
        <SubagentDirectoryContext.Provider value={directory}><SubagentWorkContext.Provider value={work}>
          <LogRun items={items} expanded live={live} onToggle={() => {}} />
        </SubagentWorkContext.Provider></SubagentDirectoryContext.Provider>
      </AwaitingReaderContext.Provider>));
  }
  const rows = () => [...host.querySelectorAll<HTMLElement>('[data-agent]')];

  it('is one line with what it does now; its commands are inside', () => {
    draw([
      agent('a', 'Check the cart', { status: 'running' }), agent('b', 'Review the tests', { status: 'running' }),
      by('a', 'a1', 'npm test', { status: 'running' }), by('b', 'b1', 'npm test'), by('b', 'b2', 'git diff', { status: 'running' }),
    ], { live: true });
    expect(rows().map((row) => row.querySelector('.tlog-agent-name')?.textContent)).toEqual(['Check the cart', 'Review the tests']);
    expect(rows().map((row) => row.querySelector('.tlog-agent-doing')?.textContent)).toEqual(['npm test', 'git diff']);
    expect(host.querySelectorAll('[data-kind="commandExecution"]')).toHaveLength(0);
    act(() => rows()[1]!.querySelector('button')!.click());
    expect([...rows()[1]!.querySelectorAll('[data-kind="commandExecution"]')].map((row) => (row as HTMLElement).dataset.logItemId)).toEqual(['b1', 'b2']);
    // The run's line counts what its agents ran.
    expect(host.querySelector('.tlog-run-head')?.textContent).toContain('3');
  });
  it('says what it did and for how long once it is done', () => {
    draw([agent('a', 'Check the cart'), by('a', 'a1', 'npm test', { status: 'failed' }), by('a', 'a2', 'ls'), item('own', 'commandExecution', 'pwd')]);
    expect(rows()[0]!.querySelector('button')!.getAttribute('aria-label')).toBe('Check the cart: 2 commands · 1 failed');
    expect(rows()[0]!.querySelector('.tlog-agent-time')?.textContent).toBe('12s');
  });
  it('opens its window from its name, and works on after a background call ended', () => {
    const directory = createSubagentDirectory();
    const open = vi.fn();
    directory.setOpener(open);
    directory.publish([{ id: 'native-1', parentToolCallId: 'a', name: 'Cart checker', status: 'running', startedAt: at(0), completedAt: null, latestActivity: 'Reading cart.js' }]);
    draw([agent('turn:a', 'spawnAgent'), agent('turn:w', 'wait')], { directory });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.dataset.status).toBe('running');
    expect(rows()[0]!.querySelector('.tlog-agent-doing')?.textContent).toBe('Reading cart.js');
    const name = rows()[0]!.querySelector<HTMLButtonElement>('.tlog-agent-name.is-link')!;
    expect(name.textContent).toBe('Cart checker');
    act(() => name.click());
    expect(open).toHaveBeenCalledWith('native-1');
  });
  it('shows that it waits for the reader when one of its commands does', () => {
    draw([agent('a', 'Check', { status: 'running' }), by('a', 'a1', 'git push', { status: 'running' })], { live: true, waitsFor: ['a1'] });
    expect(rows()[0]!.querySelector('.tlog-agent-mark .tlog-spinner')).toBeNull();
    expect(rows()[0]!.querySelector('.tlog-agent-mark')?.childElementCount).toBe(1);
  });
});
