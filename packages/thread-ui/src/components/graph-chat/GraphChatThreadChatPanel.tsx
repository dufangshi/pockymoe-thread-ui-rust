import { usePhoneDock } from '../workbench/phoneDockContext';
import { translate, useI18n } from '../../i18n';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';

import type { ThreadDetailDto } from '@pockymoe/shared';
import type {
  ThreadDetailUiAdapter,
  ThreadTimelineAdapter,
} from '../../adapters';
import { AwaitingReaderContext, NOT_AWAITING, type AwaitingReader } from '../requests/awaitingReader';
import { permissionModeOf } from '../permission/permissionMode';
import { ReviewRequestsContext, type ReviewRequests } from '../requests/reviewRequests';
import { RequestDock } from '../requests/RequestDock';
import { ThreadComposer, type ThreadComposerProps } from '../ThreadComposer';
import {
  ThreadTimeline,
  type ThreadTimelineProps,
} from '../ThreadTimeline';
import { TranscriptAgentProvider, transcriptAgentFor } from './TranscriptAgent';
import { ThreadRelationBar } from './ThreadRelationBar';
import { QuoteScopeContext, quoteHasSource, type InsertQuoteOptions, type QuoteAnnotation, type QuoteScope } from '../quotes/QuoteScope';
import { QuoteNotes, revealNote } from '../quotes/quoteNotes';
import { QuoteSelectionPill } from '../quotes/QuoteSelectionPill';
import { QuoteFallbackCard, QuoteMark } from '../quotes/QuoteReveal';
import type { PromptQuote } from '../composer/promptQuotes';
import { currentOutlineKey, OUTLINE_MIN_PROMPTS, pageAround, type OutlineEntry } from '../timeline/outline/outlineModel';
import { TurnOutlineContext } from '../timeline/outline/TurnOutlineContext';
import { TurnOutlineRail, useOutlineRail } from '../timeline/outline/TurnOutlineRail';
import { TurnOutlineSheet } from '../timeline/outline/TurnOutlineSheet';
import { useTurnOutline } from '../timeline/outline/useTurnOutline';
import { GAP_PAGE } from '../timeline/outline/HistoryGap';

export interface GraphChatThreadUsageSummary {
  input: number;
  output: number;
  cache: number;
  cacheWrite: number;
  priceUsd: number;
  pricedTurns: number;
  turns: number;
}

interface GraphChatThreadChatPanelProps {
  detail: ThreadDetailDto | null;
  adapter: ThreadDetailUiAdapter;
  timelineAdapter: ThreadTimelineAdapter;
  TimelineComponent?: ComponentType<ThreadTimelineProps>;
  liveOutput?: string;
  beforeTimelineContent?: ReactNode;
  composerProps?: Omit<ThreadComposerProps, 'activeView' | 'onSubmit'>;
  timelineProps?: Partial<
    Omit<ThreadTimelineProps, 'threadId' | 'turns' | 'liveOutput' | 'adapter'>
  >;
  transcriptItemCount: number;
  useFloatingMobileComposer?: boolean;
  floatingDesktopComposer?: boolean;
  floatingMobileComposerBottomOffset?: number;
  composerHostRef?: RefObject<HTMLDivElement | null>;
  /** While another conversation loads: shown in the transcript's place, so the
      panel and its composer stay mounted (no flash, the draft keeps its focus). */
  timelinePending?: ReactNode;
}

/** Requests are answered in the dock above the composer, not in the timeline. */
const NO_OPTIMISTIC_STEERS: NonNullable<ThreadTimelineProps['optimisticSteers']> = [];
const NO_REQUESTS: ThreadDetailDto['pendingRequests'] = [];
const NO_TURNS: ThreadDetailDto['turns'] = [];

export function GraphChatThreadChatPanel({
  detail,
  adapter,
  timelineAdapter,
  TimelineComponent = ThreadTimeline,
  liveOutput = '',
  beforeTimelineContent,
  composerProps,
  timelineProps,
  transcriptItemCount,
  useFloatingMobileComposer = false,
  floatingDesktopComposer = false,
  floatingMobileComposerBottomOffset = 0,
  composerHostRef,
  timelinePending,
}: GraphChatThreadChatPanelProps) {
  useI18n();
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileComposerHeight, setMobileComposerHeight] = useState(0);
  const [mobileComposerOverlap, setMobileComposerOverlap] = useState(0);
  const [mobileKeyboardInset, setMobileKeyboardInset] = useState(0);
  const [mobilePromptFocused, setMobilePromptFocused] = useState(false);
  const internalComposerHostRef = useRef<HTMLDivElement | null>(null);
  const panelRootRef = useRef<HTMLDivElement | null>(null);
  // Space between this chat and the window bottom (a terminal panel below it).
  // The keyboard covers that space first; only the rest overlaps this chat.
  const [panelBottomGap, setPanelBottomGap] = useState(0);
  const timelineTailVisibilityChange = timelineProps?.onTailVisibilityChange;
  const hasPendingRequests = (detail?.pendingRequests.length ?? 0) > 0;
  // Queued is what waits for the running turn to end. A prompt being sent shows
  // once, where it is going: a prompt starting a turn as that turn, a steer in
  // the conversation, a queued prompt here; never here for the moment its row
  // waits on the server to be picked up or steered.
  const sendingRequestId = timelineProps?.optimisticTurn?.clientRequestId ?? null;
  const optimisticSteers = timelineProps?.optimisticSteers;
  const queuedPrompts = useMemo(() => {
    const rows = detail?.pendingSteers ?? [];
    const elsewhere = new Set(
      (optimisticSteers ?? [])
        .filter((prompt) => prompt.delivery !== "continuation")
        .map((prompt) => prompt.clientRequestId),
    );
    if (sendingRequestId) elsewhere.add(sendingRequestId);
    const held = new Set(rows.map((prompt) => prompt.clientRequestId).filter(Boolean));
    return [
      ...rows
        .filter(
          (prompt) =>
            (prompt.delivery === "continuation" || prompt.delivery === "paused") &&
            !(prompt.clientRequestId && elsewhere.has(prompt.clientRequestId)),
        )
        .map((prompt) => ({
          id: prompt.id,
          prompt: prompt.prompt,
          ...(prompt.id.startsWith("optimistic-") ? { optimistic: true } : {}),
          ...(prompt.delivery === "paused" ? { paused: prompt.pausedReason ?? "stopped" } : {}),
        })),
      ...(optimisticSteers ?? [])
        .filter((prompt) => prompt.delivery === "continuation" && !held.has(prompt.clientRequestId))
        .map((prompt) => ({ id: prompt.id, prompt: prompt.prompt, optimistic: true })),
    ];
  }, [detail?.pendingSteers, optimisticSteers, sendingRequestId]);
  const steeredPrompts = useMemo(
    () =>
      (detail?.pendingSteers ?? []).filter(
        (prompt) => prompt.delivery === "steer",
      ),
    [detail?.pendingSteers],
  );
  const resolvedComposerProps = useMemo(
    () =>
      composerProps
        ? {
            ...composerProps,
            pendingPrompts: queuedPrompts,
            pendingWakes: detail?.pendingWakes ?? [],
            ...(detail &&
            adapter.steerPendingPrompt &&
            composerProps.capabilities?.turns.steer
              ? {
                  onSteerPendingPrompt: (pendingPromptId: string) =>
                    adapter.steerPendingPrompt?.(
                      detail.thread.id,
                      pendingPromptId,
                    ),
                }
              : {}),
            ...(detail && adapter.resumePendingPrompt
              ? {
                  onResumePendingPrompt: (pendingPromptId: string) =>
                    adapter.resumePendingPrompt?.(detail.thread.id, pendingPromptId),
                }
              : {}),
            usageLimit: detail?.usageLimit ?? null,
            ...(detail && adapter.setUsageLimitResume
              ? {
                  onUsageLimitResume: (resume: boolean) =>
                    adapter.setUsageLimitResume?.(detail.thread.id, resume),
                }
              : {}),
            ...(detail && adapter.cancelPendingSteer
              ? {
                  onCancelPendingPrompt: (pendingPromptId: string) =>
                    adapter.cancelPendingSteer?.(
                      detail.thread.id,
                      pendingPromptId,
                    ),
                }
              : {}),
          }
        : null,
    [
      adapter.cancelPendingSteer,
      adapter.resumePendingPrompt,
      adapter.setUsageLimitResume,
      adapter.steerPendingPrompt,
      composerProps,
      detail,
      queuedPrompts,
    ],
  );

  const handleTailVisibilityChange = useCallback(
    (nextIsTailVisible: boolean) => {
      timelineTailVisibilityChange?.(nextIsTailVisible);
    },
    [timelineTailVisibilityChange],
  );

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const updateViewport = () => setIsMobileViewport(mediaQuery.matches);
    updateViewport();
    mediaQuery.addEventListener('change', updateViewport);
    return () => {
      mediaQuery.removeEventListener('change', updateViewport);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const updateKeyboardInset = () => {
      const viewport = window.visualViewport;
      const keyboardInset = viewport
        ? Math.max(
            0,
            Math.round(window.innerHeight - viewport.height - viewport.offsetTop),
          )
        : 0;
      const viewportDelta = viewport
        ? Math.max(0, Math.round(window.innerHeight - viewport.height))
        : keyboardInset;
      const correctedInset = Math.min(keyboardInset, viewportDelta);
      const maxReasonableInset = Math.max(0, Math.round(window.innerHeight * 0.52));
      setMobileKeyboardInset(Math.min(correctedInset, maxReasonableInset));
    };

    updateKeyboardInset();
    window.visualViewport?.addEventListener('resize', updateKeyboardInset);
    window.visualViewport?.addEventListener('scroll', updateKeyboardInset);
    window.addEventListener('resize', updateKeyboardInset);

    return () => {
      window.visualViewport?.removeEventListener('resize', updateKeyboardInset);
      window.visualViewport?.removeEventListener('scroll', updateKeyboardInset);
      window.removeEventListener('resize', updateKeyboardInset);
    };
  }, []);

  useLayoutEffect(() => {
    const node = internalComposerHostRef.current;
    if (!node || (!isMobileViewport && !floatingDesktopComposer)) {
      setMobileComposerHeight(0);
      return;
    }

    const updateHeight = () => {
      setMobileComposerHeight(Math.ceil(node.getBoundingClientRect().height));
    };

    updateHeight();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [isMobileViewport, floatingDesktopComposer, composerProps, hasPendingRequests]);

  useLayoutEffect(() => {
    const node = internalComposerHostRef.current;
    if (!node || (!isMobileViewport && !floatingDesktopComposer)) {
      setMobileComposerOverlap(0);
      return;
    }

    const updateOverlap = () => {
      const rect = node.getBoundingClientRect();
      const root = panelRootRef.current;
      // The navigation capsule sits above the host, outside its layout height.
      const navigation = node.querySelector('.thread-jump-latest-cluster');
      const top = navigation ? Math.min(rect.top, navigation.getBoundingClientRect().top) : rect.top;
      const bottom = useFloatingMobileComposer || !root
        ? window.innerHeight
        : Math.min(window.innerHeight, root.getBoundingClientRect().bottom);
      setPanelBottomGap(Math.max(0, Math.round(window.innerHeight - bottom)));
      setMobileComposerOverlap(
        Math.max(0, Math.ceil(bottom - top)),
      );
    };

    updateOverlap();
    window.addEventListener('resize', updateOverlap);
    window.visualViewport?.addEventListener('resize', updateOverlap);
    window.visualViewport?.addEventListener('scroll', updateOverlap);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateOverlap);
      observer.observe(node);
      const navigation = node.querySelector('.thread-jump-latest-cluster');
      if (navigation) observer.observe(navigation);
      if (panelRootRef.current) observer.observe(panelRootRef.current);
    }

    return () => {
      window.removeEventListener('resize', updateOverlap);
      window.visualViewport?.removeEventListener('resize', updateOverlap);
      window.visualViewport?.removeEventListener('scroll', updateOverlap);
      observer?.disconnect();
    };
  }, [
    isMobileViewport,
    floatingDesktopComposer,
    mobileKeyboardInset,
    mobilePromptFocused,
    composerProps,
    hasPendingRequests,
    useFloatingMobileComposer,
  ]);

  useEffect(() => {
    if (!isMobileViewport) {
      setMobilePromptFocused(false);
      return;
    }

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        internalComposerHostRef.current?.contains(target)
      ) {
        setMobilePromptFocused(true);
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      const nextTarget = event.relatedTarget;
      if (
        nextTarget instanceof HTMLElement &&
        internalComposerHostRef.current?.contains(nextTarget)
      ) {
        return;
      }
      setMobilePromptFocused(false);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, [isMobileViewport]);

  const setComposerHostRefs = useCallback(
    (node: HTMLDivElement | null) => {
      internalComposerHostRef.current = node;
      if (composerHostRef) {
        (
          composerHostRef as RefObject<HTMLDivElement | null>
        ).current = node;
      }
    },
    [composerHostRef],
  );

  // A workbench pane switch briefly changes focus while the IME is still
  // visible. Both panes must keep avoiding that viewport, including the strip.
  const phoneDock = usePhoneDock();
  // The dock itself rises with the keyboard, so its reserved row must rise
  // with the composer too. Subtract only fixed panels which stay in place.
  const mobileComposerBottomOffset =
    isMobileViewport && (mobilePromptFocused || floatingDesktopComposer)
      ? Math.max(0, mobileKeyboardInset - (useFloatingMobileComposer ? floatingMobileComposerBottomOffset : 0) - (phoneDock ? 0 : panelBottomGap))
      : 0;
  // Above a bottom panel the chat is short; reserve the composer's real height.
  const effectiveMobileComposerHeight = panelBottomGap > 0
    ? mobileComposerHeight
    : Math.max(mobileComposerHeight, 144);
  const effectiveMobileComposerOverlap = Math.max(
    mobileComposerOverlap,
    effectiveMobileComposerHeight + mobileComposerBottomOffset,
  );
  const chatScrollBottomSpacer = isMobileViewport
    ? effectiveMobileComposerOverlap + 12
    : floatingDesktopComposer ? mobileComposerOverlap + 12 : 0;
  const floatingComposerStyle: CSSProperties | undefined =
    useFloatingMobileComposer && isMobileViewport
      ? {
          bottom: `${
            floatingMobileComposerBottomOffset + mobileComposerBottomOffset
          }px`,
          paddingBottom:
            'max(env(safe-area-inset-bottom), var(--android-safe-area-bottom, 0px))',
        }
      : undefined;
  const transcriptAgent = useMemo(
    () => (detail ? transcriptAgentFor(detail.thread) : null),
    [detail],
  );
  const parentThreadId = detail?.thread.parentThreadId ?? null;

  // Quoting in this pane: its composer takes quotes in, and a quote goes to where
  // it came from (the timeline opens its turn and lands on the message, then the
  // passage is marked there), or shows its card when that message is not here.
  type Reveal = { quote: PromptQuote; n: number | string; from: HTMLElement | null; annotation?: QuoteAnnotation | undefined };
  const quoteSink = useRef<((quote: PromptQuote, options?: InsertQuoteOptions) => void) | null>(null);
  const [quoteNotes] = useState(() => new QuoteNotes());
  const [quoteTarget, setQuoteTarget] = useState<NonNullable<ThreadTimelineProps['searchTarget']> | null>(null);
  const [quoteMark, setQuoteMark] = useState<(Reveal & { message: HTMLElement; key: number }) | null>(null);
  const [quoteCard, setQuoteCard] = useState<(Reveal & { from: HTMLElement; missing: boolean; key: number }) | null>(null);
  const detailRef = useRef(detail);
  detailRef.current = detail;
  const revealTurn = adapter.revealTurn;
  // The host's side chat, read when asked, so a new adapter does not remake the scope.
  const askInSideChat = useRef(adapter.askInSideChat);
  askInSideChat.current = adapter.askInSideChat;
  const offersSideChat = Boolean(adapter.askInSideChat);
  const quickAsk = useRef(adapter.quickAsk);
  quickAsk.current = adapter.quickAsk;
  const offersQuickAsk = Boolean(adapter.quickAsk);
  const revealFileQuote = useRef(adapter.revealFileQuote);
  revealFileQuote.current = adapter.revealFileQuote;
  const quoteMenu = adapter.quoteMenu;
  const quoteScope = useMemo<QuoteScope>(() => {
    const card = (reveal: Reveal, missing: boolean) => {
      setQuoteMark(null);
      const from = reveal.from?.isConnected ? reveal.from : null;
      if (from) setQuoteCard({ ...reveal, from, missing, key: Date.now() });
    };
    return {
      connect: (insert) => {
        quoteSink.current = insert;
        quoteNotes.connect(true);
        return () => { if (quoteSink.current === insert) { quoteSink.current = null; quoteNotes.connect(false); } };
      },
      insert: (quote, options) => { if (!quoteSink.current) return false; quoteSink.current(quote, options); return true; },
      notes: quoteNotes,
      ...(quoteMenu ? { menu: quoteMenu } : {}),
      reveal: (quote, n, from, annotation) => {
        const reveal = { quote, n, from, annotation };
        setQuoteCard(null);
        if (!quoteHasSource(quote)) {
          // Under its line in a diff that is open, else where the host shows those lines.
          if (annotation?.id && (revealNote(annotation.id) || revealFileQuote.current?.(quote))) { setQuoteMark(null); return; }
          card(reveal, false);
          return;
        }
        const turnId = quote.turnId!, itemId = quote.itemId!;
        const land = () => setQuoteTarget({
          turnId, itemId, key: Date.now(),
          onLand: (message) => {
            if (!message) { card(reveal, true); return; }
            setQuoteMark({ ...reveal, message, key: Date.now() });
          },
        });
        // Already shown: marked at once, the passage brought into view.
        const shown = [...(panelRootRef.current?.querySelectorAll<HTMLElement>('.thread-timeline-surface [data-turn-id] [data-message-id]') ?? [])]
          .find((node) => node.dataset.messageId === itemId && node.closest<HTMLElement>('[data-turn-id]')?.dataset.turnId === turnId && node.getClientRects().length > 0);
        if (shown) setQuoteMark({ ...reveal, message: shown, key: Date.now() });
        else if (detailRef.current?.turns.some((turn) => turn.id === turnId)) land();
        // Older history: load the source turn first when the host can.
        else if (revealTurn) void Promise.resolve(revealTurn(turnId)).then(land, () => card(reveal, true));
        else card(reveal, true);
      },
      ...(offersSideChat ? { onAskInSideChat: (quote) => askInSideChat.current?.(quote) } : {}),
      ...(offersQuickAsk ? { onQuickAsk: (quote) => quickAsk.current?.(quote) } : {}),
    };
  }, [revealTurn, offersSideChat, offersQuickAsk, quoteNotes, quoteMenu]);
  useEffect(() => { adapter.onQuoteScope?.(quoteScope); return () => adapter.onQuoteScope?.(null); }, [adapter.onQuoteScope, quoteScope]);
  // The newer of a search hit from the host and a quote's source.
  const hostSearchTarget = timelineProps?.searchTarget;
  const searchTarget = quoteTarget && (!hostSearchTarget || quoteTarget.key > hostSearchTarget.key) ? quoteTarget : hostSearchTarget;

  // The conversation's prompts, loaded or not: ticks along its edge with a
  // mouse, a list from the bottom of the screen by touch.
  const offersRail = useOutlineRail();
  const outlineScope = `${timelineProps?.stateKey ?? ''}:${detail?.thread.id ?? ''}`;
  const [outlineList, setOutlineList] = useState<{ scope: string; current: string | null; trigger: HTMLElement | null } | null>(null);
  const listOpen = outlineList?.scope === outlineScope ? outlineList : null;
  const [jumpTarget, setJumpTarget] = useState<NonNullable<ThreadTimelineProps['jumpTarget']> | null>(null);
  const turnTotal = detail ? detail.totalTurnCount ?? detail.turns.length : 0;
  const longThread = turnTotal >= OUTLINE_MIN_PROMPTS;
  const { outline, loading: outlineLoading, error: outlineError, retry: retryOutline } = useTurnOutline({
    scope: outlineScope, turns: detail?.turns ?? NO_TURNS, total: turnTotal, load: adapter.loadTurnOutline,
    // After a jump (a search hit, a quote) it also tells which turns are missing.
    wanted: (longThread && (offersRail || Boolean(listOpen))) || Boolean(searchTarget || jumpTarget),
  });
  const outlineRef = useRef(outline);
  outlineRef.current = outline;
  const loadTurnPage = adapter.loadTurnPage;
  const jumpToEntry = useCallback(async (entry: OutlineEntry) => {
    if (!detailRef.current?.turns.some((turn) => turn.id === entry.turnId)) {
      const page = pageAround(outlineRef.current, entry.turnId);
      if (loadTurnPage && page) await loadTurnPage(page);
      else await revealTurn?.(entry.turnId);
    }
    setJumpTarget({ turnId: entry.turnId, itemId: entry.added ? entry.itemId : null, key: Date.now() });
  }, [loadTurnPage, revealTurn]);
  const loadTurnGap = useCallback(async (turnId: string, from: 'above' | 'below') => {
    const { gaps, order, index } = outlineRef.current;
    const gap = gaps.get(turnId);
    if (!gap || !loadTurnPage) return;
    const limit = Math.min(gap.count, GAP_PAGE);
    await loadTurnPage({ beforeTurnId: from === 'below' ? turnId : order[index.get(gap.afterTurnId)! + 1 + limit] ?? turnId, limit });
  }, [loadTurnPage]);
  const openOutline = useCallback(() => {
    const container = panelRootRef.current?.querySelector<HTMLElement>('[data-testid="thread-scroll-container"]');
    setOutlineList({ scope: outlineScope, current: container ? currentOutlineKey(container, outlineRef.current.entries) : null,
      trigger: panelRootRef.current });
  }, [outlineScope]);
  const outlineControl = useMemo(() => longThread && !offersRail && !timelinePending ? { open: openOutline, expanded: Boolean(listOpen) } : null,
    [longThread, offersRail, timelinePending, openOutline, listOpen]);
  const showRail = offersRail && outline.entries.length >= OUTLINE_MIN_PROMPTS;
  const composerInset = floatingDesktopComposer ? mobileComposerHeight : 0;
  const outlineRail = useMemo(() => showRail
    ? <TurnOutlineRail key={outlineScope} entries={outline.entries} bottom={composerInset} onJump={jumpToEntry} /> : null,
  [showRail, outlineScope, outline.entries, composerInset, jumpToEntry]);

  const timelineElement = useMemo(() => {
    if (!detail) return null;
    const threadRunning =
      detail.thread.status === 'running' || detail.thread.activeTurnId !== null;

    return (
      <TimelineComponent
        threadId={detail.thread.id}
        harnessSwitches={detail.harnessSwitches}
        turns={detail.turns}
        // Turns missing between loaded ones are counted at their gap, not above.
        totalTurnCount={outline.leading === null ? detail.totalTurnCount ?? detail.turns.length : outline.leading + detail.turns.length}
        {...(outline.leading === null ? {} : { turnIndex: outline.index, turnGaps: outline.gaps, onLoadTurnGap: loadTurnGap })}
        {...(jumpTarget ? { jumpTarget } : {})}
        outlineRail={outlineRail}
        pendingRequests={NO_REQUESTS}
        activeTurnId={detail.thread.activeTurnId}
        threadRunning={threadRunning}
        liveOutput={liveOutput}
        className="thread-timeline-surface min-h-0 flex-1"
        {...timelineProps}
        contentBottomSpacer={chatScrollBottomSpacer}
        pendingSteers={steeredPrompts}
        // Merged into the line above.
        optimisticSteers={NO_OPTIMISTIC_STEERS}
        adapter={timelineAdapter}
        onOpenThread={timelineProps?.onOpenThread ?? adapter.openThread}
        onTailVisibilityChange={handleTailVisibilityChange}
        {...(searchTarget ? { searchTarget } : {})}
      />
    );
  }, [
    outline,
    outlineRail,
    loadTurnGap,
    jumpTarget,
    searchTarget,
    TimelineComponent,
    chatScrollBottomSpacer,
    adapter.openThread,
    detail,
    handleTailVisibilityChange,
    liveOutput,
    timelineAdapter,
    timelineProps,
    steeredPrompts,
  ]);

  const turnsRef = useRef(detail);
  turnsRef.current = detail;
  const turnNumber = useCallback((turnId: string) => {
    const current = turnsRef.current;
    if (!current) return null;
    const { turns, totalTurnCount } = current;
    if (outlineRef.current.leading !== null) return outlineRef.current.index.has(turnId) ? outlineRef.current.index.get(turnId)! + 1 : null;
    const index = turns.findIndex((turn) => turn.id === turnId);
    return index < 0 ? null : (totalTurnCount ?? turns.length) - turns.length + index + 1;
  }, []);

  const liveItems = timelineProps?.liveItems;
  const requestItems = useMemo(
    () => hasPendingRequests
      ? [...(liveItems?.items ?? []), ...(detail?.turns.slice(-3).flatMap((turn) => turn.items) ?? [])]
      : undefined,
    [hasPendingRequests, liveItems, detail?.turns],
  );
  const asksFirst = Boolean(detail && permissionModeOf(detail.thread) !== 'full');
  const awaitingReader = useMemo<AwaitingReader>(() => {
    const items = (detail?.pendingRequests ?? []).flatMap((request) => request.itemId ? [request.itemId] : []);
    return hasPendingRequests || asksFirst ? { waiting: hasPendingRequests, asksFirst, items } : NOT_AWAITING;
  }, [asksFirst, hasPendingRequests, detail?.pendingRequests]);
  const respondToRequest = timelineProps?.onRespondToRequest;
  const reviewRequests = useMemo<ReviewRequests>(() => ({
    respond: respondToRequest, pending: (detail?.pendingRequests ?? []).map((request) => request.id),
  }), [respondToRequest, detail?.pendingRequests]);
  const requestDock = detail && !timelinePending ? (
    <RequestDock requests={detail.pendingRequests} items={requestItems}
      respondingRequestId={timelineProps?.respondingRequestId} onRespond={timelineProps?.onRespondToRequest}
      loadItemDetail={adapter.loadHistoryItemDetail} />
  ) : null;

  return (
    <AwaitingReaderContext.Provider value={awaitingReader}>
    <ReviewRequestsContext.Provider value={reviewRequests}>
    <QuoteScopeContext.Provider value={quoteScope}>
    <TurnOutlineContext.Provider value={outlineControl}>
    <div
      ref={panelRootRef}
      data-testid="chat-panel"
      className="thread-graph-chat-panel relative flex h-full min-h-0 flex-col"
    >
      {/* A sub-thread names the thread that started it, pinned above its conversation. */}
      {!timelinePending && detail && parentThreadId && adapter.describeThread ? (
        <ThreadRelationBar
          parentThreadId={parentThreadId}
          parent={adapter.describeThread(parentThreadId)}
          currentWorkspaceId={detail.thread.workspaceId}
          href={adapter.getThreadHref?.(parentThreadId)}
          onOpen={adapter.openThread}
        />
      ) : null}
      {beforeTimelineContent}
      {timelinePending || !detail ? (
        <div className="thread-timeline-surface thread-timeline-pending flex min-h-0 flex-1 flex-col">{timelinePending}</div>
      ) : (
        <TranscriptAgentProvider agent={transcriptAgent!}>
          {timelineElement}
        </TranscriptAgentProvider>
      )}
      <div className={`thread-chat-usage-footer hidden shrink-0 items-center px-4 py-1 text-[10px] leading-4 ${timelinePending || !detail ? '' : 'sm:flex'}`}>
        <span className="min-w-0">
          {detail?.turns.length ?? 0} {translate("chat.turn_b09c73")}{(detail?.turns.length ?? 0) !== 1 ? translate("chat.s") : ''}
          <span className="mx-1 text-[var(--theme-border-contrast)]">|</span>
          {transcriptItemCount} {translate("chat.item")}{transcriptItemCount !== 1 ? translate("chat.s") : ''}
        </span>
      </div>
      {resolvedComposerProps ? (
        useFloatingMobileComposer ? (
          <div
            ref={setComposerHostRefs}
            className="fixed inset-x-0 bottom-0 z-50 overflow-visible sm:hidden"
            style={
              floatingComposerStyle ?? {
                bottom: `${floatingMobileComposerBottomOffset}px`,
                paddingBottom:
                  'max(env(safe-area-inset-bottom), var(--android-safe-area-bottom, 0px))',
              }
            }
          >
            <ThreadComposer
              {...resolvedComposerProps}
              requestSlot={requestDock}
              activeView="chat"
              edgeToEdgeMobile
              onSubmit={adapter.sendPrompt}
            />
          </div>
        ) : (
          <div
            ref={setComposerHostRefs}
            className="thread-graph-composer-host shrink-0"
            style={{ '--thread-composer-keyboard-inset': `${mobileComposerBottomOffset}px` } as CSSProperties}
          >
            <ThreadComposer
              {...resolvedComposerProps}
              requestSlot={requestDock}
              activeView="chat"
              onSubmit={adapter.sendPrompt}
            />
          </div>
        )
      ) : requestDock ? <div className="request-dock-host">{requestDock}</div> : null}
      {resolvedComposerProps && !timelinePending && detail ? (
        <QuoteSelectionPill root={panelRootRef} composerRef={internalComposerHostRef} turnNumber={turnNumber}
          onQuote={(quote) => { quoteScope.insert(quote); }} />
      ) : null}
      {listOpen ? (
        <TurnOutlineSheet entries={outline.entries} current={listOpen.current} loading={outlineLoading} error={outlineError} onRetry={retryOutline}
          onJump={jumpToEntry} onClose={() => setOutlineList(null)} trigger={listOpen.trigger} />
      ) : null}
      {quoteMark?.message.isConnected ? (
        <QuoteMark key={quoteMark.key} message={quoteMark.message} quote={quoteMark.quote} n={quoteMark.n} from={quoteMark.from}
          annotation={quoteMark.annotation} dock={internalComposerHostRef} onClose={() => setQuoteMark(null)} />
      ) : null}
      {quoteCard ? (
        <QuoteFallbackCard key={quoteCard.key} quote={quoteCard.quote} n={quoteCard.n} anchor={quoteCard.from}
          annotation={quoteCard.annotation} missing={quoteCard.missing} onClose={() => setQuoteCard(null)} />
      ) : null}
    </div>
    </TurnOutlineContext.Provider>
    </QuoteScopeContext.Provider>
    </ReviewRequestsContext.Provider>
    </AwaitingReaderContext.Provider>
  );
}
