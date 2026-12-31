import { revealCaret } from './caretViewport';
import { KeyOrder } from '../keyOrder';
import { textFromClipboardHtml } from '../document';
import { CARD_ACTION_ATTRIBUTE, createCard, isPaintedCard, paintCard } from './cardView';
import { DEFAULT_RUN_GAP, DeletionRun, planDeletion } from './deletionGuard';
import {
  CARD_ATTRIBUTE,
  insertAtPosition,
  readDocument,
  settleTail,
  toDomPosition,
  toTextOffset,
  writeDocument,
} from './domModel';
import type { CardSegment, EditorDocument } from './domModel';
import { EditHistory } from './history';
import type { EditGroup } from './history';
import {
  cardsWithin,
  findLostCards,
  relocateCards,
  shiftPastPlacements,
  snapRange,
  tokenizePrompt,
} from './markers';
import {
  collapsedAt,
  isCollapsed,
  isSameRange,
  mapOffset,
  mapRange,
  normalizeNewlines,
  spliceText,
} from './text';
import type {
  BlurReason,
  CardDescriptor,
  CardEvent,
  ChangeOrigin,
  EditorLabels,
  EditorSnapshot,
  InsertOptions,
  ReplaceOptions,
  TextRange,
} from './types';

export interface EditorCallbacks {
  readonly onChange: (snapshot: EditorSnapshot, origin: ChangeOrigin) => void;
  readonly onSelectionChange: (snapshot: EditorSnapshot) => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onPasteFiles: (files: readonly File[], text: string) => boolean;
  readonly onFocus: () => void;
  readonly onBlur: (reason: BlurReason) => void;
  readonly onCardOpen: (event: CardEvent) => void;
  readonly onCardMenu: (event: CardEvent) => boolean;
  readonly onAnnounce: (message: string) => void;
}

export interface EditorControllerOptions {
  readonly text: string;
  readonly selection?: TextRange | undefined;
  readonly revision?: number | undefined;
  readonly cards: readonly CardDescriptor[];
  readonly labels: EditorLabels;
  readonly isDisabled?: boolean | undefined;
  readonly callbacks: EditorCallbacks;
  readonly clock?: (() => number) | undefined;
  readonly scheduleFrame?: ((callback: () => void) => void) | undefined;
}

interface PointLocator {
  caretPositionFromPoint?: (
    clientX: number,
    clientY: number,
  ) => { readonly offsetNode: Node; readonly offset: number } | null;
  caretRangeFromPoint?: (clientX: number, clientY: number) => Range | null;
}

interface ArmedCard {
  readonly element: HTMLElement;
  readonly caret: number;
}

const IME_KEY_CODE = 229;
const NATIVE_INSERTIONS = new Set(['insertText', 'insertParagraph', 'insertLineBreak']);

function lineStart(text: string, caret: number): number {
  return caret === 0 ? 0 : text.lastIndexOf('\n', caret - 1) + 1;
}

function groupOf(inputType: string, isComposing: boolean): EditGroup {
  if (isComposing || inputType.includes('Composition')) return 'compose';
  if (inputType.startsWith('delete')) return 'delete';
  return NATIVE_INSERTIONS.has(inputType) ? 'insert' : 'replace';
}

function letterOf(event: KeyboardEvent): string {
  return /^[a-z]$/i.test(event.key)
    ? event.key.toLowerCase()
    : event.code.replace(/^Key/, '').toLowerCase();
}

function historyDirection(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (event.altKey) return null;
  const isApple = /Mac|iPhone|iPad/.test(navigator.userAgent);
  const hasModifier = isApple
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
  if (!hasModifier) return null;
  const letter = letterOf(event);
  if (letter === 'z') return event.shiftKey ? 'redo' : 'undo';
  return letter === 'y' && !isApple && !event.shiftKey ? 'redo' : null;
}

export class EditorController {
  readonly #root: HTMLElement;
  readonly #callbacks: EditorCallbacks;
  readonly #clock: () => number;
  readonly #scheduleFrame: (callback: () => void) => void;
  readonly #lifetime = new AbortController();
  readonly #observer: MutationObserver;
  readonly #history: EditHistory;
  readonly #deletionRun = new DeletionRun();
  readonly #keyOrder = new KeyOrder();
  #insertion: (TextRange & { lastStart: number }) | null = null;
  #backwardFloor: number | null = null;
  #lastKeylessDelete: number | null = null;
  #misplaced: { target: TextRange; intended: TextRange; data: string } | null = null;
  #pendingComposition = false;
  readonly #registry = new Map<string, CardDescriptor>();
  #labels: EditorLabels;
  #declared: readonly CardDescriptor[];
  #content: EditorDocument;
  #selection: TextRange;
  #announced: TextRange | null = null;
  #released: ReadonlySet<string> | null = null;
  #armed: ArmedCard | null = null;
  #dragged: TextRange | null = null;
  #revision = 0;
  #isDisabled = false;
  #isComposing = false;
  #keyIsRepeating = false;
  #pointerIsFocusing = false;
  #windowIsAway = false;
  #revealIsQueued = false;
  #promotionIsDeferred = false;

  constructor(root: HTMLElement, options: EditorControllerOptions) {
    this.#root = root;
    this.#callbacks = options.callbacks;
    this.#labels = options.labels;
    this.#declared = options.cards;
    this.#revision = options.revision ?? 0;
    this.#clock = options.clock ?? (() => performance.now());
    this.#scheduleFrame =
      options.scheduleFrame ?? ((callback) => void requestAnimationFrame(callback));
    this.#register(options.cards);

    const text = normalizeNewlines(options.text);
    this.#writeText(text, true);
    this.#content = readDocument(root);
    this.#selection = snapRange(this.#content, options.selection ?? collapsedAt(text.length));
    this.#history = new EditHistory({ text: this.#content.text, selection: this.#selection, cards: this.#activeCards() });
    this.#repaintCards();
    this.#syncEmptyState();
    this.#applyEditability(options.isDisabled ?? false);

    this.#observer = new MutationObserver(() => this.#absorb('insert'));
    this.#observer.observe(root, { childList: true, characterData: true, subtree: true });
    this.#listen();
  }

  destroy(): void {
    this.#lifetime.abort();
    this.#observer.disconnect();
  }

  snapshot(): EditorSnapshot {
    this.#flushMutations();
    return {
      cards: this.#activeCards(),
      text: this.#content.text,
      selection: this.#currentSelection(),
      revision: this.#revision,
    };
  }

  focus(): void {
    if (this.#isDisabled || this.#hasFocus()) return;
    this.#pointerIsFocusing = false;
    this.#root.focus({ preventScroll: true });
    if (!isSameRange(this.#selection, this.#readSelection())) this.#placeSelection(this.#selection);
  }

  blur(): void {
    if (this.#root.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }

  select(range: TextRange, options: { readonly focus?: boolean | undefined } = {}): void {
    this.#flushMutations();
    const snapped = snapRange(this.#content, range);
    this.#endKeyRun();
    this.#placeSelection(snapped);
    this.#updateSelection(snapped);
    if (this.#hasFocus()) this.#queueReveal();
    if (options.focus === true) this.focus();
  }

  replace(text: string, options: ReplaceOptions = {}): boolean {
    if (!this.#accepts(options.ifRevision)) return false;
    if (options.resetHistory === true) this.#resetRegistry();
    this.#register(options.cards ?? []);
    const normalized = normalizeNewlines(text);
    const toNormalized = (offset: number): number =>
      normalizeNewlines(text.slice(0, offset)).length;
    const selection =
      options.selection === undefined
        ? collapsedAt(normalized.length)
        : {
            start: toNormalized(options.selection.start),
            end: toNormalized(options.selection.end),
          };
    this.#apply(normalized, selection, options.resetHistory === true ? 'reset' : 'replace', 'host');
    if (options.focus === true) this.focus();
    return true;
  }

  insert(text: string, options: InsertOptions = {}): boolean {
    if (!this.#accepts(options.ifRevision)) return false;
    this.#register(options.cards ?? []);
    const insertion = normalizeNewlines(text);
    const current = this.#currentSelection();
    const range = snapRange(this.#content, options.range ?? current);
    const insertedEnd = range.start + insertion.length;
    const selection =
      options.selection === 'preserve'
        ? mapRange({ start: range.start, removedEnd: range.end, insertedEnd }, current)
        : (options.selection ?? collapsedAt(insertedEnd));
    this.#apply(spliceText(this.#content.text, range, insertion), selection, 'replace', 'host');
    if (options.focus === true) this.focus();
    return true;
  }

  removeCard(clientId: string): boolean {
    this.#flushMutations();
    const targets = this.#content.cards.filter(
      (card) => this.#registry.get(card.placeholder)?.clientId === clientId,
    );
    return this.#removeCards(targets, 'card', true);
  }

  load(text: string): void {
    this.#resetRegistry();
    this.#revision += 1;
    const normalized = normalizeNewlines(text);
    this.#apply(normalized, collapsedAt(normalized.length), 'reset', 'load');
  }

  undo(): boolean {
    return this.#travel('undo');
  }

  redo(): boolean {
    return this.#travel('redo');
  }

  offsetAtPoint(clientX: number, clientY: number): number | null {
    const locator = document as unknown as PointLocator;
    const position = locator.caretPositionFromPoint?.(clientX, clientY) ?? null;
    const range = position === null ? locator.caretRangeFromPoint?.(clientX, clientY) : null;
    const node = position?.offsetNode ?? range?.startContainer ?? null;
    if (node === null || !this.#root.contains(node)) return null;
    return toTextOffset(this.#content, node, position?.offset ?? range?.startOffset ?? 0);
  }

  setCards(cards: readonly CardDescriptor[]): void {
    this.#flushMutations();
    this.#declared = cards;
    const hasNewMarkers = this.#register(cards);
    this.#repaintCards();
    if (hasNewMarkers) this.#promoteMarkers();
  }

  setLabels(labels: EditorLabels): void {
    this.#labels = labels;
    this.#repaintCards();
  }

  setDisabled(isDisabled: boolean): void {
    if (isDisabled !== this.#isDisabled) this.#applyEditability(isDisabled);
  }

  #applyEditability(isDisabled: boolean): void {
    this.#isDisabled = isDisabled;
    if (isDisabled) {
      this.#root.setAttribute('contenteditable', 'false');
      return;
    }
    this.#root.setAttribute('contenteditable', 'plaintext-only');
    if (this.#root.contentEditable === 'inherit') {
      this.#root.setAttribute('contenteditable', 'true');
    }
  }

  #listen(): void {
    const root = this.#root;
    const options = { signal: this.#lifetime.signal };
    root.addEventListener('beforeinput', (event) => this.#handleBeforeInput(event), options);
    root.addEventListener('input', (event) => this.#handleInput(event), options);
    root.addEventListener('compositionstart', () => {
      // Composing a word invalidates outstanding keys, but can still be
      // part of the utterance being edited at this caret.
      this.#clearPendingKeys();
      this.#isComposing = true;
      root.dataset.imeComposing = 'true';
    }, options);
    root.addEventListener('compositionend', () => this.#handleCompositionEnd(), options);
    root.addEventListener('keydown', (event) => this.#handleKeyDown(event), options);
    root.addEventListener('keyup', event => {
      this.#keyIsRepeating = false;
      this.#keyOrder.up(event.key);
      if (event.key === 'Backspace') this.#backwardFloor = null;
    }, options);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'blur']) {
      root.addEventListener(type, () => this.#endKeyRun(), options);
    }
    root.addEventListener('copy', (event) => this.#handleCopy(event, false), options);
    root.addEventListener('cut', (event) => this.#handleCopy(event, true), options);
    root.addEventListener('paste', (event) => this.#handlePaste(event), options);
    root.addEventListener('dragstart', (event) => this.#handleDragStart(event), options);
    root.addEventListener('dragend', () => (this.#dragged = null), options);
    root.addEventListener('drop', (event) => this.#handleDrop(event), options);
    root.addEventListener('pointerdown', (event) => this.#handlePointerDown(event), options);
    root.addEventListener('mousedown', (event) => this.#handleMouseDown(event), options);
    root.addEventListener('click', (event) => this.#handleClick(event), options);
    root.addEventListener('contextmenu', (event) => this.#handleContextMenu(event), options);
    root.addEventListener('focusin', (event) => this.#handleFocusIn(event), options);
    root.addEventListener('focusout', (event) => this.#handleFocusOut(event), options);
    document.addEventListener('selectionchange', () => this.#handleSelectionChange(), options);
  }

  #endKeyRun(): void {
    this.#insertion = null;
    this.#clearPendingKeys();
  }

  #clearPendingKeys(): void {
    this.#backwardFloor = null;
    this.#lastKeylessDelete = null;
    this.#misplaced = null;
    this.#keyOrder.reset();
  }

  // A soft keyboard may send many deletes for one Backspace, or no key
  // events at all. A new press at the start of a line may join the lines.
  #trackDelete(inputType: string, selection: TextRange): void {
    if (inputType !== 'deleteContentBackward' || !isCollapsed(selection) ||
        this.#keyIsRepeating || this.#isComposing) {
      this.#backwardFloor = null;
      this.#lastKeylessDelete = null;
      return;
    }
    if (this.#backwardFloor !== null && this.#lastKeylessDelete === null) return;
    const now = this.#clock();
    if (this.#lastKeylessDelete === null || now - this.#lastKeylessDelete >= DEFAULT_RUN_GAP) {
      this.#backwardFloor = this.#deletionFloor(selection.start);
    }
    this.#lastKeylessDelete = now;
  }

  #deletionFloor(caret: number, protectSpacer = false): number | null {
    const { text, cards } = this.#content;
    const line = lineStart(text, caret);
    if (line === caret && this.#keyOrder.hasPendingText) return caret;
    let floor = line < caret ? line : 0;
    const run = this.#insertion;
    if (run?.end === caret && line < caret) {
      floor = Math.max(floor, this.#keyOrder.hasPendingText ? run.lastStart : run.start);
    } else if (protectSpacer) {
      const card = cards.findLast(item => item.end < caret);
      if (card && text[card.end] === ' ' && card.end + 1 < caret) {
        floor = Math.max(floor, card.end + 1);
      }
    }
    return floor || null;
  }

  #handleBeforeInput(event: InputEvent): void {
    if (event.defaultPrevented || this.#isDisabled) return;
    const { inputType } = event;
    if (inputType === 'historyUndo' || inputType === 'historyRedo') {
      this.#released = null;
      if (!event.cancelable) return;
      event.preventDefault();
      this.#travel(inputType === 'historyUndo' ? 'undo' : 'redo');
      return;
    }
    if (inputType.startsWith('format')) {
      event.preventDefault();
      return;
    }

    this.#flushMutations();
    const live = this.#currentSelection();
    if (!this.#isComposing && !event.isComposing) {
      // selectionchange can be delivered after input. Save the actual starting
      // range before the browser mutates or detaches the selected text node.
      if (!isSameRange(live, this.#selection)) {
        this.#endKeyRun();
        this.#updateSelection(live);
      }
      this.#trackDelete(inputType, live);
    }
    this.#misplaced = null;
    if (event.cancelable && !this.#isComposing && !event.isComposing && isCollapsed(live)) {
      if (inputType === 'deleteContentBackward' && (this.#keyOrder.backward() ||
          (this.#backwardFloor !== null && live.start <= this.#backwardFloor))) {
        event.preventDefault();
        return;
      }
      if (inputType === 'insertText' && event.data) {
        const kept = this.#keyOrder.insert(event.data);
        if (kept !== event.data) {
          event.preventDefault();
          if (kept) this.#splice(live, kept, 'insert', 'input');
          return;
        }
      }
    }
    if (!this.#isComposing && !event.isComposing && isCollapsed(live) &&
        this.#guardInsertion(event, live)) return;
    const isExplicit = !isCollapsed(live) && isSameRange(live, this.#announced);
    const mayReleaseCards = isExplicit && inputType !== 'insertReplacementText';
    const chosen = mayReleaseCards ? cardsWithin(this.#content.cards, live) : [];
    this.#released = new Set(chosen.map((card) => card.placeholder));

    if (!inputType.startsWith('delete') || inputType.includes('Composition')) return;
    if (isCollapsed(live)) {
      this.#guardDeletion(event, live.start);
    } else if (chosen.length > 0 && event.cancelable) {
      event.preventDefault();
      this.#splice(live, '', 'delete', 'input');
    }
  }

  #guardInsertion(event: InputEvent, live: TextRange): boolean {
    const { inputType, data } = event;
    if (!data || (inputType !== 'insertText' && inputType !== 'insertReplacementText')) return false;
    const line = lineStart(this.#content.text, live.start);
    if (!line) return false;
    const target = this.#targetOf(event);
    if (!target || target.start >= line) return false;

    // A stale typing target can point into another paragraph. A replacement
    // ending here may only retract this run. Leave independent spellcheck
    // targets and explicit selections alone.
    let intended = live;
    if (target.end === live.start) {
      const card = this.#content.cards.findLast(item => item.end <= live.start);
      const start = Math.max(line, card?.end ?? 0, this.#deletionFloor(live.start, true) ?? 0);
      intended = { start, end: live.end };
    } else if (inputType !== 'insertText' || target.end >= line) return false;

    if (!event.cancelable) {
      this.#misplaced = { target, intended, data };
      return false;
    }
    event.preventDefault();
    this.#splice(intended, data, 'replace', 'input');
    return true;
  }

  #guardDeletion(event: InputEvent, caret: number): void {
    const at = this.#clock();
    const target = this.#targetOf(event);
    const floor = this.#backwardFloor;
    if (event.cancelable && event.inputType === 'deleteContentBackward' &&
        floor !== null && target && target.start < floor) {
      event.preventDefault();
      if (target.end === caret && floor < caret) {
        this.#splice({ start: floor, end: caret }, '', 'delete', 'input');
      }
      return;
    }
    const plan = planDeletion({
      caret,
      direction: event.inputType.endsWith('Forward') ? 'forward' : 'backward',
      target,
      cards: this.#content.cards,
    });
    if (plan.kind !== 'card') {
      this.#disarm();
      this.#deletionRun.passText(at);
      if (plan.kind === 'text' && event.cancelable) {
        event.preventDefault();
        this.#splice(plan.range, '', 'delete', 'input');
      }
      return;
    }

    const { card } = plan;
    const key = `${card.start}:${card.placeholder}`;
    const verdict = this.#deletionRun.hitCard(key, at, this.#keyIsRepeating);
    if (verdict === 'remove') {
      if (event.cancelable) {
        event.preventDefault();
        this.#removeCards([card], 'card');
      } else {
        this.#released = new Set([card.placeholder]);
        this.#disarm();
      }
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (verdict === 'arm') this.#arm(card, caret);
  }

  #targetOf(event: InputEvent): TextRange | null {
    if (typeof event.getTargetRanges !== 'function') return null;
    const range = event.getTargetRanges()[0];
    if (range === undefined || !this.#root.contains(range.startContainer) ||
        !this.#root.contains(range.endContainer)) return null;
    const start = toTextOffset(this.#content, range.startContainer, range.startOffset);
    const end = toTextOffset(this.#content, range.endContainer, range.endOffset);
    return { start: Math.min(start, end), end: Math.max(start, end) };
  }

  #handleInput(event: Event): void {
    const inputType = event instanceof InputEvent ? event.inputType : '';
    if (event instanceof InputEvent && !this.#root.dataset.imeComposing) this.#isComposing = event.isComposing;
    this.#trackDelete(inputType, this.#selection);
    this.#absorb(groupOf(inputType, this.#isComposing), inputType === 'insertReplacementText');
  }

  #handleCompositionEnd(): void {
    this.#isComposing = false;
    delete this.#root.dataset.imeComposing;
    this.#absorb('compose');
    if (this.#pendingComposition) {
      this.#pendingComposition = false;
      this.#callbacks.onChange(this.snapshot(), 'input');
    }
    this.#history.seal();
    if (this.#promotionIsDeferred) this.#promoteMarkers();
  }

  #absorb(group: EditGroup, isCorrection = false): void {
    const before = this.#content;
    const released = this.#released;
    this.#released = null;
    const misplaced = this.#misplaced;
    this.#misplaced = null;
    const native = readDocument(this.#root);
    if (misplaced && native.text === spliceText(before.text, misplaced.target, misplaced.data)) {
      this.#splice(misplaced.intended, misplaced.data, 'replace', 'input');
      return;
    }
    const floor = this.#backwardFloor;
    const caret = this.#selection.end;
    if (group === 'delete' && floor !== null && isCollapsed(this.#selection) &&
        caret >= floor && !native.text.startsWith(before.text.slice(0, floor))) {
      // Clip only a backward deletion ending at the original caret. A
      // disjoint mutation must not cost the user the active paragraph.
      const start = caret + native.text.length - before.text.length;
      const crosses = start >= 0 && start < floor &&
        native.text === before.text.slice(0, start) + before.text.slice(caret);
      this.#splice({ start: crosses ? floor : caret, end: caret }, '', 'delete', 'input');
      return;
    }
    this.#content = native;
    if (released !== null || (before.cards.length && isCollapsed(this.#selection))) {
      this.#restoreCards(before, findLostCards(before.cards, this.#content.cards, released ?? new Set()));
    }
    if (!this.#isComposing && settleTail(this.#root)) this.#content = readDocument(this.#root);
    if (this.#content.cards.some((card) => !isPaintedCard(card.node))) this.#repaintCards();
    this.#observer.takeRecords();

    let selection = snapRange(this.#content, this.#currentSelection());
    if (!this.#isComposing && group !== 'compose' && isCollapsed(selection) && isCollapsed(this.#selection) &&
        selection.start < this.#selection.start && before.text !== this.#content.text) {
      const line = lineStart(before.text, caret);
      const after = this.#content.text;
      const end = caret + after.length - before.text.length;
      // The native selection can fall back to the root when a node is
      // replaced. Only recover a splice confined to the old line and caret.
      if (selection.start < line && end >= line &&
          after.startsWith(before.text.slice(0, line)) && after.endsWith(before.text.slice(caret))) {
        selection = collapsedAt(end);
        this.#placeSelection(selection);
      }
    }
    if (this.#content.text === before.text) this.#updateSelection(selection);
    else {
      const previous = this.#selection;
      const run = this.#insertion;
      const correcting = isCorrection || group === 'compose';
      // Changing the spelling or case of a word may leave the length and
      // caret unchanged. Keep the run only for edits within its boundaries.
      const contiguous = run && run.end === previous.end &&
        (group === 'compose' || (isCollapsed(previous) && isCollapsed(selection))) &&
        selection.end - previous.end === this.#content.text.length - before.text.length &&
        (!correcting || (this.#content.text.startsWith(before.text.slice(0, run.start)) &&
          this.#content.text.endsWith(before.text.slice(run.end))));
      if (contiguous && selection.end > run.start) {
        const lastStart = selection.end > previous.end ? previous.end : Math.min(run.lastStart, selection.end);
        this.#insertion = { start: run.start, lastStart, end: selection.end };
      } else if ((group === 'insert' || correcting) && selection.end > previous.start) {
        this.#insertion = { start: previous.start, lastStart: previous.start, end: selection.end };
      } else this.#insertion = null;
      this.#commit(selection, group, 'input');
    }
  }

  #restoreCards(before: EditorDocument, lost: readonly CardSegment[]): void {
    if (lost.length === 0) return;
    const caret = this.#isComposing ? null : this.#readSelection();
    const placements = relocateCards(before, this.#content, lost);
    for (const { card, offset } of [...placements].reverse()) {
      const position = toDomPosition(this.#root, this.#content, offset);
      insertAtPosition(position, card.node, this.#isComposing);
      this.#content = readDocument(this.#root);
    }
    if (caret === null) return;
    this.#placeSelection({
      start: shiftPastPlacements(caret.start, placements),
      end: shiftPastPlacements(caret.end, placements),
    });
  }

  #flushMutations(): void {
    if (this.#observer.takeRecords().length > 0) this.#absorb('insert');
  }

  #commit(selection: TextRange, group: EditGroup | null, origin: ChangeOrigin): void {
    const { text } = this.#content;
    const selectionMoved = !isSameRange(selection, this.#selection);
    this.#revision += 1;
    this.#selection = selection;
    const cards = this.#activeCards();
    if (group !== null) this.#history.record({ text, selection, cards }, group, this.#clock());
    if (cards.length !== this.#registry.size) {
      this.#registry.clear();
      this.#register(cards);
    }
    if (group !== 'delete') this.#disarm();
    this.#syncEmptyState();
    this.#markSelectedCards();
    const isQuietLoad = origin === 'load' && !this.#hasFocus();
    if (origin !== 'card' && !isQuietLoad && this.#hasFocus()) {
      this.#queueReveal();
    }
    this.#pendingComposition = this.#isComposing && origin === 'input';
    if (this.#pendingComposition) return;
    const snapshot = { text, selection, cards, revision: this.#revision };
    this.#callbacks.onChange(snapshot, origin);
    const isStillCurrent = this.#revision === snapshot.revision;
    if (selectionMoved && isStillCurrent) this.#callbacks.onSelectionChange(snapshot);
  }

  #updateSelection(selection: TextRange): void {
    if (isSameRange(selection, this.#selection)) return;
    this.#selection = selection;
    this.#history.noteSelection(selection);
    if (this.#armed !== null && !isSameRange(selection, collapsedAt(this.#armed.caret))) {
      this.#disarm();
    }
    this.#markSelectedCards();
    this.#callbacks.onSelectionChange({
      cards: this.#activeCards(),
      text: this.#content.text,
      selection,
      revision: this.#revision,
    });
  }

  #writeText(text: string, canReuseText: boolean): void {
    writeDocument(
      this.#root,
      tokenizePrompt(text, this.#registry.values()),
      (card) => createCard(card, this.#labels),
      canReuseText,
    );
  }

  #apply(
    text: string,
    selection: TextRange,
    group: EditGroup | 'reset' | null,
    origin: ChangeOrigin,
  ): void {
    const previousText = this.#content.text;
    if (origin !== 'input') this.#endKeyRun();
    this.#disarm();
    this.#writeText(text, !this.#isComposing);
    this.#isComposing = false;
    delete this.#root.dataset.imeComposing;
    this.#released = null;
    this.#content = readDocument(this.#root);
    this.#repaintCards();
    this.#observer.takeRecords();

    const snapped = snapRange(this.#content, selection);
    this.#placeSelection(snapped);
    if (group === 'reset') {
      this.#history.reset({ text: this.#content.text, selection: snapped, cards: this.#activeCards() });
    }
    if (this.#content.text === previousText) this.#updateSelection(snapped);
    else this.#commit(snapped, group === 'reset' ? null : group, origin);
  }

  #splice(range: TextRange, insertion: string, group: EditGroup, origin: ChangeOrigin): void {
    const target = snapRange(this.#content, range);
    const caret = collapsedAt(target.start + insertion.length);
    this.#apply(spliceText(this.#content.text, target, insertion), caret, group, origin);
  }

  #travel(direction: 'undo' | 'redo'): boolean {
    this.#flushMutations();
    const entry = this.#history[direction]();
    if (entry === null) return false;
    this.#registry.clear();
    this.#register(entry.cards ?? []);
    this.#apply(entry.text, entry.selection, null, 'history');
    return true;
  }

  #removeCards(targets: readonly CardSegment[], origin: ChangeOrigin, moveToCard = false): boolean {
    if (targets.length === 0) return false;
    let { text } = this.#content;
    let selection = moveToCard ? collapsedAt(targets[0]!.start) : this.#currentSelection();
    for (const card of [...targets].reverse()) {
      text = spliceText(text, card, '');
      const change = { start: card.start, removedEnd: card.end, insertedEnd: card.start };
      selection = mapRange(change, selection);
    }
    const descriptor = this.#registry.get(targets[0]?.placeholder ?? '');
    this.#apply(text, selection, 'replace', origin);
    if (descriptor !== undefined) {
      this.#callbacks.onAnnounce(this.#labels.cardRemoved(descriptor));
    }
    return true;
  }

  #accepts(expectedRevision: number | undefined): boolean {
    this.#flushMutations();
    return expectedRevision === undefined || expectedRevision === this.#revision;
  }

  #activeCards(): CardDescriptor[] {
    const active = new Set<CardDescriptor>();
    for (const segment of this.#content.cards) {
      const card = this.#registry.get(segment.placeholder);
      if (card) active.add(card);
    }
    return Array.from(active);
  }

  #register(cards: readonly CardDescriptor[]): boolean {
    let hasNewMarkers = false;
    for (const card of cards) {
      if (!this.#registry.has(card.placeholder)) hasNewMarkers = true;
      this.#registry.set(card.placeholder, card);
    }
    return hasNewMarkers;
  }

  #resetRegistry(): void {
    this.#registry.clear();
    this.#register(this.#declared);
  }

  #promoteMarkers(): void {
    if (this.#isComposing) {
      this.#promotionIsDeferred = true;
      return;
    }
    this.#promotionIsDeferred = false;
    const { text, cards } = this.#content;
    const expected = tokenizePrompt(text, this.#registry.values()).filter(
      (token) => token.kind === 'card',
    );
    if (expected.length !== cards.length) {
      this.#apply(text, this.#currentSelection(), null, 'host');
    }
  }

  #repaintCards(): void {
    for (const { node, placeholder } of this.#content.cards) {
      const descriptor = this.#registry.get(placeholder);
      if (descriptor !== undefined) paintCard(node, descriptor, this.#labels);
    }
  }

  #markSelectedCards(): void {
    const selected = isCollapsed(this.#selection)
      ? []
      : cardsWithin(this.#content.cards, this.#selection);
    for (const card of this.#content.cards) {
      card.node.toggleAttribute('data-selected', selected.includes(card));
    }
  }

  #arm(card: CardSegment, caret: number): void {
    this.#armed = { element: card.node, caret };
    card.node.setAttribute('data-armed', '');
    const descriptor = this.#registry.get(card.placeholder);
    if (descriptor !== undefined) this.#callbacks.onAnnounce(this.#labels.cardArmed(descriptor));
  }

  #disarm(): void {
    this.#deletionRun.disarm();
    this.#armed?.element.removeAttribute('data-armed');
    this.#armed = null;
  }

  #syncEmptyState(): void {
    this.#root.toggleAttribute('data-empty', this.#content.text === '');
  }

  #queueReveal(): void {
    if (this.#revealIsQueued) return;
    this.#revealIsQueued = true;
    this.#scheduleFrame(() => {
      this.#revealIsQueued = false;
      if (this.#lifetime.signal.aborted || !this.#hasFocus()) return;
      const offset = this.#selection.end;
      const position = toDomPosition(this.#root, this.#content, offset);
      revealCaret(this.#root, position, offset === this.#content.text.length);
    });
  }

  #hasFocus(): boolean {
    return document.activeElement === this.#root;
  }

  #readSelection(): TextRange | null {
    const selection = document.getSelection();
    const anchorNode = selection?.anchorNode ?? null;
    const focusNode = selection?.focusNode ?? null;
    if (selection === null || anchorNode === null || focusNode === null) return null;
    if (!this.#root.contains(anchorNode) || !this.#root.contains(focusNode)) return null;
    const anchor = toTextOffset(this.#content, anchorNode, selection.anchorOffset);
    const focus = toTextOffset(this.#content, focusNode, selection.focusOffset);
    return { start: Math.min(anchor, focus), end: Math.max(anchor, focus) };
  }

  #currentSelection(): TextRange {
    return (this.#hasFocus() ? this.#readSelection() : null) ?? this.#selection;
  }

  #placeSelection(range: TextRange): void {
    if (!this.#hasFocus()) return;
    const start = toDomPosition(this.#root, this.#content, range.start);
    const end = isCollapsed(range) ? start : toDomPosition(this.#root, this.#content, range.end);
    document.getSelection()?.setBaseAndExtent(start.node, start.offset, end.node, end.offset);
    this.#announced = range;
  }

  #handleSelectionChange(): void {
    if (!this.#hasFocus()) return;
    this.#flushMutations();
    const live = this.#readSelection();
    if (live === null) return;
    if (!this.#isComposing && !isSameRange(live, this.#selection)) this.#endKeyRun();
    this.#announced = live;
    this.#updateSelection(live);
  }

  #handleKeyDown(event: KeyboardEvent): void {
    this.#keyIsRepeating = event.repeat;
    const card = this.#cardAt(event.target);
    if (card !== null) {
      this.#handleCardKey(event, card);
      return;
    }
    if (this.#isComposing || event.isComposing) return;
    if (event.keyCode === IME_KEY_CODE) {
      // Voice keyboards also use 229 for complete text chunks. Track their
      // order only. Never run editor shortcuts on an IME key.
      if (isCollapsed(this.#currentSelection())) this.#keyOrder.down(event.key);
      return;
    }
    this.#announced = this.#readSelection() ?? this.#announced;
    this.#callbacks.onKeyDown(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
        /^(Arrow|Home|End|Page|Escape|Tab|Enter)/.test(event.key) || !isCollapsed(this.#currentSelection())) {
      this.#endKeyRun();
    } else {
      if (event.key === 'Backspace') {
        this.#lastKeylessDelete = null;
        this.#backwardFloor = event.repeat ? null : this.#deletionFloor(this.#currentSelection().start, true);
      }
      this.#keyOrder.down(event.key);
    }
    if (event.defaultPrevented) return;
    const direction = historyDirection(event);
    if (direction === null) return;
    event.preventDefault();
    this.#travel(direction);
  }

  #handleCardKey(event: KeyboardEvent, card: CardSegment): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.#openCard(card);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      if (this.#isDisabled) return;
      this.#removeCards([card], 'card');
      this.select(collapsedAt(card.start), { focus: true });
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.select(collapsedAt(card.start), { focus: true });
    } else if (['ArrowRight', 'ArrowDown', 'Escape'].includes(event.key)) {
      event.preventDefault();
      this.select(collapsedAt(card.end), { focus: true });
    }
  }

  #handleCopy(event: ClipboardEvent, isCut: boolean): void {
    this.#flushMutations();
    const live = this.#readSelection();
    if (live === null || isCollapsed(live) || event.clipboardData === null) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', this.#content.text.slice(live.start, live.end));
    if (isCut && !this.#isDisabled) this.#splice(live, '', 'replace', 'input');
  }

  #handlePaste(event: ClipboardEvent): void {
    this.#endKeyRun();
    const data = event.clipboardData;
    if (!data || this.#isDisabled || event.defaultPrevented) return;
    event.preventDefault();
    this.#flushMutations();
    const text = normalizeNewlines(data.getData('text/plain') || textFromClipboardHtml(data.getData('text/html')) || data.getData('text/uri-list') || '');
    const files = Array.from(data.files ?? []);
    if (!files.length) for (const item of Array.from(data.items ?? [])) {
      const file = item.kind === 'file' ? item.getAsFile() : null;
      if (file) files.push(file);
    }
    if (files.length > 0 && this.#callbacks.onPasteFiles(files, text)) return;
    if (text !== '') this.#splice(this.#currentSelection(), text, 'replace', 'input');
  }

  #handleDragStart(event: DragEvent): void {
    const live = this.#readSelection();
    if (live === null || isCollapsed(live) || event.dataTransfer === null) return;
    event.dataTransfer.setData('text/plain', this.#content.text.slice(live.start, live.end));
    this.#dragged = live;
  }

  #handleDrop(event: DragEvent): void {
    const transfer = event.dataTransfer;
    if (transfer === null || transfer.files.length > 0 || event.defaultPrevented) return;
    event.preventDefault();
    this.#flushMutations();
    const dragged = this.#dragged;
    this.#dragged = null;
    const insertion = normalizeNewlines(transfer.getData('text/plain'));
    const offset = this.offsetAtPoint(event.clientX, event.clientY) ?? this.#selection.end;
    if (insertion === '' || this.#isDisabled) return;
    if (dragged !== null && offset >= dragged.start && offset <= dragged.end) return;

    let { text } = this.#content;
    let start = offset;
    if (dragged !== null && !event.altKey && !event.ctrlKey) {
      text = spliceText(text, dragged, '');
      start = mapOffset(
        { start: dragged.start, removedEnd: dragged.end, insertedEnd: dragged.start },
        offset,
      );
    }
    const selection = { start, end: start + insertion.length };
    this.#apply(
      spliceText(text, collapsedAt(start), insertion),
      selection,
      'replace',
      'input',
    );
    this.focus();
  }

  #cardAt(target: EventTarget | null): CardSegment | null {
    if (!(target instanceof Element)) return null;
    const element = target.closest(`[${CARD_ATTRIBUTE}]`);
    return this.#content.cards.find((card) => card.node === element) ?? null;
  }

  #cardEvent(card: CardSegment): CardEvent | null {
    const descriptor = this.#registry.get(card.placeholder);
    if (descriptor === undefined) return null;
    return { clientId: descriptor.clientId, card: descriptor, anchor: card.node };
  }

  #openCard(card: CardSegment): void {
    const cardEvent = this.#cardEvent(card);
    if (cardEvent !== null) this.#callbacks.onCardOpen(cardEvent);
  }

  #handlePointerDown(event: PointerEvent): void {
    if (this.#cardAt(event.target) === null && !this.#hasFocus()) this.#pointerIsFocusing = true;
  }

  #handleMouseDown(event: MouseEvent): void {
    if (this.#cardAt(event.target) !== null) event.preventDefault();
  }

  #handleClick(event: MouseEvent): void {
    const card = this.#cardAt(event.target);
    if (card === null || !(event.target instanceof Element)) return;
    event.preventDefault();
    const action = event.target.closest(`[${CARD_ACTION_ATTRIBUTE}]`);
    if (action?.getAttribute(CARD_ACTION_ATTRIBUTE) !== 'remove') this.#openCard(card);
    else if (!this.#isDisabled) this.#removeCards([card], 'card', true);
  }

  #handleContextMenu(event: MouseEvent): void {
    const card = this.#cardAt(event.target);
    const cardEvent = card === null ? null : this.#cardEvent(card);
    if (cardEvent !== null && this.#callbacks.onCardMenu(cardEvent)) event.preventDefault();
  }

  #handleFocusIn(event: FocusEvent): void {
    const isReturning = this.#windowIsAway;
    this.#windowIsAway = false;
    if (event.target === this.#root) {
      if (!this.#pointerIsFocusing && !isReturning) {
        if (!isSameRange(this.#selection, this.#readSelection())) {
          this.#placeSelection(this.#selection);
        }
        this.#queueReveal();
      }
      this.#pointerIsFocusing = false;
    }
    const previous = event.relatedTarget;
    if (previous instanceof Node && this.#root.contains(previous)) return;
    this.#callbacks.onFocus();
  }

  #handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    this.#disarm();
    if (next instanceof Node && this.#root.contains(next)) return;
    this.#pointerIsFocusing = false;
    this.#windowIsAway = this.#root.contains(document.activeElement);
    this.#callbacks.onBlur(this.#windowIsAway ? 'window' : 'element');
  }
}
