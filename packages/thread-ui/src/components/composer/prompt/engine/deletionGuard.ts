import type { CardSpan, TextRange } from './types';

export type DeletionDirection = 'backward' | 'forward';

export interface DeletionRequest<Card extends CardSpan> {
  readonly caret: number;
  readonly direction: DeletionDirection;
  readonly target: TextRange | null;
  readonly cards: readonly Card[];
}

export type DeletionPlan<Card extends CardSpan> =
  | { readonly kind: 'native' }
  | { readonly kind: 'text'; readonly range: TextRange }
  | { readonly kind: 'card'; readonly card: Card };

export function planDeletion<Card extends CardSpan>(
  request: DeletionRequest<Card>,
): DeletionPlan<Card> {
  const { caret, direction, target, cards } = request;
  const isBackward = direction === 'backward';
  const adjacent = cards.find((card) => (isBackward ? card.end : card.start) === caret);
  if (adjacent !== undefined) return { kind: 'card', card: adjacent };
  if (target === null) return { kind: 'native' };

  const touched = cards.filter((card) => card.start < target.end && card.end > target.start);
  const nearest = isBackward ? touched.at(-1) : touched[0];
  if (nearest === undefined) return { kind: 'native' };

  const range = isBackward
    ? { start: nearest.end, end: target.end }
    : { start: target.start, end: nearest.start };
  return range.start < range.end ? { kind: 'text', range } : { kind: 'card', card: nearest };
}

export type CardVerdict = 'arm' | 'hold' | 'remove';

export const DEFAULT_RUN_GAP = 160;

export class DeletionRun {
  readonly #gap: number;
  #lastAt = Number.NEGATIVE_INFINITY;
  #armedKey: string | null = null;

  constructor(gap: number = DEFAULT_RUN_GAP) {
    this.#gap = gap;
  }

  passText(at: number): void {
    this.#lastAt = at;
    this.#armedKey = null;
  }

  hitCard(key: string, at: number, isRepeating: boolean): CardVerdict {
    const continues = isRepeating || at - this.#lastAt < this.#gap;
    this.#lastAt = at;
    if (this.#armedKey !== key) {
      this.#armedKey = key;
      return 'arm';
    }
    return continues ? 'hold' : 'remove';
  }

  disarm(): void {
    this.#armedKey = null;
  }
}
