// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  ThreadReadingStateStore,
  applyScrollAnchor,
  captureScrollAnchor,
  computeAnchorScrollTop,
  findAnchorElement,
  findFallbackAnchorElement,
  threadReadingStateKey,
  type ThreadScrollAnchor,
} from './readingState';

function createMemoryStorage(options?: { failFirstSet?: boolean; failAllSets?: boolean }): Storage {
  const data = new Map<string, string>();
  let failedOnce = false;
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      if (options?.failAllSets) throw new Error('QuotaExceededError');
      if (options?.failFirstSet && !failedOnce) {
        failedOnce = true;
        throw new Error('QuotaExceededError');
      }
      data.set(key, value);
    },
  };
}

interface MockBox {
  top: number;
  height: number;
}

function attachRect(el: HTMLElement, box: () => MockBox) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => {
      const { top, height } = box();
      return {
        top,
        bottom: top + height,
        left: 0,
        right: 600,
        width: 600,
        height,
        x: 0,
        y: top,
        toJSON: () => ({}),
      };
    },
  });
}

function createMockScrollTimeline(
  turns: Array<{
    id: string;
    top: number;
    height: number;
    messages?: Array<{ id: string; top: number; height: number }>;
    logItems?: Array<{ id: string; top: number; height: number }>;
  }>,
  options: { containerTop?: number; clientHeight?: number; scrollHeight?: number; initialScrollTop?: number } = {},
) {
  const containerTop = options.containerTop ?? 60;
  const clientHeight = options.clientHeight ?? 500;
  const scrollHeight = options.scrollHeight ?? 4000;
  let scrollTop = options.initialScrollTop ?? 0;

  const container = document.createElement('div');
  Object.defineProperty(container, 'clientHeight', { configurable: true, get: () => clientHeight });
  Object.defineProperty(container, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  Object.defineProperty(container, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = Math.max(0, Math.min(Math.max(0, scrollHeight - clientHeight), value));
    },
  });
  attachRect(container, () => ({ top: containerTop, height: clientHeight }));

  for (const turn of turns) {
    const turnEl = document.createElement('div');
    turnEl.setAttribute('data-timeline-turn', 'true');
    turnEl.dataset.turnId = turn.id;
    attachRect(turnEl, () => ({ top: containerTop + turn.top - scrollTop, height: turn.height }));
    for (const msg of turn.messages ?? []) {
      const msgEl = document.createElement('div');
      msgEl.dataset.messageId = msg.id;
      attachRect(msgEl, () => ({ top: containerTop + msg.top - scrollTop, height: msg.height }));
      turnEl.appendChild(msgEl);
    }
    for (const item of turn.logItems ?? []) {
      const itemEl = document.createElement('div');
      itemEl.dataset.logItemId = item.id;
      attachRect(itemEl, () => ({ top: containerTop + item.top - scrollTop, height: item.height }));
      turnEl.appendChild(itemEl);
    }
    container.appendChild(turnEl);
  }

  return { container, getScrollTop: () => scrollTop };
}

describe('ThreadReadingStateStore', () => {
  it('keys threads by device + thread id so different devices never collide', () => {
    expect(threadReadingStateKey('t1')).toBe('local:t1');
    expect(threadReadingStateKey('t1', null)).toBe('local:t1');
    expect(threadReadingStateKey('t1', 'dev-a')).toBe('dev-a:t1');
    expect(threadReadingStateKey('t1', 'dev-b')).toBe('dev-b:t1');
    expect(threadReadingStateKey(undefined, 'dev-a')).toBeUndefined();

    const store = new ThreadReadingStateStore({ storage: null });
    store.update(threadReadingStateKey('t1', 'dev-a')!, (s) => ({
      ...s,
      followingTail: false,
      expandedMessages: { 'turn-1:msg-1': true },
    }));
    store.update(threadReadingStateKey('t1', 'dev-b')!, (s) => ({
      ...s,
      followingTail: true,
      expandedMessages: {},
    }));

    expect(store.get('dev-a:t1')?.followingTail).toBe(false);
    expect(store.get('dev-a:t1')?.expandedMessages['turn-1:msg-1']).toBe(true);
    expect(store.get('dev-b:t1')?.followingTail).toBe(true);
    expect(store.get('dev-b:t1')?.expandedMessages['turn-1:msg-1']).toBeUndefined();
  });

  it('pins open tabs while evicting oldest unpinned entries via LRU', () => {
    const store = new ThreadReadingStateStore({
      storage: null,
      maxUnpinned: 3,
      maxTotal: 10,
      flushDelayMs: 0,
    });
    store.setPinnedKeys(['local:tab-a', 'local:tab-b']);

    // Populate pinned tabs first (oldest in insertion order).
    store.update('local:tab-a', (s) => ({ ...s, followingTail: false }));
    store.update('local:tab-b', (s) => ({ ...s, followingTail: false }));

    // Add 4 unpinned threads; oldest unpinned (u1) must be evicted, pinned tabs kept.
    for (const id of ['local:u1', 'local:u2', 'local:u3', 'local:u4']) {
      store.update(id, (s) => ({ ...s, followingTail: false }));
    }

    expect(store.peek('local:tab-a')).toBeDefined();
    expect(store.peek('local:tab-b')).toBeDefined();
    expect(store.peek('local:u1')).toBeUndefined();
    expect(store.peek('local:u2')).toBeDefined();
    expect(store.peek('local:u3')).toBeDefined();
    expect(store.peek('local:u4')).toBeDefined();

    // Touching u2 refreshes its recency so u3 is evicted next instead of u2.
    expect(store.get('local:u2')).toBeDefined();
    store.update('local:u5', (s) => ({ ...s, followingTail: false }));
    expect(store.peek('local:u3')).toBeUndefined();
    expect(store.peek('local:u2')).toBeDefined();
    expect(store.peek('local:u4')).toBeDefined();
    expect(store.peek('local:u5')).toBeDefined();

    // Closing tab-a (unpinning) allows it to be evicted once unpinned count exceeds limit.
    store.setPinnedKeys(['local:tab-b']);
    expect(store.peek('local:tab-a')).toBeUndefined();
    expect(store.peek('local:tab-b')).toBeDefined();
  });

  it('persists to and restores from sessionStorage and clears cleanly on sign-out', () => {
    const storage = createMemoryStorage();
    const first = new ThreadReadingStateStore({ storage, flushDelayMs: 0 });
    first.update('dev-1:thread-a', (s) => ({
      ...s,
      followingTail: false,
      scrollAnchor: { turnId: 'turn-2', messageId: 'msg-9', offsetPx: 312.5 },
      collapsedTurns: { 'turn-1': false },
      expandedMessages: { 'turn-2:msg-9': true },
      logItemChoices: { 'op:cmd-1': true },
      fullTurnRequested: ['turn-3'],
    }));

    const reloaded = new ThreadReadingStateStore({ storage, flushDelayMs: 0 });
    const restored = reloaded.get('dev-1:thread-a');
    expect(restored?.followingTail).toBe(false);
    expect(restored?.scrollAnchor).toEqual({
      turnId: 'turn-2',
      messageId: 'msg-9',
      offsetPx: 312.5,
    });
    expect(restored?.collapsedTurns).toEqual({ 'turn-1': false });
    expect(restored?.expandedMessages).toEqual({ 'turn-2:msg-9': true });
    expect(restored?.logItemChoices).toEqual({ 'op:cmd-1': true });
    expect(restored?.fullTurnRequested).toEqual(['turn-3']);

    reloaded.clear();
    expect(reloaded.size).toBe(0);
    expect(storage.getItem('pockymoe.threadReadingState.v1')).toBeNull();
  });

  it('tolerates corrupt storage payloads and quota errors without throwing', () => {
    const corrupt = createMemoryStorage();
    corrupt.setItem('pockymoe.threadReadingState.v1', '{not json');
    const store1 = new ThreadReadingStateStore({ storage: corrupt, flushDelayMs: 0 });
    expect(store1.size).toBe(0);

    const quota = createMemoryStorage({ failFirstSet: true });
    const store2 = new ThreadReadingStateStore({ storage: quota, flushDelayMs: 0 });
    store2.setPinnedKeys(['local:pinned']);
    store2.update('local:pinned', (s) => ({ ...s, followingTail: false }));
    store2.update('local:other', (s) => ({ ...s, followingTail: false }));
    // Retry after trimming succeeded and preserved pinned tab.
    const reloaded = new ThreadReadingStateStore({ storage: quota, flushDelayMs: 0 });
    expect(reloaded.peek('local:pinned')?.followingTail).toBe(false);
  });
});

describe('scroll anchor capture and restore', () => {
  it('captures a message-relative offset halfway down an expanded message and restores it even after content above grows', () => {
    // Turn 1: 0..600, Turn 2: 600..2200 with msg-2 at 700..2100 (1400px tall).
    // User scrolled to scrollTop = 1250 -> 550px inside msg-2!
    const before = createMockScrollTimeline(
      [
        { id: 'turn-1', top: 0, height: 600, messages: [{ id: 'msg-1', top: 50, height: 500 }] },
        { id: 'turn-2', top: 600, height: 1600, messages: [{ id: 'msg-2', top: 700, height: 1400 }] },
        { id: 'turn-3', top: 2200, height: 800, messages: [{ id: 'msg-3', top: 2250, height: 700 }] },
      ],
      { initialScrollTop: 1250 },
    );

    const anchor = captureScrollAnchor(before.container);
    expect(anchor).toEqual({ turnId: 'turn-2', messageId: 'msg-2', offsetPx: 550 });

    // Now imagine earlier turns loaded above (+1000px) so Turn 2 starts at 1600 and msg-2 starts at 1700!
    // Raw pixel scrollTop=1250 would be completely wrong, while the anchor lands at 1700 + 550 = 2250!
    const after = createMockScrollTimeline(
      [
        { id: 'turn-0', top: 0, height: 1000, messages: [{ id: 'msg-0', top: 50, height: 900 }] },
        { id: 'turn-1', top: 1000, height: 600, messages: [{ id: 'msg-1', top: 1050, height: 500 }] },
        { id: 'turn-2', top: 1600, height: 1600, messages: [{ id: 'msg-2', top: 1700, height: 1400 }] },
        { id: 'turn-3', top: 3200, height: 800, messages: [{ id: 'msg-3', top: 3250, height: 700 }] },
      ],
      { scrollHeight: 4500, initialScrollTop: 0 },
    );

    const found = findAnchorElement(after.container, anchor!);
    expect(found?.exact).toBe(true);
    expect(found?.element.dataset.messageId).toBe('msg-2');

    const applied = applyScrollAnchor(after.container, found!.element, anchor!, found!.exact);
    expect(applied).toBe(2250);
    expect(after.getScrollTop()).toBe(2250);
    // Re-capturing after restore reproduces the exact same anchor.
    expect(captureScrollAnchor(after.container)).toEqual(anchor);
  });

  it('captures a log item anchor and handles negative offsets when an element starts below the viewport top', () => {
    const timeline = createMockScrollTimeline(
      [
        {
          id: 'turn-1',
          top: 0,
          height: 1200,
          logItems: [{ id: 'cmd-42', top: 440, height: 600 }],
        },
      ],
      { initialScrollTop: 400 },
    );
    const anchor = captureScrollAnchor(timeline.container);
    expect(anchor).toEqual({ turnId: 'turn-1', itemId: 'cmd-42', offsetPx: -40 });

    const found = findAnchorElement(timeline.container, anchor!);
    expect(found?.exact).toBe(true);
    expect(computeAnchorScrollTop(timeline.container, found!.element, anchor!, true)).toBe(400);
  });

  it('returns null when container is hidden (zero clientHeight)', () => {
    const hidden = createMockScrollTimeline(
      [{ id: 'turn-1', top: 0, height: 600, messages: [{ id: 'msg-1', top: 20, height: 500 }] }],
      { clientHeight: 0 },
    );
    expect(captureScrollAnchor(hidden.container)).toBeNull();
  });

  it('falls back to enclosing turn when child message is missing, and to earliest turn when turn is missing', () => {
    const timeline = createMockScrollTimeline(
      [
        { id: 'turn-5', top: 0, height: 400, messages: [{ id: 'msg-5', top: 40, height: 300 }] },
        { id: 'turn-6', top: 400, height: 400, messages: [{ id: 'msg-6', top: 440, height: 300 }] },
      ],
      { scrollHeight: 1500, initialScrollTop: 0 },
    );

    const missingMsg: ThreadScrollAnchor = { turnId: 'turn-5', messageId: 'gone-msg', offsetPx: 120 };
    const turnFallback = findAnchorElement(timeline.container, missingMsg);
    expect(turnFallback?.exact).toBe(false);
    expect(turnFallback?.element.dataset.turnId).toBe('turn-5');

    const missingTurn: ThreadScrollAnchor = { turnId: 'turn-1', messageId: 'msg-1', offsetPx: 200 };
    expect(findAnchorElement(timeline.container, missingTurn)).toBeNull();
    expect(findFallbackAnchorElement(timeline.container)?.dataset.turnId).toBe('turn-5');
  });
});
