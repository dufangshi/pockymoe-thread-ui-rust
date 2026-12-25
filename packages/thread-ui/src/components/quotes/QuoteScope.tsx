import { createContext, useContext, useEffect, useRef } from 'react';
import { translate } from '../../i18n';
import type { PromptQuote } from '../composer/promptQuotes';

/** A quote still in the composer: its comment can be changed and it can be removed. */
export interface QuoteAnnotation {
  save: (comment: string) => void;
  remove: () => void;
}

/** What "Ask in side chat" receives: the selected passage and where it is. */
export interface SideChatQuote {
  text: string;
  turnId: string;
  itemId: string;
  /** `TURN_ID/ITEM_ID`, as in the `ref` of a sent quote. */
  ref: string;
}

/**
 * One conversation pane's quoting: its composer takes quotes in, and anything in
 * the pane (the composer's annotations, a quote in a sent prompt) can go to where
 * a quote came from. Each pane of a split has its own scope.
 */
export interface QuoteScope {
  /** The composer that takes quotes registers here; it returns the release. */
  connect: (insert: (quote: PromptQuote) => void) => () => void;
  /** Adds a quote to this pane's composer; false when it has none. */
  insert: (quote: PromptQuote) => boolean;
  /**
   * Goes to the quoted passage in the conversation and marks it with its number.
   * With an annotation (a quote still in the composer) the mark offers its
   * comment. `from` is the control that asked, for focus and the fallback card.
   */
  reveal: (quote: PromptQuote, n: number | string, from: HTMLElement | null, annotation?: QuoteAnnotation) => void;
  /** When given (and no quick ask is), a selection also offers "Ask in side chat". */
  onAskInSideChat?: (quote: SideChatQuote) => void;
  /**
   * When given, a selection also offers "Ask aside": a quick side question
   * answered once from the thread's context, outside its history. It takes
   * the pill's second segment in place of the side chat.
   */
  onQuickAsk?: (quote: SideChatQuote) => void;
}

export const QuoteScopeContext = createContext<QuoteScope | null>(null);

export function useQuoteScope() {
  return useContext(QuoteScopeContext);
}

/** Registers a composer's insert with the pane's scope while it is mounted. */
export function useQuoteSink(insert: (quote: PromptQuote) => void) {
  const scope = useQuoteScope();
  const latest = useRef(insert);
  latest.current = insert;
  useEffect(() => scope?.connect((quote) => latest.current(quote)), [scope]);
}

/** Who a quote is from and where, e.g. "Agent · turn 12" or "src/auth.ts:1". */
export function quoteSource(quote: PromptQuote) {
  if (quote.path) {
    const start = quote.startLine ?? 1;
    const end = quote.endLine ?? start;
    return end !== start ? `${quote.path}:${start}–${end}` : `${quote.path}:${start}`;
  }
  const who = translate(quote.from === 'user' ? 'chat.quoteFromYou' : 'chat.quoteFromAgent');
  return quote.turn ? `${who} · ${translate('chat.quoteTurn', { turn: quote.turn })}` : who;
}

/** A quote's one-line excerpt: the file and lines for code, else its words on one line. */
export function quoteExcerpt(quote: PromptQuote) {
  const words = quote.text.replace(/\s+/g, ' ').trim();
  return quote.path ? `${quoteSource({ ...quote, path: quote.path.split(/[\\/]/).pop() || quote.path })} ${words}` : words;
}

/** Whether a quote can be shown where it was in the conversation. */
export function quoteHasSource(quote: PromptQuote) {
  return !quote.path && Boolean(quote.turnId && quote.itemId);
}
