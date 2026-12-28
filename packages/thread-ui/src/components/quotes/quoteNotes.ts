import { useSyncExternalStore } from 'react';
import type { PromptQuote } from '../composer/promptQuotes';

/** A quote waiting in the composer, as the place it was taken from shows it. */
export interface QuoteNote {
  id: string;
  /** Its number in the prompt. */
  n: string;
  quote: PromptQuote;
  save: (comment: string) => void;
  remove: () => void;
}

export interface QuoteNotesState {
  /** A composer is there to take quotes. */
  connected: boolean;
  notes: readonly QuoteNote[];
}

const NOTHING: QuoteNotesState = { connected: false, notes: [] };

/**
 * One pane's quotes that are not sent yet, told by its composer and followed by
 * the diffs beside it: a comment on a line stays under its line until it goes.
 */
export class QuoteNotes {
  private state = NOTHING;
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  get = () => this.state;
  private set(state: QuoteNotesState) {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
  }
  connect(connected: boolean) {
    if (connected !== this.state.connected) this.set({ connected, notes: connected ? this.state.notes : [] });
  }
  publish(notes: readonly QuoteNote[]) {
    const { notes: shown } = this.state;
    if (notes.length === shown.length && notes.every((note, index) => note.id === shown[index]!.id && note.n === shown[index]!.n && note.quote === shown[index]!.quote)) return;
    this.set({ ...this.state, notes });
  }
}

const never = () => () => {};
const nothing = () => NOTHING;
export function useQuoteNotes(source: QuoteNotes | null | undefined) {
  return useSyncExternalStore(source?.subscribe ?? never, source?.get ?? nothing, nothing);
}

/**
 * The notes that belong under one line of a diff: they end on it, on its side,
 * and quote the words it has here. The same line number in another version of the
 * file is another line.
 */
export function notesAtLine(notes: readonly QuoteNote[], path: string, side: 'old' | 'new', line: number, text: string) {
  return notes.filter(({ quote }) => quote.path === path && (quote.endLine ?? quote.startLine) === line
    && (quote.side === 'old') === (side === 'old') && lastLine(quote.text) === text.trim());
}

const lastLine = (text: string) => text.slice(text.lastIndexOf('\n') + 1).trim();

const FLASH_MS = 1600;
/** Brings a place a quote points at into view and lights it up for a moment. */
export function flashPlace(element: HTMLElement) {
  element.scrollIntoView?.({ block: 'center' });
  element.dataset.quoteFlash = 'true';
  window.setTimeout(() => { delete element.dataset.quoteFlash; }, FLASH_MS);
}

/** Goes to a waiting quote's note under its line, wherever one is shown now. */
export function revealNote(id: string) {
  const shown = [...document.querySelectorAll<HTMLElement>('[data-line-note]')].find((node) => node.dataset.lineNote === id && node.getClientRects().length > 0);
  if (!shown) return false;
  flashPlace(shown);
  shown.focus({ preventScroll: true });
  return true;
}
