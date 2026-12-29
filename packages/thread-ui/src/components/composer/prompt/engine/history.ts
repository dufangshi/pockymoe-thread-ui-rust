import { isSameRange } from './text';
import type { CardDescriptor, TextRange } from './types';

export interface HistoryEntry {
  readonly cards?: readonly CardDescriptor[];
  readonly text: string;
  readonly selection: TextRange;
}

export type EditGroup = 'insert' | 'delete' | 'compose' | 'replace';

const IDLE_BREAK = 700;
const MAX_GROUP_SPAN = 4000;
const MAX_ENTRIES = 200;
const MAX_CHARACTERS = 2_000_000;

export class EditHistory {
  #entries: HistoryEntry[];
  #index = 0;
  #group: EditGroup | null = null;
  #startedAt = 0;
  #touchedAt = 0;

  constructor(initial: HistoryEntry) {
    this.#entries = [initial];
  }

  record(entry: HistoryEntry, group: EditGroup, at: number): void {
    const isRecent = at - this.#touchedAt < IDLE_BREAK && at - this.#startedAt < MAX_GROUP_SPAN;
    const extendsGroup =
      group !== 'replace' && group === this.#group && (group === 'compose' || isRecent);
    this.#entries.length = this.#index + 1;
    if (extendsGroup) {
      this.#entries[this.#index] = entry;
    } else {
      this.#entries.push(entry);
      this.#index = this.#entries.length - 1;
      this.#group = group;
      this.#startedAt = at;
      this.#trim();
    }
    this.#touchedAt = at;
  }

  noteSelection(selection: TextRange): void {
    const current = this.#entries[this.#index];
    if (current === undefined || isSameRange(selection, current.selection)) return;
    this.#entries[this.#index] = { ...current, selection };
    if (this.#group !== 'compose') this.seal();
  }

  seal(): void {
    this.#group = null;
  }

  undo(): HistoryEntry | null {
    return this.#travel(-1);
  }

  redo(): HistoryEntry | null {
    return this.#travel(1);
  }

  reset(entry: HistoryEntry): void {
    this.#entries = [entry];
    this.#index = 0;
    this.seal();
  }

  #travel(step: number): HistoryEntry | null {
    const entry = this.#entries[this.#index + step];
    if (entry === undefined) return null;
    this.#index += step;
    this.seal();
    return entry;
  }

  #trim(): void {
    let characters = this.#entries.reduce((total, entry) => total + entry.text.length, 0);
    while (
      this.#entries.length > 2 &&
      (this.#entries.length > MAX_ENTRIES || characters > MAX_CHARACTERS)
    ) {
      characters -= this.#entries.shift()?.text.length ?? 0;
      this.#index -= 1;
    }
  }
}
