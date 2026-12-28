import { HarnessSwitchDivider } from './timeline/HarnessSwitchDivider';
import { TranscriptAgentProvider, transcriptAgentFor } from './graph-chat/TranscriptAgent';
import { translate, useI18n } from '../i18n';
import { mergeThreadHistoryItem } from '@pockymoe/shared';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare } from 'lucide-react';

import type {
  ThreadActionRequestDto,
  ThreadActivityNoteDto,
  ThreadHistoryItemDetailDto,
  ThreadHistoryItemDto,
  ThreadPendingSteerDto,
  ThreadTurnDto,
} from '@pockymoe/shared';
import { useAppShellNav } from '../app-shell/AppShellNavContext';
import { LongTextDialog } from './LongTextDialog';
import { PeerWorkGroup } from './timeline/PeerWorkGroup';
import { markSearchHits } from './timeline/searchHits';
import { aggregatePeerWorkTurn, groupPeerWorkTurns, isWakeEnvelope, peerTurnItems, peerWorkForTurn, peerWorkPreview, wakeAddedPrompts } from './timeline/peerWork';
import type { ThreadTimelineAdapter } from '../adapters';
import { GraphChatCompactMessageItem as CompactMessageItem } from './graph-chat/GraphChatCompactMessageItem';
import { TurnPromptContext } from './graph-chat/turnPrompts';
import { formatLongTimestamp } from './threadPresentation';
import {
  isRunningHistoryStatus,
  countTurnSteps,
  parseHookPromptText,
  type TimelineTurn,
} from './timeline/timelineItems';
import { AnsweredRequest } from './requests/AnsweredRequest';
import { answerItems } from './requests/answeredRequests';
import {
  buildActivityNoteAnchors,
  buildRequestEntryAnchors,
} from './timeline/timelineAnchors';
import {
  ActivityNoteSection,
  ActivityRequestEntrySection,
  RequestEntrySection,
  RequestEntrySectionForTurn,
} from './timeline/TimelineRequestCards';
import type { RespondToRequest } from './requests/PendingRequestCard';
import {
  HistoryItemRow,
  ThreadTurnRow,
} from './timeline/TimelineTurnRows';
import {
  buildSyntheticLiveTurn,
  findTurnTarget,
} from './timeline/timelineScroll';
import { useDeferredHistoryDetail } from './timeline/useDeferredHistoryDetail';
import { useTimelineScroll } from './timeline/useTimelineScroll';
import {
  peekThreadReadingState,
  threadReadingStateKey,
  updateThreadReadingState,
} from './timeline/readingState';
import { ThreadReadingStateContext } from './timeline/readingStateContext';
import { TranscriptLogContext, type TranscriptLogActions } from './timeline/TranscriptLog';
import { ThreadLinkContext } from './graph-chat/PromptEnvelope';
import { ScrollAnchorContext } from './timeline/scrollAnchor';
import { storySegments } from './timeline/activity';
import { HistoryGap } from './timeline/outline/HistoryGap';
import type { TurnGap } from './timeline/outline/outlineModel';
import { ThreadRefreshingBanner } from './ThreadOpeningIndicator';

const EMPTY_HARNESS_SWITCHES: ThreadHistoryItemDto[] = [];
// One value for "none": a new array on each render reads as new content, and new
// content scrolls a conversation that follows its end.
const NO_REQUESTS: ThreadActionRequestDto[] = [];
const NO_STEERS: ThreadPendingSteerDto[] = [];
const NO_NOTES: ThreadActivityNoteDto[] = [];
const NO_OPTIMISTIC_STEERS: NonNullable<ThreadTimelineProps['optimisticSteers']> = [];
/** Maximum operations fetched up front when auto-opening a long running turn. */
const RUNNING_TURN_INITIAL_TAIL = 30;

export interface ThreadTimelineProps {
  threadId?: string | undefined;
  /** Device + thread key (`${deviceId}:${threadId}`) used to isolate persisted reading state across devices. */
  stateKey?: string | undefined;
  harnessSwitches?: ThreadHistoryItemDto[] | undefined;
  turns: ThreadTurnDto[];
  totalTurnCount?: number;
  pendingRequests?: ThreadActionRequestDto[];
  activeTurnId?: string | null;
  threadRunning?: boolean;
  backgroundAgentCount?: number;
  renderTurnNotification?: ((turnId: string) => React.ReactNode) | undefined;
  renderDeliveries?: ((turnId: string | null) => React.ReactNode) | undefined;
  backendProgress?: { turnId: string; receivedAt: string } | null;
  livePlan?: {
    turnId: string;
    explanation: string | null;
    plan: Array<{ step: string; status: string }>;
    updatedAt?: string | null;
  } | null;
  /** The composer shows the running plan (`ThreadComposerProps.livePlan`). */
  planInComposer?: boolean;
  liveItems?: {
    turnId: string;
    items: ThreadHistoryItemDto[];
    updatedAt?: string | null;
  } | null;
  respondingRequestId?: string | null;
  onRespondToRequest?: RespondToRequest;
  liveOutput: string;
  scrollRequestKey?: number;
  /** `query` is marked in the message the search landed on. */
  /**
   * A message to open and bring into view: a search hit (its words marked) or a
   * quote's source (`onLand` gets the message, or null when only its turn showed).
   */
  searchTarget?: { turnId: string; itemId: string; key: number; query?: string; onLand?: (message: HTMLElement | null) => void };
  /** A prompt to go to (the outline): its turn's start, or the message itself.
      Unlike `searchTarget` it opens nothing. */
  jumpTarget?: { turnId: string; itemId: string | null; key: number };
  /** Turns not loaded between two loaded ones, by the turn after them. */
  turnGaps?: ReadonlyMap<string, TurnGap>;
  /** Each turn's place in the whole conversation, from 0; turns may be missing here. */
  turnIndex?: ReadonlyMap<string, number>;
  /** Loads turns into the gap before `turnId`, from its upper or lower end. */
  onLoadTurnGap?: (turnId: string, from: 'above' | 'below') => Promise<void>;
  /** Drawn over the conversation's left margin (the outline's ticks). */
  outlineRail?: React.ReactNode;
  previousTurnScrollRequestKey?: number;
  nextTurnScrollRequestKey?: number;
  bottomSpacer?: number;
  contentBottomSpacer?: number;
  className?: string;
  onTailVisibilityChange?: (isVisible: boolean) => void;
  onPreviousTurnAvailabilityChange?: (available: boolean) => void;
  onNextTurnAvailabilityChange?: (available: boolean) => void;
  loadingEarlier?: boolean;
  onLoadEarlier?: () => void;
  ephemeralUserNote?: string | null;
  activityNotes?: ThreadActivityNoteDto[];
  pendingSteers?: ThreadPendingSteerDto[];
  optimisticSteers?: Array<{
    id: string;
    clientRequestId: string;
    turnId: string;
    prompt: string;
    createdAt: string;
    status: 'steering' | 'accepted';
    /** Queued after the turn: shown under Queued, not in the conversation. */
    delivery?: 'steer' | 'continuation';
  }>;
  optimisticTurn?: TimelineTurn | null;
  onLoadHistoryItemDetail?: (
    itemId: string,
  ) => Promise<ThreadHistoryItemDetailDto> | ThreadHistoryItemDetailDto;
  onLoadTurnDetail?: (
    turnId: string,
    options?: { tail?: number },
  ) => Promise<ThreadTurnDto> | ThreadTurnDto;
  /** True while displaying a cached thread snapshot before fresh detail lands. */
  detailRefreshing?: boolean;
  onOpenThread?: (threadId: string) => void;
  onSelectArtifact?: (input: {
    item: ThreadHistoryItemDto & { kind: 'artifact' };
    artifact: NonNullable<ThreadHistoryItemDto['artifact']>;
  }) => void;
  onSelectHistoryItemDetail?: (input: {
    item: ThreadHistoryItemDto;
    detail: ThreadHistoryItemDetailDto;
  }) => void;
  adapter?: ThreadTimelineAdapter | undefined;
  describeHandoffModel?: ((agentId: string, model: string) => string | undefined) | undefined;
  autoCollapseCompletedTurns?: boolean;
}

function isTerminalTurnStatus(status: TimelineTurn['status']) {
  return status === 'completed' || status === 'failed' || status === 'interrupted';
}

function latestTimestamp(...timestamps: Array<string | null | undefined>) {
  let latest: { timestamp: string; millis: number } | null = null;
  for (const timestamp of timestamps) {
    if (!timestamp) {
      continue;
    }
    const millis = Date.parse(timestamp);
    if (Number.isFinite(millis) && (!latest || millis > latest.millis)) {
      latest = { timestamp, millis };
    }
  }
  return latest?.timestamp ?? null;
}

/**
 * A steered prompt is part of its turn once delivered: the Supervisor writes its
 * `steer:` history item in the same step that marks the row a steer. Place it
 * there at once, as that item, rather than in a separate bubble below the
 * conversation that moves into the turn when history next refreshes.
 */
function withDeliveredSteers(turns: ThreadTurnDto[], steers: ThreadPendingSteerDto[]) {
  const delivered = steers.filter((steer) => steer.delivery === 'steer' && steer.turnId);
  if (delivered.length === 0) return turns;
  let changed = false;
  const next = turns.map((turn) => {
    const missing = delivered.filter((steer) => steer.turnId === turn.id
      && !turn.items.some((item) => item.id === `steer:${steer.id}`));
    if (missing.length === 0) return turn;
    changed = true;
    return {
      ...turn,
      items: [
        ...turn.items,
        ...missing.map((steer): ThreadHistoryItemDto => ({
          id: `steer:${steer.id}`,
          kind: 'userMessage',
          text: steer.prompt,
          createdAt: steer.createdAt,
          sourceTurnId: turn.id,
          origin: 'user',
          ...(steer.sender ? { sender: steer.sender } : {}),
        })),
      ],
    };
  });
  return changed ? next : turns;
}

function mergeOptimisticTurnItems(
  turn: TimelineTurn,
  optimisticTurn: TimelineTurn | null,
) {
  if (!optimisticTurn || optimisticTurn.id !== turn.id || optimisticTurn.items.length === 0) {
    return turn;
  }

  const materializedItemIds = new Set(turn.items.map((item) => item.id));
  const optimisticOnlyItems = optimisticTurn.items.filter(
    (item) => !materializedItemIds.has(item.id),
  );

  if (optimisticOnlyItems.length === 0) {
    return turn;
  }

  return {
    ...turn,
    items: [...optimisticOnlyItems, ...turn.items],
  };
}

/**
 * How many of a working turn's deferred operations this view holds, from its
 * loaded detail and its live events. A summary counts every item except the
 * messages and native wait notices it carries itself (`deferredItemCount`).
 */
function knownDeferredItemCount(
  loaded: ThreadTurnDto | undefined,
  live: readonly ThreadHistoryItemDto[] | null | undefined,
) {
  const ids = new Set<string>();
  for (const item of [...(loaded?.items ?? []), ...(live ?? [])]) {
    if (item.kind === 'userMessage' || item.kind === 'agentMessage'
      || item.origin === 'nativeBackgroundWait' || item.origin === 'nativeTaskNotification') continue;
    ids.add(item.id);
  }
  return ids.size;
}

function coversSummaryTurnItems(
  summary: ThreadTurnDto,
  loaded: ThreadTurnDto,
  live: readonly ThreadHistoryItemDto[] | null | undefined,
  fullRequested = false,
) {
  const reported = summary.deferredItemCount ?? 0;
  if (fullRequested && loaded.earlierItemCount && loaded.earlierItemCount > 0) {
    return false;
  }
  if (!loaded.earlierItemCount) {
    return knownDeferredItemCount(loaded, live) >= reported;
  }
  const ids = new Set<string>();
  for (const item of loaded.items) ids.add(item.id);
  for (const item of live ?? []) ids.add(item.id);
  return ids.size + loaded.earlierItemCount >= summary.items.length + reported;
}

function mergeLoadedAndSummaryTurnItems(
  loadedTurn: ThreadTurnDto | undefined,
  summaryTurn: ThreadTurnDto,
): ThreadHistoryItemDto[] {
  if (!loadedTurn) return summaryTurn.items;
  const mergedItems = new Map(loadedTurn.items.map((item) => [item.id, item]));
  if (loadedTurn.earlierItemCount && loadedTurn.earlierItemCount > 0) {
    // When loadedTurn is a bounded tail slice, summaryTurn.items may still carry
    // earlier narration items from before the tail window. Never append those
    // pre-window items after loadedTurn's newer items; only update items inside
    // the loaded window or append genuinely newer items that follow it.
    let lastSharedIdx = -1;
    for (let i = 0; i < summaryTurn.items.length; i += 1) {
      const item = summaryTurn.items[i]!;
      if (item.kind !== 'userMessage' && mergedItems.has(item.id)) {
        lastSharedIdx = i;
      }
    }
    const lastLoadedTs = loadedTurn.items.reduce<number>((max, item) => {
      if (item.kind === 'userMessage') return max;
      const ts = Date.parse(item.createdAt ?? '');
      return Number.isFinite(ts) ? Math.max(max, ts) : max;
    }, Number.NEGATIVE_INFINITY);
    for (let i = 0; i < summaryTurn.items.length; i += 1) {
      const item = summaryTurn.items[i]!;
      const existing = mergedItems.get(item.id);
      if (existing) {
        mergedItems.set(item.id, mergeThreadHistoryItem(existing, item));
        continue;
      }
      if (item.kind === 'userMessage') {
        mergedItems.set(item.id, item);
        continue;
      }
      if (lastSharedIdx >= 0) {
        if (i > lastSharedIdx) {
          mergedItems.set(item.id, item);
        }
      } else {
        const ts = Date.parse(item.createdAt ?? '');
        if (!Number.isFinite(lastLoadedTs) || (Number.isFinite(ts) && ts >= lastLoadedTs)) {
          mergedItems.set(item.id, item);
        }
      }
    }
    return [...mergedItems.values()];
  }
  for (const item of summaryTurn.items) {
    mergedItems.set(item.id, mergeThreadHistoryItem(mergedItems.get(item.id), item));
  }
  return [...mergedItems.values()];
}

type FoldChoicesUpdate = Record<string, boolean> | ((current: Record<string, boolean>) => Record<string, boolean>);

function ThreadTimelineComponent({
  threadId,
  stateKey,
  turns: loadedTurns,
  totalTurnCount,
  pendingRequests = NO_REQUESTS,
  activeTurnId = null,
  threadRunning = false,
  backgroundAgentCount = 0,
  renderTurnNotification,
  renderDeliveries,
  pendingSteers = NO_STEERS,
  livePlan = null,
  planInComposer = false,
  liveItems = null,
  backendProgress = null,
  respondingRequestId = null,
  onRespondToRequest,
  liveOutput,
  scrollRequestKey = 0,
  searchTarget,
  jumpTarget,
  turnGaps,
  turnIndex,
  onLoadTurnGap,
  outlineRail,
  previousTurnScrollRequestKey = 0,
  nextTurnScrollRequestKey = 0,
  bottomSpacer = 0,
  contentBottomSpacer = 0,
  className = '',
  onTailVisibilityChange,
  onPreviousTurnAvailabilityChange,
  onNextTurnAvailabilityChange,
  loadingEarlier = false,
  onLoadEarlier,
  ephemeralUserNote = null,
  activityNotes = NO_NOTES,
  optimisticSteers = NO_OPTIMISTIC_STEERS,
  optimisticTurn = null,
  onLoadHistoryItemDetail,
  onLoadTurnDetail,
  detailRefreshing = false,
  onOpenThread,
  onSelectArtifact,
  onSelectHistoryItemDetail,
  adapter,
  harnessSwitches = EMPTY_HARNESS_SWITCHES,
  autoCollapseCompletedTurns,
  describeHandoffModel,
}: ThreadTimelineProps) {
  const { locale: i18nLocale } = useI18n();
  const turns = useMemo(() => withDeliveredSteers(loadedTurns, pendingSteers), [loadedTurns, pendingSteers]);
  const shellNav = useAppShellNav();
  const effectiveAutoCollapseCompletedTurns =
    autoCollapseCompletedTurns ??
    shellNav?.autoCollapseCompletedTurns ??
    false;
  const effectiveStateKey = stateKey ?? threadReadingStateKey(threadId);
  const readingStateContextValue = useMemo(
    () => ({ stateKey: effectiveStateKey }),
    [effectiveStateKey],
  );
  // The reader's choices belong to one device+thread; another starts from its own.
  const [folds, setFolds] = useState(() => ({
    key: effectiveStateKey,
    choices: peekThreadReadingState(effectiveStateKey)?.collapsedTurns ?? {},
  }));
  const foldKeyRef = useRef(effectiveStateKey);
  foldKeyRef.current = effectiveStateKey;
  const collapsedTurnOverrides = useMemo(
    () =>
      folds.key === effectiveStateKey
        ? folds.choices
        : (peekThreadReadingState(effectiveStateKey)?.collapsedTurns ?? {}),
    [effectiveStateKey, folds],
  );
  const setCollapsedTurnOverrides = useCallback((update: FoldChoicesUpdate) => {
    setFolds(current => {
      const owner = foldKeyRef.current;
      const base =
        current.key === owner
          ? current.choices
          : (peekThreadReadingState(owner)?.collapsedTurns ?? {});
      const choices = typeof update === 'function' ? update(base) : update;
      if (owner) {
        updateThreadReadingState(owner, (state) => ({
          ...state,
          collapsedTurns: choices,
        }));
      }
      return { key: owner, choices };
    });
  }, []);
  const [cancelingSteerIds, setCancelingSteerIds] = useState<Set<string>>(
    () => new Set(),
  );
  const navigationTargetRef = useRef<string | null>(null);
  const pendingPreviousNavigationRef = useRef(false);
  const navigationResetRef = useRef({ key: effectiveStateKey, scrollRequestKey, searchKey: searchTarget?.key });
  const handledNavigationRef = useRef({ previous: previousTurnScrollRequestKey, next: nextTurnScrollRequestKey });
  const lastSearchKeyRef = useRef<number | null>(null);
  const loadHistoryItemDetail =
    adapter?.onLoadHistoryItemDetail ?? onLoadHistoryItemDetail;
  const loadTurnDetail = adapter?.onLoadTurnDetail ?? onLoadTurnDetail;
  const [loadedTurnDetails, setLoadedTurnDetails] = useState<
    Record<string, ThreadTurnDto>
  >({});
  const [loadingTurnDetailIds, setLoadingTurnDetailIds] = useState<Set<string>>(
    () => new Set(),
  );
  // The summary's deferred count at a working turn's last automatic detail read.
  const turnDetailRequestedAtRef = useRef<Record<string, number | undefined>>({});
  // Turns for which the reader explicitly requested all earlier steps (no tail limit).
  const initialFullTurns = peekThreadReadingState(effectiveStateKey)?.fullTurnRequested ?? [];
  const fullTurnRequestedRef = useRef<Set<string>>(new Set(initialFullTurns));
  const [fullTurnRequestedIds, setFullTurnRequestedIds] = useState<Set<string>>(
    () => new Set(initialFullTurns),
  );
  // A turn's last live operations outlive it until its summary carries them,
  // so its work folds into the work line instead of vanishing first.
  const [endedLiveItems, setEndedLiveItems] = useState<{ turnId: string; items: ThreadHistoryItemDto[] } | null>(null);
  if (liveItems?.items.length && endedLiveItems?.items !== liveItems.items) {
    setEndedLiveItems({ turnId: liveItems.turnId, items: liveItems.items });
  }
  const [turnDetailErrors, setTurnDetailErrors] = useState<
    Record<string, string | undefined>
  >({});
  const openLinkedThread = adapter?.onOpenLinkedThread;
  // A search result opens its turn once; folding it again afterwards sticks, even
  // while a running thread keeps refreshing its turns.
  const openedSearchKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (!searchTarget || openedSearchKeyRef.current === searchTarget.key || !turns.some(turn => turn.id === searchTarget.turnId)) return;
    openedSearchKeyRef.current = searchTarget.key;
    const parent = groupPeerWorkTurns(turns, new Set(harnessSwitches.map(entry => entry.afterTurnId).filter((id): id is string => Boolean(id)))).find(group => group.continuations.some(turn => turn.id === searchTarget.turnId));
    setCollapsedTurnOverrides(current => ({ ...current, [searchTarget.turnId]: false, ...(parent ? { [parent.turn.id]: false } : {}) }));
  }, [searchTarget, turns, harnessSwitches, setCollapsedTurnOverrides]);
  const {
    expandedText,
    openExpandedText: handleOpenExpandedText,
    openCommandDetail: handleOpenCommandDetail,
    openToolCallDetail: handleOpenToolCallDetail,
    openDeferredHistoryItemDetail: handleOpenDeferredHistoryItemDetail,
    closeExpandedText,
  } = useDeferredHistoryDetail({
    loadHistoryItemDetail,
    onSelectHistoryItemDetail,
  });
  const {
    scrollContainerRef,
    scrollContentRef,
    tailSentinelRef,
    topSentinelRef,
    handleScroll,
    handleWheel,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    preserveScrollPositionForResize,
    holdAnchorNow,
    holdReply,
    holdWhileLoading,
    releaseAnchor,
    serverManagedHistory,
    effectiveTotalTurnCount,
    startIndex,
    visibleTurnAbsoluteOffset,
    hiddenCount,
    showLoadAll,
    handleLoadEarlierClick,
    handleLoadAllClick,
  } = useTimelineScroll({
    threadId,
    stateKey: effectiveStateKey,
    hasPendingSearchTarget: Boolean(searchTarget && lastSearchKeyRef.current !== searchTarget.key),
    loadingTurnDetailIds,
    turnsLength: turns.length,
    totalTurnCount,
    loadingEarlier,
    onLoadEarlier,
    scrollRequestKey,
    bottomSpacer,
    onTailVisibilityChange,
    contentRevisionInputs: [
      harnessSwitches,
      turns,
      pendingRequests,
      pendingSteers,
      optimisticSteers,
      liveOutput,
      livePlan,
      liveItems,
      optimisticTurn,
      activityNotes,
      ephemeralUserNote,
      bottomSpacer,
      // The composer floats over the end: as it grows, the end moves up with it.
      contentBottomSpacer,
    ],
  });
  const transcriptLogActions = useMemo<TranscriptLogActions>(() => ({
    loadDetail: loadHistoryItemDetail,
    workspaceRoot: adapter?.workspaceRootPath,
    openText: handleOpenExpandedText,
    anchor: preserveScrollPositionForResize,
    retryPrompt: adapter?.onRetryPrompt,
    fileChanges: adapter?.fileChanges,
  }), [adapter?.fileChanges, loadHistoryItemDetail, adapter?.workspaceRootPath, adapter?.onRetryPrompt, handleOpenExpandedText, preserveScrollPositionForResize]);
  const scrollAnchor = useMemo(() => ({ hold: holdAnchorNow, holdReply }), [holdAnchorNow, holdReply]);
  const openThreadLink = onOpenThread ?? adapter?.onOpenLinkedThread;
  const threadLinks = useMemo(() => ({
    ...(adapter?.getThreadHref ? { href: adapter.getThreadHref } : {}),
    ...(openThreadLink ? { open: openThreadLink } : {}),
    ...(adapter?.describeThread ? { describe: adapter.describeThread } : {}),
  }), [adapter?.getThreadHref, adapter?.describeThread, openThreadLink]);
  useEffect(() => {
    // A composer floating over the transcript hides its bottom; sticky controls
    // (an opened message's "Show less") stop above it, and above the turn strip
    // on its top edge only where the strip is actually under them.
    const container = scrollContainerRef.current;
    const composer = container?.closest('.thread-graph-chat-panel')?.querySelector<HTMLElement>(':scope > .thread-graph-composer-host');
    if (!container || typeof ResizeObserver === 'undefined') return;
    // The composer's own box, not its host: the host also holds the strip,
    // marks and queued prompts above it, and a padding that varies.
    const promptBox = () => composer?.querySelector<HTMLElement>('form[data-composer-layout]') ?? composer;
    // What may stand above the composer where a toggle is: it stops above those.
    const OBSTACLES = '.thread-jump-nav, .thread-composer-error-tag > *, .thread-composer-pending-queue, .thread-pane-switch';
    const placeToggles = () => {
      const expanded = container.querySelectorAll<HTMLElement>('.thread-graph-show-more[aria-expanded="true"]');
      if (!expanded.length) return;
      const bottom = container.getBoundingClientRect().bottom;
      const top = promptBox()?.getBoundingClientRect().top ?? bottom;
      const obstacles = [...(composer?.querySelectorAll<HTMLElement>(OBSTACLES) ?? [])]
        .map((element) => element.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0 && box.top < top);
      const positions = Array.from(expanded, toggle => {
        const box = toggle.getBoundingClientRect();
        const above = obstacles.filter((other) => box.left < other.right && box.right > other.left).reduce((highest, other) => Math.min(highest, other.top), top);
        return { toggle, inset: Math.max(0, Math.round(bottom - above)) };
      });
      for (const { toggle, inset } of positions) toggle.style.setProperty('--sticky-inset', `${inset}px`);
    };
    placeToggles();
    const observer = new ResizeObserver(placeToggles);
    observer.observe(container);
    if (composer) observer.observe(composer);
    const navigation = composer?.querySelector('.thread-jump-nav');
    if (navigation) observer.observe(navigation);
    // Opening a message, or switching hands (the strip changes sides).
    const toggles = new MutationObserver(placeToggles);
    toggles.observe(container, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
    const workbench = container.closest('.matter-workbench');
    if (workbench) toggles.observe(workbench, { attributes: true, attributeFilter: ['class'] });
    return () => { observer.disconnect(); toggles.disconnect(); };
  }, [bottomSpacer, scrollContainerRef]);



  useEffect(() => {
    setLoadedTurnDetails({});
    turnDetailRequestedAtRef.current = {};
    const savedFull = peekThreadReadingState(effectiveStateKey)?.fullTurnRequested ?? [];
    fullTurnRequestedRef.current = new Set(savedFull);
    setFullTurnRequestedIds(new Set(savedFull));
    setEndedLiveItems(null);
    setLoadingTurnDetailIds(new Set());
    setTurnDetailErrors({});
  }, [effectiveStateKey]);

  useEffect(() => {
    if (!searchTarget || lastSearchKeyRef.current === searchTarget.key || collapsedTurnOverrides[searchTarget.turnId] !== false) return;
    preserveScrollPositionForResize();
    // The opened turn mounts its work over a few frames (and its detail may
    // still be loading): look for the message each frame for a moment instead
    // of landing on the turn's start and letting the work push the hit away.
    const deadline = performance.now() + 1500;
    let frame = 0;
    const land = () => {
      const container = scrollContainerRef.current;
      const turn = Array.from(container?.querySelectorAll<HTMLElement>('[data-turn-id]') ?? []).find(node => node.dataset.turnId === searchTarget.turnId);
      const message = Array.from(turn?.querySelectorAll<HTMLElement>('[data-message-id]') ?? []).find(node => node.dataset.messageId === searchTarget.itemId);
      // A folded turn's work arrives after it opens: wait for the message (this
      // runs again when the turn's detail lands) instead of landing on the
      // turn's start and letting the loaded work push the hit off screen.
      const loadedTurn = loadedTurnDetails[searchTarget.turnId] ?? turns.find(candidate => candidate.id === searchTarget.turnId);
      if (!message && !turnDetailErrors[searchTarget.turnId] && (loadingTurnDetailIds.has(searchTarget.turnId) || loadedTurn?.hasDeferredItems)) return;
      if (!message && performance.now() < deadline) { frame = requestAnimationFrame(land); return; }
      const target = message ?? turn;
      if (!container || !target) return;
      // The open turn's work line rides at the top; land below it, not under it.
      const workLine = turn?.querySelector('.thread-worked-toggle[aria-expanded="true"]')?.closest<HTMLElement>('.thread-graph-worked-summary');
      const covered = workLine && workLine.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING ? workLine.getBoundingClientRect().height : 0;
      const top = container.scrollTop + target.getBoundingClientRect().top - container.getBoundingClientRect().top - 24 - covered;
      // Still unfolding (the page is not yet tall enough to bring the hit up): wait a frame.
      if (top > container.scrollHeight - container.clientHeight + 1 && performance.now() < deadline) { frame = requestAnimationFrame(land); return; }
      lastSearchKeyRef.current = searchTarget.key;
      container.scrollTo({ top, behavior: 'instant' });
      target.animate([{ backgroundColor: 'var(--theme-accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 1400 });
      searchTarget.onLand?.(message ?? null);
      // A long message may hold the words far below its start: bring the first into view.
      if (searchTarget.query) markSearchHits(target, searchTarget.query, (first) => {
        const hit = first.getBoundingClientRect();
        const view = container.getBoundingClientRect();
        const top = view.top + 24 + covered;
        if (hit.top >= top && hit.bottom <= view.bottom - 96) return;
        container.scrollTo({ top: container.scrollTop + hit.top - top - Math.max(0, (view.bottom - top) / 4), behavior: 'instant' });
      });
      // Whatever still settles above (opening rows, images) keeps the hit in place.
      preserveScrollPositionForResize(target);
    };
    frame = requestAnimationFrame(land);
    return () => cancelAnimationFrame(frame);
  }, [searchTarget, collapsedTurnOverrides, preserveScrollPositionForResize, turns, loadedTurnDetails, loadingTurnDetailIds, turnDetailErrors]);

  const handleToggleCollapse = useCallback((
    turn: TimelineTurn,
    currentCollapsed: boolean,
    loadDetails = false,
  ) => {
    preserveScrollPositionForResize();
    // With turns kept open, a folded summary opens as its narration; only a run
    // the reader opens loads the turn's operations.
    if (currentCollapsed && !loadDetails && !effectiveAutoCollapseCompletedTurns && isTerminalTurnStatus(turn.status) && storySegments(turn)) {
      setCollapsedTurnOverrides((current) => ({ ...current, [turn.id]: false }));
      return;
    }
    if (
      !currentCollapsed ||
      (!turn.hasDeferredItems && !peerWorkForTurn(loadedTurnDetails[turn.id] ?? turn)?.messages.some(message => message.text === undefined)) ||
      !loadTurnDetail ||
      (loadedTurnDetails[turn.id] && isTerminalTurnStatus(loadedTurnDetails[turn.id]!.status)
        && loadedTurnDetails[turn.id]!.status === turn.status)
    ) {
      setCollapsedTurnOverrides((current) => ({
        ...current,
        [turn.id]: !currentCollapsed,
      }));
      return;
    }

    fetchTurnDetail(turn, true);
  }, [effectiveAutoCollapseCompletedTurns, loadTurnDetail, loadedTurnDetails, loadingTurnDetailIds, preserveScrollPositionForResize, setCollapsedTurnOverrides]);

  // A turn's full history, for opening it (`open`) or for one stretch of its work
  // while the rest of the turn stays folded.
  function fetchTurnDetail(turn: TimelineTurn, open: boolean) {
    if (!loadTurnDetail || loadingTurnDetailIds.has(turn.id)) {
      return;
    }

    setLoadingTurnDetailIds((current) => new Set(current).add(turn.id));
    setTurnDetailErrors((current) => ({ ...current, [turn.id]: undefined }));
    void Promise.resolve(loadTurnDetail(turn.id))
      .then((loadedTurn) => {
        if (loadedTurn.id !== turn.id) {
          throw new Error(translate("chat.loadedTurnDetailDidNotMatchThe"));
        }
        setLoadedTurnDetails((current) => ({
          ...current,
          [turn.id]: loadedTurn,
        }));
        if (open) setCollapsedTurnOverrides((current) => ({
          ...current,
          [turn.id]: false,
        }));
      })
      .catch((caught: unknown) => {
        setTurnDetailErrors((current) => ({
          ...current,
          [turn.id]:
            caught instanceof Error
              ? caught.message
              : translate("chat.unableToLoadCompleteTurnHistory"),
        }));
      })
      .finally(() => {
        setLoadingTurnDetailIds((current) => {
          const next = new Set(current);
          next.delete(turn.id);
          return next;
        });
      });
  }
  const handleLoadTurnItems = useCallback((turn: TimelineTurn) => {
    if (!turn.hasDeferredItems || loadedTurnDetails[turn.id]) return;
    fetchTurnDetail(turn, false);
  }, [loadTurnDetail, loadedTurnDetails, loadingTurnDetailIds]);

  const handleLoadFullTurnItems = useCallback((turn: TimelineTurn) => {
    fullTurnRequestedRef.current.add(turn.id);
    if (foldKeyRef.current) {
      const owner = foldKeyRef.current;
      updateThreadReadingState(owner, (state) =>
        state.fullTurnRequested.includes(turn.id)
          ? state
          : { ...state, fullTurnRequested: [...state.fullTurnRequested, turn.id] },
      );
    }
    setFullTurnRequestedIds((current) => {
      if (current.has(turn.id)) return current;
      const next = new Set(current);
      next.add(turn.id);
      return next;
    });
    fetchTurnDetail(turn, false);
  }, [loadTurnDetail, loadingTurnDetailIds]);

  useEffect(() => {
    if (!loadTurnDetail || detailRefreshing) return;
    // Restore deferred operations for completed turns the reader left unfolded
    // (or with an opened narration stretch/run) when returning to a thread tab.
    const saved = peekThreadReadingState(effectiveStateKey);
    const savedStretches = saved?.openStretches;
    const savedOpenRunBefore = saved?.openRunBefore;
    for (const turn of turns) {
      if (
        !isTerminalTurnStatus(turn.status) ||
        !turn.hasDeferredItems ||
        loadedTurnDetails[turn.id] ||
        loadingTurnDetailIds.has(turn.id) ||
        turnDetailErrors[turn.id]
      ) {
        continue;
      }
      const explicitlyExpanded = collapsedTurnOverrides[turn.id] === false;
      const needsWorkForUnfoldedTurn =
        explicitlyExpanded &&
        (effectiveAutoCollapseCompletedTurns ||
          !storySegments(turn) ||
          savedOpenRunBefore?.[turn.id] !== undefined);
      const hasOpenStretch = Boolean(savedStretches?.[turn.id]?.length);
      if (!needsWorkForUnfoldedTurn && !hasOpenStretch) continue;
      fetchTurnDetail(turn, false);
    }
  }, [
    turns,
    loadTurnDetail,
    detailRefreshing,
    loadedTurnDetails,
    loadingTurnDetailIds,
    turnDetailErrors,
    collapsedTurnOverrides,
    effectiveAutoCollapseCompletedTurns,
    effectiveStateKey,
  ]);

  useEffect(() => {
    if (!loadTurnDetail) return;
    // Finish an expanded live history with the authoritative final operation
    // states. Collapsed turns never trigger this additional request.
    for (const turn of turns) {
      const loaded = loadedTurnDetails[turn.id];
      if (collapsedTurnOverrides[turn.id] !== false || !loaded ||
          loaded.status !== 'inProgress' || !isTerminalTurnStatus(turn.status) ||
          loadingTurnDetailIds.has(turn.id) || turnDetailErrors[turn.id]) continue;
      setLoadingTurnDetailIds((current) => new Set(current).add(turn.id));
      void Promise.resolve().then(() => loadTurnDetail(turn.id)).then((detail) => {
        if (detail.id !== turn.id) throw new Error(translate("chat.loadedTurnDetailDidNotMatchThe"));
        setLoadedTurnDetails((current) => ({ ...current, [turn.id]: detail }));
      }).catch((error: unknown) => {
        setTurnDetailErrors((current) => ({ ...current, [turn.id]: error instanceof Error ? error.message : translate("chat.unableToLoadCompleteTurnHistory") }));
      }).finally(() => {
        setLoadingTurnDetailIds((current) => { const next = new Set(current); next.delete(turn.id); return next; });
      });
    }
  }, [turns, loadTurnDetail, loadedTurnDetails, collapsedTurnOverrides, loadingTurnDetailIds, turnDetailErrors]);

  useEffect(() => {
    if (!loadTurnDetail || detailRefreshing) return;
    // A working turn reads open, so it loads what its summary deferred. Live
    // events add later operations; when a summary reports more than the detail
    // and those events hold (events missed while the connection was down or the
    // tab was suspended), it reads the detail again, once per reported count.
    // Wait until fresh summary arrives before auto-fetching, and fetch only the
    // latest tail up front for long running turns (earlier steps load on demand).
    for (const turn of turns) {
      if (turn.status !== 'inProgress' || !turn.hasDeferredItems || collapsedTurnOverrides[turn.id] === true ||
          loadingTurnDetailIds.has(turn.id)) continue;
      const loaded = loadedTurnDetails[turn.id];
      const reported = turn.deferredItemCount ?? 0;
      const liveForTurn = liveItems?.turnId === turn.id ? liveItems.items : null;
      const fullRequested = fullTurnRequestedIds.has(turn.id);
      const needsFullUpgrade = Boolean(fullRequested && loaded?.earlierItemCount);
      if (loaded && coversSummaryTurnItems(turn, loaded, liveForTurn, fullRequested)) continue;
      if (!needsFullUpgrade && (loaded || turnDetailErrors[turn.id]) && turnDetailRequestedAtRef.current[turn.id] === reported) continue;
      turnDetailRequestedAtRef.current[turn.id] = reported;
      const tail = !fullRequested && reported > RUNNING_TURN_INITIAL_TAIL
        ? RUNNING_TURN_INITIAL_TAIL
        : undefined;
      setLoadingTurnDetailIds((current) => new Set(current).add(turn.id));
      void Promise.resolve().then(() => (tail ? loadTurnDetail(turn.id, { tail }) : loadTurnDetail(turn.id))).then((detail) => {
        if (detail.id !== turn.id) throw new Error(translate("chat.loadedTurnDetailDidNotMatchThe"));
        setLoadedTurnDetails((current) => {
          const existing = current[turn.id];
          if (tail && fullTurnRequestedRef.current.has(turn.id) && existing && !existing.earlierItemCount) {
            return current;
          }
          return { ...current, [turn.id]: detail };
        });
        setTurnDetailErrors((current) => current[turn.id] ? { ...current, [turn.id]: undefined } : current);
      }).catch((error: unknown) => {
        setTurnDetailErrors((current) => ({ ...current, [turn.id]: error instanceof Error ? error.message : translate("chat.unableToLoadCompleteTurnHistory") }));
      }).finally(() => {
        setLoadingTurnDetailIds((current) => { const next = new Set(current); next.delete(turn.id); return next; });
      });
    }
  }, [turns, liveItems, loadTurnDetail, detailRefreshing, loadedTurnDetails, collapsedTurnOverrides, loadingTurnDetailIds, turnDetailErrors, fullTurnRequestedIds]);

  const collapsedStateForTurn = useCallback((
    turn: TimelineTurn,
    input: {
      forceActive: boolean;
      hasLiveActivity: boolean;
    },
  ) => {
    const override = collapsedTurnOverrides[turn.id];
    if (override !== undefined) {
      return override;
    }
    if (!effectiveAutoCollapseCompletedTurns && isTerminalTurnStatus(turn.status) && storySegments(turn)) {
      return false;
    }

    // A working turn stays open, its latest work unfolded; once finished it folds
    // into its work line.
    if (turn.status === 'inProgress' || turn.status === 'sending' || input.forceActive) {
      return false;
    }
    return Boolean(
      turn.hasDeferredItems ||
        (effectiveAutoCollapseCompletedTurns &&
          isTerminalTurnStatus(turn.status) &&
          !input.hasLiveActivity),
    );
  }, [collapsedTurnOverrides, effectiveAutoCollapseCompletedTurns]);

  const visibleTurns = serverManagedHistory ? turns : turns.slice(startIndex);
  const optimisticAbsoluteIndex = effectiveTotalTurnCount + 1;
  const forceLatestTurnActive =
    threadRunning &&
    (
      !activeTurnId ||
      (
        !visibleTurns.some((turn) => turn.id === activeTurnId) &&
        optimisticTurn?.id !== activeTurnId
      )
    );
  const latestVisibleTurnId =
    optimisticTurn?.id ?? visibleTurns.at(-1)?.id ?? null;
  const shouldForceLatestVisibleTurnActive =
    forceLatestTurnActive && latestVisibleTurnId !== null;
  const liveItemsAttachedToVisibleTurn =
    !!liveItems &&
    (visibleTurns.some((turn) => turn.id === liveItems.turnId) ||
      optimisticTurn?.id === liveItems.turnId);
  const liveItemsTargetTurnId =
    liveItems && liveItemsAttachedToVisibleTurn
      ? liveItems.turnId
      : liveItems && shouldForceLatestVisibleTurnActive
        ? latestVisibleTurnId
        : null;
  const optimisticLiveItems =
    optimisticTurn && liveItemsTargetTurnId === optimisticTurn.id
      ? liveItems?.items ?? null
      : null;
  const hasStructuredLiveItems = (liveItems?.items.length ?? 0) > 0;
  const unattachedLiveItems =
    liveItems && liveItemsTargetTurnId === null ? liveItems.items : null;
  const unattachedLiveTurn = useMemo(
    () =>
      liveItems && liveItemsTargetTurnId === null && liveItems.items.length > 0
        ? buildSyntheticLiveTurn(liveItems.turnId, liveItems.items)
        : null,
    [liveItems, liveItemsTargetTurnId],
  );
  const unattachedLiveTurnIndex = Math.max(
    1,
    effectiveTotalTurnCount + (optimisticTurn ? 1 : 0),
  );
  const liveOutputAttachedToOptimisticTurn =
    !!liveOutput &&
    !!optimisticTurn &&
    optimisticTurn.status !== 'failed' &&
    !optimisticLiveItems;
  const liveOutputTargetTurnId =
    liveOutput && visibleTurns.length > 0
      ? (
          activeTurnId && visibleTurns.some((turn) => turn.id === activeTurnId)
            ? activeTurnId
            : visibleTurns.findLast((turn) => isRunningHistoryStatus(turn.status))?.id ??
              (shouldForceLatestVisibleTurnActive ? latestVisibleTurnId : null)
        )
      : null;
  const liveOutputAttachedToVisibleTurn = Boolean(liveOutputTargetTurnId);
  const liveOutputActivityAt = useMemo(
    () => (liveOutput ? new Date().toISOString() : null),
    [liveOutput],
  );
  const unattachedLiveHookPromptItem = useMemo(
    () => parseHookPromptText(liveOutput),
    [liveOutput, i18nLocale],
  );
  const queuedSteers = [
    ...pendingSteers.filter((steer) => !turns.some((turn) =>
      turn.items.some((item) => item.id === `steer:${steer.id}`),
    )).map((steer) => ({
      id: steer.id,
      prompt: steer.prompt,
      status: 'Accepted',
      createdAt: steer.createdAt,
      canCancel: true,
      sender: steer.sender ?? null,
    })),
    ...optimisticSteers.filter((steer) => steer.delivery !== 'continuation').map((steer) => ({
      id: steer.id,
      prompt: steer.prompt,
      status: steer.status === 'steering' ? 'Steering' : null,
      createdAt: steer.createdAt,
      canCancel: false,
      sender: null,
    })),
  ].sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const requestEntryAnchors = useMemo(
    () =>
      buildRequestEntryAnchors({
        pendingRequests,
        visibleTurns,
        optimisticTurn,
      }),
    [optimisticTurn, pendingRequests, visibleTurns],
  );
  const activityNoteAnchors = useMemo(
    () =>
      buildActivityNoteAnchors({
        activityNotes,
        visibleTurns,
        optimisticTurn,
      }),
    [activityNotes, optimisticTurn, visibleTurns],
  );

  const findTurn = useCallback((direction: -1 | 1) => {
    const container = scrollContainerRef.current;
    if (!container) return null;
    const elements = Array.from(container.querySelectorAll<HTMLElement>('[data-timeline-turn]'));
    return findTurnTarget(elements, navigationTargetRef.current, container.getBoundingClientRect().top + 8, direction);
  }, [scrollContainerRef]);
  const updateNavigationAvailability = useCallback(() => {
    onPreviousTurnAvailabilityChange?.(!loadingEarlier && (Boolean(findTurn(-1)) || hiddenCount > 0));
    const container = scrollContainerRef.current;
    // Everything below is in view already: there is nowhere to jump to.
    const atEnd = Boolean(container?.clientHeight) && container!.scrollHeight - container!.scrollTop - container!.clientHeight <= 1;
    onNextTurnAvailabilityChange?.(Boolean(findTurn(1)) && (!atEnd || Boolean(navigationTargetRef.current)));
  }, [findTurn, hiddenCount, loadingEarlier, onPreviousTurnAvailabilityChange, onNextTurnAvailabilityChange, scrollContainerRef]);
  const resetNavigation = useCallback(() => {
    navigationTargetRef.current = null;
    pendingPreviousNavigationRef.current = false;
    updateNavigationAvailability();
  }, [updateNavigationAvailability]);
  const handleTimelineScroll = useCallback(() => {
    handleScroll();
    updateNavigationAvailability();
  }, [handleScroll, updateNavigationAvailability]);
  useEffect(() => {
    const previous = navigationResetRef.current;
    if (previous.key === effectiveStateKey && previous.scrollRequestKey === scrollRequestKey && previous.searchKey === searchTarget?.key) return;
    navigationResetRef.current = { key: effectiveStateKey, scrollRequestKey, searchKey: searchTarget?.key };
    resetNavigation();
  }, [effectiveStateKey, scrollRequestKey, searchTarget?.key, resetNavigation]);
  useEffect(() => { updateNavigationAvailability(); }, [visibleTurns, updateNavigationAvailability]);
  const navigateToTurn = useCallback((target: HTMLElement) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    navigationTargetRef.current = target.dataset.turnId ?? null;
    preserveScrollPositionForResize();
    const top = container.scrollTop + target.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
    container.scrollTo({ top, behavior: 'smooth' });
    updateNavigationAvailability();
  }, [scrollContainerRef, preserveScrollPositionForResize, updateNavigationAvailability]);
  const handledJumpRef = useRef<number | undefined>(jumpTarget?.key);
  useEffect(() => {
    if (!jumpTarget || handledJumpRef.current === jumpTarget.key) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const find = (attribute: string, value: string) => container.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(value)}"]`);
    // A wake folded into the task it continues shows at that task.
    const group = groupPeerWorkTurns(turns).find((entry) => entry.continuations.some((turn) => turn.id === jumpTarget.turnId));
    const target = (jumpTarget.itemId ? find('data-message-id', jumpTarget.itemId) : null)
      ?? find('data-turn-id', jumpTarget.turnId) ?? (group ? find('data-turn-id', group.turn.id) : null);
    // Its page is still on the way here; this runs again when the turns change.
    if (!target) return;
    handledJumpRef.current = jumpTarget.key;
    navigationTargetRef.current = target.closest<HTMLElement>('[data-timeline-turn]')?.dataset.turnId ?? null;
    preserveScrollPositionForResize();
    const above = target.dataset.messageId === undefined ? 8 : 24;
    container.scrollTo({ top: container.scrollTop + target.getBoundingClientRect().top - container.getBoundingClientRect().top - above, behavior: 'instant' });
    const lit = target.dataset.messageId === undefined ? target.querySelector<HTMLElement>('[data-message-id]') ?? target : target;
    lit.animate?.([{ backgroundColor: 'var(--theme-accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 1400 });
    // What still settles above (Markdown, images) keeps the prompt in place.
    preserveScrollPositionForResize(target);
    updateNavigationAvailability();
  }, [jumpTarget, turns, scrollContainerRef, preserveScrollPositionForResize, updateNavigationAvailability]);
  const loadTurnGap = async (turnId: string, from: 'above' | 'below') => {
    const next = from === 'below' ? scrollContainerRef.current?.querySelector(`[data-timeline-turn][data-turn-id="${CSS.escape(turnId)}"]`) : null;
    // Read on: the turns go in below what is on screen, which stays.
    if (!next) { preserveScrollPositionForResize(); return onLoadTurnGap?.(turnId, from); }
    const settle = holdWhileLoading(next);
    try { await onLoadTurnGap?.(turnId, from); } finally { settle(); }
  };
  useEffect(() => {
    if (!pendingPreviousNavigationRef.current || loadingEarlier) return;
    const target = findTurn(-1);
    if (!target) return;
    pendingPreviousNavigationRef.current = false;
    navigateToTurn(target);
  }, [visibleTurns, loadingEarlier, findTurn, navigateToTurn]);
  useEffect(() => {
    const previousChanged = handledNavigationRef.current.previous !== previousTurnScrollRequestKey;
    const nextChanged = handledNavigationRef.current.next !== nextTurnScrollRequestKey;
    handledNavigationRef.current = { previous: previousTurnScrollRequestKey, next: nextTurnScrollRequestKey };
    if (!previousChanged && !nextChanged) return;
    const target = findTurn(previousChanged ? -1 : 1);
    const container = scrollContainerRef.current;
    if (!target && previousChanged && hiddenCount > 0 && !loadingEarlier && container) {
      navigationTargetRef.current = container.querySelector<HTMLElement>('[data-timeline-turn]')?.dataset.turnId ?? null;
      pendingPreviousNavigationRef.current = true;
      handleLoadEarlierClick();
      return;
    }
    if (!target || !container) return;
    pendingPreviousNavigationRef.current = false;
    navigateToTurn(target);
  }, [previousTurnScrollRequestKey, nextTurnScrollRequestKey, findTurn, scrollContainerRef, hiddenCount, loadingEarlier, handleLoadEarlierClick, navigateToTurn]);
  // A wake after missing turns starts its own group: the gap is shown before it.
  const peerGroups = groupPeerWorkTurns(visibleTurns, new Set([...harnessSwitches.map(entry => entry.afterTurnId).filter((id): id is string => Boolean(id)),
    ...[...(turnGaps?.values() ?? [])].map(gap => gap.afterTurnId)]));
  const unassignedDeliveries = renderDeliveries?.(null);
  const renderPeerWork = (turn: ThreadTurnDto, omitAgentId?: string) => {
    // Hydrate the wake envelope without freezing live status or billing at
    // the time its details were opened.
    const peerTurn = { ...turn, items: peerTurnItems(loadedTurnDetails[turn.id]?.items, turn.items) };
    const context = peerWorkForTurn(peerTurn)!;
    const expanded = collapsedTurnOverrides[turn.id] === false;
    // What the agent answered after this wake stands outside the wake's fold,
    // so a folded wake still shows it (its first lines). The last wake's answer
    // is already the task's closing answer below the wakes: not twice.
    const rowLiveItems = liveItemsTargetTurnId === turn.id ? liveItems?.items : null;
    const reply = peerWorkPreview(peerTurn, rowLiveItems);
    // Folded, the wake still shows the reader's own prompts (steers sent while it
    // worked) and the agent's latest reply below its line, in time order. Opened,
    // both are in its work where they happened, like prompts added to a turn: a
    // steer reads before the work it asked for, not after all of it. The wake
    // prompt the system wrote is never shown.
    const outsideReply = !expanded && reply && reply.id !== omitAgentId ? reply : null;
    const prompts = expanded ? [] : [...wakeAddedPrompts(peerTurn, rowLiveItems), ...answerItems(turn.answeredRequests)];
    const envelopeId = peerTurn.items.find(isWakeEnvelope)?.id ?? '';
    return <PeerWorkGroup key={`${effectiveStateKey ?? ''}:${turn.id}`} turn={peerTurn} context={context} expanded={expanded}
      loading={loadingTurnDetailIds.has(turn.id)} error={turnDetailErrors[turn.id]}
      onToggle={() => handleToggleCollapse(turn, !expanded)} scrollRootRef={scrollContainerRef} reply={outsideReply}
      prompts={prompts} renderPrompt={(item) => item.answeredRequest ? <AnsweredRequest record={item.answeredRequest} alone /> : (
        // Same item and "added while it worked" mark as a turn's later prompt.
        <TurnPromptContext.Provider value={{ firstPromptId: envelopeId, error: null, turnId: turn.id }}>
          <CompactMessageItem threadId={threadId} item={item as ThreadHistoryItemDto & { kind: 'userMessage' }} scrollRootRef={scrollContainerRef}
            timeTitle={item.createdAt ? formatLongTimestamp(item.createdAt) : null} {...(adapter ? { adapter } : {})} />
        </TurnPromptContext.Provider>
      )}>
      {renderWorkTurn(turn, visibleTurns.indexOf(turn), [], true, outsideReply?.id ?? omitAgentId, new Set(prompts.map(item => item.id)))}
    </PeerWorkGroup>;

  };
  const renderWorkTurn = (turn: ThreadTurnDto, visibleIndex: number, continuations: ThreadTurnDto[] = [], nested = false, omitAgentId?: string, omitItemIds?: ReadonlySet<string>): React.ReactNode => {
    const loadedTurn = loadedTurnDetails[turn.id];
    // Detail loaded while the turn worked is behind it once it ends; the
    // summary then says what is still deferred.
    const loadedWhileWorking = loadedTurn?.status === 'inProgress' && isTerminalTurnStatus(turn.status);
    // A summary refresh must update messages/usage without dropping the
    // operations explicitly loaded earlier or appending pre-tail narration out of order.
    const hydratedTurn = loadedTurn
      ? {
          ...loadedTurn, ...turn,
          hasDeferredItems: loadedWhileWorking ? turn.hasDeferredItems : loadedTurn.hasDeferredItems,
          deferredItemCount: loadedWhileWorking ? turn.deferredItemCount : loadedTurn.deferredItemCount,
          earlierItemCount: loadedWhileWorking ? undefined : loadedTurn.earlierItemCount,
          activity: turn.activity ?? loadedTurn.activity,
          items: mergeLoadedAndSummaryTurnItems(loadedTurn, turn),
        }
      : turn;
    let displayTurn = mergeOptimisticTurnItems(
      hydratedTurn,
      optimisticTurn,
    );
    const rowLivePlan = livePlan?.turnId === turn.id ? livePlan : null;
    const rowLiveItems =
      liveItemsTargetTurnId === turn.id ? liveItems?.items ?? null : null;
    const rowEndedItems = !rowLiveItems?.length && (!loadedTurn || loadedWhileWorking) && endedLiveItems?.turnId === turn.id && isTerminalTurnStatus(turn.status)
      ? endedLiveItems.items : null;
    const rowLiveOutput =
      liveOutputTargetTurnId === turn.id ? liveOutput : '';
    let rowLiveActivityAt = latestTimestamp(
      backendProgress?.turnId === turn.id ? backendProgress.receivedAt : null,
      rowLivePlan?.updatedAt,
      liveItemsTargetTurnId === turn.id ? liveItems?.updatedAt : null,
      rowLiveOutput ? liveOutputActivityAt : null,
    );
    let rowForceActive =
      activeTurnId === turn.id ||
      (
        shouldForceLatestVisibleTurnActive &&
        latestVisibleTurnId === turn.id
      );
    const rowHasLiveActivity =
      Boolean(rowLivePlan) ||
      Boolean(rowLiveOutput) ||
      Boolean(rowLiveItems && rowLiveItems.length > 0);
    const latestContinuation = continuations.at(-1);
    const preview = latestContinuation ? peerWorkPreview(latestContinuation, liveItemsTargetTurnId === latestContinuation.id ? liveItems?.items : null) : null;
    const continuationSteps = continuations.reduce((sum, continuation) => sum + 1 + countTurnSteps(continuation, continuation.items), 0);
    // A finished task shows its last wake's answer below the wakes, folded or
    // open, so that wake leaves it out. While it works, the task shows that
    // answer only folded (when the wakes are hidden): the wake keeps it.
    const closingAnswerId = latestContinuation && isTerminalTurnStatus(latestContinuation.status) ? preview?.id : undefined;
    const continuationContent = continuations.length ? continuations.map(continuation => renderPeerWork(continuation, closingAnswerId)) : undefined;
    if (latestContinuation) {
      displayTurn = aggregatePeerWorkTurn(displayTurn, continuations);
      rowLiveActivityAt = latestTimestamp(rowLiveActivityAt, backendProgress?.turnId === latestContinuation.id ? backendProgress.receivedAt : null,
        liveItemsTargetTurnId === latestContinuation.id ? liveItems?.updatedAt : null,
        ...latestContinuation.items.map(item => item.updatedAt ?? item.createdAt));
      rowForceActive = rowForceActive || latestContinuation.id === activeTurnId || isRunningHistoryStatus(latestContinuation.status);
    }
    const rowCollapsed = collapsedStateForTurn(displayTurn, {
      forceActive: rowForceActive,
      hasLiveActivity: rowHasLiveActivity,
    });

    return (
      <ThreadTurnRow
        threadId={threadId}
        peerWorkChildren={continuationContent}
        peerWorkSteps={continuationSteps}
        {...(latestContinuation ? { peerWaitingForWake: [...new Map([...latestContinuation.items, ...(liveItemsTargetTurnId === latestContinuation.id ? liveItems?.items ?? [] : [])].map(item => [item.id, item])).values()].some(item => item.origin === 'nativeBackgroundWait' && item.status === 'waiting') } : {})}
        {...(continuations.length ? { summaryAgentOverride: preview } : {})}
        nestedPeerWork={nested}
        omitAgentId={omitAgentId}
        omitItemIds={omitItemIds}
        {...(continuations.length ? { peerWorkPrompts: continuations.flatMap(continuation => [...wakeAddedPrompts(
          { items: loadedTurnDetails[continuation.id]?.items ?? continuation.items },
          liveItemsTargetTurnId === continuation.id ? liveItems?.items : null), ...answerItems(continuation.answeredRequests)]) } : {})}
        {...(adapter ? { adapter } : {})}
        turn={displayTurn}
        revealTarget={searchTarget?.turnId === displayTurn.id ? searchTarget : undefined}
        backgroundAgentCount={backgroundAgentCount}
        renderTurnNotification={renderTurnNotification}
        absoluteIndex={(turnIndex?.get(turn.id) ?? visibleTurnAbsoluteOffset + visibleIndex) + 1}
        isCollapsed={rowCollapsed}
        livePlan={rowLivePlan}
        planInComposer={planInComposer}
        liveItems={rowEndedItems ?? rowLiveItems}
        liveActivityAt={rowLiveActivityAt}
        liveOutput={rowLiveOutput}
        forceActive={rowForceActive}
        onToggleCollapse={handleToggleCollapse}
        onLoadTurnItems={handleLoadTurnItems}
        onLoadFullTurnItems={handleLoadFullTurnItems}
        loadingFullTurnItems={fullTurnRequestedIds.has(turn.id) && Boolean(hydratedTurn.earlierItemCount)}
        detailRefreshing={detailRefreshing}
        narrationMode={!effectiveAutoCollapseCompletedTurns}
        deferredItemsLoading={loadingTurnDetailIds.has(turn.id)}
        deferredItemsError={turnDetailErrors[turn.id]}
        latest={!threadRunning && turn.id === latestVisibleTurnId}
        onOpenExpandedText={handleOpenExpandedText}
        onOpenCommandDetail={handleOpenCommandDetail}
        onOpenToolCallDetail={handleOpenToolCallDetail}
        onOpenDeferredHistoryItemDetail={handleOpenDeferredHistoryItemDetail}
        onBeforeMessageResize={preserveScrollPositionForResize}
        {...(onSelectArtifact ? { onSelectArtifact } : {})}
        scrollRootRef={scrollContainerRef}
        articleRef={undefined}
      />
    );

  };
  return (
    <ThreadReadingStateContext.Provider value={readingStateContextValue}>
    <ScrollAnchorContext.Provider value={scrollAnchor}>
    <ThreadLinkContext.Provider value={threadLinks}>
    <TranscriptLogContext.Provider value={transcriptLogActions}>
      <section className={`relative flex min-h-0 flex-1 flex-col ${className}`.trim()}>
        <ThreadRefreshingBanner active={Boolean(detailRefreshing)} />
        {outlineRail}
        <div
          ref={scrollContainerRef}
          data-testid="thread-scroll-container"
          data-thread-transcript=""
          data-reading-state-key={effectiveStateKey}
          onScroll={handleTimelineScroll}
          onWheel={(event) => { resetNavigation(); handleWheel(event); }}
          onTouchStart={(event) => { resetNavigation(); handleTouchStart(event); }}
          onPointerDown={(event) => { resetNavigation(); if (event.target === event.currentTarget) releaseAnchor(); }}
          onKeyDown={(event) => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) { resetNavigation(); releaseAnchor(); } }}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="thread-graph-scroll-container min-h-0 flex-1 overflow-y-auto overscroll-contain"
          style={bottomSpacer > 0 ? { paddingBottom: bottomSpacer } : undefined}
        >
          <div ref={scrollContentRef} className="thread-graph-scroll-content"
            style={contentBottomSpacer > 0 ? { paddingBottom: `calc(${contentBottomSpacer}px / var(--chat-zoom, 1))` } : undefined}>
          <div ref={topSentinelRef} aria-hidden="true" className="h-px" />
          {/* One row in the reading column, only while there is more above: the
              button names how many turns are left; the loaded/total count
              line ("Showing 3 of 155 turns") is gone. */}
          {turns.length > 0 && (hiddenCount > 0 || showLoadAll) && (
            <div className="thread-graph-history-control">
              <span className="thread-history-rule" aria-hidden="true" />
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={handleLoadEarlierClick}
                  disabled={loadingEarlier}
                  aria-busy={loadingEarlier}
                  className="thread-history-earlier"
                >
                  <span className="thread-history-arrow" aria-hidden="true">↑</span>
                  {loadingEarlier ? translate("chat.loadingEarlier") : translate("chat.earlierTurns", { count: hiddenCount })}
                </button>
              )}
              {showLoadAll && (
                <button type="button" onClick={handleLoadAllClick} className="thread-history-all">
                  {translate("chat.loadFullHistory")}
                </button>
              )}
              <span className="thread-history-rule" aria-hidden="true" />
            </div>
          )}

          {turns.length === 0 && harnessSwitches.length === 0 && !liveOutput && !optimisticTurn && !unassignedDeliveries && (
            // The same centered empty state as an unselected workspace.
            <div className="thread-graph-empty-state is-new-thread px-3 py-8 text-sm sm:px-5" role="status">
              <MessageSquare aria-hidden="true" />
              <strong>{translate("workbench.newThreadTitle")}</strong>
              <span>{translate("chat.sendTheFirstPromptToStartThe")}</span>
            </div>
          )}

          {(harnessSwitches.length > 0 || visibleTurns.length > 0 ||
            optimisticTurn ||
            activityNoteAnchors.leading.length > 0 ||
            activityNoteAnchors.trailing.length > 0) && (
            <div className="thread-graph-message-list">
              {activityNoteAnchors.leading.length > 0 ? (
                <ActivityNoteSection
                  notes={activityNoteAnchors.leading}
                  onOpenThread={onOpenThread}
                  onOpenLinkedThread={openLinkedThread}
                />
              ) : null}
              {harnessSwitches.filter(entry => !entry.afterTurnId && startIndex === 0 && effectiveTotalTurnCount <= turns.length).map(entry => <HarnessSwitchDivider key={entry.id} entry={entry} turn={{id:entry.id,items:[],status:'completed',startedAt:null,error:null}} describeModel={describeHandoffModel} />)}
              {peerGroups.map(({ turn, index: visibleIndex, continuations }) => (
                <Fragment key={`${effectiveStateKey ?? ''}:${turn.id}`}>
                {turnGaps?.has(turn.id) && onLoadTurnGap ? <HistoryGap count={turnGaps.get(turn.id)!.count} onLoad={from => loadTurnGap(turn.id, from)} /> : null}
                <div data-timeline-turn data-turn-id={turn.id}
                  data-settled-turn={isTerminalTurnStatus(turn.status) || undefined}>
                  {(activityNoteAnchors.beforeTurnId.get(turn.id)?.length ?? 0) > 0 ? (
                    <ActivityNoteSection
                      notes={activityNoteAnchors.beforeTurnId.get(turn.id) ?? []}
                      onOpenThread={onOpenThread}
                      onOpenLinkedThread={openLinkedThread}
                    />
                  ) : null}
                  {(requestEntryAnchors.beforeTurnId.get(turn.id)?.length ?? 0) > 0 ? (
                    <RequestEntrySection
                      entries={requestEntryAnchors.beforeTurnId.get(turn.id) ?? []}
                      respondingRequestId={respondingRequestId}
                      onRespondToRequest={onRespondToRequest ?? undefined}
                    />
                  ) : null}
                  {!harnessSwitches.some(entry => entry.afterTurnId === (visibleTurns[visibleIndex - 1]?.id ?? null)) && <HarnessSwitchDivider describeModel={describeHandoffModel} turn={turn} {...(visibleTurns[visibleIndex - 1] ? {previous:visibleTurns[visibleIndex - 1]} : {})} />}
                  <TranscriptAgentProvider agent={transcriptAgentFor(turn)}>
                    {peerWorkForTurn(turn) && !continuations.length ? renderPeerWork(turn) : renderWorkTurn(turn, visibleIndex, continuations)}
                  </TranscriptAgentProvider>
                  {renderDeliveries?.(turn.id)}
                  {harnessSwitches.filter(entry => entry.afterTurnId === turn.id || continuations.some(child => child.id === entry.afterTurnId)).map(entry => <HarnessSwitchDivider key={entry.id} entry={entry} turn={turn} describeModel={describeHandoffModel} />)}
                  {continuations.map(child => <div key={`peer-requests:${child.id}`}>
                    {renderDeliveries?.(child.id)}
                    {(activityNoteAnchors.beforeTurnId.get(child.id)?.length ?? 0) > 0 ? <ActivityNoteSection
                      notes={activityNoteAnchors.beforeTurnId.get(child.id) ?? []} onOpenThread={onOpenThread} onOpenLinkedThread={openLinkedThread} /> : null}
                    {(requestEntryAnchors.beforeTurnId.get(child.id)?.length ?? 0) > 0 ? <RequestEntrySection
                      entries={requestEntryAnchors.beforeTurnId.get(child.id) ?? []} respondingRequestId={respondingRequestId} onRespondToRequest={onRespondToRequest ?? undefined} /> : null}
                    {(requestEntryAnchors.pendingRequestsByTurnId.get(child.id)?.length ?? 0) > 0 ? <RequestEntrySectionForTurn
                      requests={requestEntryAnchors.pendingRequestsByTurnId.get(child.id) ?? []} respondingRequestId={respondingRequestId} onRespondToRequest={onRespondToRequest ?? undefined} /> : null}
                    {(activityNoteAnchors.afterTurnId.get(child.id)?.length ?? 0) > 0 ? <ActivityNoteSection
                      notes={activityNoteAnchors.afterTurnId.get(child.id) ?? []} onOpenThread={onOpenThread} onOpenLinkedThread={openLinkedThread} /> : null}
                  </div>)}
                  {(activityNoteAnchors.afterTurnId.get(turn.id)?.length ?? 0) > 0 ? (
                    <ActivityNoteSection
                      notes={activityNoteAnchors.afterTurnId.get(turn.id) ?? []}
                      onOpenThread={onOpenThread}
                      onOpenLinkedThread={openLinkedThread}
                    />
                  ) : null}
                  {requestEntryAnchors.pendingRequestsByTurnId.get(turn.id)?.length ? (
                    <RequestEntrySectionForTurn
                      requests={requestEntryAnchors.pendingRequestsByTurnId.get(turn.id) ?? []}
                      respondingRequestId={respondingRequestId}
                      onRespondToRequest={onRespondToRequest ?? undefined}
                    />
                  ) : null}
                </div>
                </Fragment>
              ))}
              {optimisticTurn && visibleTurns.every((turn) => turn.id !== optimisticTurn.id) && (
                <>
                  {(activityNoteAnchors.beforeTurnId.get(optimisticTurn.id)?.length ?? 0) > 0 ? (
                    <ActivityNoteSection
                      notes={activityNoteAnchors.beforeTurnId.get(optimisticTurn.id) ?? []}
                      onOpenThread={onOpenThread}
                      onOpenLinkedThread={openLinkedThread}
                    />
                  ) : null}
                  {(requestEntryAnchors.beforeTurnId.get(optimisticTurn.id)?.length ?? 0) > 0 ? (
                    <RequestEntrySection
                      entries={
                        requestEntryAnchors.beforeTurnId.get(optimisticTurn.id) ??
                        []
                      }
                      respondingRequestId={respondingRequestId}
                      onRespondToRequest={onRespondToRequest ?? undefined}
                    />
                  ) : null}
                  {(() => {
                    const rowLiveOutput = liveOutputAttachedToOptimisticTurn ? liveOutput : '';
                    const rowLiveActivityAt = latestTimestamp(
                      backendProgress?.turnId === optimisticTurn.id ? backendProgress.receivedAt : null,
                      liveItemsTargetTurnId === optimisticTurn.id
                        ? liveItems?.updatedAt
                        : null,
                      rowLiveOutput ? liveOutputActivityAt : null,
                    );
                    const rowForceActive =
                      activeTurnId === optimisticTurn.id ||
                      (
                        shouldForceLatestVisibleTurnActive &&
                        latestVisibleTurnId === optimisticTurn.id
                      );
                    const rowHasLiveActivity =
                      Boolean(optimisticLiveItems && optimisticLiveItems.length > 0) ||
                      Boolean(rowLiveOutput);
                    const rowCollapsed = collapsedStateForTurn(optimisticTurn, {
                      forceActive: rowForceActive,
                      hasLiveActivity: rowHasLiveActivity,
                    });

                    return (
                  <ThreadTurnRow
                    threadId={threadId}
                    {...(adapter ? { adapter } : {})}
                    turn={optimisticTurn}
                    backgroundAgentCount={backgroundAgentCount}
        renderTurnNotification={renderTurnNotification}
                    absoluteIndex={optimisticAbsoluteIndex}
                    isCollapsed={rowCollapsed}
                    livePlan={null}
                    liveItems={optimisticLiveItems}
                    liveActivityAt={rowLiveActivityAt}
                    liveOutput={rowLiveOutput}
                    forceActive={rowForceActive}
                    onToggleCollapse={handleToggleCollapse}
        onLoadTurnItems={handleLoadTurnItems}
                    onOpenExpandedText={handleOpenExpandedText}
                    onOpenCommandDetail={handleOpenCommandDetail}
                    onOpenToolCallDetail={handleOpenToolCallDetail}
                    onOpenDeferredHistoryItemDetail={handleOpenDeferredHistoryItemDetail}
                    onBeforeMessageResize={preserveScrollPositionForResize}
                    {...(onSelectArtifact ? { onSelectArtifact } : {})}
                    scrollRootRef={scrollContainerRef}
                  />
                    );
                  })()}
                  {(activityNoteAnchors.afterTurnId.get(optimisticTurn.id)?.length ?? 0) > 0 ? (
                    <ActivityNoteSection
                      notes={activityNoteAnchors.afterTurnId.get(optimisticTurn.id) ?? []}
                      onOpenThread={onOpenThread}
                      onOpenLinkedThread={openLinkedThread}
                    />
                  ) : null}
                </>
              )}
            </div>
          )}

          {queuedSteers.length > 0 && (
            <div className="thread-graph-message-section space-y-3 px-3 py-4 sm:px-5">
              {queuedSteers.map((steer) => (
                <div key={steer.id} className="space-y-1.5">
                  <CompactMessageItem
                    threadId={threadId}
                    item={{
                      id: steer.id,
                      kind: 'userMessage',
                      text: steer.prompt,
                      status: steer.status,
                      sender: steer.sender,
                    }}
                    scrollRootRef={scrollContainerRef}
                    onBeforeMessageResize={preserveScrollPositionForResize}
                    {...(adapter ? { adapter } : {})}
                  />
                  {threadId && steer.canCancel && adapter?.cancelPendingSteer ? (
                    <div className="flex justify-end px-1">
                      <button
                        type="button"
                        className="thread-graph-history-button rounded-full border px-2.5 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={cancelingSteerIds.has(steer.id)}
                        onClick={() => {
                          setCancelingSteerIds((current) => new Set(current).add(steer.id));
                          void Promise.resolve(adapter.cancelPendingSteer?.(threadId, steer.id))
                            .catch(() => undefined)
                            .finally(() => {
                              setCancelingSteerIds((current) => {
                                const next = new Set(current);
                                next.delete(steer.id);
                                return next;
                              });
                            });
                        }}
                      >
                        {cancelingSteerIds.has(steer.id) ? translate("chat.canceling") : translate("chat.cancel")}
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {(requestEntryAnchors.trailing.length > 0 ||
            activityNoteAnchors.trailing.length > 0) && (
            <ActivityRequestEntrySection
              entries={[
                ...activityNoteAnchors.trailing.map((note) => ({
                  kind: 'activity' as const,
                  id: note.id,
                  createdAt: note.createdAt,
                  note,
                })),
                ...requestEntryAnchors.trailing,
              ]}
              respondingRequestId={respondingRequestId}
              onRespondToRequest={onRespondToRequest ?? undefined}
              onOpenThread={onOpenThread}
              onOpenLinkedThread={openLinkedThread}
            />
          )}

          {ephemeralUserNote && (
            <div className="thread-graph-message-section px-3 py-2.5 sm:px-5">
              <CompactMessageItem
                threadId={threadId}
                item={{
                  id: 'ephemeral-plan-decision-note',
                  kind: 'userMessage',
                  text: ephemeralUserNote,
                }}
                scrollRootRef={scrollContainerRef}
                onBeforeMessageResize={preserveScrollPositionForResize}
              />
            </div>
          )}

          {unattachedLiveTurn && unattachedLiveItems && unattachedLiveItems.length > 0 && (
            <ThreadTurnRow
              threadId={threadId}
              {...(adapter ? { adapter } : {})}
              turn={unattachedLiveTurn}
              backgroundAgentCount={backgroundAgentCount}
        renderTurnNotification={renderTurnNotification}
              absoluteIndex={unattachedLiveTurnIndex}
              isCollapsed={collapsedTurnOverrides[unattachedLiveTurn.id] ?? false}
              livePlan={livePlan?.turnId === unattachedLiveTurn.id ? livePlan : null}
              planInComposer={planInComposer}
              liveItems={unattachedLiveItems}
              liveActivityAt={latestTimestamp(
                backendProgress?.turnId === unattachedLiveTurn.id ? backendProgress.receivedAt : null,
                livePlan?.turnId === unattachedLiveTurn.id ? livePlan.updatedAt : null,
                liveItems?.turnId === unattachedLiveTurn.id ? liveItems.updatedAt : null,
              )}
              liveOutput=""
              forceActive
              onToggleCollapse={handleToggleCollapse}
        onLoadTurnItems={handleLoadTurnItems}
              onOpenExpandedText={handleOpenExpandedText}
              onOpenCommandDetail={handleOpenCommandDetail}
              onOpenToolCallDetail={handleOpenToolCallDetail}
              onOpenDeferredHistoryItemDetail={handleOpenDeferredHistoryItemDetail}
              onBeforeMessageResize={preserveScrollPositionForResize}
              {...(onSelectArtifact ? { onSelectArtifact } : {})}
              scrollRootRef={scrollContainerRef}
            />
          )}

          {liveOutput &&
            !liveOutputAttachedToVisibleTurn &&
            !liveOutputAttachedToOptimisticTurn &&
            !hasStructuredLiveItems && (
            <div className="thread-graph-message-section px-3 py-2.5 sm:px-5">
              {unattachedLiveHookPromptItem ? (
                <HistoryItemRow
                  threadId={threadId}
                  item={unattachedLiveHookPromptItem}
                  scrollRootRef={scrollContainerRef}
                  onOpenExpandedText={handleOpenExpandedText}
                  onOpenCommandDetail={handleOpenCommandDetail}
                  onOpenToolCallDetail={handleOpenToolCallDetail}
                  onOpenDeferredHistoryItemDetail={handleOpenDeferredHistoryItemDetail}
                  onBeforeMessageResize={preserveScrollPositionForResize}
                  {...(onSelectArtifact ? { onSelectArtifact } : {})}
                  {...(adapter ? { adapter } : {})}
                />
              ) : (
                <CompactMessageItem
                  threadId={threadId}
                  item={{
                    id: 'live-agent-message-fallback',
                    kind: 'agentMessage',
                    text: liveOutput,
                  }}
                  scrollRootRef={scrollContainerRef}
                  streaming
                  onBeforeMessageResize={preserveScrollPositionForResize}
                  {...(adapter ? { adapter } : {})}
                />
              )}
            </div>
          )}

          {unassignedDeliveries}
          <div
            ref={tailSentinelRef}
            aria-hidden="true"
            className="h-px w-full"
          />
          </div>
        </div>
      </section>

      <LongTextDialog
        open={expandedText !== null}
        title={expandedText?.title ?? translate("chat.fullText")}
        text={expandedText?.text ?? ''}
        kind={expandedText?.kind}
        onClose={closeExpandedText}
      />
    </TranscriptLogContext.Provider>
    </ThreadLinkContext.Provider>
    </ScrollAnchorContext.Provider>
    </ThreadReadingStateContext.Provider>
  );
}

export const ThreadTimeline = memo(ThreadTimelineComponent);
