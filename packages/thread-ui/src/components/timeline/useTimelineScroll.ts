import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  TouchEvent,
  WheelEvent,
} from 'react';

import { observeTurnRendering } from './turnRendering';
import {
  FOLLOW_TAIL_THRESHOLD_PX,
  INITIAL_VISIBLE_TURNS,
  LOAD_STEP,
  isElementVisible,
  isNearBottom,
} from './timelineScroll';
import {
  applyScrollAnchor,
  captureScrollAnchor,
  findAnchorElement,
  findFallbackAnchorElement,
  flushThreadReadingState,
  getThreadReadingState,
  peekThreadReadingState,
  threadReadingStateKey,
  updateThreadReadingState,
  type ThreadScrollAnchor,
} from './readingState';

// How long a clicked control is held in place; each resize while holding extends it,
// so a detail that loads and then animates open stays under the pointer.
const ANCHOR_HOLD_MS = 900;
const ANCHOR_EXTEND_MS = 500;
/** How long a prepend holds the reader's place while the new turns settle. */
const PREPEND_HOLD_MS = 1500;
/** How long a touch load keeps the overflow hidden to end the fling that reached the top. */
const FLING_STOP_MS = 120;
/** The longest a load above holds before its turns arrive. */
const LOADING_HOLD_MS = 15000;
const TOUCH_SCROLL_SLOP_PX = 6;
/** Maximum time to wait for earlier pages or deferred turn details while restoring a saved anchor. */
const RESTORE_MAX_WAIT_MS = 4000;
/** How long a restored anchor keeps compensating for late layout (images, Shiki, Markdown) unless the reader acts. */
const RESTORE_STABILIZE_MS = 1200;
/** Maximum on-demand earlier pages to fetch automatically while locating a saved anchor turn. */
const MAX_RESTORE_EARLIER_PAGES = 10;

interface PendingAnchorRestore {
  key: string;
  anchor: ThreadScrollAnchor;
  deadline: number;
  holdUntil: number;
  autoLoadAttempts: number;
  lastAutoLoadTurnsLength: number;
  appliedExact: boolean;
}

function useChangeRevision(inputs: readonly unknown[]) {
  const previousInputsRef = useRef<readonly unknown[] | null>(null);
  const revisionRef = useRef(0);
  const previousInputs = previousInputsRef.current;
  const changed =
    previousInputs === null ||
    previousInputs.length !== inputs.length ||
    inputs.some((input, index) => !Object.is(input, previousInputs[index]));

  if (changed) {
    revisionRef.current += 1;
    previousInputsRef.current = inputs;
  }

  return revisionRef.current;
}

export function useTimelineScroll({
  threadId,
  stateKey,
  hasPendingSearchTarget = false,
  loadingTurnDetailIds,
  turnsLength,
  totalTurnCount,
  loadingEarlier,
  onLoadEarlier,
  scrollRequestKey,
  bottomSpacer,
  onTailVisibilityChange,
  contentRevisionInputs,
}: {
  threadId?: string | undefined;
  stateKey?: string | undefined;
  hasPendingSearchTarget?: boolean | undefined;
  loadingTurnDetailIds?: ReadonlySet<string> | undefined;
  turnsLength: number;
  totalTurnCount?: number | undefined;
  loadingEarlier: boolean;
  onLoadEarlier?: (() => void) | undefined;
  scrollRequestKey: number;
  bottomSpacer: number;
  onTailVisibilityChange?: ((isVisible: boolean) => void) | undefined;
  contentRevisionInputs: readonly unknown[];
}) {
  const effectiveStateKey = stateKey ?? threadReadingStateKey(threadId);
  const initialFollowingTail = effectiveStateKey
    ? (peekThreadReadingState(effectiveStateKey)?.followingTail ?? true)
    : true;
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollContentRef = useRef<HTMLDivElement | null>(null);
  const lastHandledScrollRequestKeyRef = useRef(scrollRequestKey);
  const previousContentRevisionRef = useRef<number | null>(null);
  const previousBottomSpacerRef = useRef(bottomSpacer);
  const lastObservedScrollHeightRef = useRef(0);
  const lastScrollTopRef = useRef(0);
  const scrollIntentRevisionRef = useRef(0);
  const pendingPrependScrollRef = useRef<{
    scrollHeight: number;
    scrollTop: number;
    /** The topmost turn on screen and where it was: earlier turns load above
        it without moving it. */
    element: Element | null;
    top: number;
  } | null>(null);
  const tailSentinelRef = useRef<HTMLDivElement | null>(null);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const isTailVisibleRef = useRef(initialFollowingTail);
  const shouldStickToBottomRef = useRef(initialFollowingTail);
  const userScrolledAwayFromTailRef = useRef(!initialFollowingTail);
  const userScrolledHistoryRef = useRef(false);
  const autoLoadedEarlierRef = useRef(false);
  const topLoadArmedRef = useRef(false);
  const lastTouchYRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  // `follow`: earlier turns loading above. It is corrected only when content
  // changes size, and the reader's own scrolling (a swipe, its momentum, a jump)
  // moves where it is held instead of being undone.
  const anchorRef = useRef<{ element: Element; top: number; until: number; frame: number; follow?: boolean } | null>(null);
  const pendingRestoreRef = useRef<PendingAnchorRestore | null>(null);
  const restoreFrameRef = useRef<number | null>(null);
  const postResizeSaveFrameRef = useRef<number | null>(null);
  const programmaticScrollTopRef = useRef<number | null>(null);
  const effectiveStateKeyRef = useRef(effectiveStateKey);
  effectiveStateKeyRef.current = effectiveStateKey;
  const hasPendingSearchTargetRef = useRef(hasPendingSearchTarget);
  hasPendingSearchTargetRef.current = hasPendingSearchTarget;
  const loadingTurnDetailIdsRef = useRef(loadingTurnDetailIds);
  loadingTurnDetailIdsRef.current = loadingTurnDetailIds;
  const touchPullDistanceRef = useRef(0);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_TURNS);
  const [loadMoreClicks, setLoadMoreClicks] = useState(0);
  const [isTailVisible, setIsTailVisible] = useState(initialFollowingTail);
  const contentRevision = useChangeRevision(contentRevisionInputs);
  const serverManagedHistory =
    typeof onLoadEarlier === 'function' || totalTurnCount !== undefined;
  const effectiveTotalTurnCount = totalTurnCount ?? turnsLength;
  const startIndex = serverManagedHistory
    ? 0
    : Math.max(0, turnsLength - visibleCount);
  const loadedTurnAbsoluteOffset = serverManagedHistory
    ? Math.max(0, effectiveTotalTurnCount - turnsLength)
    : 0;
  const visibleTurnAbsoluteOffset = loadedTurnAbsoluteOffset + startIndex;
  const visibleTurnsLength = serverManagedHistory
    ? turnsLength
    : turnsLength - startIndex;
  const loadedHiddenCount = serverManagedHistory
    ? 0
    : turnsLength - visibleTurnsLength;
  const unloadedHiddenCount = serverManagedHistory
    ? Math.max(0, effectiveTotalTurnCount - turnsLength)
    : 0;
  const hiddenCount = serverManagedHistory
    ? unloadedHiddenCount + loadedHiddenCount
    : loadedHiddenCount;
  const showLoadAll =
    !serverManagedHistory && hiddenCount > 0 && loadMoreClicks >= 2;
  const canLoadEarlierFromServer =
    serverManagedHistory &&
    unloadedHiddenCount > 0 &&
    loadedHiddenCount === 0 &&
    typeof onLoadEarlier === 'function';

  const rememberPrependScrollPosition = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      pendingPrependScrollRef.current = null;
      return;
    }

    const top = container.getBoundingClientRect().top;
    const element = Array.from(container.querySelectorAll('[data-timeline-turn]'))
      .find(turn => turn.getBoundingClientRect().bottom > top + 1) ?? null;
    pendingPrependScrollRef.current = {
      scrollHeight: container.scrollHeight,
      scrollTop: container.scrollTop,
      element,
      top: element?.getBoundingClientRect().top ?? 0,
    };
  }, []);

  const triggerServerLoadEarlier = useCallback(() => {
    if (
      !canLoadEarlierFromServer ||
      loadingEarlier ||
      autoLoadedEarlierRef.current
    ) {
      return false;
    }

    rememberPrependScrollPosition();
    const pending = pendingPrependScrollRef.current;
    if (pending?.element) {
      // Held from now: the loading row that appears above it moves nothing either.
      if (anchorRef.current) window.cancelAnimationFrame(anchorRef.current.frame);
      anchorRef.current = { element: pending.element, top: pending.top, until: performance.now() + LOADING_HOLD_MS, frame: 0, follow: true };
    }
    autoLoadedEarlierRef.current = true;
    topLoadArmedRef.current = false;
    touchPullDistanceRef.current = 0;
    onLoadEarlier?.();
    return true;
  }, [
    canLoadEarlierFromServer,
    loadingEarlier,
    onLoadEarlier,
    rememberPrependScrollPosition,
  ]);

  /** Turns are loading above `element` (a gap in the history): it stays where it
      is, as a load at the top of the history holds the first turn. Returns what
      to call once they are in. */
  const holdWhileLoading = useCallback((element: Element) => {
    if (anchorRef.current) window.cancelAnimationFrame(anchorRef.current.frame);
    const anchor = { element, top: element.getBoundingClientRect().top, until: performance.now() + LOADING_HOLD_MS, frame: 0, follow: true };
    anchorRef.current = anchor;
    shouldStickToBottomRef.current = false;
    userScrolledAwayFromTailRef.current = true;
    return () => { if (anchorRef.current === anchor) anchor.until = performance.now() + PREPEND_HOLD_MS; };
  }, []);

  const recomputeTailVisibility = useCallback(() => {
    const container = scrollContainerRef.current;
    const tailSentinel = tailSentinelRef.current;
    if (!container) {
      return;
    }
    if (pendingRestoreRef.current && !pendingRestoreRef.current.appliedExact) {
      isTailVisibleRef.current = false;
      setIsTailVisible((current) => (current ? false : current));
      return;
    }

    const nextIsTailVisible = tailSentinel
      ? isElementVisible(container, tailSentinel)
      : isNearBottom(container);
    isTailVisibleRef.current = nextIsTailVisible;
    setIsTailVisible((current) =>
      current === nextIsTailVisible ? current : nextIsTailVisible,
    );
  }, []);

  const stopAnchor = useCallback(() => {
    const anchor = anchorRef.current;
    if (anchor) window.cancelAnimationFrame(anchor.frame);
    anchorRef.current = null;
  }, []);

  const cancelPendingRestore = useCallback(() => {
    pendingRestoreRef.current = null;
    if (restoreFrameRef.current !== null) {
      window.cancelAnimationFrame(restoreFrameRef.current);
      restoreFrameRef.current = null;
    }
  }, []);

  const saveCurrentReadingPosition = useCallback((overrideKey?: string) => {
    const key = overrideKey ?? effectiveStateKeyRef.current;
    if (!key || pendingRestoreRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    if (container.dataset.readingStateKey && container.dataset.readingStateKey !== key) {
      return;
    }
    const atBottom =
      isNearBottom(container, 1) ||
      (shouldStickToBottomRef.current &&
        !userScrolledAwayFromTailRef.current &&
        isNearBottom(container, FOLLOW_TAIL_THRESHOLD_PX));
    if (atBottom) {
      const existing = peekThreadReadingState(key);
      if (existing && (!existing.followingTail || existing.scrollAnchor !== null)) {
        updateThreadReadingState(key, (current) => ({
          ...current,
          followingTail: true,
          scrollAnchor: null,
        }));
      }
      return;
    }
    const anchor = captureScrollAnchor(container);
    if (!anchor) return;
    updateThreadReadingState(key, (current) => ({
      ...current,
      followingTail: false,
      scrollAnchor: anchor,
    }));
  }, []);

  const schedulePostResizeSave = useCallback(() => {
    if (postResizeSaveFrameRef.current !== null) {
      window.cancelAnimationFrame(postResizeSaveFrameRef.current);
    }
    postResizeSaveFrameRef.current = window.requestAnimationFrame(() => {
      postResizeSaveFrameRef.current = null;
      saveCurrentReadingPosition();
    });
  }, [saveCurrentReadingPosition]);

  const applyPendingRestore = useCallback((options: { allowAutoLoad?: boolean } = {}) => {
    const pending = pendingRestoreRef.current;
    const container = scrollContainerRef.current;
    const key = effectiveStateKeyRef.current;
    if (!pending || !container || pending.key !== key) {
      return false;
    }
    if (container.clientHeight <= 0) {
      return false;
    }
    const found = findAnchorElement(container, pending.anchor);
    if (found) {
      const appliedTop = applyScrollAnchor(container, found.element, pending.anchor, found.exact);
      programmaticScrollTopRef.current = appliedTop;
      lastScrollTopRef.current = container.scrollTop;
      lastObservedScrollHeightRef.current = container.scrollHeight;
      shouldStickToBottomRef.current = false;
      userScrolledAwayFromTailRef.current = true;
      const now = performance.now();
      if (found.exact) {
        if (!pending.appliedExact) {
          pending.appliedExact = true;
          pending.holdUntil = now + RESTORE_STABILIZE_MS;
        }
        recomputeTailVisibility();
        if (now >= pending.holdUntil) {
          pendingRestoreRef.current = null;
        }
      } else {
        const turnLoading = Boolean(loadingTurnDetailIdsRef.current?.has(pending.anchor.turnId));
        if (!turnLoading && now >= pending.deadline) {
          pending.appliedExact = true;
          recomputeTailVisibility();
          pendingRestoreRef.current = null;
        } else {
          isTailVisibleRef.current = false;
          setIsTailVisible((current) => (current ? false : current));
        }
      }
      return true;
    }
    // Anchor turn is not currently rendered: widen client slice or auto-load earlier pages.
    if (!serverManagedHistory && startIndex > 0) {
      setVisibleCount(turnsLength);
      return false;
    }
    const now = performance.now();
    if (canLoadEarlierFromServer) {
      if (
        options.allowAutoLoad &&
        !loadingEarlier &&
        pending.lastAutoLoadTurnsLength !== turnsLength &&
        pending.autoLoadAttempts < MAX_RESTORE_EARLIER_PAGES &&
        now < pending.deadline
      ) {
        pending.autoLoadAttempts += 1;
        pending.lastAutoLoadTurnsLength = turnsLength;
        pending.deadline = Math.max(pending.deadline, now + RESTORE_MAX_WAIT_MS);
        onLoadEarlier?.();
      }
      return false;
    }
    if (!loadingEarlier && turnsLength > 0) {
      const fallback = findFallbackAnchorElement(container);
      if (fallback) {
        const fallbackAnchor: ThreadScrollAnchor = {
          turnId: fallback.dataset.turnId ?? pending.anchor.turnId,
          offsetPx: 0,
        };
        const appliedTop = applyScrollAnchor(container, fallback, fallbackAnchor, true);
        programmaticScrollTopRef.current = appliedTop;
        lastScrollTopRef.current = container.scrollTop;
        lastObservedScrollHeightRef.current = container.scrollHeight;
        shouldStickToBottomRef.current = false;
        userScrolledAwayFromTailRef.current = true;
      }
      pendingRestoreRef.current = null;
      recomputeTailVisibility();
      return true;
    }
    return false;
  }, [
    canLoadEarlierFromServer,
    loadingEarlier,
    onLoadEarlier,
    recomputeTailVisibility,
    serverManagedHistory,
    startIndex,
    turnsLength,
  ]);

  /** The reader scrolls: stop holding a clicked control. A load above keeps
      following the reader's scrolling instead (see handleScroll). */
  const releaseAnchor = useCallback(() => {
    cancelPendingRestore();
    if (!anchorRef.current?.follow) stopAnchor();
  }, [cancelPendingRestore, stopAnchor]);

  // Keeps the control the reader clicked at the same height on screen while
  // what it opens or closes changes size, instead of following the tail.
  /** One correction toward the held position; false once nothing is held. */
  const correctAnchor = useCallback((stopMomentum = false) => {
    const anchor = anchorRef.current;
    const container = scrollContainerRef.current;
    if (!anchor || !container) return false;
    if (!anchor.element.isConnected || performance.now() > anchor.until) {
      anchorRef.current = null;
      return false;
    }
    // Near the top of the history there may be no room to hold it: the
    // scroll position stops at zero rather than leaving a blank above.
    const delta = anchor.element.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) >= 0.5) {
      const next = container.scrollTop + delta;
      if (stopMomentum) {
        // The fling that reached the top would carry on through the turns just
        // added (WebKit even over the position set here), ending at their top.
        // The load stops it where it is: the overflow stays hidden for a few
        // frames, long enough to reach the compositor; then scrolling is free.
        const overflow = container.style.overflowY;
        container.style.overflowY = 'hidden';
        container.scrollTop = next;
        window.setTimeout(() => {
          container.style.overflowY = overflow;
          if (Math.abs(container.scrollTop - next) >= 0.5) container.scrollTop = next;
          lastScrollTopRef.current = container.scrollTop;
        }, FLING_STOP_MS);
      } else {
        container.scrollTop = next;
      }
      lastScrollTopRef.current = container.scrollTop;
    }
    return true;
  }, []);

  const holdAnchor = useCallback(() => {
    if (correctAnchor()) anchorRef.current!.frame = window.requestAnimationFrame(holdAnchor);
  }, [correctAnchor]);

  /** Called where a toggle commits (a layout effect), so the held control is
      corrected before the frame is painted rather than one frame later. */
  const holdAnchorNow = useCallback(() => { correctAnchor(); }, [correctAnchor]);

  const anchorScroll = useCallback((element: Element, top = element.getBoundingClientRect().top) => {
    stopAnchor();
    anchorRef.current = { element, top, until: performance.now() + ANCHOR_HOLD_MS, frame: 0 };
    anchorRef.current.frame = window.requestAnimationFrame(holdAnchor);
  }, [holdAnchor, stopAnchor]);

  const holdReply = useCallback((element: Element, top: number) => {
    if (!userScrolledAwayFromTailRef.current || pendingRestoreRef.current ||
        pendingPrependScrollRef.current || !element.isConnected) return;
    if (!anchorRef.current) anchorScroll(element, top);
    if (anchorRef.current?.element === element) correctAnchor();
  }, [anchorScroll, correctAnchor]);

  const handleScroll = useCallback(() => {
    const container = scrollContainerRef.current;
    if (container && pendingRestoreRef.current) {
      if (programmaticScrollTopRef.current !== null) {
        const expected = programmaticScrollTopRef.current;
        programmaticScrollTopRef.current = null;
        if (Math.abs(container.scrollTop - expected) <= 1.5) {
          lastScrollTopRef.current = container.scrollTop;
          recomputeTailVisibility();
          return;
        }
      }
      // Ignore layout-clamp scroll events while waiting for earlier pages; once
      // the anchor has landed, a non-programmatic scroll belongs to the reader.
      if (!pendingRestoreRef.current.appliedExact) {
        lastScrollTopRef.current = container.scrollTop;
        return;
      }
      cancelPendingRestore();
    } else {
      programmaticScrollTopRef.current = null;
    }
    if (container && anchorRef.current) {
      const anchor = anchorRef.current;
      const moved = container.scrollTop - lastScrollTopRef.current;
      // Scrolling done to hold the turn changes nothing. Any other scrolling is
      // the reader's (or the browser's own anchoring, which kept it in place):
      // the turn is held where that scrolling put it.
      if (anchor.follow && Math.abs(moved) >= 0.5 &&
          Math.abs(anchor.element.getBoundingClientRect().top - anchor.top) >= 0.5) {
        anchor.top -= moved;
      }
      lastScrollTopRef.current = container.scrollTop;
    } else if (container) {
      // Reading on while earlier turns load: they keep what is on screen now.
      if (pendingPrependScrollRef.current) rememberPrependScrollPosition();
      userScrolledHistoryRef.current = true;
      const nextScrollTop = container.scrollTop;
      const previousScrollTop = lastScrollTopRef.current;
      const delta = nextScrollTop - previousScrollTop;
      lastScrollTopRef.current = nextScrollTop;

      if (isNearBottom(container, 1)) {
        userScrolledAwayFromTailRef.current = false;
        shouldStickToBottomRef.current = true;
      } else if (delta < -1) {
        userScrolledAwayFromTailRef.current = true;
        shouldStickToBottomRef.current = false;
      } else if (delta > 1) {
        shouldStickToBottomRef.current =
          !userScrolledAwayFromTailRef.current &&
          isNearBottom(container, FOLLOW_TAIL_THRESHOLD_PX);
      }

      if (nextScrollTop <= 0 && userScrolledHistoryRef.current) {
        topLoadArmedRef.current = true;
      } else if (nextScrollTop > 0) {
        topLoadArmedRef.current = false;
        touchPullDistanceRef.current = 0;
      }
    }
    recomputeTailVisibility();
    saveCurrentReadingPosition();
  }, [
    cancelPendingRestore,
    recomputeTailVisibility,
    rememberPrependScrollPosition,
    saveCurrentReadingPosition,
  ]);

  const scrollToBottom = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }

    if (anchorRef.current?.follow) stopAnchor();
    container.scrollTop = container.scrollHeight;
    lastScrollTopRef.current = container.scrollTop;
    lastObservedScrollHeightRef.current = container.scrollHeight;
    isTailVisibleRef.current = true;
    setIsTailVisible((current) => (current ? current : true));
    userScrolledAwayFromTailRef.current = false;
    shouldStickToBottomRef.current = true;
  }, [stopAnchor]);

  /** Call before content changes size because of the reader; pass the control
      they used to keep it where it is on screen. */
  const preserveScrollPositionForResize = useCallback((anchor?: Element | null) => {
    scrollIntentRevisionRef.current += 1;
    cancelPendingRestore();
    // The reader acts (a jump, a toggle): a load above stops holding its turn.
    if (anchorRef.current?.follow) stopAnchor();
    const container = scrollContainerRef.current;
    if (!container) {
      return;
    }
    lastScrollTopRef.current = container.scrollTop;
    lastObservedScrollHeightRef.current = container.scrollHeight;
    shouldStickToBottomRef.current = false;
    userScrolledAwayFromTailRef.current = true;
    if (anchor) anchorScroll(anchor);
    schedulePostResizeSave();
  }, [anchorScroll, cancelPendingRestore, schedulePostResizeSave, stopAnchor]);

  const handleLoadEarlierClick = useCallback(() => {
    if (serverManagedHistory && loadedHiddenCount === 0) {
      triggerServerLoadEarlier();
      return;
    }

    setVisibleCount((current) => Math.min(turnsLength, current + LOAD_STEP));
    setLoadMoreClicks((current) => current + 1);
  }, [
    loadedHiddenCount,
    serverManagedHistory,
    triggerServerLoadEarlier,
    turnsLength,
  ]);

  const handleWheel = useCallback((event: WheelEvent<HTMLDivElement>) => {
    releaseAnchor();
    const container = scrollContainerRef.current;
    if (
      !container ||
      event.deltaY >= -8 ||
      container.scrollTop > 0 ||
      !canLoadEarlierFromServer
    ) {
      return;
    }

    if (!topLoadArmedRef.current) {
      topLoadArmedRef.current = true;
      return;
    }

    triggerServerLoadEarlier();
  }, [canLoadEarlierFromServer, releaseAnchor, triggerServerLoadEarlier]);

  const handleTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    // A tap on a toggle is not a scroll; only a moving finger releases the hold.
    touchStartYRef.current = event.touches.item(0)?.clientY ?? null;
    lastTouchYRef.current = touchStartYRef.current;
    touchPullDistanceRef.current = 0;
  }, []);

  const handleTouchMove = useCallback((event: TouchEvent<HTMLDivElement>) => {
    const container = scrollContainerRef.current;
    const nextY = event.touches.item(0)?.clientY ?? null;
    const previousY = lastTouchYRef.current;
    lastTouchYRef.current = nextY;
    const startY = touchStartYRef.current;
    if (startY !== null && nextY !== null && Math.abs(nextY - startY) > TOUCH_SCROLL_SLOP_PX) {
      touchStartYRef.current = null;
      releaseAnchor();
    }

    if (
      !container ||
      nextY === null ||
      previousY === null ||
      container.scrollTop > 0 ||
      !canLoadEarlierFromServer
    ) {
      touchPullDistanceRef.current = 0;
      return;
    }

    const deltaY = nextY - previousY;
    if (deltaY <= 0) {
      touchPullDistanceRef.current = 0;
      return;
    }

    if (!topLoadArmedRef.current) {
      topLoadArmedRef.current = true;
      touchPullDistanceRef.current = 0;
      return;
    }

    touchPullDistanceRef.current += deltaY;
    if (touchPullDistanceRef.current >= 28) {
      triggerServerLoadEarlier();
    }
  }, [canLoadEarlierFromServer, releaseAnchor, triggerServerLoadEarlier]);

  const handleTouchEnd = useCallback(() => {
    lastTouchYRef.current = null;
    touchPullDistanceRef.current = 0;
  }, []);

  const handleLoadAllClick = useCallback(() => {
    setVisibleCount(turnsLength);
  }, [turnsLength]);

  const applyPendingRestoreRef = useRef(applyPendingRestore);
  applyPendingRestoreRef.current = applyPendingRestore;

  useLayoutEffect(() => {
    const containerAtMount = scrollContainerRef.current;
    cancelPendingRestore();
    stopAnchor();
    pendingPrependScrollRef.current = null;
    autoLoadedEarlierRef.current = false;
    userScrolledHistoryRef.current = false;
    topLoadArmedRef.current = false;
    programmaticScrollTopRef.current = null;

    if (hasPendingSearchTargetRef.current) {
      return () => {
        cancelPendingRestore();
      };
    }

    const saved = effectiveStateKey ? getThreadReadingState(effectiveStateKey) : undefined;
    let frame = 0;
    if (effectiveStateKey && saved && !saved.followingTail && saved.scrollAnchor) {
      shouldStickToBottomRef.current = false;
      userScrolledAwayFromTailRef.current = true;
      isTailVisibleRef.current = false;
      setIsTailVisible(false);
      const now = performance.now();
      pendingRestoreRef.current = {
        key: effectiveStateKey,
        anchor: saved.scrollAnchor,
        deadline: now + RESTORE_MAX_WAIT_MS,
        holdUntil: now + RESTORE_STABILIZE_MS,
        autoLoadAttempts: 0,
        lastAutoLoadTurnsLength: -1,
        appliedExact: false,
      };
      applyPendingRestoreRef.current({ allowAutoLoad: true });
      restoreFrameRef.current = window.requestAnimationFrame(() => {
        restoreFrameRef.current = null;
        applyPendingRestoreRef.current({ allowAutoLoad: true });
      });
    } else {
      const intent = scrollIntentRevisionRef.current;
      // Before paint, so a thread never shows its top for a frame; again on the
      // next frame for content that lays out late.
      scrollToBottom();
      frame = window.requestAnimationFrame(() => {
        if (intent === scrollIntentRevisionRef.current && !pendingRestoreRef.current) {
          scrollToBottom();
        }
      });
    }

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      if (postResizeSaveFrameRef.current !== null) {
        window.cancelAnimationFrame(postResizeSaveFrameRef.current);
        postResizeSaveFrameRef.current = null;
      }
      if (effectiveStateKey) {
        if (containerAtMount && containerAtMount.dataset.readingStateKey === effectiveStateKey) {
          saveCurrentReadingPosition(effectiveStateKey);
        }
        flushThreadReadingState();
      }
      cancelPendingRestore();
    };
  }, [effectiveStateKey, cancelPendingRestore, saveCurrentReadingPosition, scrollToBottom, stopAnchor]);

  // Re-apply a pending restore synchronously before paint whenever turns,
  // earlier pages, or deferred turn details finish rendering.
  useLayoutEffect(() => {
    if (!pendingRestoreRef.current) return;
    applyPendingRestore({ allowAutoLoad: true });
  }, [applyPendingRestore, contentRevision, loadingEarlier, loadingTurnDetailIds, turnsLength, visibleCount]);

  useEffect(() => {
    if (!effectiveStateKey || typeof window === 'undefined') return;
    const persist = () => {
      saveCurrentReadingPosition(effectiveStateKey);
      flushThreadReadingState();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [effectiveStateKey, saveCurrentReadingPosition]);

  useEffect(() => {
    if (!loadingEarlier) {
      autoLoadedEarlierRef.current = false;
    }
  }, [loadingEarlier, turnsLength]);

  useLayoutEffect(() => {
    const anchor = pendingPrependScrollRef.current;
    const container = scrollContainerRef.current;
    if (!anchor || !container || loadingEarlier) {
      return;
    }

    pendingPrependScrollRef.current = null;
    userScrolledAwayFromTailRef.current = true;
    shouldStickToBottomRef.current = false;
    topLoadArmedRef.current = false;
    // Put the turn that was on top back where it was (or where the reader has
    // scrolled it since) before this frame paints, then keep it there while the
    // new turns settle (Markdown, images): corrected on size changes only.
    const held = anchorRef.current;
    if (held?.follow && held.element.isConnected) {
      held.until = performance.now() + PREPEND_HOLD_MS;
      // A touch load starts at the top, usually mid-fling or bouncing.
      correctAnchor(window.matchMedia?.('(pointer: coarse)').matches ?? false);
      lastObservedScrollHeightRef.current = container.scrollHeight;
      return;
    }
    // The reader jumped or acted meanwhile: their position stands.
    if (anchor.element?.isConnected) {
      lastObservedScrollHeightRef.current = container.scrollHeight;
      lastScrollTopRef.current = container.scrollTop;
      return;
    }
    const addedHeight = container.scrollHeight - anchor.scrollHeight;
    if (addedHeight <= 0) {
      lastObservedScrollHeightRef.current = container.scrollHeight;
      lastScrollTopRef.current = container.scrollTop;
      return;
    }

    const nextScrollTop = anchor.scrollTop + addedHeight;
    container.scrollTop = nextScrollTop;
    lastScrollTopRef.current = nextScrollTop;
    lastObservedScrollHeightRef.current = container.scrollHeight;
  }, [loadingEarlier, turnsLength, correctAnchor]);

  useEffect(() => {
    setVisibleCount((current) => {
      if (current >= turnsLength - 1) {
        return Math.max(turnsLength, INITIAL_VISIBLE_TURNS);
      }

      return Math.max(current, INITIAL_VISIBLE_TURNS);
    });
  }, [turnsLength]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container && !anchorRef.current && !pendingRestoreRef.current) {
      lastObservedScrollHeightRef.current = container.scrollHeight;
      lastScrollTopRef.current = container.scrollTop;
      if (isNearBottom(container, 1)) {
        userScrolledAwayFromTailRef.current = false;
        shouldStickToBottomRef.current = true;
      } else if (
        userScrolledAwayFromTailRef.current ||
        !isNearBottom(container, FOLLOW_TAIL_THRESHOLD_PX)
      ) {
        shouldStickToBottomRef.current = false;
      }
    }
    recomputeTailVisibility();
  }, [contentRevision, recomputeTailVisibility, visibleCount]);

  // A layout effect: content that arrives while following the tail is scrolled
  // to before it paints, not a frame later from its top.
  useLayoutEffect(() => {
    const shouldForceScroll =
      scrollRequestKey !== lastHandledScrollRequestKeyRef.current;
    const contentChanged =
      previousContentRevisionRef.current !== contentRevision;
    previousContentRevisionRef.current = contentRevision;
    if (shouldForceScroll) {
      cancelPendingRestore();
    }
    const shouldAutoScroll =
      shouldForceScroll ||
      (contentChanged && !anchorRef.current && !pendingRestoreRef.current &&
        shouldStickToBottomRef.current &&
        !userScrolledAwayFromTailRef.current);

    if (!shouldAutoScroll) {
      return;
    }

    const intent = scrollIntentRevisionRef.current;
    scrollToBottom();
    if (shouldForceScroll && effectiveStateKeyRef.current) {
      const key = effectiveStateKeyRef.current;
      const existing = peekThreadReadingState(key);
      if (existing && (!existing.followingTail || existing.scrollAnchor !== null)) {
        updateThreadReadingState(key, (current) => ({
          ...current,
          followingTail: true,
          scrollAnchor: null,
        }));
      }
    }
    const frame = window.requestAnimationFrame(() => {
      if (intent === scrollIntentRevisionRef.current && !pendingRestoreRef.current) {
        scrollToBottom();
      }
    });

    if (scrollRequestKey !== lastHandledScrollRequestKeyRef.current) {
      lastHandledScrollRequestKeyRef.current = scrollRequestKey;
    }

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [cancelPendingRestore, contentRevision, isTailVisible, scrollToBottom, scrollRequestKey]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    const content = scrollContentRef.current;
    if (!container || !content || typeof ResizeObserver === 'undefined') {
      return;
    }

    lastObservedScrollHeightRef.current = container.scrollHeight;
    const observer = new ResizeObserver(() => {
      const nextScrollHeight = container.scrollHeight;
      const previousScrollHeight = lastObservedScrollHeightRef.current;
      lastObservedScrollHeightRef.current = nextScrollHeight;

      if (pendingRestoreRef.current) {
        applyPendingRestoreRef.current({ allowAutoLoad: false });
        return;
      }

      const anchor = anchorRef.current;
      if (anchor) {
        if (!anchor.follow) anchor.until = Math.max(anchor.until, performance.now() + ANCHOR_EXTEND_MS);
        // Resize observers run after layout and before paint: correct now.
        correctAnchor();
        return;
      }
      if (nextScrollHeight <= previousScrollHeight) {
        return;
      }

      const wasAtBottomBeforeResize =
        previousScrollHeight > 0 &&
        previousScrollHeight - container.scrollTop - container.clientHeight <=
          1;
      if (
        userScrolledAwayFromTailRef.current ||
        !(
          shouldStickToBottomRef.current ||
          wasAtBottomBeforeResize ||
          isTailVisibleRef.current
        )
      ) {
        return;
      }

      window.requestAnimationFrame(() => {
        if (!userScrolledAwayFromTailRef.current && !pendingRestoreRef.current) scrollToBottom();
      });
    });

    observer.observe(content);
    // A bottom panel (terminal) or keyboard can shrink the viewport without a
    // content change. Keep the newest reply above the composer if the reader
    // was following the tail.
    let lastClientHeight = container.clientHeight;
    const viewportObserver = new ResizeObserver(() => {
      const nextClientHeight = container.clientHeight;
      const previousClientHeight = lastClientHeight;
      lastClientHeight = nextClientHeight;
      if (nextClientHeight === 0 || nextClientHeight >= previousClientHeight) {
        return;
      }
      if (
        pendingRestoreRef.current ||
        userScrolledAwayFromTailRef.current ||
        !(shouldStickToBottomRef.current || isTailVisibleRef.current)
      ) {
        return;
      }
      window.requestAnimationFrame(() => {
        if (!userScrolledAwayFromTailRef.current && !pendingRestoreRef.current) scrollToBottom();
      });
    });
    viewportObserver.observe(container);
    return () => {
      observer.disconnect();
      viewportObserver.disconnect();
    };
  }, [correctAnchor, scrollToBottom]);

  useEffect(() => {
    if (!shouldStickToBottomRef.current || userScrolledAwayFromTailRef.current) {
      previousBottomSpacerRef.current = bottomSpacer;
      return;
    }

    if (bottomSpacer === previousBottomSpacerRef.current) {
      return;
    }

    previousBottomSpacerRef.current = bottomSpacer;
    const frame = window.requestAnimationFrame(() => {
      if (!userScrolledAwayFromTailRef.current) scrollToBottom();
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [bottomSpacer, scrollToBottom]);

  useEffect(() => {
    onTailVisibilityChange?.(isTailVisible);
  }, [isTailVisible, onTailVisibilityChange]);

  useEffect(() => stopAnchor, [stopAnchor]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    const content = scrollContentRef.current;
    if (!container || !content) return;
    return observeTurnRendering(container, content, () =>
      userScrolledAwayFromTailRef.current && !anchorRef.current && !pendingRestoreRef.current &&
      !pendingPrependScrollRef.current);
  }, [effectiveStateKey]);

  return {
    scrollContainerRef,
    scrollContentRef,
    tailSentinelRef,
    topSentinelRef,
    isTailVisible,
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
    loadedHiddenCount,
    unloadedHiddenCount,
    showLoadAll,
    handleLoadEarlierClick,
    handleLoadAllClick,
  };
}
