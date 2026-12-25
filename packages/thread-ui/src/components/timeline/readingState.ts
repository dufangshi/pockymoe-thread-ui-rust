export interface ThreadScrollAnchor {
  /** Enclosing timeline turn id (`data-turn-id`). */
  turnId: string;
  /** Message id (`data-message-id`) anchored in the viewport, if any. */
  messageId?: string;
  /** Log row item id (`data-log-item-id`) anchored in the viewport, if any. */
  itemId?: string;
  /**
   * Distance in CSS pixels from the anchored element's top edge to the scroll
   * container's top edge (`containerRect.top - elementRect.top`).
   * Positive when scrolled partway down into the element; negative when the
   * element starts below the viewport's top edge.
   */
  offsetPx: number;
}

export interface ThreadReadingState {
  followingTail: boolean;
  scrollAnchor: ThreadScrollAnchor | null;
  /** Explicit per-turn fold choices (`true` = folded, `false` = expanded; `undefined` = automatic). */
  collapsedTurns: Record<string, boolean>;
  /** Message body "Show more" overrides keyed by `${turnId}:${messageId}` or `messageId`. */
  expandedMessages: Record<string, boolean>;
  /** Per-turn run expansion overrides (`turnId -> groupKey -> boolean`). */
  expandedGroups: Record<string, Record<string, boolean>>;
  /** Per-turn narration run opened before a message (`turnId -> messageId | null`). */
  openRunBefore: Record<string, string | null>;
  /** Per-turn sole-run open choice when unfolding a turn from its work line. */
  openSoleRun: Record<string, boolean>;
  /** Per-turn opened work stretches in folded narration (`turnId -> stretchKeys[]`). */
  openStretches: Record<string, string[]>;
  /** Per-turn changed-files disclosure state. */
  turnFilesOpen: Record<string, boolean>;
  /** Per-turn earlier-answers disclosure state. */
  turnEarlierAnswersOpen: Record<string, boolean>;
  /** Per-turn empty-turn detail disclosure state. */
  turnEmptyOpen: Record<string, boolean>;
  /** Turns where the reader requested all earlier steps ("Show N earlier steps"). */
  fullTurnRequested: string[];
  /** Reader-toggled log/tool/command/checkpoint/wake/batch rows (`key -> boolean`; `undefined` = automatic). */
  logItemChoices: Record<string, boolean>;
  /** Reader-revealed long runs ("Show all N", `runKey -> boolean`). */
  logRunRevealed: Record<string, boolean>;
  /** CoT reasoning accordion toggle (`messageId -> boolean`). */
  messageReasoningOpen: Record<string, boolean>;
  /** Peer work reply/report disclosure toggles (`key -> boolean`). */
  peerDisclosureOpen: Record<string, boolean>;
}

export const THREAD_READING_STATE_STORAGE_KEY = 'pockymoe.threadReadingState.v1';
const STORAGE_VERSION = 1;
export const DEFAULT_MAX_UNPINNED_THREADS = 20;
export const DEFAULT_MAX_TOTAL_THREADS = 64;
const DEFAULT_FLUSH_DELAY_MS = 180;

export function createDefaultThreadReadingState(): ThreadReadingState {
  return {
    followingTail: true,
    scrollAnchor: null,
    collapsedTurns: {},
    expandedMessages: {},
    expandedGroups: {},
    openRunBefore: {},
    openSoleRun: {},
    openStretches: {},
    turnFilesOpen: {},
    turnEarlierAnswersOpen: {},
    turnEmptyOpen: {},
    fullTurnRequested: [],
    logItemChoices: {},
    logRunRevealed: {},
    messageReasoningOpen: {},
    peerDisclosureOpen: {},
  };
}

export function threadReadingStateKey(
  threadId: string | undefined,
  deviceId?: string | null,
): string | undefined {
  if (!threadId) return undefined;
  return `${deviceId || 'local'}:${threadId}`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readBooleanRecord(value: unknown): Record<string, boolean> {
  if (!isPlainRecord(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'boolean') result[key] = entry;
  }
  return result;
}

function readNestedBooleanRecord(value: unknown): Record<string, Record<string, boolean>> {
  if (!isPlainRecord(value)) return {};
  const result: Record<string, Record<string, boolean>> = {};
  for (const [key, entry] of Object.entries(value)) {
    const inner = readBooleanRecord(entry);
    if (Object.keys(inner).length > 0) result[key] = inner;
  }
  return result;
}

function readNullableStringRecord(value: unknown): Record<string, string | null> {
  if (!isPlainRecord(value)) return {};
  const result: Record<string, string | null> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' || entry === null) result[key] = entry;
  }
  return result;
}

function readStringArrayRecord(value: unknown): Record<string, string[]> {
  if (!isPlainRecord(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (Array.isArray(entry)) {
      const items = entry.filter((item): item is string => typeof item === 'string');
      if (items.length > 0) result[key] = items;
    }
  }
  return result;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function readScrollAnchor(value: unknown): ThreadScrollAnchor | null {
  if (!isPlainRecord(value)) return null;
  if (typeof value.turnId !== 'string' || !value.turnId) return null;
  if (typeof value.offsetPx !== 'number' || !Number.isFinite(value.offsetPx)) return null;
  const anchor: ThreadScrollAnchor = {
    turnId: value.turnId,
    offsetPx: value.offsetPx,
  };
  if (typeof value.messageId === 'string' && value.messageId) {
    anchor.messageId = value.messageId;
  }
  if (typeof value.itemId === 'string' && value.itemId) {
    anchor.itemId = value.itemId;
  }
  return anchor;
}

function normalizeReadingState(raw: unknown): ThreadReadingState | null {
  if (!isPlainRecord(raw)) return null;
  return {
    followingTail: typeof raw.followingTail === 'boolean' ? raw.followingTail : true,
    scrollAnchor: readScrollAnchor(raw.scrollAnchor),
    collapsedTurns: readBooleanRecord(raw.collapsedTurns),
    expandedMessages: readBooleanRecord(raw.expandedMessages),
    expandedGroups: readNestedBooleanRecord(raw.expandedGroups),
    openRunBefore: readNullableStringRecord(raw.openRunBefore),
    openSoleRun: readBooleanRecord(raw.openSoleRun),
    openStretches: readStringArrayRecord(raw.openStretches),
    turnFilesOpen: readBooleanRecord(raw.turnFilesOpen),
    turnEarlierAnswersOpen: readBooleanRecord(raw.turnEarlierAnswersOpen),
    turnEmptyOpen: readBooleanRecord(raw.turnEmptyOpen),
    fullTurnRequested: readStringArray(raw.fullTurnRequested),
    logItemChoices: readBooleanRecord(raw.logItemChoices),
    logRunRevealed: readBooleanRecord(raw.logRunRevealed),
    messageReasoningOpen: readBooleanRecord(raw.messageReasoningOpen),
    peerDisclosureOpen: readBooleanRecord(raw.peerDisclosureOpen),
  };
}

function compactReadingState(state: ThreadReadingState): Partial<ThreadReadingState> {
  const out: Partial<ThreadReadingState> = {};
  if (!state.followingTail) out.followingTail = false;
  if (state.scrollAnchor) out.scrollAnchor = state.scrollAnchor;
  if (Object.keys(state.collapsedTurns).length) out.collapsedTurns = state.collapsedTurns;
  if (Object.keys(state.expandedMessages).length) out.expandedMessages = state.expandedMessages;
  if (Object.keys(state.expandedGroups).length) out.expandedGroups = state.expandedGroups;
  if (Object.keys(state.openRunBefore).length) out.openRunBefore = state.openRunBefore;
  if (Object.keys(state.openSoleRun).length) out.openSoleRun = state.openSoleRun;
  if (Object.keys(state.openStretches).length) out.openStretches = state.openStretches;
  if (Object.keys(state.turnFilesOpen).length) out.turnFilesOpen = state.turnFilesOpen;
  if (Object.keys(state.turnEarlierAnswersOpen).length) out.turnEarlierAnswersOpen = state.turnEarlierAnswersOpen;
  if (Object.keys(state.turnEmptyOpen).length) out.turnEmptyOpen = state.turnEmptyOpen;
  if (state.fullTurnRequested.length) out.fullTurnRequested = state.fullTurnRequested;
  if (Object.keys(state.logItemChoices).length) out.logItemChoices = state.logItemChoices;
  if (Object.keys(state.logRunRevealed).length) out.logRunRevealed = state.logRunRevealed;
  if (Object.keys(state.messageReasoningOpen).length) out.messageReasoningOpen = state.messageReasoningOpen;
  if (Object.keys(state.peerDisclosureOpen).length) out.peerDisclosureOpen = state.peerDisclosureOpen;
  return out;
}

function defaultSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export interface ThreadReadingStateStoreOptions {
  storage?: Storage | null;
  storageKey?: string;
  maxUnpinned?: number;
  maxTotal?: number;
  flushDelayMs?: number;
}

interface SerializedPayload {
  version: number;
  entries: Array<[string, Partial<ThreadReadingState>]>;
}

export class ThreadReadingStateStore {
  private readonly entries = new Map<string, ThreadReadingState>();
  private readonly pinnedKeys = new Set<string>();
  private readonly storageKey: string;
  private readonly maxUnpinned: number;
  private readonly maxTotal: number;
  private readonly flushDelayMs: number;
  private readonly customStorage: Storage | null | undefined;
  private hydrated = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: ThreadReadingStateStoreOptions = {}) {
    this.customStorage = options.storage;
    this.storageKey = options.storageKey ?? THREAD_READING_STATE_STORAGE_KEY;
    this.maxUnpinned = options.maxUnpinned ?? DEFAULT_MAX_UNPINNED_THREADS;
    this.maxTotal = Math.max(this.maxUnpinned, options.maxTotal ?? DEFAULT_MAX_TOTAL_THREADS);
    this.flushDelayMs = options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS;
  }

  private getStorage(): Storage | null {
    if (this.customStorage !== undefined) return this.customStorage;
    return defaultSessionStorage();
  }

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    const storage = this.getStorage();
    if (!storage) return;
    try {
      const raw = storage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SerializedPayload> | null;
      if (!parsed || parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.entries)) return;
      for (const pair of parsed.entries) {
        if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') continue;
        const normalized = normalizeReadingState(pair[1]);
        if (normalized) {
          this.entries.set(pair[0], normalized);
        }
      }
      this.prune();
    } catch {
      // Ignore corrupt or unavailable sessionStorage.
    }
  }

  private prune(): boolean {
    let removed = false;
    let unpinnedCount = 0;
    for (const key of this.entries.keys()) {
      if (!this.pinnedKeys.has(key)) unpinnedCount += 1;
    }
    if (unpinnedCount > this.maxUnpinned) {
      for (const key of [...this.entries.keys()]) {
        if (unpinnedCount <= this.maxUnpinned) break;
        if (this.pinnedKeys.has(key)) continue;
        this.entries.delete(key);
        unpinnedCount -= 1;
        removed = true;
      }
    }
    while (this.entries.size > this.maxTotal) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
      removed = true;
    }
    return removed;
  }

  private scheduleFlush(): void {
    if (this.flushDelayMs <= 0) {
      this.flush();
      return;
    }
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, this.flushDelayMs);
  }

  peek(key: string): ThreadReadingState | undefined {
    this.hydrate();
    return this.entries.get(key);
  }

  get(key: string): ThreadReadingState | undefined {
    this.hydrate();
    const existing = this.entries.get(key);
    if (!existing) return undefined;
    // Refresh recency in LRU order.
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing;
  }

  update(
    key: string,
    updater: (current: ThreadReadingState) => ThreadReadingState,
  ): ThreadReadingState {
    this.hydrate();
    const current = this.entries.get(key) ?? createDefaultThreadReadingState();
    const next = updater(current);
    this.entries.delete(key);
    this.entries.set(key, next);
    this.prune();
    this.scheduleFlush();
    return next;
  }

  setPinnedKeys(keys: Iterable<string>): void {
    this.hydrate();
    this.pinnedKeys.clear();
    for (const key of keys) {
      if (key) this.pinnedKeys.add(key);
    }
    if (this.prune()) {
      this.scheduleFlush();
    }
  }

  delete(key: string): void {
    this.hydrate();
    if (this.entries.delete(key)) {
      this.scheduleFlush();
    }
  }

  flush(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    const storage = this.getStorage();
    if (!storage) return;
    const serialize = (pairs: Array<[string, ThreadReadingState]>) =>
      JSON.stringify({
        version: STORAGE_VERSION,
        entries: pairs.map(([key, state]) => [key, compactReadingState(state)]),
      } satisfies SerializedPayload);
    const allPairs = [...this.entries.entries()].filter(
      ([, state]) => Object.keys(compactReadingState(state)).length > 0,
    );
    try {
      if (allPairs.length === 0) {
        storage.removeItem(this.storageKey);
      } else {
        storage.setItem(this.storageKey, serialize(allPairs));
      }
    } catch {
      // Storage quota exceeded: drop older unpinned entries and retry once.
      const trimmed = allPairs.filter(([key], index) =>
        this.pinnedKeys.has(key) || index >= Math.floor(allPairs.length / 2),
      );
      try {
        storage.setItem(this.storageKey, serialize(trimmed));
      } catch {
        // Storage unavailable or still full; keep in-memory state intact.
      }
    }
  }

  clear(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.entries.clear();
    this.pinnedKeys.clear();
    this.hydrated = true;
    const storage = this.getStorage();
    if (!storage) return;
    try {
      storage.removeItem(this.storageKey);
    } catch {
      // Ignore storage errors.
    }
  }

  keys(): string[] {
    this.hydrate();
    return [...this.entries.keys()];
  }

  get size(): number {
    this.hydrate();
    return this.entries.size;
  }
}

export const threadReadingStateStore = new ThreadReadingStateStore();

export function peekThreadReadingState(key?: string): ThreadReadingState | undefined {
  return key ? threadReadingStateStore.peek(key) : undefined;
}

export function getThreadReadingState(key?: string): ThreadReadingState | undefined {
  return key ? threadReadingStateStore.get(key) : undefined;
}

export function getInitialThreadFollowTail(key?: string): boolean {
  return peekThreadReadingState(key)?.followingTail ?? true;
}

export function updateThreadReadingState(
  key: string,
  updater: (current: ThreadReadingState) => ThreadReadingState,
): ThreadReadingState {
  return threadReadingStateStore.update(key, updater);
}

export function setPinnedThreadReadingKeys(keys: Iterable<string>): void {
  threadReadingStateStore.setPinnedKeys(keys);
}

export function flushThreadReadingState(): void {
  threadReadingStateStore.flush();
}

export function clearThreadReadingState(): void {
  threadReadingStateStore.clear();
}

function roundOffset(px: number): number {
  return Math.round(px * 10) / 10;
}

/**
 * Capture a content-relative scroll anchor for the topmost visible message,
 * log item, or turn inside `container`. Returns `null` when the container is
 * not laid out (e.g. hidden tab) or empty.
 */
export function captureScrollAnchor(container: HTMLElement): ThreadScrollAnchor | null {
  const containerRect = container.getBoundingClientRect();
  if (container.clientHeight <= 0 || containerRect.height <= 0) {
    return null;
  }
  const turns = Array.from(
    container.querySelectorAll<HTMLElement>('[data-timeline-turn][data-turn-id]'),
  );
  if (turns.length === 0) {
    return null;
  }
  const topEdge = containerRect.top;
  const bottomEdge = containerRect.bottom;
  const turn =
    turns.find((node) => {
      const rect = node.getBoundingClientRect();
      return rect.height > 0 && rect.bottom > topEdge + 2;
    }) ?? turns[turns.length - 1]!;
  const turnId = turn.dataset.turnId;
  if (!turnId) {
    return null;
  }
  const candidates = Array.from(
    turn.querySelectorAll<HTMLElement>('[data-message-id], [data-log-item-id]'),
  );
  const visibleCandidate = candidates.find((node) => {
    const rect = node.getBoundingClientRect();
    return rect.height > 0 && rect.bottom > topEdge + 2 && rect.top <= bottomEdge;
  });
  if (visibleCandidate) {
    const rect = visibleCandidate.getBoundingClientRect();
    const offsetPx = roundOffset(topEdge - rect.top);
    const messageId = visibleCandidate.dataset.messageId;
    if (messageId) {
      return { turnId, messageId, offsetPx };
    }
    const itemId = visibleCandidate.dataset.logItemId;
    if (itemId) {
      return { turnId, itemId, offsetPx };
    }
  }
  const turnRect = turn.getBoundingClientRect();
  return {
    turnId,
    offsetPx: roundOffset(topEdge - turnRect.top),
  };
}

export interface ResolvedScrollAnchor {
  element: HTMLElement;
  /** True when the exact requested message/item/turn matched (not a coarser parent turn fallback). */
  exact: boolean;
}

export function findAnchorElement(
  container: HTMLElement,
  anchor: ThreadScrollAnchor,
): ResolvedScrollAnchor | null {
  const turns = Array.from(
    container.querySelectorAll<HTMLElement>('[data-timeline-turn][data-turn-id]'),
  );
  const turn = turns.find((node) => node.dataset.turnId === anchor.turnId);
  if (!turn) {
    return null;
  }
  if (anchor.messageId) {
    const message = Array.from(
      turn.querySelectorAll<HTMLElement>('[data-message-id]'),
    ).find((node) => node.dataset.messageId === anchor.messageId);
    if (message) {
      return { element: message, exact: true };
    }
    return { element: turn, exact: false };
  }
  if (anchor.itemId) {
    const item = Array.from(
      turn.querySelectorAll<HTMLElement>('[data-log-item-id]'),
    ).find((node) => node.dataset.logItemId === anchor.itemId);
    if (item) {
      return { element: item, exact: true };
    }
    return { element: turn, exact: false };
  }
  return { element: turn, exact: true };
}

/**
 * Nearest loaded turn when the saved anchor turn is no longer available after
 * exhausting earlier history: the oldest loaded turn (top of loaded history).
 */
export function findFallbackAnchorElement(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-timeline-turn][data-turn-id]');
}

export function computeAnchorScrollTop(
  container: HTMLElement,
  element: Element,
  anchor: ThreadScrollAnchor,
  exact = true,
): number {
  const containerRect = container.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  const offset = exact
    ? anchor.offsetPx
    : Math.max(0, Math.min(anchor.offsetPx, Math.max(0, elementRect.height - 40)));
  const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const target = container.scrollTop + (elementRect.top - containerRect.top) + offset;
  return Math.max(0, Math.min(maxScrollTop, target));
}

export function applyScrollAnchor(
  container: HTMLElement,
  element: Element,
  anchor: ThreadScrollAnchor,
  exact = true,
): number {
  const target = computeAnchorScrollTop(container, element, anchor, exact);
  container.scrollTop = target;
  return container.scrollTop;
}
