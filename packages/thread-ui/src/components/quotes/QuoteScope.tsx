import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { translate } from '../../i18n';
import type { PromptQuote } from '../composer/promptQuotes';
import type { QuoteNote, QuoteNotes } from './quoteNotes';

/** A quote still in the composer: its comment can be changed and it can be removed. */
export interface QuoteAnnotation {
  /** Its id among the composer's quotes. */
  id?: string;
  save: (comment: string) => void;
  remove: () => void;
}

/**
 * The host's ⋯ menu of annotations: `notes` are the ones it is about, `all` every
 * one in the list when there are several, `anchor` what a window it opens hangs from;
 * `onAct` closes the list once an action was chosen.
 */
export type QuoteMenu = (input: { notes: readonly QuoteNote[]; all?: readonly QuoteNote[]; anchor: HTMLElement; onAct?: () => void }) => ReactNode;

export interface InsertQuoteOptions {
  /** Leave the focus where it is: more quotes follow from the same place. */
  keepFocus?: boolean;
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
  connect: (insert: (quote: PromptQuote, options?: InsertQuoteOptions) => void) => () => void;
  /** Adds a quote to this pane's composer; false when it has none. */
  insert: (quote: PromptQuote, options?: InsertQuoteOptions) => boolean;
  /** The quotes waiting in this pane's composer. */
  notes: QuoteNotes;
  menu?: QuoteMenu | undefined;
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
export function useQuoteSink(insert: (quote: PromptQuote, options?: InsertQuoteOptions) => void) {
  const scope = useQuoteScope();
  const latest = useRef(insert);
  latest.current = insert;
  useEffect(() => scope?.connect((quote, options) => latest.current(quote, options)), [scope]);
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
