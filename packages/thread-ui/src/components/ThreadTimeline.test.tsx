/**
 * @vitest-environment jsdom
 */
import { setLocale } from '../i18n';
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ThreadTurnDto } from '@pockymoe/shared';

import { ThreadTimeline } from './ThreadTimeline';
import {
  clearThreadReadingState,
  getThreadReadingState,
  updateThreadReadingState,
} from './timeline/readingState';
import { WorkbenchContext } from './WorkbenchContext';
const shellSettings = vi.hoisted(() => ({ showReasoningSummaries: true }));
vi.mock('../app-shell/AppShellNavContext', () => ({ useAppShellNav: () => shellSettings }));
import {
  formatLongTimestamp,
} from './threadPresentation';

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render(node: ReactNode) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  flushSync(() => {
    root?.render(node);
  });
  return container;
}

afterEach(() => {
  shellSettings.showReasoningSummaries = true;
  if (root) {
    flushSync(() => {
      root?.unmount();
    });
  }
  root = null;
  container?.remove();
  container = null;
  setLocale('en', false);
  vi.useRealTimers();
});

function completedTurn(items: ThreadTurnDto['items']): ThreadTurnDto {
  return {
    id: 'turn-1',
    startedAt: new Date(Date.UTC(2026, 6, 3, 20, 10, 59)).toISOString(),
    status: 'completed',
    error: null,
    items,
  };
}

describe('following the end', () => {
  it('scrolls for a taller composer, not for a render that brings nothing new', () => {
    const turn = completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Explain' }, { id: 'answer', kind: 'agentMessage', text: 'Done' }]);
    const turns = [turn];
    const element = render(<ThreadTimeline turns={turns} liveOutput="" className="a" contentBottomSpacer={80} />);
    const scroll = element.querySelector<HTMLElement>('[data-testid="thread-scroll-container"]')!;
    const writes: number[] = [];
    Object.defineProperties(scroll, {
      scrollHeight: { configurable: true, get: () => 900 },
      clientHeight: { configurable: true, get: () => 400 },
      scrollTop: { configurable: true, get: () => writes.at(-1) ?? 500, set: (top: number) => { writes.push(top); } },
    });
    flushSync(() => root?.render(<ThreadTimeline turns={turns} liveOutput="" className="b" contentBottomSpacer={80} />));
    expect(writes).toEqual([]);
    flushSync(() => root?.render(<ThreadTimeline turns={turns} liveOutput="" className="b" contentBottomSpacer={104} />));
    expect(writes).toEqual([900]);
  });
});

describe('streaming report', () => {
  it.each(['simple', 'open', 'folded', 'no status'])('keeps the full reply mounted through completion and history refresh (%s)', mode => {
    const items: ThreadTurnDto['items'] = [{ id: 'prompt', kind: 'userMessage', text: 'Explain' }];
    if (mode !== 'simple') items.push({ id: 'check', kind: 'commandExecution', text: 'check', status: 'completed' });
    const turn = completedTurn(items);
    const text = '## Report\n\n' + 'Findings. '.repeat(240) + 'Last paragraph';
    const reply = { id: 'report', kind: 'agentMessage' as const, text, status: mode === 'no status' ? null : 'running' };
    const done = { ...reply, status: 'completed', text: `${text} complete` };
    const props = { liveOutput: '', autoCollapseCompletedTurns: mode === 'folded' };
    const running = { ...turn, status: 'inProgress' as const };
    const element = render(<ThreadTimeline {...props} turns={[running]} liveItems={{ turnId: turn.id, items: [reply] }} />);
    const heading = element.querySelector('h2');
    expect(heading).not.toBeNull();
    expect(element.textContent).toContain('Last paragraph');
    for (const next of [
      <ThreadTimeline {...props} turns={[running]} liveItems={{ turnId: turn.id, items: [done] }} />,
      <ThreadTimeline {...props} turns={[turn]} />,
      <ThreadTimeline {...props} turns={[{ ...turn, items: [...items, done] }]} />,
    ]) {
      flushSync(() => root!.render(next));
      expect(element.querySelector('h2')).toBe(heading);
      expect(element.querySelectorAll('[data-message-id="report"]')).toHaveLength(1);
      expect(element.textContent).toContain('Last paragraph complete');
    }
  });
});

describe('collapsed answer sections', () => {
  const prompt = { id: 'prompt', kind: 'userMessage' as const, text: 'Explain and implement' };
  const first = { id: 'answer-1', kind: 'agentMessage' as const, text: '## First answer\n\n' + 'Explanation of the implementation. '.repeat(30) };
  const final = { id: 'answer-2', kind: 'agentMessage' as const, text: 'Implementation verified.', responsePhase: 'final' as const };
  const command = (id: string) => ({ id, kind: 'commandExecution' as const, text: `hidden-${id}`, status: 'completed' });
  const summary = { ...completedTurn([prompt, first, { id: 'narration', kind: 'agentMessage', text: 'Running checks.' }, final]), hasDeferredItems: true, deferredItemCount: 5,
    activity: { commands: 5, reads: 2, segments: [
      { before: first.id, commands: 2 },
      { before: 'narration', commands: 1, reads: 1 },
      { before: final.id, commands: 2, reads: 1 },
    ] },
  };
  const detail = { ...summary, hasDeferredItems: false, activity: null, items: [
    prompt, command('leading-1'), command('leading-2'), first,
    { id: 'narration', kind: 'agentMessage' as const, text: 'Running checks.' }, command('gap-1'), command('gap-2'), command('gap-3'), final,
  ] };

  it('hides leading work and merges the gap into one counted placeholder without loading', () => {
    const load = vi.fn();
    const el = render(<ThreadTimeline turns={[summary]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={load} />);
    expect(el.querySelectorAll('.thread-answer-section')).toHaveLength(1);
    expect(el.querySelector('.thread-answer-sequence')?.nextElementSibling?.textContent).toContain('Implementation verified.');
    expect(el.querySelectorAll('.tlog-run[data-placeholder]')).toHaveLength(1);
    const gap = el.querySelector('.thread-answer-sequence .tlog-run-head')!;
    expect(gap.querySelector('[data-kind=commands]')?.getAttribute('aria-label')).toBe('3 commands');
    expect(gap.querySelector('[data-kind=reads]')?.getAttribute('aria-label')).toBe('Read 2 files');
    expect(el.querySelector('.tlog-row')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('opens a stretch of work in place, leaving the rest of the turn folded, and folds it back', async () => {
    const load = vi.fn(async () => detail);
    const el = render(<ThreadTimeline turns={[summary]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={load} />);
    const stretch = () => el.querySelector<HTMLButtonElement>('.thread-answer-sequence .tlog-run[data-placeholder] .tlog-run-head')!;
    flushSync(() => stretch().click());
    // Its operations load and open under its line; the turn itself stays folded.
    await vi.waitFor(() => expect(el.querySelector('.thread-stretch-work .tlog-run[data-open] .tlog-title')?.textContent).toBe('hidden-gap-1'));
    expect(load).toHaveBeenCalledTimes(1);
    expect(stretch().getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).not.toContain('hidden-leading-1');
    flushSync(() => stretch().click());
    expect(stretch().getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('.tlog-row, .tlog-single, .tlog-run[data-open]')).toBeNull();
    expect(el.textContent).not.toContain('hidden-gap-1');
    expect(el.querySelectorAll('.thread-answer-section')).toHaveLength(1);
    expect(el.querySelector('.thread-answer-sequence')?.nextElementSibling?.textContent).toContain('Implementation verified.');
    expect(el.querySelectorAll('.tlog-run[data-placeholder]')).toHaveLength(1);
  });

  it('keeps the final answer mounted in its place while the turn opens and closes', async () => {
    const load = vi.fn(async () => detail);
    const el = render(<ThreadTimeline turns={[summary]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={load} />);
    const answer = () => [...el.querySelectorAll('[data-message-id]')].find(node => node.getAttribute('data-message-id') === final.id);
    const before = answer();
    expect(before).toBeTruthy();
    flushSync(() => el.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(answer()).toBe(before);
    // Opened and loaded: the narration is in, runs are folded.
    await vi.waitFor(() => expect(el.querySelector('.thread-worked-toggle')?.getAttribute('aria-busy')).toBe('false'));
    await vi.waitFor(() => expect(el.textContent).toContain('Running checks.'));
    expect(answer()).toBe(before);
    flushSync(() => el.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(answer()).toBe(before);
  });

  it('does not repeat the turn line\'s counts on a gap that holds all of the turn\'s work', () => {
    const turn = { ...detail, items: [prompt, first, command('gap-1'), command('gap-2'), command('gap-3'), final] };
    const el = render(<ThreadTimeline turns={[turn]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={vi.fn()} />);
    expect(el.querySelector('.thread-worked-toggle [data-kind=commands]')?.getAttribute('aria-label')).toBe('3 commands');
    const gap = el.querySelector('.thread-answer-sequence .tlog-run[data-placeholder] .tlog-run-head');
    expect(gap, 'the gap still opens its work in place').not.toBeNull();
    expect(gap!.querySelector('[data-kind]')).toBeNull();
  });

  it.each(['deferred', 'loaded'])('keeps a gap made only of operations between answers in a %s turn', (mode) => {
    const turn = mode === 'deferred' ? { ...summary, items: [prompt, first, final], activity: {
      commands: 5, segments: [{ before: first.id, commands: 2 }, { before: final.id, commands: 3 }],
    } }
      : { ...detail, items: detail.items.filter(item => item.id !== 'narration') };
    const el = render(<ThreadTimeline turns={[turn]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={vi.fn()} />);
    expect(el.querySelectorAll('.thread-answer-section')).toHaveLength(1);
    expect(el.querySelector('.thread-answer-sequence')?.nextElementSibling?.textContent).toContain('Implementation verified.');
    const gap = el.querySelector('.thread-answer-sequence .tlog-run[data-placeholder]');
    expect(gap, 'operation-only gap must remain available between the two answers').not.toBeNull();
    expect(gap!.querySelector('[data-kind=commands]')?.getAttribute('aria-label')).toBe('3 commands');
    expect(el.querySelector('.tlog-row')).toBeNull();
  });
});

describe('ThreadTimeline', () => {
  it('uses Supervisor activity on deferred turns and formats the work line in order', () => {
    const onLoadTurnDetail = vi.fn();
    const turn: ThreadTurnDto = {
      ...completedTurn([
        { id: 'prompt', kind: 'userMessage', text: 'Inspect' },
        { id: 'answer', kind: 'agentMessage', text: 'Done', responsePhase: 'final' },
      ]),
      startedAt: '2026-10-10T10:00:00Z', completedAt: '2026-10-10T10:00:51Z',
      hasDeferredItems: true, deferredItemCount: 8,
      activity: { commands: 6, fileChanges: 2, changedFiles: 2, addedLines: 64, removedLines: 3, failed: 1 },
    };
    const el = render(<ThreadTimeline turns={[turn]} liveOutput="" onLoadTurnDetail={onLoadTurnDetail} />);
    const line = el.querySelector('.thread-graph-worked-summary')!;
    expect(line.querySelector('.thread-graph-worked-label')?.textContent).toBe('Worked for 51s');
    expect([...line.querySelectorAll('.tlog-count[role=img]')].map(node => [node.getAttribute('data-kind'), node.getAttribute('aria-label')])).toEqual([['commands', '6 commands'], ['failed', '1 failed']]);
    expect(line.textContent).toContain('edited 2 files +64 −3');
    expect(line.querySelector('.thread-execution-step-count')).toBeNull();
    expect(line.querySelector('.thread-turn-usage')).toBeNull();
    expect(onLoadTurnDetail).not.toHaveBeenCalled();
  });

  it('omits time labels on interleaved user messages and expanded narration', () => {
    const el = render(<ThreadTimeline turns={[completedTurn([
      { id: 'prompt', kind: 'userMessage', text: 'Initial prompt', createdAt: '2026-10-10T10:00:00Z' },
      { id: 'narration', kind: 'agentMessage', text: 'Checking first', responsePhase: 'commentary', createdAt: '2026-10-10T10:00:01Z' },
      { id: 'command', kind: 'commandExecution', text: 'pwd' },
      { id: 'followup', kind: 'userMessage', text: 'Follow-up prompt', createdAt: '2026-10-10T10:00:02Z' },
      { id: 'answer', kind: 'agentMessage', text: 'Final answer', responsePhase: 'final', createdAt: '2026-10-10T10:00:03Z' },
    ])]} liveOutput="" autoCollapseCompletedTurns={false} />);
    for (const message of el.querySelectorAll('[data-role]')) {
      expect(message.querySelector('.thread-graph-message-time-row'), message.textContent ?? '').toBeNull();
    }
  });

  it('opens changed files independently of folded work and loads large diffs only on demand', async () => {
    const files = ['a', 'b', 'c', 'large'].map((name, index) => ({
      path: `src/${name}.ts`, itemId: `edit-${index}`, addedLines: index === 3 ? 41 : 1, removedLines: 1,
    }));
    const turn: ThreadTurnDto = {
      ...completedTurn([
        { id: 'prompt', kind: 'userMessage', text: 'Edit the files' },
        { id: 'final', kind: 'agentMessage', text: 'Edits complete', responsePhase: 'final' },
      ]),
      hasDeferredItems: true, deferredItemCount: 8,
      activity: { commands: 2, fileChanges: 4, fileCount: 7, addedLines: 44, removedLines: 4, files },
    };
    const onLoadTurnDetail = vi.fn();
    const loadDetail = vi.fn(async (id: string) => ({ id, kind: 'fileChange' as const, title: id, text: '@@ -1 +1 @@\n-old\n+new' }));
    const element = render(<ThreadTimeline turns={[turn]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={onLoadTurnDetail}
      adapter={{ onLoadHistoryItemDetail: loadDetail }} />);
    const work = () => element.querySelector('.thread-worked-toggle')!;
    const fileToggle = () => element.querySelector<HTMLButtonElement>('.tlog-files-toggle')!;
    expect(work().getAttribute('aria-expanded')).toBe('false');
    expect(work().querySelector('.tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('2 commands');
    expect(work().textContent).not.toContain('edited');
    expect(fileToggle().textContent).toContain('edited 7 files');
    expect(element.querySelector('.tlog-files')).toBeNull();
    expect(loadDetail).not.toHaveBeenCalled();
    flushSync(() => fileToggle().click());
    await vi.waitFor(() => expect(loadDetail).toHaveBeenCalledTimes(3));
    expect(loadDetail.mock.calls.map(([id]) => id)).toEqual(['edit-0', 'edit-1', 'edit-2']);
    expect(work().getAttribute('aria-expanded')).toBe('false');
    expect(fileToggle().getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelectorAll('.tlog-files .tlog-row')).toHaveLength(4);
    expect(element.querySelector('.tlog-files-more')?.textContent).toContain('3 more files');
    expect(onLoadTurnDetail).not.toHaveBeenCalled();
    const large = () => element.querySelector<HTMLButtonElement>('.tlog-files > .tlog-row:nth-child(4) .tlog-row-head')!;
    expect(large().getAttribute('aria-expanded')).toBe('false');
    flushSync(() => large().click());
    await vi.waitFor(() => expect(loadDetail).toHaveBeenCalledWith('edit-3'));
    expect(element.querySelector('.tlog-files > .tlog-row:nth-child(4) .thread-diff')?.textContent).toContain('new');
    expect(onLoadTurnDetail).not.toHaveBeenCalled();
    flushSync(() => fileToggle().click());
    expect(element.querySelector('.tlog-files')).toBeNull();
    flushSync(() => fileToggle().click());
    await vi.waitFor(() => expect(element.querySelectorAll('.tlog-files .thread-diff')).toHaveLength(3));
    expect(loadDetail).toHaveBeenCalledTimes(4);
    expect(work().getAttribute('aria-expanded')).toBe('false');
  });

  it.each([
    ['cleared', true], ['empty', true], ['cleared', false], ['empty', false],
  ] as const)('keeps completed live work foldable when live items are %s and deferred=%s', async (mode, deferred) => {
    const turn: ThreadTurnDto = {
      ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Check the work' }]), status: 'inProgress',
    };
    const items: ThreadTurnDto['items'] = [
      { id: 'live-1', kind: 'commandExecution', text: 'first-command', status: 'completed' },
      { id: 'live-2', kind: 'commandExecution', text: 'second-command', status: 'running' },
    ];
    let resolveDetail!: (detail: ThreadTurnDto) => void;
    const load = vi.fn(() => new Promise<ThreadTurnDto>(resolve => { resolveDetail = resolve; }));
    const props = { liveOutput: '', autoCollapseCompletedTurns: true, onLoadTurnDetail: load };
    const element = render(<ThreadTimeline {...props} threadRunning activeTurnId={turn.id} turns={[turn]} liveItems={{ turnId: turn.id, items }} />);
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    // While the turn works, the running command is the last row of the open run.
    expect(element.querySelector('.tlog-run-head')?.getAttribute('aria-expanded')).toBe('true');
    expect([...element.querySelectorAll('.tlog-run-body .tlog-row')].map(node => node.textContent)).toEqual([
      expect.stringContaining('first-command'), expect.stringContaining('second-command')]);
    const finished: ThreadTurnDto = { ...turn, status: 'completed', hasDeferredItems: deferred, deferredItemCount: deferred ? 2 : 0,
      items: [...turn.items, { id: 'final', kind: 'agentMessage', text: 'Finished', responsePhase: 'final' }] };
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning={false} activeTurnId={null} turns={[finished]}
      liveItems={mode === 'empty' ? { turnId: turn.id, items: [] } : null} />));
    const toggle = () => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!;
    expect(toggle()).not.toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().querySelector('.tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('2 commands');
    expect(element.querySelector('.tlog-single, .tlog-run, .tlog-current')).toBeNull();
    expect(element.querySelector('.thread-turn-head')).not.toBeNull();
    expect(element.querySelector('.thread-graph-turn-footer')).toBeNull();
    expect(load).not.toHaveBeenCalled();
    flushSync(() => toggle().click());
    if (!deferred) {
      expect(load).not.toHaveBeenCalled();
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(element.querySelector('.tlog-single')).toBeNull();
      flushSync(() => element.querySelector<HTMLButtonElement>('.tlog-run-head')!.click());
      expect(element.querySelectorAll('.tlog-run .tlog-row')).toHaveLength(2);
      expect(element.textContent).toContain('first-command');
      expect(element.textContent).toContain('second-command');
      return;
    }
    expect(load).toHaveBeenCalledExactlyOnceWith(turn.id);
    resolveDetail({ ...finished, hasDeferredItems: false, deferredItemCount: 0,
      items: [turn.items[0]!, { id: 'authoritative', kind: 'commandExecution', text: 'final-command', status: 'completed' }, finished.items[1]!] });
    await vi.waitFor(() => expect(element.textContent).toContain('final-command'));
    expect(element.textContent).not.toContain('first-command');
    expect(element.textContent).not.toContain('second-command');
    expect(toggle().querySelector('.tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('1 command');
  });

  it('keeps summary deferred items after completing a turn with stale inProgress detail', async () => {
    const summary: ThreadTurnDto = { ...completedTurn([
      { id: 'prompt', kind: 'userMessage', text: 'Check status' },
      { id: 'checkpoint', kind: 'agentMessage', text: 'Checking' },
    ]), status: 'inProgress', hasDeferredItems: true, deferredItemCount: 1 };
    const stale: ThreadTurnDto = { ...summary, hasDeferredItems: false, deferredItemCount: 0,
      items: [summary.items[0]!, { id: 'old-command', kind: 'commandExecution', text: 'old-command', status: 'completed' }, summary.items[1]!] };
    const terminal: ThreadTurnDto = { ...summary, status: 'completed', hasDeferredItems: true, deferredItemCount: 7,
      items: [summary.items[0]!, { id: 'final', kind: 'agentMessage', text: 'Final answer', responsePhase: 'final' }] };
    const load = vi.fn().mockResolvedValueOnce(stale).mockResolvedValueOnce({ ...terminal, hasDeferredItems: false, deferredItemCount: 0,
      items: [terminal.items[0]!, { id: 'new-command', kind: 'commandExecution', text: 'new-command', status: 'completed' }, terminal.items[1]!] });
    const props = { liveOutput: '', onLoadTurnDetail: load, autoCollapseCompletedTurns: true };
    const element = render(<ThreadTimeline {...props} turns={[summary]} threadRunning activeTurnId={summary.id} />);
    await vi.waitFor(() => expect(element.textContent).toContain('old-command'));
    flushSync(() => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[terminal]} threadRunning={false} activeTurnId={null} />));
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect(load).toHaveBeenCalledTimes(1);
    flushSync(() => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    await vi.waitFor(() => expect(element.textContent).toContain('new-command'));
    expect(load).toHaveBeenCalledTimes(2);
    expect(element.textContent).not.toContain('old-command');
  });

  it('opens the live run while earlier runs fold after narration or a later run follows', () => {
    const turn: ThreadTurnDto = { ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Inspect' }]), status: 'inProgress' };
    const command = (id: string) => ({ id, kind: 'commandExecution' as const, text: id, status: 'completed' });
    const initial = [command('first'), command('second')];
    const timeline = (items: ThreadTurnDto['items']) => <ThreadTimeline turns={[turn]} liveOutput="" threadRunning activeTurnId={turn.id}
      liveItems={{ turnId: turn.id, items }} />;
    const element = render(timeline(initial));
    const runs = () => [...element.querySelectorAll('.tlog-run-head')].map(node => node.getAttribute('aria-expanded'));
    expect(runs()).toEqual(['true']);
    expect(element.querySelectorAll('.tlog-row-head[aria-expanded="false"]')).toHaveLength(2);
    const narrated: ThreadTurnDto['items'] = [...initial, { id: 'narration', kind: 'agentMessage', text: 'Checking the next result', responsePhase: 'commentary' }];
    flushSync(() => root?.render(timeline(narrated)));
    expect(runs()).toEqual(['false']);
    expect(element.querySelector('[data-message-id="narration"]')).not.toBeNull();
    flushSync(() => root?.render(timeline([...narrated, command('third'), command('fourth')])));
    expect(runs()).toEqual(['false', 'true']);
    expect(element.querySelectorAll('.tlog-run[data-open] .tlog-title')).toHaveLength(2);
    expect(element.querySelector('.tlog-current')).toBeNull();
    flushSync(() => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(element.querySelector('.tlog-current .tlog-title')?.textContent).toBe('fourth');
  });

  it('puts the latest thinking summary of a working turn below its folded work line, without a running mark', () => {
    const turn: ThreadTurnDto = { ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Inspect' }]), status: 'inProgress' };
    const command = (id: string) => ({ id, kind: 'commandExecution' as const, text: id, status: 'completed' });
    const thought = (id: string, text: string) => ({ id, kind: 'reasoning' as const, text, status: 'running' });
    const timeline = (items: ThreadTurnDto['items']) => <ThreadTimeline turns={[turn]} liveOutput="" threadRunning activeTurnId={turn.id}
      liveItems={{ turnId: turn.id, items }} />;
    const element = render(timeline([thought('t1', 'Reading the logs'), command('first'), thought('t2', '**Next**: parse the capture\nmore'), command('second')]));
    // Thoughts stay "running" until the turn ends; none of them spins, nor does their run.
    expect(element.querySelectorAll('.tlog-row[data-kind="reasoning"] .tlog-spinner')).toHaveLength(0);
    expect(element.querySelector('.tlog-run[data-running]')).toBeNull();
    const toggle = () => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!;
    // Folded, it stands under the work line; open, the list shows it and the line goes.
    if (toggle().getAttribute('aria-expanded') === 'true') flushSync(() => toggle().click());
    const now = element.querySelector('.tlog-current.is-thought');
    expect(now?.querySelector('.tlog-title')?.textContent).toBe('Next: parse the capture');
    const line = element.querySelector('.thread-graph-worked-summary')!;
    expect(line.compareDocumentPosition(now!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(element.querySelectorAll('.tlog-current')).toHaveLength(1);
    flushSync(() => toggle().click());
    expect(element.querySelector('.tlog-current')).toBeNull();
    flushSync(() => toggle().click());
    // Harnesses think, narrate, then run: narration after the thought does not remove it,
    // and the thought still stands in for the operation under the folded turn.
    flushSync(() => root?.render(timeline([thought('t1', 'Reading the logs'), { id: 'n', kind: 'agentMessage', text: 'Found it', responsePhase: 'commentary' }, command('third')])));
    expect(element.querySelector('.tlog-current.is-thought .tlog-title')?.textContent).toBe('Reading the logs');
    expect(element.querySelectorAll('.tlog-current')).toHaveLength(1);
    // Before any thought, the folded turn shows its current operation as before.
    flushSync(() => root?.render(timeline([{ id: 'n', kind: 'agentMessage', text: 'Starting', responsePhase: 'commentary' }, command('fourth')])));
    expect(element.querySelector('.tlog-current.is-thought')).toBeNull();
  });

  it('shows no thinking summary line when summaries are off', () => {
    shellSettings.showReasoningSummaries = false;
    const turn: ThreadTurnDto = { ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Inspect' }]), status: 'inProgress' };
    const element = render(<ThreadTimeline turns={[turn]} liveOutput="" threadRunning activeTurnId={turn.id}
      liveItems={{ turnId: turn.id, items: [{ id: 't', kind: 'reasoning', text: 'Hidden', status: 'running' }, { id: 'c', kind: 'commandExecution', text: 'ls', status: 'completed' }] }} />);
    expect(element.querySelector('.tlog-current.is-thought')).toBeNull();
    expect(element.textContent).not.toContain('Hidden');
  });

  it('keeps a peer round human approval accessible while the whole task remains folded', async () => {
    const task = {...completedTurn([{id:'user',kind:'userMessage',text:'Task'}]),id:'task'} as ThreadTurnDto;
    const peer: ThreadTurnDto = {...completedTurn([{id:'wake:user',kind:'userMessage',text:'Wake envelope',peerWork:{taskTurnId:'task',messages:[{id:'q',kind:'question',name:'Reviewer',subject:'Scope?'}]}}]),id:'wake',status:'inProgress',hasDeferredItems:true};
    const respond=vi.fn();
    const el=render(<ThreadTimeline turns={[task,peer]} liveOutput="" onLoadTurnDetail={vi.fn()} pendingRequests={[{
      id:'approval',kind:'permissionRequest',title:'Permission',description:'Approve the peer operation',turnId:'wake',itemId:null,createdAt:'2026-10-12T00:00:00Z',
      questions:[{id:'permission',header:'Permission',question:'Allow verification?',isOther:false,isSecret:false,options:[{label:'Allow',description:'Allow verification'}]}],
    }]} onRespondToRequest={respond} />);
    expect(el.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    flushSync(() => el.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(el.querySelector('.thread-peer-work-toggle')).toBeNull();
    expect(el.textContent).toContain('Allow verification?');
    const allow=[...el.querySelectorAll('button')].find(button=>button.textContent?.trim()==='Allow once')!;
    expect(allow).toBeDefined();
    flushSync(()=>allow.click());
    await vi.waitFor(() => expect(respond).toHaveBeenCalled());
  });

  it('nests peer questions in task steps and loads only the selected question round', async () => {
    const task = {...completedTurn([
      {id:'user',kind:'userMessage',text:'Implement the original task'},
      {id:'handoff',kind:'agentMessage',text:'Delegated the work',responsePhase:'commentary'},
    ]),id:'task'} as ThreadTurnDto;
    const peer = (id: string, subject: string): ThreadTurnDto => ({...completedTurn([
      {id:`${id}:user`,kind:'userMessage',text:'[Pockymoe wake]',peerWork:{taskTurnId:'task',messages:[{id:`${id}:question`,kind:'question',name:'Reviewer',subject}]}},
      {id:`${id}:reply`,kind:'agentMessage',text:`Reply for ${id}`,responsePhase:'final'},
    ]),id,hasDeferredItems:true,deferredItemCount:1});
    const first = peer('first','Can sessions expire?'), second = peer('second','Which scope applies?');
    const load = vi.fn(async (id: string) => {
      const turn = id === 'first' ? first : second;
      return {...turn,hasDeferredItems:false,deferredItemCount:0,items:[
        {...turn.items[0]!,peerWork:{taskTurnId:'task',messages:[{id:`${id}:question`,kind:'question' as const,name:'Reviewer',subject:'Can sessions expire?',text:'Full question: does the registration remain valid tomorrow?'}]}},
        {id:`${id}:command`,kind:'commandExecution' as const,text:'verify-session',status:'completed' as const},
        turn.items[1]!,
      ]};
    });
    const el = render(<ThreadTimeline turns={[task,first,second]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={load} />);
    expect(el.querySelectorAll('[data-role="user"]')).toHaveLength(1);
    expect(el.querySelectorAll('.thread-graph-worked-summary')).toHaveLength(1);
    expect(el.textContent).toContain('Reply for second');
    expect(el.textContent).not.toContain('Reply for first');
    expect(load).not.toHaveBeenCalled();
    flushSync(() => (el.querySelector('.thread-graph-worked-summary button[aria-expanded]') as HTMLButtonElement).click());
    expect(el.querySelectorAll('.thread-peer-work-toggle')).toHaveLength(2);
    expect(load).not.toHaveBeenCalled();
    // A folded wake still shows what the agent answered after it, outside the
    // fold; the last wake's answer is the task's closing answer, shown once.
    expect([...el.querySelectorAll('.thread-peer-wake-reply')].map(node => node.textContent)).toEqual(['Reply for first']);
    expect(el.textContent?.split('Reply for second')).toHaveLength(2);
    const toggle = el.querySelector('.thread-peer-work-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => toggle.click());
    await vi.waitFor(() => expect(el.textContent).toContain('Full question: does the registration remain valid tomorrow?'));
    expect(load).toHaveBeenCalledExactlyOnceWith('first');
    // Opened, the wake shows its reply in its work, after what led to it, and not again below.
    const operations = el.querySelector('.thread-peer-work-operations')?.textContent ?? '';
    expect(operations.indexOf('verify-session')).toBeGreaterThanOrEqual(0);
    expect(operations.indexOf('Reply for first')).toBeGreaterThan(operations.indexOf('verify-session'));
    expect(el.querySelector('.thread-peer-wake-reply')).toBeNull();
    expect(el.textContent?.split('Reply for first')).toHaveLength(2);
    expect(el.querySelectorAll('[data-role="user"]')).toHaveLength(1);
    flushSync(() => toggle.click());
    flushSync(() => toggle.click());
    expect(load).toHaveBeenCalledTimes(1);
    const updated: ThreadTurnDto = { ...first, priceEstimate: {
      currency: 'USD', pricingModelKey: 'claude-opus-5-5', pricingTierKey: 'standard',
      inputUsd: 0.25, cachedInputUsd: 0, outputUsd: 1, totalUsd: 1.25,
    } };
    flushSync(() => root?.render(<ThreadTimeline turns={[task,updated,second]} liveOutput="" autoCollapseCompletedTurns onLoadTurnDetail={load} />));
    expect(el.querySelector('.thread-peer-work .thread-turn-usage-price')?.textContent).toBe('$1.25');
    expect(el.textContent).toContain('Full question: does the registration remain valid tomorrow?');
  });

  it('identifies a registered delegate wake, shows its report and separates the ensuing work', () => {
    setLocale('zh-CN', false);
    const source = '12345678-1234-1234-1234-123456789012';
    const task = {...completedTurn([{id:'user',kind:'userMessage',text:'Original task'}]),id:'task'};
    const peer = {...completedTurn([
      {id:'wake:user',kind:'userMessage',text:`[Pockymoe wake: the delegates you registered a wake for have settled]\n- b-lab (${source}): idle\n  closing message: Full E2E report: all tests passed.\n\nVerify results before acting on them. Full transcripts: pockymoe transcript ID --limit 1`,peerWork:{taskTurnId:'task',messages:[{id:'delegate',kind:'result',name:'b-lab',fromThreadId:source,subject:'idle',text:null}]}},
      {id:'reply',kind:'agentMessage',text:'Verified the report',responsePhase:'final'},
    ]),id:'wake'} as ThreadTurnDto;
    const el = render(<ThreadTimeline turns={[task,peer]} liveOutput="" autoCollapseCompletedTurns />);
    flushSync(() => (el.querySelector('.thread-graph-worked-summary button[aria-expanded]') as HTMLButtonElement).click());
    const toggle = el.querySelector('.thread-peer-work-toggle') as HTMLButtonElement;
    expect(toggle.textContent).toContain('子线程唤醒');
    expect(toggle.textContent).toContain('b-lab');
    expect(toggle.textContent).not.toContain('idle');
    flushSync(() => toggle.click());
    // Each report is one row (name, state, first line); a tap opens the whole message.
    const report = el.querySelector('.thread-peer-report')!;
    const head = report.querySelector<HTMLButtonElement>('.thread-peer-report-head')!;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.textContent).toContain('已结束执行');
    expect(report.querySelector('.thread-peer-report-line')?.textContent).toBe('Full E2E report: all tests passed.');
    expect(report.querySelector('.thread-peer-report-body')).toBeNull();
    flushSync(() => head.click());
    expect(report.querySelector('.thread-peer-report-body .is-assistant')?.textContent).toContain('Full E2E report: all tests passed.');
    expect(el.querySelector('.thread-peer-processing-label')?.textContent).toBe('唤醒后的处理');
  });

  it('keeps the reader\'s steers in a wake turn visible outside the folds and never shows the wake prompt as theirs', () => {
    const task = {...completedTurn([{id:'user',kind:'userMessage',text:'Original task'}]),id:'task'} as ThreadTurnDto;
    const wake: ThreadTurnDto = {...completedTurn([
      {id:'wake:user',kind:'userMessage',origin:'system',text:'[Pockymoe wake: the delegates you registered a wake for have settled]',
        peerWork:{taskTurnId:'task',messages:[{id:'delegate',kind:'result',name:'b-lab',subject:'idle',text:'All done.'}]},createdAt:'2026-11-19T20:19:13Z'},
      {id:'wake:assistant:1',kind:'agentMessage',text:'Merging the branches',responsePhase:'commentary',createdAt:'2026-11-19T20:19:16Z'},
      {id:'steer:one',kind:'userMessage',origin:'user',text:'How is it going?',createdAt:'2026-11-19T20:48:02Z'},
      {id:'wake:assistant:2',kind:'agentMessage',text:'Checking why CI did not start',responsePhase:'commentary',createdAt:'2026-11-19T20:48:11Z'},
      {id:'steer:two',kind:'userMessage',origin:'user',text:'Is it released?',createdAt:'2026-11-19T20:48:39Z'},
    ]),id:'wake',status:'interrupted'};
    const el = render(<ThreadTimeline turns={[task,wake]} liveOutput="" autoCollapseCompletedTurns />);
    const userTexts = () => [...el.querySelectorAll('[data-role="user"]')].map(node => node.textContent ?? '');
    // The task is folded: its work line keeps the steers below it, like prompts added to a turn.
    expect(el.querySelector('.thread-peer-work-toggle')).toBeNull();
    expect(userTexts().filter(text => /How is it going\?|Is it released\?/.test(text))).toHaveLength(2);
    expect(el.textContent).not.toContain('[Pockymoe wake');
    // The task opened, the wake still folded: the steers stand outside the wake's fold.
    flushSync(() => (el.querySelector('.thread-graph-worked-summary button[aria-expanded]') as HTMLButtonElement).click());
    const group = el.querySelector('.thread-peer-work')!;
    expect(group.querySelector('.thread-peer-work-toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect([...group.querySelectorAll('.thread-peer-wake-prompt')].map(node => node.textContent)).toEqual([
      expect.stringContaining('How is it going?'), expect.stringContaining('Is it released?'),
    ]);
    expect(el.textContent).not.toContain('[Pockymoe wake');
    // The wake opened: each steer is in its work where it was sent, before the
    // work it asked for, marked as added while it worked; nothing below repeats it.
    flushSync(() => (group.querySelector('.thread-peer-work-toggle') as HTMLButtonElement).click());
    const operations = group.querySelector('.thread-peer-work-operations')?.textContent ?? '';
    const order = ['Merging the branches', 'How is it going?', 'Checking why CI did not start', 'Is it released?'].map(text => operations.indexOf(text));
    expect(order.every(index => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(group.querySelectorAll('.thread-peer-wake-prompt')).toHaveLength(0);
    expect(group.querySelectorAll('.thread-peer-work-operations [data-role="user"] .thread-added-prompt')).toHaveLength(2);
    expect(el.textContent?.split('How is it going?')).toHaveLength(2);
    expect(el.textContent?.split('Is it released?')).toHaveLength(2);
    expect(el.textContent).not.toContain('[Pockymoe wake');
  });

  it('shows a running task\'s latest wake reply once, in the wake after the steer that preceded it', () => {
    const task = {...completedTurn([{id:'user',kind:'userMessage',text:'Delegate and merge'}]),id:'task'} as ThreadTurnDto;
    const wake: ThreadTurnDto = {...completedTurn([
      {id:'wake:user',kind:'userMessage',origin:'system',text:'[Pockymoe wake]',createdAt:'2026-11-26T18:10:00Z',
        peerWork:{taskTurnId:'task',messages:[{id:'d',kind:'result',name:'switch-ui',subject:'idle',text:'Done.'}]}},
      {id:'w1',kind:'agentMessage',text:'Pushing the shared UI next.',responsePhase:'commentary',createdAt:'2026-11-26T18:13:00Z'},
      {id:'steer',kind:'userMessage',origin:'user',text:'Merge it and release',createdAt:'2026-11-26T18:14:00Z'},
      {id:'push',kind:'commandExecution',text:'git push origin HEAD:main',status:'completed',createdAt:'2026-11-26T18:14:30Z'},
      {id:'w2',kind:'agentMessage',text:'Shared UI pushed; pinning it now.',responsePhase:'commentary',createdAt:'2026-11-26T18:15:00Z'},
    ]),id:'wake',status:'inProgress'};
    const el = render(<ThreadTimeline turns={[task,wake]} liveOutput="" threadRunning activeTurnId="wake" />);
    if (el.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded') === 'false') flushSync(() => el.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    const group = el.querySelector('.thread-peer-work')!;
    // Folded wake: the steer, then the reply, below its line.
    expect([...group.querySelectorAll(':scope > .thread-peer-wake-prompt, :scope > .thread-peer-wake-reply')].map(node => node.className)).toEqual([
      'thread-peer-wake-prompt', 'thread-peer-wake-reply']);
    expect(el.textContent?.split('Shared UI pushed; pinning it now.')).toHaveLength(2);
    // Opened: both in its work, in the order they happened, and nowhere else.
    flushSync(() => group.querySelector<HTMLButtonElement>('.thread-peer-work-toggle')!.click());
    const operations = group.querySelector('.thread-peer-work-operations')?.textContent ?? '';
    const order = ['Pushing the shared UI next.', 'Merge it and release', 'git push origin HEAD:main', 'Shared UI pushed; pinning it now.'].map(text => operations.indexOf(text));
    expect(order.every(index => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(el.textContent?.split('Shared UI pushed; pinning it now.')).toHaveLength(2);
    expect(el.textContent?.split('Merge it and release')).toHaveLength(2);
  });

  it('keeps the latest peer progress and final outside the task fold without exposing old replies', () => {
    const task = {...completedTurn([{id:'user',kind:'userMessage',text:'Task'}]),id:'task'} as ThreadTurnDto;
    const peer: ThreadTurnDto = {...completedTurn([
      {id:'wake:user',kind:'userMessage',text:'Wake envelope',peerWork:{taskTurnId:'task',messages:[{id:'q',kind:'question',name:'Reviewer',subject:'Scope?'}]}},
      {id:'progress',kind:'agentMessage',text:'Latest peer progress',responsePhase:'commentary'},
    ]),id:'wake',status:'inProgress'};
    const props = {liveOutput:'',onLoadTurnDetail:vi.fn()};
    const el = render(<ThreadTimeline {...props} turns={[task,peer]} threadRunning activeTurnId="wake" />);
    expect(el.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    flushSync(() => el.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(el.textContent).toContain('Latest peer progress');
    expect(el.querySelectorAll('.thread-peer-work-toggle')).toHaveLength(0);
    const next = {...peer,items:[...peer.items,{id:'new',kind:'agentMessage' as const,text:'New progress replaces old',responsePhase:'commentary' as const}]};
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[task,next]} threadRunning activeTurnId="wake" />));
    expect(el.textContent).toContain('New progress replaces old');
    expect(el.textContent).not.toContain('Latest peer progress');
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[task,{...next,status:'completed',items:[...next.items,{id:'final',kind:'agentMessage',text:'Final peer result',responsePhase:'final'}]}]} />));
    expect(el.textContent).toContain('Final peer result');
    expect(el.textContent).not.toContain('New progress replaces old');
  });

  it.each([
    ['inProgress', 'Working', '工作中'],
    ['recovering', 'Confirming status', '正在确认状态'],
    ['completed', 'Worked for 1m 12s', '工作了 1 分 12 秒'],
  ] as const)('refreshes the %s worked label with identical memoized props', (status, english, chinese) => {
    setLocale('en', false);
    const turn = { ...completedTurn([
      { id: 'prompt', kind: 'userMessage' as const, text: 'Keep this user message' },
      { id: 'tool', kind: 'commandExecution' as const, text: 'pwd', status: 'completed' },
      { id: 'reply', kind: 'agentMessage' as const, text: 'Keep this model reply' },
    ]), status, completedAt: '2026-07-03T20:12:11Z' };
    const element = render(<ThreadTimeline turns={[turn]} liveOutput="" autoCollapseCompletedTurns={false} />);
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe(english);
    // Do not rerender or replace turn/props: the external locale subscription must update memo rows.
    flushSync(() => setLocale('zh-CN', false));
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe(chinese);
    expect(element.textContent).toContain('Keep this user message');
    expect(element.textContent).toContain('Keep this model reply');
    flushSync(() => setLocale('en', false));
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe(english);
  });

  it('lazy-loads a complete collapsed turn and keeps Worked below the user message', async () => {
    let resolveTurn!: (turn: ThreadTurnDto) => void;
    const onLoadTurnDetail = vi.fn(
      () =>
        new Promise<ThreadTurnDto>((resolve) => {
          resolveTurn = resolve;
        }),
    );
    const summaryTurn: ThreadTurnDto = {
      ...completedTurn([
        {
          id: 'user-1',
          kind: 'userMessage',
          text: 'Keep the original prompt.',
          createdAt: '2026-07-03T20:10:59.000Z',
        },
        {
          id: 'agent-final',
          kind: 'agentMessage',
          text: 'Final answer.',
          createdAt: '2026-07-03T21:19:00.000Z',
        },
      ]),
      hasDeferredItems: true,
      deferredItemCount: 3,
    };
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        onLoadTurnDetail={onLoadTurnDetail}
        turns={[summaryTurn]}
      />,
    );

    expect(element.textContent).toContain('Keep the original prompt.');
    expect(element.textContent).toContain('Final answer.');
    expect(element.querySelector('.thread-execution-step-count')?.textContent).toBe('3 steps');
    expect(element.textContent).not.toContain('Intermediate checkpoint.');
    const initialText = element.textContent ?? '';
    expect(initialText.indexOf('Keep the original prompt.')).toBeLessThan(
      initialText.indexOf('Worked for'),
    );

    const expandButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label')?.includes('Expand turn 1'),
    );
    flushSync(() => expandButton?.click());
    expect(onLoadTurnDetail).toHaveBeenCalledWith('turn-1');
    // Loading keeps the work line's text and turns its chevron into a spinner.
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-busy')).toBe('true');
    expect(element.querySelector('.thread-worked-spinner')?.getAttribute('aria-label')).toBe('Loading complete history...');
    expect(element.querySelector('.thread-worked-toggle .thread-graph-worked-label')?.textContent).toMatch(/^Worked for/);

    resolveTurn({
      ...summaryTurn,
      hasDeferredItems: false,
      deferredItemCount: 0,
      items: [
        summaryTurn.items[0]!,
        {
          id: 'agent-progress',
          kind: 'agentMessage',
          text: 'Intermediate checkpoint.',
          createdAt: '2026-07-03T20:20:00.000Z',
        },
        {
          id: 'reasoning-1',
          kind: 'reasoning',
          text: 'Reasoning retained after hydration.',
          createdAt: '2026-07-03T20:21:00.000Z',
        },
        {
          id: 'command-1',
          kind: 'commandExecution',
          text: 'pnpm test',
          status: 'completed',
          createdAt: '2026-07-03T20:22:00.000Z',
        },
        summaryTurn.items[1]!,
      ],
    });

    await vi.waitFor(() => {
      expect(element.textContent).toContain('Intermediate checkpoint.');
    });
    const expandedText = element.textContent ?? '';
    expect(expandedText.indexOf('Keep the original prompt.')).toBeLessThan(
      expandedText.indexOf('Worked for'),
    );
    expect(expandedText.indexOf('Worked for')).toBeLessThan(
      expandedText.indexOf('Intermediate checkpoint.'),
    );
    expect(expandedText).toContain('Final answer.');
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('1 command');

    const collapseButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label')?.includes('Collapse turn 1'),
    );
    flushSync(() => collapseButton?.click());
    const cachedExpandButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label')?.includes('Expand turn 1'),
    );
    flushSync(() => cachedExpandButton?.click());
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
    expect(element.textContent).toContain('Intermediate checkpoint.');
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('1 command');
  });

  it('counts operations in the work line even when the run is folded and reasoning is hidden', () => {
    shellSettings.showReasoningSummaries = false;
    const element = render(<ThreadTimeline autoCollapseCompletedTurns liveOutput="" turns={[{
      ...completedTurn([
        {id:'prompt',kind:'userMessage',text:'Check the reports'},
        {id:'progress',kind:'agentMessage',text:'Checking reports'},
        {id:'thought',kind:'reasoning',text:'Hidden reasoning'},
        {id:'command-1',kind:'commandExecution',text:'Read A',status:'completed'},
        {id:'command-2',kind:'commandExecution',text:'Read B',status:'completed'},
        {id:'answer',kind:'agentMessage',text:'Final answer'},
      ]), hasDeferredItems:false, deferredItemCount:0,
    }]} />);
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('2 commands');
    expect(element.querySelector('.thread-execution-step-count')).toBeNull();
    const expand = element.querySelector<HTMLButtonElement>('[aria-label*="Expand turn 1"]')!;
    expect(expand).not.toBeNull();
    flushSync(() => expand.click());
    expect(element.querySelector('.tlog-run .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('2 commands');
    expect(element.textContent).not.toContain('Hidden reasoning');
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('2 commands');
    expect(element.querySelector('.thread-execution-step-count')).toBeNull();
  });

  it('keeps overlapping live and deferred steps stable through repeated expansion and summary refreshes', async () => {
    const summary: ThreadTurnDto = {
      ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Check progress' }]),
      status: 'inProgress', hasDeferredItems: true, deferredItemCount: 1,
    };
    const command = { id: 'command', kind: 'commandExecution' as const, text: 'Check inbox', status: 'completed' };
    const full = { ...summary, hasDeferredItems: false, deferredItemCount: 0, items: [...summary.items, command] };
    const onLoadTurnDetail = vi.fn().mockResolvedValue(full);
    const props = { threadRunning: true, activeTurnId: summary.id, liveOutput: '', onLoadTurnDetail };
    const element = render(<ThreadTimeline {...props} turns={[summary]} liveItems={{ turnId: summary.id, items: [command] }} />);
    const count = () => element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label');
    const toggle = (label: string) => flushSync(() => element.querySelector<HTMLButtonElement>(`[aria-label*="${label} turn 1"]`)!.click());
    expect(count()).toBe('1 command');
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(1));
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(count()).toBe('1 command');
    toggle('Collapse');
    const nextCommand = { ...command, id: 'next-command', text: 'Read report' };
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{ ...summary, deferredItemCount: 2 }]}
      liveItems={{ turnId: summary.id, items: [command, nextCommand] }} />));
    expect(count()).toBe('2 commands');
    onLoadTurnDetail.mockResolvedValue({ ...full, items: [...full.items, nextCommand] });
    toggle('Expand');
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(element.querySelector('[aria-label*="Collapse turn 1"]')).not.toBeNull());
    expect(count()).toBe('2 commands');
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{ ...summary, deferredItemCount: 2 }]}
      liveItems={{ turnId: summary.id, items: [{ ...nextCommand, status: 'completed' }] }} />));
    expect(count()).toBe('2 commands');
  });

  it('loads running deferred operations once and merges later summary messages', async () => {
    const summary: ThreadTurnDto = {
      ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Live prompt' },
        { id: 'answer', kind: 'agentMessage', text: 'First checkpoint' }]),
      status: 'inProgress', hasDeferredItems: true, deferredItemCount: 1,
    };
    const full = {...summary, hasDeferredItems:false, items:[summary.items[0]!,
      {id:'operation',kind:'commandExecution',text:'unique-hidden-command',status:'completed'}, summary.items[1]!]};
    const onLoadTurnDetail = vi.fn().mockResolvedValue(full);
    const props = {onLoadTurnDetail, liveOutput:'', threadRunning:true, activeTurnId:'turn-1'};
    const element = render(<ThreadTimeline {...props} turns={[summary]} />);
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(1));
    expect(element.textContent).toContain('unique-hidden-command');
    expect(element.textContent).toContain('First checkpoint');
    const toggle = () => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!;
    expect(toggle()).toBeTruthy();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    flushSync(() => toggle().click());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    flushSync(() => toggle().click());
    await vi.waitFor(() => expect(element.querySelector('[aria-label*="Collapse turn 1"]')).not.toBeNull());
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{...summary, items:[summary.items[0]!, {...summary.items[1]!, text:'Later checkpoint'}]}]} />));
    expect(element.textContent).toContain('Later checkpoint');
    expect(element.textContent).not.toContain('First checkpoint');
    onLoadTurnDetail.mockResolvedValue({...full, status:'completed', items:[...full.items.slice(0,-1), {...summary.items[1]!,text:'Final checkpoint'}]});
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning={false} activeTurnId={null} turns={[{...summary,status:'completed',items:[summary.items[0]!, {...summary.items[1]!,text:'Final checkpoint'}]}]} />));
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(2));
    expect(element.textContent).toContain('Final checkpoint');
  });

  it('reads a working turn again when its summary reports operations that live events missed', async () => {
    const prompt = { id: 'prompt', kind: 'userMessage' as const, text: 'Live prompt' };
    const command = (id: string, status = 'completed') => ({ id, kind: 'commandExecution' as const, text: `${id}-command`, status });
    const summary = (count: number): ThreadTurnDto => ({ ...completedTurn([prompt]), status: 'inProgress', hasDeferredItems: true, deferredItemCount: count });
    const detail = (...items: ThreadTurnDto['items']): ThreadTurnDto => ({ ...summary(0), hasDeferredItems: false, items: [prompt, ...items] });
    const onLoadTurnDetail = vi.fn().mockResolvedValueOnce(detail(command('first')));
    const props = { onLoadTurnDetail, liveOutput: '', threadRunning: true, activeTurnId: 'turn-1' };
    const element = render(<ThreadTimeline {...props} turns={[summary(1)]} />);
    await vi.waitFor(() => expect(element.textContent).toContain('first-command'));
    // Live events cover what the next summary reports: no read.
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[summary(2)]} liveItems={{ turnId: 'turn-1', items: [command('second')] }} />));
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
    // After a gap the summary reports two more than the view holds.
    onLoadTurnDetail.mockResolvedValueOnce(detail(command('first'), command('second'), command('missed'), command('fourth', 'inProgress')));
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[summary(4)]} liveItems={{ turnId: 'turn-1', items: [command('second')] }} />));
    await vi.waitFor(() => expect(element.textContent).toContain('missed-command'));
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(2);
    // A detail behind its summary does not read again for the same count.
    onLoadTurnDetail.mockResolvedValue(detail(command('first')));
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[summary(9)]} />));
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(3));
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{ ...summary(9), items: [prompt, { id: 'note', kind: 'agentMessage', text: 'Still working' }] }]} />));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(3);
  });

  it('retries a failed working-turn read once its summary changes', async () => {
    const prompt = { id: 'prompt', kind: 'userMessage' as const, text: 'Live prompt' };
    const summary = (count: number): ThreadTurnDto => ({ ...completedTurn([prompt]), status: 'inProgress', hasDeferredItems: true, deferredItemCount: count });
    const onLoadTurnDetail = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ ...summary(0), hasDeferredItems: false, items: [prompt, { id: 'op', kind: 'commandExecution', text: 'recovered-command', status: 'completed' }] });
    const props = { onLoadTurnDetail, liveOutput: '', threadRunning: true, activeTurnId: 'turn-1' };
    const element = render(<ThreadTimeline {...props} turns={[summary(1)]} />);
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(1));
    await new Promise(resolve => setTimeout(resolve, 20));
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{ ...summary(1) }]} />));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[summary(2)]} />));
    await vi.waitFor(() => expect(element.textContent).toContain('recovered-command'));
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])('keeps the latest live narration outside folded history with background=%s', (background) => {
    const prompt = { id: 'prompt', kind: 'userMessage' as const, text: 'Check progress' };
    const first = { id: 'first', kind: 'agentMessage' as const, text: 'First checkpoint', responsePhase: 'commentary' as const };
    const command = { id: 'command', kind: 'commandExecution' as const, text: 'hidden-operation', status: 'completed' };
    const wait = { id: 'wait', kind: 'other' as const, origin: 'nativeBackgroundWait' as const, text: '', status: 'waiting' };
    const turn = { ...completedTurn([prompt, first, command, ...(background ? [wait] : [])]), status: 'inProgress' as const };
    const props = { onLoadTurnDetail: vi.fn(), liveOutput: '', threadRunning: true, activeTurnId: turn.id };
    const element = render(<ThreadTimeline {...props} turns={[turn]} />);
    const update = (items: ThreadTurnDto['items']) => flushSync(() => root?.render(<ThreadTimeline {...props} turns={[{ ...turn, items }]} />));
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.tlog-current')).toBeNull();
    flushSync(() => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!.click());
    expect(element.textContent).toContain(first.text);
    expect(element.querySelector('.tlog-current')?.textContent).toContain(command.text);
    expect(element.querySelector('[data-role="assistant"]')!.compareDocumentPosition(element.querySelector('.tlog-current')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const next = { id: 'next', kind: 'agentMessage' as const, text: '', status: 'inProgress', responsePhase: 'commentary' as const };
    update([...turn.items, next]);
    expect(element.textContent).toContain(first.text);
    const progress = { ...next, text: 'Checking the next result' };
    update([...turn.items, progress]);
    expect(element.textContent).not.toContain(first.text);
    expect(element.textContent).toContain(progress.text);
    expect(element.querySelector('.tlog-current')).toBeNull();
    update([...turn.items, { ...progress, text: 'Checking the next result now' }, { ...command, id: 'later-command', status: 'running' }]);
    expect(element.textContent).toContain('Checking the next result now');
    expect(element.querySelectorAll('.tlog-current')).toHaveLength(1);
    expect(element.querySelector('.tlog-current [data-status="running"]')).not.toBeNull();
    expect(element.querySelector('.thread-execution-timeline')).toBeNull();
    expect(props.onLoadTurnDetail).not.toHaveBeenCalled();
  });

  it('keeps substantial answers between single-operation log rows as progress continues', () => {
    const answer = { id: 'answer', kind: 'agentMessage' as const, text: '## Public-key identity\n\n' + '设备独立验证签名，私钥保存在用户手中。'.repeat(40), status: 'completed' };
    const command = (id: string) => ({ id, kind: 'commandExecution' as const, text: `hidden-${id}`, status: 'completed' });
    const initial = { ...completedTurn([
      { id: 'prompt', kind: 'userMessage' as const, text: 'Explain and implement' },
      command('before'), answer, command('after'),
    ]), status: 'inProgress' as const };
    const props = { liveOutput: '', autoCollapseCompletedTurns: false, threadRunning: true, activeTurnId: initial.id, onLoadTurnDetail: vi.fn() };
    const element = render(<ThreadTimeline {...props} turns={[initial]} />);
    expect(element.textContent).toContain('Public-key identity');
    expect(element.querySelector('.thread-worked-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('[data-message-id="answer"]')).not.toBeNull();
    expect(element.querySelectorAll('.tlog-single')[0]?.textContent).toContain('hidden-before');
    expect(element.querySelectorAll('.tlog-single')[1]?.textContent).toContain('hidden-after');
    expect(element.querySelector('.tlog-current')).toBeNull();
    const progress = { id: 'progress', kind: 'agentMessage' as const, text: 'Running the integration checks', status: 'running' };
    const updated = { ...initial, items: [...initial.items, progress] };
    flushSync(() => root?.render(<ThreadTimeline {...props} turns={[updated]} />));
    expect(element.textContent).toContain('Public-key identity');
    expect(element.textContent).toContain(progress.text);
    expect(element.querySelectorAll('[data-message-id="answer"], [data-message-id="progress"]')).toHaveLength(2);
    // A single operation shows its title immediately, with details still closed.
    expect(element.querySelectorAll('.tlog-single .tlog-row-head[aria-expanded="false"]')).toHaveLength(2);
    expect(element.textContent).toContain('hidden-after');
    expect(element.querySelectorAll('.tlog-single')[0]?.textContent).toContain('hidden-before');
    const sections = [...element.querySelector('.thread-execution-timeline')!.children];
    expect(sections[1]!.textContent).toContain('Public-key identity');
    expect(sections[2]!.textContent).toContain('hidden-after');
    expect(props.onLoadTurnDetail).not.toHaveBeenCalled();
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning={false} activeTurnId={null} turns={[{
      ...updated, status: 'completed', items: [...updated.items, { id: 'final', kind: 'agentMessage', text: 'Implementation complete', responsePhase: 'final' }],
    }]} />));
    expect(element.textContent).toContain('Public-key identity');
    expect(element.textContent).toContain('Implementation complete');
    // Terminal rendering returns to the expanded chronological log.
    expect(element.querySelector('.thread-turn-head')).not.toBeNull();
    expect(element.querySelectorAll('.tlog-single')).toHaveLength(2);
  });

  it('shows preserved long answers in a lazy summary without loading command histories', () => {
    const answer = { id: 'answer', kind: 'agentMessage' as const, text: 'Long answer. '.repeat(60) };
    const load = vi.fn();
    const element = render(<ThreadTimeline liveOutput="" onLoadTurnDetail={load} autoCollapseCompletedTurns turns={[{
      ...completedTurn([answer, { id: 'last', kind: 'agentMessage', text: 'Done', responsePhase: 'final' }]),
      hasDeferredItems: true, deferredItemCount: 20,
    }]} />);
    expect(element.textContent).toContain('Long answer.');
    expect(element.textContent).toContain('Done');
    // Earlier answers stay in sequence; the final one has its own place after it.
    expect(element.querySelectorAll('.thread-answer-section')).toHaveLength(1);
    expect(element.querySelector('.thread-answer-sequence')?.nextElementSibling?.textContent).toContain('Done');
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps the final status when a collapsed turn has cached running details', async () => {
    const summary: ThreadTurnDto = {
      ...completedTurn([
        { id: 'prompt', kind: 'userMessage', text: 'Check status' },
        { id: 'reply', kind: 'agentMessage', text: 'Checking' },
      ]), status: 'inProgress', hasDeferredItems: true, deferredItemCount: 1,
    };
    const onLoadTurnDetail = vi.fn().mockResolvedValue({ ...summary,
      hasDeferredItems: false, deferredItemCount: 0,
      items: [summary.items[0]!, { id: 'command', kind: 'commandExecution', text: 'read report', status: 'completed' }, summary.items[1]!],
    });
    const props = { liveOutput: '', onLoadTurnDetail };
    const element = render(<ThreadTimeline {...props} threadRunning activeTurnId="turn-1" turns={[summary]} />);
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(element.querySelector('[aria-label*="Collapse turn 1"]')).not.toBeNull());
    flushSync(() => element.querySelector<HTMLButtonElement>('[aria-label*="Collapse turn 1"]')!.click());
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning={false} activeTurnId={null} turns={[{
      ...summary, status: 'completed', completedAt: '2026-07-03T20:12:11Z',
      model: 'final-model', items: [summary.items[0]!, { ...summary.items[1]!, text: 'Finished' }],
    }]} />));
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe('Worked for 1m 12s');
    expect(element.querySelector('.thread-graph-turn-footer')).toBeNull();
    expect(element.textContent).toContain('Finished');
    expect(element.textContent).toContain('final-model');
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('1 command');
    expect(onLoadTurnDetail).toHaveBeenCalledTimes(1);
  });

  it('offers Retry on the latest failed turn only, and not while something runs', () => {
    const failed = (id: string) => ({ ...completedTurn([{ id: `${id}-prompt`, kind: 'userMessage' as const, text: `Ask ${id}` }]), id, status: 'failed' as const, error: 'API Error: 529 overloaded' });
    const onRetryPrompt = vi.fn();
    const props = { liveOutput: '', adapter: { onRetryPrompt } };
    const element = render(<ThreadTimeline {...props} turns={[failed('one'), failed('two')]} />);
    const buttons = element.querySelectorAll<HTMLButtonElement>('.thread-turn-retry');
    expect(buttons).toHaveLength(1);
    flushSync(() => buttons[0]!.click());
    expect(onRetryPrompt).toHaveBeenCalledWith('Ask two');
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning activeTurnId="next" turns={[failed('one'), failed('two')]} />));
    expect(element.querySelector('.thread-turn-retry')).toBeNull();
  });

  it.each(['completed', 'failed', 'interrupted'] as const)('stops showing live activity after a turn is %s', (status) => {
    const operation = { id: 'command', kind: 'commandExecution' as const, text: 'read report', status: 'completed' };
    const turn = { ...completedTurn([{ id: 'prompt', kind: 'userMessage' as const, text: 'Check' }, operation,
      { id: 'reply', kind: 'agentMessage' as const, text: 'Finished' }]), status: 'inProgress' as const };
    const props = { liveOutput: '', autoCollapseCompletedTurns: false,
      liveItems: { turnId: turn.id, items: [operation] },
      livePlan: { turnId: turn.id, explanation: null, plan: [{ step: 'Read report', status: 'completed' as const }] },
    };
    const element = render(<ThreadTimeline {...props} threadRunning activeTurnId={turn.id} turns={[turn]} />);
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe('Working');
    expect(element.querySelector('.thread-graph-turn-footer')).not.toBeNull();
    flushSync(() => root?.render(<ThreadTimeline {...props} threadRunning={false} activeTurnId={null}
      turns={[{ ...turn, status, completedAt: '2026-07-03T20:12:11Z' }]} />));
    expect(element.querySelector('.thread-graph-worked-label')?.textContent).toBe({ completed: 'Worked for 1m 12s', failed: 'Failed · 1m 12s', interrupted: 'Interrupted · 1m 12s' }[status]);
    expect(element.querySelector('.thread-graph-turn-footer')).toBeNull();
    expect(element.textContent).toContain('Finished');
  });

  it('leaves the running plan to the composer, and lists it with the finished work', () => {
    const plan = { id: 'turn-1:plan', kind: 'plan' as const, text: '- [x] Read report\n- [ ] Write summary', status: 'inProgress' };
    const turn = { ...completedTurn([{ id: 'prompt', kind: 'userMessage' as const, text: 'Check' },
      { ...plan, id: `${completedTurn([]).id}:plan` }, { id: 'reply', kind: 'agentMessage' as const, text: 'Working' }]), status: 'inProgress' as const };
    const livePlan = { turnId: turn.id, explanation: null, plan: [{ step: 'Read report', status: 'completed' as const }, { step: 'Write summary', status: 'pending' as const }] };
    const element = render(<ThreadTimeline liveOutput="" threadRunning activeTurnId={turn.id} turns={[turn]} livePlan={livePlan} planInComposer />);
    expect(element.textContent).toContain('Working');
    expect(element.textContent).not.toContain('Write summary');
    flushSync(() => root?.render(<ThreadTimeline liveOutput="" threadRunning activeTurnId={turn.id} turns={[turn]} livePlan={livePlan} />));
    expect(element.textContent).toContain('Write summary');
  });

  it('uses hydrated deferred flags so an empty expansion cannot show a stale step count', async () => {
    const summary: ThreadTurnDto = {
      ...completedTurn([
        { id: 'prompt', kind: 'userMessage', text: 'Prompt' },
        { id: 'answer', kind: 'agentMessage', text: 'Answer' },
      ]),
      hasDeferredItems: true,
      deferredItemCount: 7,
    };
    const hydrated = {
      ...summary,
      hasDeferredItems: false,
      deferredItemCount: 0,
    };
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        onLoadTurnDetail={vi.fn().mockResolvedValue(hydrated)}
        turns={[summary]}
      />,
    );

    const expand = Array.from(element.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label')?.includes('Expand turn 1'),
    );
    flushSync(() => expand?.click());
    await vi.waitFor(() => {
      expect(element.textContent).not.toContain('7 steps');
    });
    expect(element.textContent).toContain('Worked');
  });

  it('shows Worked when reasoning is the collapsed middle agent bubble', () => {
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={true}
        liveOutput=""
        turns={[
          completedTurn([
            {
              id: 'user-1',
              kind: 'userMessage',
              text: 'reply me a 3',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 59),
              ).toISOString(),
            },
            {
              id: 'reasoning-1',
              kind: 'reasoning',
              text: 'The user asked for the exact number 3.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 59),
              ).toISOString(),
            },
            {
              id: 'agent-1',
              kind: 'agentMessage',
              text: '3',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 59),
              ).toISOString(),
            },
          ]),
        ]}
      />,
    );

    expect(element.textContent).toContain('reply me a 3');
    expect(element.textContent).toContain('3');
    expect(element.textContent).toContain('Worked');
    expect(element.textContent).not.toContain(
      'The user asked for the exact number 3.',
    );
    expect(
      Array.from(element.querySelectorAll('button')).some((button) =>
        button.getAttribute('aria-label')?.includes('Expand turn 1'),
      ),
    ).toBe(true);
  });

  it('shows Worked when an actual middle message bubble is collapsed', () => {
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={true}
        liveOutput=""
        turns={[
          completedTurn([
            {
              id: 'user-1',
              kind: 'userMessage',
              text: 'Keep prompt visible.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 0),
              ).toISOString(),
            },
            {
              id: 'agent-intermediate-1',
              kind: 'agentMessage',
              text: 'Intermediate note should collapse.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 20),
              ).toISOString(),
            },
            {
              id: 'agent-1',
              kind: 'agentMessage',
              text: 'Final reply stays visible.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 11, 21),
              ).toISOString(),
            },
          ]),
        ]}
      />,
    );

    expect(element.textContent).toContain('Keep prompt visible.');
    expect(element.textContent).toContain('Final reply stays visible.');
    expect(element.textContent).toContain('Worked');
    expect(element.textContent).not.toContain(
      'Intermediate note should collapse.',
    );
  });

  it('keeps the Worked control available after expanding so the turn can collapse again', () => {
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={true}
        liveOutput=""
        turns={[
          completedTurn([
            {
              id: 'user-1',
              kind: 'userMessage',
              text: 'Keep prompt visible.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 0),
              ).toISOString(),
            },
            {
              id: 'agent-intermediate-1',
              kind: 'agentMessage',
              text: 'Intermediate note can be toggled.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 20),
              ).toISOString(),
            },
            {
              id: 'agent-1',
              kind: 'agentMessage',
              text: 'Final reply stays visible.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 11, 21),
              ).toISOString(),
            },
          ]),
        ]}
      />,
    );

    const expandWorkedButton = Array.from(
      element.querySelectorAll('button'),
    ).find((button) =>
      button.getAttribute('aria-label')?.includes('Expand turn 1'),
    );
    expect(expandWorkedButton).toBeTruthy();
    flushSync(() => {
      expandWorkedButton?.click();
    });

    expect(element.textContent).toContain('Intermediate note can be toggled.');
    const collapseWorkedButton = Array.from(
      element.querySelectorAll('button'),
    ).find(
      (button) =>
        button.getAttribute('aria-label')?.includes('Collapse turn 1') &&
        button.textContent?.includes('Worked'),
    );
    expect(collapseWorkedButton?.textContent).toContain('Worked');

    flushSync(() => {
      collapseWorkedButton?.click();
    });

    expect(element.textContent).toContain('Worked');
    expect(element.textContent).not.toContain(
      'Intermediate note can be toggled.',
    );
  });

  const foldTurn = () => completedTurn([
    { id: 'user-1', kind: 'userMessage', text: 'Keep prompt visible.', createdAt: new Date(Date.UTC(2026, 6, 3, 20, 10, 0)).toISOString() },
    { id: 'agent-intermediate-1', kind: 'agentMessage', text: 'Intermediate note can be toggled.', createdAt: new Date(Date.UTC(2026, 6, 3, 20, 10, 20)).toISOString() },
    { id: 'agent-1', kind: 'agentMessage', text: 'Final reply stays visible.', createdAt: new Date(Date.UTC(2026, 6, 3, 20, 11, 21)).toISOString() },
  ]);
  const workToggle = (element: HTMLElement) => element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!;

  it('keeps a reader\'s folds when the timeline mounts again, per thread', () => {
    let element = render(<ThreadTimeline threadId="fold-a" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} />);
    flushSync(() => workToggle(element).click());
    expect(element.textContent).toContain('Intermediate note can be toggled.');
    flushSync(() => root?.unmount());
    container?.remove();
    element = render(<ThreadTimeline threadId="fold-a" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} />);
    expect(workToggle(element).getAttribute('aria-expanded')).toBe('true');
    // Another thread with the same turn ids starts from its defaults.
    flushSync(() => root?.render(<ThreadTimeline threadId="fold-b" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} />));
    expect(workToggle(element).getAttribute('aria-expanded')).toBe('false');
  });

  it('opens a search result once, so folding it again sticks while turns refresh', async () => {
    // Revealing the result scrolls to it and flashes it.
    Object.assign(HTMLElement.prototype, {
      scrollTo: HTMLElement.prototype.scrollTo ?? (() => {}),
      animate: HTMLElement.prototype.animate ?? (() => ({})),
    });
    const target = { turnId: 'turn-1', itemId: 'agent-intermediate-1', key: 7 };
    const element = render(<ThreadTimeline threadId="fold-search" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} searchTarget={target} />);
    await vi.waitFor(() => expect(workToggle(element).getAttribute('aria-expanded')).toBe('true'));
    flushSync(() => workToggle(element).click());
    expect(workToggle(element).getAttribute('aria-expanded')).toBe('false');
    // A running thread refreshes its turns every few seconds.
    for (let i = 0; i < 3; i++) {
      flushSync(() => root?.render(<ThreadTimeline threadId="fold-search" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} searchTarget={target} />));
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(workToggle(element).getAttribute('aria-expanded')).toBe('false');
    // A new search opens it again.
    flushSync(() => root?.render(<ThreadTimeline threadId="fold-search" autoCollapseCompletedTurns liveOutput="" turns={[foldTurn()]} searchTarget={{ ...target, key: 8 }} />));
    await vi.waitFor(() => expect(workToggle(element).getAttribute('aria-expanded')).toBe('true'));
  });

  it('keeps message timestamps in hover titles and omits visible time labels', () => {
    const startedAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 0)).toISOString();
    const agentAt = new Date(Date.UTC(2026, 6, 3, 20, 11, 21)).toISOString();
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        turns={[
          {
            ...completedTurn([
              {
                id: 'user-1',
                kind: 'userMessage',
                text: 'Inspect.',
                createdAt: startedAt,
              },
              {
                id: 'command-1',
                kind: 'commandExecution',
                text: 'pwd',
                createdAt: new Date(
                  Date.UTC(2026, 6, 3, 20, 10, 5),
                ).toISOString(),
                status: 'completed',
              },
              {
                id: 'agent-1',
                kind: 'agentMessage',
                text: 'Done.',
                createdAt: agentAt,
              },
            ]),
            startedAt,
          },
        ]}
      />,
    );

    expect(element.querySelector('.tlog-row')?.textContent).not.toContain('5s');
    expect(element.querySelector('.thread-graph-message-time-row')).toBeNull();
    for (const [id, timestamp] of [['agent-1', agentAt], ['user-1', startedAt]] as const) {
      const message = element.querySelector(`[data-message-id="${id}"]`)!;
      const titles = [message, ...message.querySelectorAll('[title]')].map(node => node.getAttribute('title'));
      expect(titles, id).toContain(formatLongTimestamp(timestamp));
    }

  });

  it('shows the latest activity time and a second-precision running duration', () => {
    vi.useFakeTimers();
    const startedAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 0)).toISOString();
    const activityAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 7)).toISOString();
    vi.setSystemTime(new Date(Date.UTC(2026, 6, 3, 20, 10, 10)));

    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        activeTurnId="turn-1"
        threadRunning
        liveOutput=""
        liveItems={{
          turnId: 'turn-1',
          updatedAt: activityAt,
          items: [
            {
              id: 'command-1',
              kind: 'commandExecution',
              text: 'pnpm test',
              status: 'running',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 5),
              ).toISOString(),
            },
          ],
        }}
        turns={[
          {
            id: 'turn-1',
            startedAt,
            status: 'inProgress',
            error: null,
            items: [],
          },
        ]}
      />,
    );

    expect(element.querySelector('.thread-progress-indicator')?.getAttribute('aria-label')).toContain(formatLongTimestamp(activityAt));
    expect(element.textContent).toContain('10s');

    flushSync(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(element.textContent).toContain('11s');
  });

  it('uses the completion time and labels an interrupted turn', () => {
    const startedAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 0)).toISOString();
    const completedAt = new Date(
      Date.UTC(2026, 6, 3, 20, 22, 30),
    ).toISOString();
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns
        liveOutput=""
        turns={[
          {
            id: 'turn-1',
            startedAt,
            completedAt,
            status: 'interrupted',
            error: null,
            items: [
              {
                id: 'user-1',
                kind: 'userMessage',
                text: 'Run the long task.',
                createdAt: startedAt,
              },
            ],
          },
        ]}
      />,
    );

    expect(element.textContent).toContain('Interrupted · 12m 30s');
    expect(element.textContent).toContain('Interrupted');
  });

  it('keeps operations collapsed in the workbench while assistant prose stays visible', () => {
    const element = render(
      <WorkbenchContext.Provider value={true}><ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        turns={[
          completedTurn([
            ...['pwd', 'pnpm test', 'git status'].map((text, index) => ({
              id: `command-${index + 1}`,
              kind: 'commandExecution' as const,
              text,
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, index + 1),
              ).toISOString(),
              status: 'completed',
            })),
            {
              id: 'agent-1',
              kind: 'agentMessage',
              text: 'All commands completed.',
              createdAt: new Date(
                Date.UTC(2026, 6, 3, 20, 10, 5),
              ).toISOString(),
            },
          ]),
        ]}
      /></WorkbenchContext.Provider>,
    );

    expect(element.querySelector('.thread-graph-history-group-activity')).toBeNull();
    const commands = element.querySelector('.tlog-run')!;
    expect(commands.querySelector('.tlog-part.is-time')?.textContent?.replace(/\s*·\s*/g, ' · ').trim()).toBe('· 2s');
    expect(commands.querySelector('.tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('3 commands');
    expect(element.textContent).not.toContain('pnpm test');
    expect(element.textContent).not.toContain('Agent activity');
    expect(element.textContent).not.toContain('Batch');
    expect(element.textContent).toContain('All commands completed.');
  });

  it('folds imported reasoning summaries into activity and omits empty assistant rows', () => {
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        turns={[
          completedTurn([
            {
              id: 'agent-before',
              kind: 'agentMessage',
              text: 'The first finding is ready.',
            },
            {
              id: 'reasoning-1',
              kind: 'reasoning',
              text: '**Planning concurrent browser inspection**',
            },
            {
              id: 'reasoning-empty',
              kind: 'reasoning',
              text: '  ',
            },
            {
              id: 'command-1',
              kind: 'commandExecution',
              text: 'pnpm test',
              status: 'completed',
            },
            {
              id: 'reasoning-2',
              kind: 'reasoning',
              text: '**Checking item timestamps, statuses, and duplicates**',
            },
            {
              id: 'agent-after',
              kind: 'agentMessage',
              text: 'The imported session now reads cleanly.',
            },
          ]),
        ]}
      />,
    );

    expect(element.textContent).toContain('The first finding is ready.');
    expect(element.textContent).not.toContain('Performed');
    expect(element.querySelector('.thread-graph-worked-summary .tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('1 command');
    expect(element.textContent).toContain(
      'The imported session now reads cleanly.',
    );
    expect(element.textContent).not.toContain(
      'Planning concurrent browser inspection',
    );
    expect(
      Array.from(element.querySelectorAll('[data-role="assistant"]')),
    ).toHaveLength(2);

    const expandButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.classList.contains('tlog-run-head'),
    );
    expect(expandButton).toBeTruthy();
    flushSync(() => {
      expandButton?.click();
    });
    expect(element.textContent).toContain(
      'Planning concurrent browser inspection',
    );
    expect(element.textContent).toContain(
      'Checking item timestamps, statuses, and duplicates',
    );
  });

  it('preserves run and row expansion choices as live entries arrive', () => {
    const activeTurn: ThreadTurnDto = {
      ...completedTurn([]),
      status: 'inProgress',
    };
    const initialItems: ThreadTurnDto['items'] = [
      { id: 'reason-1', kind: 'reasoning', text: 'Inspecting the first issue.' },
      { id: 'command-1', kind: 'commandExecution', text: 'pwd', status: 'completed' },
      { id: 'command-2', kind: 'commandExecution', text: 'git status', status: 'running' },
    ];
    const timeline = (items: ThreadTurnDto['items']) => (
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        activeTurnId={activeTurn.id}
        threadRunning
        liveOutput=""
        liveItems={{ turnId: activeTurn.id, items, updatedAt: activeTurn.startedAt }}
        turns={[activeTurn]}
      />
    );
    const element = render(timeline(initialItems));
    const activityToggle = () => element.querySelector<HTMLButtonElement>(
      '.tlog-run-head',
    );
    const commandToggle = () => element.querySelector<HTMLButtonElement>(
      '.tlog-row[data-kind="commandExecution"] .tlog-row-head',
    );

    // The last run with a running operation starts open.
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('true');
    flushSync(() => commandToggle()?.click());
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(commandToggle()?.getAttribute('aria-expanded')).toBe('true');

    const nextItems: ThreadTurnDto['items'] = [
      ...initialItems,
      { id: 'command-3', kind: 'commandExecution', text: 'pnpm test', status: 'running' },
      { id: 'reason-2', kind: 'reasoning', text: 'Reviewing the new result.' },
    ];
    flushSync(() => root?.render(timeline(nextItems)));
    // Running commands do not split the run: it is still the one being worked
    // in, so it stays open with every row in place, and the opened row too.
    expect(element.querySelectorAll('.tlog-run-head')).toHaveLength(1);
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(commandToggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(element.textContent).toContain('Reviewing the new result.');

    // Folded by the reader, the commands still running stay in sight under its head.
    flushSync(() => activityToggle()?.click());
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('false');
    expect([...element.querySelectorAll('.tlog-run-live .tlog-row[data-kind="commandExecution"]')].map(row => row.textContent))
      .toEqual([expect.stringContaining('git status'), expect.stringContaining('pnpm test')]);

    // The reader's choice holds as more work arrives.
    flushSync(() => root?.render(timeline([
      ...nextItems,
      { id: 'reason-3', kind: 'reasoning', text: 'Preparing the next step.' },
    ])));
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => activityToggle()?.click());
    expect(activityToggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.tlog-run-live')).toBeNull();
    expect(element.querySelectorAll('.tlog-row[data-kind="commandExecution"]')).toHaveLength(3);
  });

  it('keeps the live run the same size as one operation finishes and the next starts', () => {
    const turn: ThreadTurnDto = { ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Check' }]), status: 'inProgress' };
    const command = (n: number, status: string): ThreadTurnDto['items'][number] =>
      ({ id: `c${n}`, kind: 'commandExecution', text: `step ${n}`, status });
    const read = (n: number, status: string): ThreadTurnDto['items'][number] =>
      ({ id: `r${n}`, kind: 'fileRead', text: `file-${n}.ts`, status });
    const view = (items: ThreadTurnDto['items']) =>
      <ThreadTimeline liveOutput="" threadRunning activeTurnId={turn.id} turns={[turn]} liveItems={{ turnId: turn.id, items }} />;
    const rows = () => [...element.querySelectorAll('.tlog-run-body > .tlog-row')].map(row => row.textContent);
    const done = Array.from({ length: 9 }, (_, index) => command(index + 1, 'completed'));
    const element = render(view([...done, command(10, 'running')]));
    const before = rows();
    expect(before).toHaveLength(8);
    expect(element.querySelector('.tlog-single')).toBeNull();
    // Step 10 finishes and 11 starts: one row in, one out; nothing else moves.
    flushSync(() => root?.render(view([...done, command(10, 'completed'), command(11, 'running')])));
    expect(rows()).toHaveLength(8);
    expect(rows().at(-1)).toContain('step 11');
    expect(element.querySelector('.tlog-single')).toBeNull();
    // Reads that finish one after another stay one row each while the run is live.
    flushSync(() => root?.render(view([read(1, 'completed'), read(2, 'completed'), read(3, 'running')])));
    expect(rows()).toHaveLength(3);
    flushSync(() => root?.render(view([read(1, 'completed'), read(2, 'completed'), read(3, 'completed'), command(1, 'running')])));
    expect(rows()).toHaveLength(4);
  });

  it('keeps a running command in the run it belongs to, and shows it once', () => {
    const turn: ThreadTurnDto = { ...completedTurn([{ id: 'prompt', kind: 'userMessage', text: 'Deploy' }]), status: 'inProgress' };
    const items: ThreadTurnDto['items'] = [
      { id: 'ok', kind: 'commandExecution', text: 'systemctl is-active relay', status: 'completed' },
      { id: 'bad', kind: 'commandExecution', text: 'ssh relay sleep 120', status: 'failed' },
      { id: 'pull', kind: 'commandExecution', text: 'git pull --ff-only', status: 'running' },
      // The same command reported again before it settles.
      { id: 'pull-echo', kind: 'commandExecution', text: 'git pull --ff-only', status: 'running' },
    ];
    const element = render(<ThreadTimeline liveOutput="" threadRunning activeTurnId={turn.id} turns={[turn]} liveItems={{ turnId: turn.id, items }} />);
    const run = element.querySelector('.tlog-run')!;
    expect(run.querySelector('.tlog-count[data-kind=commands]')?.getAttribute('aria-label')).toBe('3 commands');
    // The run being worked in stays open; the running command is its last row,
    // so finishing it changes its mark and moves nothing.
    expect(run.querySelector('.tlog-run-head')?.getAttribute('aria-expanded')).toBe('true');
    expect([...run.querySelectorAll('.tlog-run-body .tlog-row')].map(node => node.textContent)).toEqual([
      expect.stringContaining('systemctl'), expect.stringContaining('ssh relay'), expect.stringContaining('git pull')]);
    expect(element.querySelector('.tlog-single')).toBeNull();
    // One running mark: on the row, not again on the head.
    expect(run.querySelectorAll('.tlog-spinner')).toHaveLength(1);
    expect(run.querySelector('.tlog-run-head .tlog-spinner')).toBeNull();
  });

  it('shows file paths directly without opening a summary or details pane', () => {
    const startedAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 0)).toISOString();
    const fileReadAt = new Date(Date.UTC(2026, 6, 3, 20, 10, 5)).toISOString();
    const laterAgentAt = new Date(
      Date.UTC(2026, 6, 3, 20, 10, 8),
    ).toISOString();
    const activeTurn: ThreadTurnDto = {
      ...completedTurn([
        {
          id: 'user-1',
          kind: 'userMessage',
          text: 'Inspect the source.',
          createdAt: startedAt,
        },
        {
          id: 'file-read-1',
          kind: 'fileRead',
          text: 'Read file: src/agent-runtime.ts',
          previewText: 'Read file: src/agent-runtime.ts',
          createdAt: fileReadAt,
          status: 'running',
        },
      ]),
      startedAt,
      status: 'inProgress',
    };
    const element = render(
      <ThreadTimeline
        autoCollapseCompletedTurns={false}
        liveOutput=""
        turns={[activeTurn]}
      />,
    );

    expect(element.textContent).toContain('Read');
    expect(element.textContent).toContain('Read file: src/agent-runtime.ts');
    expect(
      element.querySelector('.tlog-row[data-kind="fileRead"] .tlog-row-head')
        ?.getAttribute('aria-expanded'),
    ).toBe('false');

    flushSync(() => {
      root?.render(
        <ThreadTimeline
          autoCollapseCompletedTurns={false}
          liveOutput=""
          turns={[
            {
              ...activeTurn,
              items: [
                ...activeTurn.items.map((item) =>
                  item.id === 'file-read-1'
                    ? { ...item, status: 'completed' }
                    : item,
                ),
                {
                  id: 'agent-1',
                  kind: 'agentMessage',
                  text: 'I found the next step.',
                  createdAt: laterAgentAt,
                },
              ],
            },
          ]}
        />,
      );
    });

    expect(element.textContent).toContain('Read');
    expect(
      element.querySelector('.tlog-row[data-kind="fileRead"] .tlog-row-head')
        ?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(element.textContent).toContain('I found the next step.');
  });

  it('advances across turns on repeated clicks while smooth scrolling is pending', () => {
    const turns = [1, 2, 3].map((index) => ({
      ...completedTurn([
        {
          id: `user-${index}`,
          kind: 'userMessage' as const,
          text: `Prompt ${index}`,
        },
      ]),
      id: `turn-${index}`,
    }));
    const element = render(
      <ThreadTimeline
        liveOutput=""
        turns={turns}
        nextTurnScrollRequestKey={0}
      />,
    );
    const scrollContainer = element.querySelector<HTMLElement>(
      '[data-testid="thread-scroll-container"]',
    )!;
    // A container that does not move: writes (the hook's own scrolls) are ignored.
    Object.defineProperty(scrollContainer, 'scrollTop', {
      configurable: true,
      get: () => 0,
      set: () => {},
    });
    scrollContainer.getBoundingClientRect = () =>
      ({ top: 0, bottom: 300, height: 300 }) as DOMRect;
    const turnElements = Array.from(
      element.querySelectorAll<HTMLElement>('[data-timeline-turn]'),
    );
    turnElements.forEach((turn, index) => {
      turn.getBoundingClientRect = () =>
        ({
          top: index * 200,
          bottom: index * 200 + 100,
          height: 100,
        }) as DOMRect;
    });
    const scrollTo = vi.fn();
    scrollContainer.scrollTo = scrollTo;

    flushSync(() => {
      root?.render(
        <ThreadTimeline
          liveOutput=""
          turns={turns}
          nextTurnScrollRequestKey={1}
        />,
      );
    });
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          liveOutput=""
          turns={turns}
          nextTurnScrollRequestKey={2}
        />,
      );
    });

    expect(scrollTo).toHaveBeenNthCalledWith(1, {
      top: 192,
      behavior: 'smooth',
    });
    expect(scrollTo).toHaveBeenNthCalledWith(2, {
      top: 392,
      behavior: 'smooth',
    });
  });

  it('moves backward across turns on repeated clicks while smooth scrolling is pending', () => {
    const turns = [1, 2, 3].map((index) => ({
      ...completedTurn([
        {
          id: `user-${index}`,
          kind: 'userMessage' as const,
          text: `Prompt ${index}`,
        },
      ]),
      id: `turn-${index}`,
    }));
    const element = render(
      <ThreadTimeline
        liveOutput=""
        turns={turns}
        previousTurnScrollRequestKey={0}
      />,
    );
    const scrollContainer = element.querySelector<HTMLElement>(
      '[data-testid="thread-scroll-container"]',
    )!;
    // A container that does not move: writes (the hook's own scrolls) are ignored.
    Object.defineProperty(scrollContainer, 'scrollTop', {
      configurable: true,
      get: () => 600,
      set: () => {},
    });
    scrollContainer.getBoundingClientRect = () =>
      ({ top: 0, bottom: 300, height: 300 }) as DOMRect;
    const turnElements = Array.from(
      element.querySelectorAll<HTMLElement>('[data-timeline-turn]'),
    );
    turnElements.forEach((turn, index) => {
      turn.getBoundingClientRect = () =>
        ({
          top: -400 + index * 200,
          bottom: -300 + index * 200,
          height: 100,
        }) as DOMRect;
    });
    const scrollTo = vi.fn();
    scrollContainer.scrollTo = scrollTo;

    flushSync(() => {
      root?.render(
        <ThreadTimeline
          liveOutput=""
          turns={turns}
          previousTurnScrollRequestKey={1}
        />,
      );
    });
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          liveOutput=""
          turns={turns}
          previousTurnScrollRequestKey={2}
        />,
      );
    });

    expect(scrollTo).toHaveBeenNthCalledWith(1, {
      top: 392,
      behavior: 'smooth',
    });
    expect(scrollTo).toHaveBeenNthCalledWith(2, {
      top: 192,
      behavior: 'smooth',
    });
  });
});

describe('an ended turn that recorded nothing', () => {
  it('opens to say nothing was recorded and why, instead of looking like closed work', () => {
    const turn: ThreadTurnDto = {
      id: 'turn-empty',
      startedAt: '2026-10-16T14:15:46.819Z',
      completedAt: '2026-10-16T17:21:46.819Z',
      status: 'interrupted',
      error: 'Backend completion was not confirmed before the Supervisor connection ended. Reconnect to verify before continuing.',
      items: [],
    };
    const element = render(<ThreadTimeline turns={[turn]} liveOutput="" />);
    const toggle = element.querySelector<HTMLButtonElement>('.thread-worked-toggle')!;
    expect(toggle.textContent).toContain('Interrupted · 3h 6m');
    expect(toggle.textContent).toContain('Interrupted');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    // The reason moves into the opened note rather than a faint line above.
    expect(element.querySelector('.thread-graph-turn-header + p')).toBeNull();
    flushSync(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.thread-graph-turn-empty-note')?.textContent).toContain('Nothing was recorded in this turn.');
    expect(element.querySelector('.thread-turn-failure-message')?.textContent).toContain('Supervisor connection ended');
  });
});

it('edits from the starting prompt and lists only the harness file changes, with no way into a per-turn Git view', () => {
  const edit = vi.fn();
  const node = render(
    <ThreadTimeline
      liveOutput=""
      turns={[completedTurn([
        { id: 'prompt', kind: 'userMessage', text: 'Fix parser' },
        { id: 'edit', kind: 'fileChange', text: 'src/parser.ts', status: 'completed', addedLines: 2, removedLines: 1 },
        { id: 'reply', kind: 'agentMessage', text: 'Done' },
      ])]}
      adapter={{ onEditTurn: edit }}
    />,
  );
  for (const [locale, label] of [['en', 'Edit from here'], ['zh-CN', '从这里编辑']] as const) {
    flushSync(() => setLocale(locale, false));
    const editBtn = Array.from(node.querySelectorAll('button')).find(button => button.getAttribute('aria-label') === label);
    expect(editBtn?.getAttribute('title')).toBe(label);
  }
  flushSync(() => setLocale('en', false));
  const editBtn = Array.from(node.querySelectorAll('button')).find(button => button.getAttribute('aria-label') === 'Edit from here');
  flushSync(() => editBtn!.click());
  expect(edit).toHaveBeenCalledWith('turn-1');
  const toggle = node.querySelector<HTMLButtonElement>('.tlog-files-toggle')!;
  expect(toggle.textContent).toContain('+2');
  flushSync(() => toggle.click());
  expect(node.querySelectorAll('.tlog-files .tlog-row')).toHaveLength(1);
  expect(node.textContent).not.toContain('View in Git');
});

describe('standalone harness switch entries', () => {
  const entries = [
    { id: 'switch-1', kind: 'harnessSwitch' as const, text: '', afterTurnId: 'turn-1', harnessSwitch: { fromAgentId: 'codex', agentId: 'claude', turns: 1 } },
    { id: 'switch-2', kind: 'harnessSwitch' as const, text: '', afterTurnId: 'turn-1', harnessSwitch: { fromAgentId: 'claude', agentId: 'codex', turns: 0 } },
  ];
  it('shows every idle switch immediately after its turn, without a following prompt', () => {
    const el = render(<ThreadTimeline turns={[completedTurn([])]} harnessSwitches={entries} liveOutput="" />);
    expect(el.querySelectorAll('.thread-harness-switch')).toHaveLength(2);
    expect(el.querySelector('[data-turn-id="turn-1"]')?.textContent).toContain('Codex→Claude');
    expect(el.textContent).toContain('Claude→Codex');
  });
  it('shows switches before the first prompt', () => {
    const el = render(<ThreadTimeline turns={[]} harnessSwitches={entries.map(entry => ({ ...entry, afterTurnId: null }))} liveOutput="" />);
    expect(el.querySelectorAll('.thread-harness-switch')).toHaveLength(2);
  });
  it('does not infer a duplicate divider when the next prompt uses another agent', () => {
    const el = render(<ThreadTimeline turns={[{ ...completedTurn([]), agentId: 'codex' }, { ...completedTurn([]), id: 'turn-2', agentId: 'claude' }]} harnessSwitches={[entries[0]!]} liveOutput="" />);
    expect(el.querySelectorAll('.thread-harness-switch')).toHaveLength(1);
  });
  it('keeps a switch after grouped peer work visible', () => {
    const task = { ...completedTurn([]), id: 'task' };
    const wake = { ...completedTurn([{ id: 'wake:user', kind: 'userMessage' as const, text: '[Pockymoe wake]', peerWork: { taskTurnId: 'task', messages: [{id:'peer',kind:'result' as const,name:'Reviewer',subject:'Ready'}] } }]), id: 'wake' };
    const el = render(<ThreadTimeline turns={[task,wake]} harnessSwitches={[{...entries[0]!,afterTurnId:'wake'}]} liveOutput="" />);
    expect(el.querySelectorAll('.thread-harness-switch')).toHaveLength(1);
  });
  it('does not move pre-prompt switches above a page of newer turns', () => {
    const el = render(<ThreadTimeline turns={[completedTurn([])]} totalTurnCount={100} harnessSwitches={entries.map(entry => ({ ...entry, afterTurnId: null }))} liveOutput="" />);
    expect(el.querySelectorAll('.thread-harness-switch')).toHaveLength(0);
  });

  it('keeps a switch between a task and its peer continuation in chronological order', () => {
    const task = { ...completedTurn([]), id: 'task' };
    const wake = { ...completedTurn([{ id: 'wake:user', kind: 'userMessage' as const, text: '[Pockymoe wake]', peerWork: { taskTurnId: 'task', messages: [{id:'peer',kind:'result' as const,name:'Reviewer',subject:'Ready'}] } }]), id: 'wake' };
    const el = render(<ThreadTimeline turns={[task,wake]} harnessSwitches={[{...entries[0]!,afterTurnId:'task'}]} liveOutput="" />);
    expect(el.querySelector('[data-turn-id="task"] .thread-harness-switch')).not.toBeNull();
    expect(el.querySelector('[data-turn-id="wake"]')).not.toBeNull();
  });

});

describe('cached refresh indicator and stall label gating', () => {
  it('marks cached content as refreshing and suppresses the stall label until fresh data or live events arrive', async () => {
    const oldAt = new Date(Date.now() - 32 * 60_000).toISOString();
    const staleTurn: ThreadTurnDto = {
      id: 'turn-running',
      startedAt: oldAt,
      status: 'inProgress',
      error: null,
      hasDeferredItems: true,
      deferredItemCount: 80,
      items: [
        { id: 'u1', kind: 'userMessage', text: 'Run the long build', createdAt: oldAt },
        { id: 'a1', kind: 'agentMessage', text: 'Old cached update', createdAt: oldAt },
      ],
    };
    const onLoadTurnDetail = vi.fn();
    const props = {
      threadId: 'thread-stale',
      turns: [staleTurn],
      liveOutput: '',
      threadRunning: true,
      activeTurnId: 'turn-running',
      onLoadTurnDetail,
    };

    const el = render(<ThreadTimeline {...props} detailRefreshing />);
    // Visible refreshing indicator is shown over cached content.
    expect(el.querySelector('[data-testid="thread-refreshing-indicator"]')?.textContent).toContain('Refreshing');
    // Stall label ("32 min without new output") is NOT computed from stale cache.
    expect(el.querySelector('.thread-progress-quiet')).toBeNull();
    expect(el.querySelector('.thread-progress-indicator')?.getAttribute('data-progress-freshness')).toBe('unknown');
    // Do not fire wasted turn-detail fetches from stale cache while refreshing.
    await new Promise((r) => setTimeout(r, 20));
    expect(onLoadTurnDetail).not.toHaveBeenCalled();

    // A live backend event updates progress to recent even while summary is still refreshing.
    const liveAt = new Date().toISOString();
    flushSync(() => root?.render(
      <ThreadTimeline {...props} detailRefreshing backendProgress={{ turnId: 'turn-running', receivedAt: liveAt }} />,
    ));
    expect(el.querySelector('.thread-progress-indicator')?.getAttribute('data-progress-freshness')).toBe('recent');
    expect(el.querySelector('.thread-progress-quiet')).toBeNull();

    // Once fresh data arrives without live activity and the turn genuinely stayed quiet, the stall label renders.
    flushSync(() => root?.render(<ThreadTimeline {...props} detailRefreshing={false} />));
    expect(el.querySelector('[data-testid="thread-refreshing-indicator"]')).toBeNull();
    expect(el.querySelector('.thread-progress-quiet')?.textContent).toContain('32 min without new output');
  });

  it('requests a bounded tail for a long running turn up front and loads earlier steps on demand', async () => {
    const prompt = { id: 'u1', kind: 'userMessage' as const, text: 'Long running task' };
    const summary: ThreadTurnDto = {
      id: 'turn-long',
      startedAt: new Date().toISOString(),
      status: 'inProgress',
      error: null,
      hasDeferredItems: true,
      deferredItemCount: 120,
      items: [
        prompt,
        { id: 'm-pre-tail', kind: 'agentMessage', text: 'Pre-tail summary narration' },
        { id: 'm-last', kind: 'agentMessage', text: 'Latest narration' },
      ],
    };
    const tailResponse: ThreadTurnDto = {
      ...summary,
      hasDeferredItems: false,
      deferredItemCount: 0,
      earlierItemCount: 90,
      items: [
        prompt,
        { id: 'c-119', kind: 'commandExecution', text: 'recent-tail-command', status: 'completed' },
        { id: 'm-last', kind: 'agentMessage', text: 'Latest narration' },
      ],
    };
    const fullResponse: ThreadTurnDto = {
      ...summary,
      hasDeferredItems: false,
      deferredItemCount: 0,
      items: [
        prompt,
        { id: 'm-early', kind: 'agentMessage', text: 'earliest-history-note', status: 'completed' },
        { id: 'c-1', kind: 'commandExecution', text: 'earliest-history-command', status: 'completed' },
        { id: 'm-pre-tail', kind: 'agentMessage', text: 'Pre-tail summary narration', status: 'completed' },
        { id: 'c-119', kind: 'commandExecution', text: 'recent-tail-command', status: 'completed' },
        { id: 'm-last', kind: 'agentMessage', text: 'Latest narration' },
      ],
    };
    const onLoadTurnDetail = vi.fn()
      .mockResolvedValueOnce(tailResponse)
      .mockResolvedValueOnce(fullResponse);

    const el = render(
      <ThreadTimeline
        threadId="thread-long"
        turns={[summary]}
        liveOutput=""
        threadRunning
        activeTurnId="turn-long"
        onLoadTurnDetail={onLoadTurnDetail}
      />,
    );

    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(1));
    expect(onLoadTurnDetail).toHaveBeenCalledWith('turn-long', { tail: 30 });
    await vi.waitFor(() => expect(el.textContent).toContain('recent-tail-command'));
    const showEarlier = el.querySelector<HTMLButtonElement>('[data-testid="thread-earlier-turn-items"]');
    expect(showEarlier?.textContent).toContain('Show 90 earlier steps');
    expect(el.textContent).not.toContain('earliest-history-note');
    // Pre-tail narration from the summary must not be appended out-of-order after the tail.
    expect(el.textContent).not.toContain('Pre-tail summary narration');

    // Clicking "Show 90 earlier steps" fetches the full turn on demand without a tail limit.
    flushSync(() => showEarlier!.click());
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(2));
    expect(onLoadTurnDetail).toHaveBeenNthCalledWith(2, 'turn-long');
    await vi.waitFor(() => expect(el.textContent).toContain('earliest-history-note'));
    expect(el.textContent).toContain('Pre-tail summary narration');
    expect(el.textContent!.indexOf('Pre-tail summary narration')).toBeLessThan(el.textContent!.indexOf('Latest narration'));
    expect(el.querySelector('[data-testid="thread-earlier-turn-items"]')).toBeNull();
  });

  it('upgrades to full turn history even if "Show earlier steps" is clicked while a tail refresh is in flight', async () => {
    const prompt = { id: 'u1', kind: 'userMessage' as const, text: 'Long running task' };
    const summary1: ThreadTurnDto = {
      id: 'turn-race',
      startedAt: new Date().toISOString(),
      status: 'inProgress',
      error: null,
      hasDeferredItems: true,
      deferredItemCount: 80,
      items: [prompt, { id: 'm-1', kind: 'agentMessage', text: 'Mid narration' }],
    };
    const tail1: ThreadTurnDto = {
      ...summary1,
      hasDeferredItems: false,
      deferredItemCount: 0,
      earlierItemCount: 50,
      items: [prompt, { id: 'm-1', kind: 'agentMessage', text: 'Mid narration' }],
    };
    const summary2: ThreadTurnDto = {
      ...summary1,
      deferredItemCount: 140,
      items: [prompt, { id: 'm-2', kind: 'agentMessage', text: 'Newer narration' }],
    };
    const tail2: ThreadTurnDto = {
      ...summary2,
      hasDeferredItems: false,
      deferredItemCount: 0,
      earlierItemCount: 110,
      items: [prompt, { id: 'm-2', kind: 'agentMessage', text: 'Newer narration' }],
    };
    const full2: ThreadTurnDto = {
      ...summary2,
      hasDeferredItems: false,
      deferredItemCount: 0,
      items: [
        prompt,
        { id: 'm-early', kind: 'agentMessage', text: 'Earliest step revealed' },
        { id: 'm-2', kind: 'agentMessage', text: 'Newer narration' },
      ],
    };
    let resolveTail2!: (value: ThreadTurnDto) => void;
    const tail2Promise = new Promise<ThreadTurnDto>((r) => { resolveTail2 = r; });
    const onLoadTurnDetail = vi.fn()
      .mockResolvedValueOnce(tail1)
      .mockReturnValueOnce(tail2Promise)
      .mockResolvedValueOnce(full2);

    const el = render(
      <ThreadTimeline
        threadId="thread-race"
        turns={[summary1]}
        liveOutput=""
        threadRunning
        activeTurnId="turn-race"
        onLoadTurnDetail={onLoadTurnDetail}
      />,
    );
    await vi.waitFor(() => expect(el.querySelector('[data-testid="thread-earlier-turn-items"]')).toBeTruthy());

    // Summary grows and starts a second tail=30 refresh while the earlier button is visible.
    flushSync(() => root?.render(
      <ThreadTimeline
        threadId="thread-race"
        turns={[summary2]}
        liveOutput=""
        threadRunning
        activeTurnId="turn-race"
        onLoadTurnDetail={onLoadTurnDetail}
      />,
    ));
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(2));

    // Reader clicks the button while tail2 is still in flight.
    const btn = el.querySelector<HTMLButtonElement>('[data-testid="thread-earlier-turn-items"]')!;
    expect(btn.disabled).toBe(false);
    flushSync(() => btn.click());
    expect(btn.disabled).toBe(true);

    // Once tail2 settles, ThreadTimeline must automatically upgrade to the full turn without tail.
    resolveTail2(tail2);
    await vi.waitFor(() => expect(onLoadTurnDetail).toHaveBeenCalledTimes(3));
    expect(onLoadTurnDetail).toHaveBeenNthCalledWith(3, 'turn-race');
    await vi.waitFor(() => expect(el.textContent).toContain('Earliest step revealed'));
    expect(el.querySelector('[data-testid="thread-earlier-turn-items"]')).toBeNull();
  });
});

describe('ThreadTimeline per-thread reading position and expansion persistence', () => {
  afterEach(() => {
    clearThreadReadingState();
  });

  function longMarkdownReply(label: string) {
    return (
      `## ${label}\n\n` +
      Array.from(
        { length: 28 },
        (_, i) => `Paragraph ${i + 1} for ${label}: keeping reading position and expanded disclosure exact across tab switches.`,
      ).join('\n\n')
    );
  }

  function installDynamicLayout(
    scrollEl: HTMLDivElement,
    options: { clientHeight?: number; messageHeights?: Record<string, number>; turnPadding?: number } = {},
  ) {
    const clientHeight = options.clientHeight ?? 500;
    const turnPadding = options.turnPadding ?? 40;
    let scrollTop = 0;
    const scrollTopWrites: number[] = [];

    const computeLayout = () => {
      const turns = Array.from(scrollEl.querySelectorAll<HTMLElement>('[data-timeline-turn]'));
      const rects = new Map<Element, { top: number; height: number }>();
      let cursor = 0;
      for (const turnEl of turns) {
        const turnStart = cursor;
        cursor += turnPadding;
        const messages = Array.from(turnEl.querySelectorAll<HTMLElement>('[data-message-id]'));
        for (const msgEl of messages) {
          const id = msgEl.dataset.messageId ?? '';
          const toggle = msgEl.querySelector<HTMLButtonElement>('.thread-graph-show-more');
          const expanded = toggle?.getAttribute('aria-expanded') === 'true';
          const baseHeight = options.messageHeights?.[id] ?? (expanded ? 900 : 220);
          rects.set(msgEl, { top: cursor, height: baseHeight });
          cursor += baseHeight + 20;
        }
        const turnHeight = Math.max(180, cursor - turnStart);
        rects.set(turnEl, { top: turnStart, height: turnHeight });
        cursor = turnStart + turnHeight + 24;
      }
      const scrollHeight = Math.max(clientHeight, cursor + 40);
      return { rects, scrollHeight };
    };

    const makeRect = (top: number, height: number): DOMRect =>
      ({
        top,
        bottom: top + height,
        left: 0,
        right: 800,
        width: 800,
        height,
        x: 0,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    Object.defineProperties(scrollEl, {
      clientHeight: { configurable: true, get: () => clientHeight },
      scrollHeight: { configurable: true, get: () => computeLayout().scrollHeight },
      scrollTop: {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          const { scrollHeight } = computeLayout();
          const max = Math.max(0, scrollHeight - clientHeight);
          scrollTop = Math.max(0, Math.min(max, value));
          scrollTopWrites.push(scrollTop);
        },
      },
    });
    vi.spyOn(scrollEl, 'getBoundingClientRect').mockImplementation(() => makeRect(0, clientHeight));

    const bindNodes = () => {
      const nodes = Array.from(
        scrollEl.querySelectorAll<HTMLElement>('[data-timeline-turn], [data-message-id]'),
      );
      for (const node of nodes) {
        node.getBoundingClientRect = () => {
          const box = computeLayout().rects.get(node);
          if (!box) return makeRect(0, 0);
          return makeRect(box.top - scrollTop, box.height);
        };
      }
      const tail = scrollEl.querySelector<HTMLElement>('.thread-graph-scroll-content > div[aria-hidden="true"]:last-child');
      if (tail) {
        tail.getBoundingClientRect = () => {
          const { scrollHeight } = computeLayout();
          return makeRect(scrollHeight - 1 - scrollTop, 1);
        };
      }
    };

    bindNodes();
    return {
      bindNodes,
      getScrollTop: () => scrollTop,
      getScrollHeight: () => computeLayout().scrollHeight,
      scrollTopWrites,
      scrollTo(value: number) {
        scrollEl.scrollTop = value;
        flushSync(() => {
          scrollEl.dispatchEvent(new Event('scroll', { bubbles: false }));
        });
      },
    };
  }

  it('restores reading anchor, Show more expansion, and opened command row across thread switches without jumping to bottom', () => {
    const turnA1: ThreadTurnDto = {
      id: 'turn-a1',
      status: 'completed',
      startedAt: '2026-12-01T10:00:00.000Z',
      completedAt: '2026-12-01T10:01:00.000Z',
      error: null,
      items: [
        { id: 'user-a1', kind: 'userMessage', text: 'Explain the architecture in detail.' },
        {
          id: 'cmd-a1',
          kind: 'commandExecution',
          text: 'cargo test -p runtime',
          detailText: 'test result: ok. 12 passed',
          status: 'completed',
        },
        { id: 'msg-a1', kind: 'agentMessage', text: longMarkdownReply('Tab A deep report') },
      ],
    };
    const turnA2: ThreadTurnDto = {
      id: 'turn-a2',
      status: 'completed',
      startedAt: '2026-12-01T10:05:00.000Z',
      completedAt: '2026-12-01T10:06:00.000Z',
      error: null,
      items: [
        { id: 'user-a2', kind: 'userMessage', text: 'Follow-up question on A' },
        { id: 'msg-a2', kind: 'agentMessage', text: 'Short follow-up answer on A.' },
      ],
    };
    const turnB1: ThreadTurnDto = {
      id: 'turn-b1',
      status: 'completed',
      startedAt: '2026-12-01T11:00:00.000Z',
      completedAt: '2026-12-01T11:01:00.000Z',
      error: null,
      items: [
        { id: 'user-b1', kind: 'userMessage', text: 'Work on tab B' },
        { id: 'msg-b1', kind: 'agentMessage', text: longMarkdownReply('Tab B report') },
      ],
    };

    const onTailVisibilityChange = vi.fn();
    const el = render(
      <ThreadTimeline
        threadId="tab-a"
        stateKey="dev-1:tab-a"
        autoCollapseCompletedTurns
        liveOutput=""
        turns={[turnA1, turnA2]}
        onTailVisibilityChange={onTailVisibilityChange}
      />,
    );
    const scrollEl = el.querySelector<HTMLDivElement>('[data-testid="thread-scroll-container"]')!;
    const geom = installDynamicLayout(scrollEl);

    // Unfold turn A1's work line and open the command row by hand.
    const workToggleA1 = el.querySelector<HTMLButtonElement>('[data-turn-id="turn-a1"] .thread-worked-toggle')!;
    flushSync(() => workToggleA1.click());
    const cmdHeadA1 = el.querySelector<HTMLButtonElement>('[data-log-item-id="cmd-a1"] .tlog-row-head')!;
    expect(cmdHeadA1.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => cmdHeadA1.click());
    expect(cmdHeadA1.getAttribute('aria-expanded')).toBe('true');

    // Expand "Show more" on msg-a1 and scroll halfway into it.
    const showMoreA1 = el.querySelector<HTMLButtonElement>('[data-message-id="msg-a1"] .thread-graph-show-more')!;
    expect(showMoreA1.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => showMoreA1.click());
    expect(showMoreA1.getAttribute('aria-expanded')).toBe('true');

    geom.bindNodes();
    const msgA1El = el.querySelector<HTMLElement>('[data-message-id="msg-a1"]')!;
    const msgA1Start = geom.getScrollTop() + msgA1El.getBoundingClientRect().top;
    const halfwayScrollTop = msgA1Start + 260;
    geom.scrollTo(halfwayScrollTop);

    const savedBeforeSwitch = getThreadReadingState('dev-1:tab-a');
    expect(savedBeforeSwitch?.followingTail).toBe(false);
    expect(savedBeforeSwitch?.scrollAnchor).toEqual({
      turnId: 'turn-a1',
      messageId: 'msg-a1',
      offsetPx: 260,
    });

    // Switch to tab B: opens at the bottom and starts with its own folded message.
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="tab-b"
          stateKey="dev-1:tab-b"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[turnB1]}
          onTailVisibilityChange={onTailVisibilityChange}
        />,
      );
    });
    geom.bindNodes();
    const showMoreB1 = el.querySelector<HTMLButtonElement>('[data-message-id="msg-b1"] .thread-graph-show-more')!;
    expect(showMoreB1.getAttribute('aria-expanded')).toBe('false');

    // Switch back to tab A: must NOT jump to bottom first, and must restore exact anchor + disclosures.
    geom.scrollTopWrites.length = 0;
    onTailVisibilityChange.mockClear();
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="tab-a"
          stateKey="dev-1:tab-a"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[turnA1, turnA2]}
          onTailVisibilityChange={onTailVisibilityChange}
        />,
      );
    });
    geom.bindNodes();
    // Trigger one more layout pass with bound rects (jsdom creates new turn DOM nodes on key switch).
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="tab-a"
          stateKey="dev-1:tab-a"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[turnA1, turnA2]}
          onTailVisibilityChange={onTailVisibilityChange}
        />,
      );
    });

    const maxBottom = geom.getScrollHeight() - 500;
    expect(geom.scrollTopWrites.every((v) => v < maxBottom - 50)).toBe(true);
    expect(geom.getScrollTop()).toBe(halfwayScrollTop);
    expect(
      el.querySelector<HTMLButtonElement>('[data-message-id="msg-a1"] .thread-graph-show-more')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(
      el.querySelector<HTMLButtonElement>('[data-turn-id="turn-a1"] .thread-worked-toggle')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(
      el.querySelector<HTMLButtonElement>('[data-log-item-id="cmd-a1"] .tlog-row-head')?.getAttribute('aria-expanded'),
    ).toBe('true');
    expect(onTailVisibilityChange).toHaveBeenLastCalledWith(false);

    // New output arriving in tab A while scrolled up must NOT auto-scroll to bottom.
    const turnA3: ThreadTurnDto = {
      id: 'turn-a3',
      status: 'completed',
      startedAt: '2026-12-01T10:10:00.000Z',
      completedAt: '2026-12-01T10:11:00.000Z',
      error: null,
      items: [
        { id: 'user-a3', kind: 'userMessage', text: 'Brand new prompt' },
        { id: 'msg-a3', kind: 'agentMessage', text: 'Brand new reply at the bottom.' },
      ],
    };
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="tab-a"
          stateKey="dev-1:tab-a"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[turnA1, turnA2, turnA3]}
          onTailVisibilityChange={onTailVisibilityChange}
        />,
      );
    });
    expect(geom.getScrollTop()).toBe(halfwayScrollTop);

    // Same threadId on another device does NOT inherit dev-1's state.
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="tab-a"
          stateKey="dev-2:tab-a"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[turnA1, turnA2]}
          onTailVisibilityChange={onTailVisibilityChange}
        />,
      );
    });
    expect(
      el.querySelector<HTMLButtonElement>('[data-message-id="msg-a1"] .thread-graph-show-more')?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(
      el.querySelector<HTMLButtonElement>('[data-turn-id="turn-a1"] .thread-worked-toggle')?.getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('preserves automatic expansion rules on untouched turns while honoring reader overrides', () => {
    const completedUntouched: ThreadTurnDto = {
      id: 'turn-done-auto',
      status: 'completed',
      startedAt: '2026-12-01T10:00:00.000Z',
      completedAt: '2026-12-01T10:01:00.000Z',
      error: null,
      items: [
        { id: 'u1', kind: 'userMessage', text: 'Done turn' },
        { id: 'cmd-done', kind: 'commandExecution', text: 'ls', detailText: 'ok', status: 'completed' },
        { id: 'a1', kind: 'agentMessage', text: 'Done.' },
      ],
    };
    const runningUntouched: ThreadTurnDto = {
      id: 'turn-live',
      status: 'inProgress',
      startedAt: '2026-12-01T10:02:00.000Z',
      completedAt: null,
      error: null,
      items: [
        { id: 'u2', kind: 'userMessage', text: 'Run checks and edit file' },
        { id: 'cmd-live', kind: 'commandExecution', text: 'pnpm test', detailText: 'running', status: 'completed' },
        {
          id: 'edit-live',
          kind: 'fileChange',
          text: 'src/app.ts',
          detailText: '@@ -1 +1 @@\n-old\n+new',
          addedLines: 1,
          removedLines: 1,
          status: 'completed',
        },
      ],
    };

    const el = render(
      <ThreadTimeline
        threadId="auto-rules"
        stateKey="dev-1:auto-rules"
        autoCollapseCompletedTurns
        threadRunning
        activeTurnId="turn-live"
        liveOutput=""
        turns={[completedUntouched, runningUntouched]}
      />,
    );

    // Untouched completed turn starts folded; untouched working turn starts open.
    expect(
      el.querySelector<HTMLButtonElement>('[data-turn-id="turn-done-auto"] .thread-worked-toggle')?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(
      el.querySelector<HTMLButtonElement>('[data-turn-id="turn-live"] .thread-worked-toggle')?.getAttribute('aria-expanded'),
    ).toBe('true');
    // Command output NEVER auto-opens even in a working turn; small live edit auto-opens.
    expect(
      el.querySelector<HTMLButtonElement>('[data-log-item-id="cmd-live"] .tlog-row-head')?.getAttribute('aria-expanded'),
    ).toBe('false');
    expect(
      el.querySelector<HTMLButtonElement>('[data-log-item-id="edit-live"] .tlog-row-head')?.getAttribute('aria-expanded'),
    ).toBe('true');

    // Switch away and back without touching the working turn: it still follows auto rules when it finishes.
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="other"
          stateKey="dev-1:other"
          autoCollapseCompletedTurns
          liveOutput=""
          turns={[completedUntouched]}
        />,
      );
    });
    const finishedTurn: ThreadTurnDto = {
      ...runningUntouched,
      status: 'completed',
      completedAt: '2026-12-01T10:03:00.000Z',
      items: [
        ...runningUntouched.items,
        { id: 'a2', kind: 'agentMessage', text: 'All checks passed.' },
      ],
    };
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="auto-rules"
          stateKey="dev-1:auto-rules"
          autoCollapseCompletedTurns
          threadRunning={false}
          activeTurnId={null}
          liveOutput=""
          turns={[completedUntouched, finishedTurn]}
        />,
      );
    });
    expect(
      el.querySelector<HTMLButtonElement>('[data-turn-id="turn-live"] .thread-worked-toggle')?.getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('auto-loads earlier server pages when a saved anchor points to a turn outside the initial page', () => {
    const turn1: ThreadTurnDto = {
      id: 'turn-old-1',
      status: 'completed',
      startedAt: '2026-12-01T09:00:00.000Z',
      completedAt: '2026-12-01T09:01:00.000Z',
      error: null,
      items: [
        { id: 'u-old-1', kind: 'userMessage', text: 'Earlier prompt' },
        { id: 'msg-old-1', kind: 'agentMessage', text: longMarkdownReply('Earlier page message') },
      ],
    };
    const turn2: ThreadTurnDto = {
      id: 'turn-new-2',
      status: 'completed',
      startedAt: '2026-12-01T09:10:00.000Z',
      completedAt: '2026-12-01T09:11:00.000Z',
      error: null,
      items: [
        { id: 'u-new-2', kind: 'userMessage', text: 'Latest prompt' },
        { id: 'msg-new-2', kind: 'agentMessage', text: 'Latest reply' },
      ],
    };

    updateThreadReadingState('dev-1:cold-thread', (state) => ({
      ...state,
      followingTail: false,
      scrollAnchor: { turnId: 'turn-old-1', messageId: 'msg-old-1', offsetPx: 140 },
      expandedMessages: { 'turn-old-1:msg-old-1': true },
    }));

    const onLoadEarlier = vi.fn();
    const el = render(
      <ThreadTimeline
        threadId="cold-thread"
        stateKey="dev-1:cold-thread"
        liveOutput=""
        turns={[turn2]}
        totalTurnCount={2}
        onLoadEarlier={onLoadEarlier}
      />,
    );
    const scrollEl = el.querySelector<HTMLDivElement>('[data-testid="thread-scroll-container"]')!;
    const geom = installDynamicLayout(scrollEl);
    // Rerender once geometry is active (simulates real browser layout where clientHeight > 0 on mount).
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="cold-thread"
          stateKey="dev-1:cold-thread"
          liveOutput=""
          turns={[turn2]}
          totalTurnCount={2}
          loadingEarlier={false}
          onLoadEarlier={onLoadEarlier}
        />,
      );
    });
    expect(onLoadEarlier).toHaveBeenCalledTimes(1);

    // Earlier page arrives: anchor restores directly to msg-old-1 + 140px with expansion intact.
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="cold-thread"
          stateKey="dev-1:cold-thread"
          liveOutput=""
          turns={[turn1, turn2]}
          totalTurnCount={2}
          loadingEarlier={false}
          onLoadEarlier={onLoadEarlier}
        />,
      );
    });
    geom.bindNodes();
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="cold-thread"
          stateKey="dev-1:cold-thread"
          liveOutput=""
          turns={[turn1, turn2]}
          totalTurnCount={2}
          loadingEarlier={false}
          onLoadEarlier={onLoadEarlier}
        />,
      );
    });
    const msgOldEl = el.querySelector<HTMLElement>('[data-message-id="msg-old-1"]')!;
    expect(Math.round(msgOldEl.getBoundingClientRect().top)).toBe(-140);
    expect(
      el.querySelector<HTMLButtonElement>('[data-message-id="msg-old-1"] .thread-graph-show-more')?.getAttribute('aria-expanded'),
    ).toBe('true');

    // Clicking "Latest" (incrementing scrollRequestKey) overrides restored anchor and resumes tail following.
    flushSync(() => {
      root?.render(
        <ThreadTimeline
          threadId="cold-thread"
          stateKey="dev-1:cold-thread"
          liveOutput=""
          turns={[turn1, turn2]}
          totalTurnCount={2}
          scrollRequestKey={1}
          loadingEarlier={false}
          onLoadEarlier={onLoadEarlier}
        />,
      );
    });
    expect(geom.getScrollTop()).toBe(geom.getScrollHeight() - 500);
    expect(getThreadReadingState('dev-1:cold-thread')?.followingTail).toBe(true);
    expect(getThreadReadingState('dev-1:cold-thread')?.scrollAnchor).toBeNull();
  });
});
