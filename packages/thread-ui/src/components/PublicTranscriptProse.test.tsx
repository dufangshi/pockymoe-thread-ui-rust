/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThreadHistoryItemDto, ThreadTurnDto } from '@pockymoe/shared';
import { PublicTranscript, transcriptSnapshot, type PublicTranscriptSnapshot } from './PublicTranscript';
import { findTurnTarget } from './timeline/timelineScroll';

vi.mock('./graph-chat/graphChatShiki', async (importOriginal) => ({ ...(await importOriginal<object>()), getGraphChatHighlighter: async () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
let container: HTMLDivElement;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; container?.remove(); });
async function render(snapshot: PublicTranscriptSnapshot, navigation = false) {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<PublicTranscript snapshot={snapshot} navigation={navigation} />));
}

const at = (n: number) => `2026-12-10T00:${String(n).padStart(2, '0')}:00Z`;
let n = 0;
const op = (kind: ThreadHistoryItemDto['kind'], text: string, status = 'completed'): ThreadHistoryItemDto => ({ id: `op${++n}`, kind, text, status, createdAt: at(n % 60) });
const say = (id: string, text: string, extra: Partial<ThreadHistoryItemDto> = {}): ThreadHistoryItemDto => ({ id, kind: 'agentMessage', text, status: 'completed', createdAt: at(++n % 60), ...extra });
const long = (label: string) => `${label} ${'finding '.repeat(90)}`;

const turn: ThreadTurnDto = {
  id: 'turn', status: 'completed', error: null, startedAt: at(0), completedAt: at(59),
  items: [
    { id: 'u1', kind: 'userMessage', text: 'Deploy it', createdAt: at(0) },
    op('commandExecution', 'git push secret-remote'),
    op('reasoning', 'private reasoning'),
    say('n1', 'Pushing first.'),
    op('commandExecution', 'gh pr create', 'failed'),
    say('a1', long('Answer one')),
    op('fileRead', '/secret/file'),
    say('a2', long('Answer two')),
    { id: 'u2', kind: 'userMessage', text: 'Also test it', createdAt: at(30) },
    op('webSearch', 'secret query'),
    say('n2', 'Testing now.', { phase: 'commentary' } as Partial<ThreadHistoryItemDto>),
    say('a3', long('Answer three')),
    op('commandExecution', 'make test'),
    say('a4', long('Answer four')),
    say('last', 'That notice was only the watch expiring.'),
    op('commandExecution', 'cleanup'),
  ],
};

describe('prose projection', () => {
  it('publishes every message in order with work as counts only', () => {
    const snapshot = transcriptSnapshot('Title', [turn], 'dark', { prose: true });
    expect(snapshot.projection).toBe('prose');
    const [projected] = snapshot.turns;
    expect(projected!.messages.map(m => m.text.split(' ').slice(0, 2).join(' '))).toEqual([
      'Deploy it', 'Pushing first.', 'Answer one', 'Answer two', 'Also test', 'Testing now.', 'Answer three', 'Answer four', 'That notice',
    ]);
    expect(projected!.messages.map(m => Boolean(m.answer))).toEqual([false, false, true, true, false, false, true, true, true]);
    expect(projected!.messages[1]!.work).toMatchObject({ commands: 1 });
    expect(projected!.messages[2]!.work).toMatchObject({ commands: 1, failed: 1 });
    expect(projected!.messages[5]!.work).toMatchObject({ searches: 1 });
    expect(projected!.workAfter).toMatchObject({ commands: 1 });
    const text = JSON.stringify(snapshot);
    for (const secret of ['secret', 'private', 'gh pr', 'make test', 'cleanup']) expect(text).not.toContain(secret);
  });
  it('does not promote the latest message of a running turn to an answer', () => {
    const running = transcriptSnapshot('Title', [{ ...turn, status: 'inProgress' }], 'dark', { prose: true });
    expect(running.turns[0]!.messages.at(-1)!.answer).toBeUndefined();
    expect(running.turns[0]!.messages.at(-1)!.text).toContain('That notice');
  });
  it('keeps the last-reply projection without the option (HTML exports)', () => {
    const legacy = transcriptSnapshot('Title', [turn], 'dark');
    expect(legacy.projection).toBeUndefined();
    expect(legacy.turns[0]!.messages.map(m => m.text)).toEqual(['Deploy it', 'Also test it', 'That notice was only the watch expiring.']);
  });
});

describe('prose rendering', () => {
  it('folds like the app: earlier answers, prompts kept, stretches open to notes', async () => {
    await render(transcriptSnapshot('Title', [turn], 'dark', { prose: true }));
    const text = () => container.textContent ?? '';
    expect(container.querySelector('.thread-earlier-answers')?.textContent).toContain('2 earlier answers');
    expect(text()).not.toContain('Answer one');
    // The prompt sent mid-turn and the work after it stay in view.
    expect(text()).toContain('Also test it');
    expect(text()).toContain('Answer three');
    expect(text()).toContain('That notice');
    const stretch = Array.from(container.querySelectorAll<HTMLButtonElement>('.tlog-run-head')).find(button => button.textContent?.includes('1 note'))!;
    expect(text()).not.toContain('Testing now.');
    await act(async () => stretch.click());
    expect(text()).toContain('Testing now.');
    await act(async () => container.querySelector<HTMLButtonElement>('.thread-earlier-answers')!.click());
    expect(text()).toContain('Answer one');
    // Kept answers are never folded: no "Show all" under the last two.
    const sections = container.querySelectorAll('.thread-answer-section');
    expect(sections[sections.length - 2]!.querySelector('.thread-graph-show-more')).toBeNull();
  });
  it('keeps the work before the first answer in the turn line, which opens its notes', async () => {
    await render(transcriptSnapshot('Title', [turn], 'dark', { prose: true }));
    const head = container.querySelector('.thread-graph-worked-summary')!;
    // No run line repeats the turn's counts right under it.
    expect(head.nextElementSibling?.classList.contains('thread-answer-sequence')).toBe(true);
    const toggle = head.querySelector<HTMLButtonElement>('button.thread-worked-toggle')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.textContent).not.toContain('Pushing first.');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain('Pushing first.');
  });
  it('draws the turn line as text when it opens nothing, and a stretch with all the work keeps only its time', async () => {
    const plain: ThreadTurnDto = { ...turn, items: [
      { id: 'p1', kind: 'userMessage', text: 'Check it', createdAt: at(0) },
      say('b1', long('First answer')),
      op('commandExecution', 'make check'),
      op('fileRead', '/secret/file'),
      say('b2', long('Second answer')),
    ] };
    await render(transcriptSnapshot('Title', [plain], 'light', { prose: true }));
    const head = container.querySelector('.thread-graph-worked-summary')!;
    expect(head.querySelector('button, svg.thread-worked-chevron, .lucide-chevron-right')).toBeNull();
    const counts = (node: Element) => node.querySelectorAll('.tlog-part:not(.is-note):not(.is-time)').length;
    expect(counts(head)).toBe(2);
    const run = container.querySelector('.thread-answer-sequence .tlog-run-head')!;
    expect(counts(run)).toBe(0);
  });
  it('renders snapshots without a projection exactly as before', async () => {
    await render(transcriptSnapshot('Title', [turn], 'dark'));
    expect(container.querySelector('.thread-earlier-answers')).toBeNull();
    expect(container.querySelector('.tlog-run')).toBeNull();
    const order = Array.from(container.querySelectorAll('.thread-graph-message, .thread-graph-worked-summary')).map(node => node.classList.contains('thread-graph-worked-summary') ? 'worked' : node.textContent?.includes('That notice') ? 'reply' : 'prompt');
    expect(order).toEqual(['prompt', 'prompt', 'worked', 'reply']);
    // Nothing behind the turn line on a share: no chevron.
    expect(container.querySelector('.thread-graph-worked-summary svg')).toBeNull();
  });
  it('adds the thread turn navigation only when asked', async () => {
    const snapshot = transcriptSnapshot('Title', [turn, { ...turn, id: 'turn2' }], 'light', { prose: true });
    await render(snapshot);
    expect(container.querySelector('.thread-jump-nav')).toBeNull();
    await act(async () => root!.unmount());
    await render(snapshot, true);
    const nav = container.querySelector('[role="group"].thread-jump-nav')!;
    expect(nav).not.toBeNull();
    expect(container.querySelectorAll('[data-timeline-turn]')).toHaveLength(2);
  });
});

describe('findTurnTarget', () => {
  const el = (id: string, top: number) => ({ dataset: { turnId: id }, getBoundingClientRect: () => ({ top }) });
  const turns = [el('a', -500), el('b', 4), el('c', 400)];
  it('steps from the selected turn, else from the reading position', () => {
    expect(findTurnTarget(turns, 'b', 8, 1)?.dataset.turnId).toBe('c');
    expect(findTurnTarget(turns, 'b', 8, -1)?.dataset.turnId).toBe('a');
    expect(findTurnTarget(turns, null, 8, -1)?.dataset.turnId).toBe('a');
    expect(findTurnTarget(turns, null, 8, 1)?.dataset.turnId).toBe('c');
    expect(findTurnTarget(turns, 'c', 8, 1)).toBeNull();
  });
});
