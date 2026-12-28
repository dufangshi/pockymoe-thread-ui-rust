import { useLayoutEffect, type RefObject } from 'react';

/** How long newly written words take to reach their full colour, in steps. */
export const STREAM_FADE_MS = 150;
export const STREAM_FADE_STEPS = 4;
/** More text than this at once is a catch-up (a reconnect, a restored page), not writing. */
const MAX_FADED = 1_200;

/** The pieces still arriving, as offsets into the rendered text. */
export interface FadingPiece { start: number; end: number; at: number }

/** The part of `next` that was not on screen before. Markdown rewrites its tail
    while it is written (`**bo` turns into a bold "bo"), so only the length by
    which the text grew counts as new: words already read never fade again. */
export function appendedPiece(previous: string, next: string): { start: number; end: number } | null {
  const grown = next.length - previous.length;
  return grown > 0 && grown <= MAX_FADED ? { start: next.length - grown, end: next.length } : null;
}

/** Text positions for pieces near the end of `root`, found from its end so the
    cost follows what is new and not how long the answer is. */
export function rangesFromEnd(root: Node, length: number, pieces: readonly FadingPiece[]) {
  const found = pieces.map(() => [] as StaticRange[]);
  const from = Math.min(...pieces.map((piece) => piece.start));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = lastText(root, walker);
  let end = length;
  while (node && end > from) {
    const start = end - node.data.length;
    pieces.forEach((piece, index) => {
      const a = Math.max(piece.start, start), b = Math.min(piece.end, end);
      if (a < b) found[index]!.push(new StaticRange({ startContainer: node!, startOffset: a - start, endContainer: node!, endOffset: b - start }));
    });
    end = start;
    node = walker.previousNode() as Text | null;
  }
  return found;
}

function lastText(root: Node, walker: TreeWalker) {
  let last: Node = root;
  while (last.lastChild) last = last.lastChild;
  if (last === root) return null;
  walker.currentNode = last;
  return (last.nodeType === Node.TEXT_NODE ? last : walker.previousNode()) as Text | null;
}

let steps: Highlight[] | null = null;
function fadeSteps() {
  if (steps) return steps;
  steps = Array.from({ length: STREAM_FADE_STEPS }, () => new Highlight());
  steps.forEach((highlight, index) => CSS.highlights.set(`stream-fade-${index + 1}`, highlight));
  return steps;
}

const canFade = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined'
  && typeof StaticRange !== 'undefined' && typeof MutationObserver !== 'undefined'
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Words of an answer that is being written come in softly
    (docs/ui-principles.md §6). They are only painted lighter for a moment,
    through CSS highlights: no element is added, so nothing moves, Markdown and
    React keep their nodes, and a long answer costs no more than a short one.
    Text that was there when the message appeared, and finished text, is left
    alone. A browser without highlights shows the words at once. */
export function useStreamingFade(ref: RefObject<HTMLElement | null>, streaming: boolean) {
  useLayoutEffect(() => {
    const host = ref.current;
    if (!streaming || !host || !canFade()) return;
    const levels = fadeSteps();
    let text = host.firstElementChild?.textContent ?? '';
    let pieces: FadingPiece[] = [];
    let painted: Array<{ level: number; ranges: StaticRange[] }> = [];
    let frame = 0;

    const erase = () => { for (const { level, ranges } of painted) for (const range of ranges) levels[level]!.delete(range); painted = []; };
    const levelAt = (at: number, now: number) => Math.floor(((now - at) / STREAM_FADE_MS) * STREAM_FADE_STEPS);
    const paint = (now: number) => {
      erase();
      pieces = pieces.filter((piece) => levelAt(piece.at, now) < STREAM_FADE_STEPS);
      const body = host.firstElementChild;
      if (!pieces.length || !body) return;
      painted = rangesFromEnd(body, text.length, pieces).map((ranges, index) => ({ level: Math.max(0, levelAt(pieces[index]!.at, now)), ranges }));
      for (const { level, ranges } of painted) for (const range of ranges) levels[level]!.add(range);
    };
    const step = () => {
      frame = 0;
      const now = performance.now();
      if (painted.length !== pieces.length || pieces.some((piece, index) => levelAt(piece.at, now) !== painted[index]!.level)) paint(now);
      if (pieces.length) frame = requestAnimationFrame(step);
    };
    const observer = new MutationObserver(() => {
      const next = host.firstElementChild?.textContent ?? '';
      const piece = next === text || document.hidden ? null : appendedPiece(text, next);
      text = next;
      const now = performance.now();
      if (piece) pieces.push({ ...piece, at: now });
      if (!pieces.length) return;
      // React rewrote the text nodes: point at the new ones before they are painted.
      paint(now);
      if (!frame) frame = requestAnimationFrame(step);
    });
    observer.observe(host, { childList: true, characterData: true, subtree: true });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); erase(); };
  }, [ref, streaming]);
}
