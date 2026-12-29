import { collapsedAt, findChange, mapOffset } from './text';
import type { CardDescriptor, CardSpan, SerializedPrompt, TextRange } from './types';

export type PromptToken =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'card'; readonly card: CardDescriptor };

interface MarkerCandidate {
  readonly card: CardDescriptor;
  next: number;
}

function nextMatch(
  candidates: readonly MarkerCandidate[],
  text: string,
  cursor: number,
): MarkerCandidate | null {
  let best: MarkerCandidate | null = null;
  for (const candidate of candidates) {
    const { placeholder } = candidate.card;
    if (candidate.next !== -1 && candidate.next < cursor) {
      candidate.next = text.indexOf(placeholder, cursor);
    }
    if (candidate.next === -1) continue;
    const isBetter =
      best === null ||
      candidate.next < best.next ||
      (candidate.next === best.next && placeholder.length > best.card.placeholder.length);
    if (isBetter) best = candidate;
  }
  return best;
}

export function tokenizePrompt(text: string, cards: Iterable<CardDescriptor>): PromptToken[] {
  const candidates = Array.from(cards)
    .filter((card) => card.placeholder.length > 0)
    .map((card) => ({ card, next: text.indexOf(card.placeholder) }));
  const tokens: PromptToken[] = [];
  let cursor = 0;
  let match = nextMatch(candidates, text, cursor);
  while (match !== null) {
    if (match.next > cursor) tokens.push({ kind: 'text', text: text.slice(cursor, match.next) });
    tokens.push({ kind: 'card', card: match.card });
    cursor = match.next + match.card.placeholder.length;
    match = nextMatch(candidates, text, cursor);
  }
  if (cursor < text.length) tokens.push({ kind: 'text', text: text.slice(cursor) });
  return tokens;
}

export function snapRange(prompt: SerializedPrompt, range: TextRange): TextRange {
  const clamp = (offset: number): number => Math.max(0, Math.min(offset, prompt.text.length));
  const cardAround = (offset: number): CardSpan | undefined =>
    prompt.cards.find((card) => card.start < offset && offset < card.end);
  const start = clamp(Math.min(range.start, range.end));
  const end = clamp(Math.max(range.start, range.end));
  const startCard = cardAround(start);
  if (start === end) {
    if (startCard === undefined) return collapsedAt(start);
    const isNearStart = start - startCard.start < startCard.end - start;
    return collapsedAt(isNearStart ? startCard.start : startCard.end);
  }
  return { start: startCard?.start ?? start, end: cardAround(end)?.end ?? end };
}

export function cardsWithin<Card extends CardSpan>(
  cards: readonly Card[],
  range: TextRange,
): Card[] {
  return cards.filter((card) => card.start >= range.start && card.end <= range.end);
}

export function findLostCards<Card extends CardSpan>(
  before: readonly Card[],
  after: readonly CardSpan[],
  released: ReadonlySet<string>,
): Card[] {
  const surviving = after.map((card) => card.placeholder);
  return before.filter((card) => {
    const index = surviving.indexOf(card.placeholder);
    if (index !== -1) {
      surviving.splice(index, 1);
      return false;
    }
    return !released.has(card.placeholder);
  });
}

export interface CardPlacement<Card extends CardSpan> {
  readonly card: Card;
  readonly offset: number;
  readonly precedesChange: boolean;
}

function withoutCards({ text, cards }: SerializedPrompt): string {
  let plain = '';
  let cursor = 0;
  for (const card of cards) {
    plain += text.slice(cursor, card.start);
    cursor = card.end;
  }
  return plain + text.slice(cursor);
}

function toPlainOffset(cards: readonly CardSpan[], offset: number): number {
  return cards.reduce(
    (plain, card) => (card.end <= offset ? plain - (card.end - card.start) : plain),
    offset,
  );
}

export function relocateCards<Card extends CardSpan>(
  before: SerializedPrompt,
  after: SerializedPrompt,
  lost: readonly Card[],
): CardPlacement<Card>[] {
  const change = findChange(withoutCards(before), withoutCards(after));
  return lost.map((card) => {
    const origin = toPlainOffset(before.cards, card.start);
    const target = mapOffset(change, origin);
    let offset = target;
    for (const survivor of after.cards) {
      const survivorTarget = toPlainOffset(after.cards, survivor.start);
      const original = before.cards.find((entry) => entry.placeholder === survivor.placeholder);
      const isEarlier =
        survivorTarget < target ||
        (survivorTarget === target && original !== undefined && original.start < card.start);
      if (isEarlier) offset += survivor.end - survivor.start;
    }
    return { card, offset, precedesChange: origin <= change.start };
  });
}

export function shiftPastPlacements(
  offset: number,
  placements: readonly CardPlacement<CardSpan>[],
): number {
  return placements.reduce((shifted, placement) => {
    const isBefore =
      placement.offset < offset || (placement.offset === offset && placement.precedesChange);
    return isBefore ? shifted + placement.card.end - placement.card.start : shifted;
  }, offset);
}
