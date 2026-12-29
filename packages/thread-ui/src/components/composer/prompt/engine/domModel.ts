import type { PromptToken } from './markers';
import type { CardDescriptor, CardSpan, SerializedPrompt, TextRange } from './types';

export const CARD_ATTRIBUTE = 'data-placeholder';
export const FILLER_ATTRIBUTE = 'data-composer-filler';

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
]);
const IGNORED_TAGS = new Set(['IMG', 'SCRIPT', 'STYLE', 'TEMPLATE']);

export interface TextSegment extends TextRange {
  readonly kind: 'text';
  readonly node: Text;
}

export interface BreakSegment extends TextRange {
  readonly kind: 'break';
  readonly node: HTMLElement;
}

export interface CardSegment extends CardSpan {
  readonly kind: 'card';
  readonly node: HTMLElement;
}

export type Segment = TextSegment | BreakSegment | CardSegment;

export interface EditorDocument extends SerializedPrompt {
  readonly cards: readonly CardSegment[];
  readonly segments: readonly Segment[];
}

export interface DomPosition {
  readonly node: Node;
  readonly offset: number;
}

const isTextNode = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE;

const isCardElement = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement && node.hasAttribute(CARD_ATTRIBUTE);

export function readDocument(root: HTMLElement, normalizeSpaces = true): EditorDocument {
  const segments: Segment[] = [];
  let text = '';
  let lineIsOpen = false;
  let breakIsPending = false;

  const openLine = (): number => {
    if (breakIsPending) text += '\n';
    breakIsPending = false;
    lineIsOpen = true;
    return text.length;
  };

  const trimCollapsedNewline = (): void => {
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      const segment = segments[index];
      if (segment === undefined || segment.start === segment.end) continue;
      if (segment.kind !== 'card' && text.endsWith('\n')) {
        segments[index] = { ...segment, end: segment.end - 1 };
        text = text.slice(0, -1);
      }
      return;
    }
  };

  const closeLine = (): void => {
    if (!lineIsOpen) return;
    trimCollapsedNewline();
    lineIsOpen = false;
    breakIsPending = true;
  };

  const visit = (parent: Node): void => {
    for (let node = parent.firstChild; node !== null; node = node.nextSibling) {
      if (isTextNode(node)) {
        const start = node.length > 0 ? openLine() : text.length;
        text += normalizeSpaces ? node.data.replaceAll('\u00a0', ' ') : node.data;
        segments.push({ kind: 'text', node, start, end: text.length });
        continue;
      }
      if (!(node instanceof HTMLElement)) continue;
      const placeholder = node.getAttribute(CARD_ATTRIBUTE);
      if (placeholder !== null) {
        const start = openLine();
        text += placeholder;
        segments.push({ kind: 'card', node, placeholder, start, end: text.length });
      } else if (node.tagName === 'BR') {
        const start = openLine();
        text += '\n';
        segments.push({ kind: 'break', node, start, end: text.length });
      } else if (IGNORED_TAGS.has(node.tagName) || node.getAttribute('contenteditable') === 'false') {
        continue;
      } else if (BLOCK_TAGS.has(node.tagName)) {
        closeLine();
        visit(node);
        closeLine();
      } else {
        visit(node);
      }
    }
  };

  visit(root);
  closeLine();
  const cards = segments.filter((segment): segment is CardSegment => segment.kind === 'card');
  return { text, segments, cards };
}

function precedes(first: Node, second: Node): boolean {
  return (second.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
}

export function toTextOffset(content: EditorDocument, node: Node, offset: number): number {
  for (const segment of content.segments) {
    if (segment.kind === 'text') {
      if (segment.node === node) return Math.min(segment.start + offset, segment.end);
    } else if (segment.node.contains(node)) {
      return offset === 0 ? segment.start : segment.end;
    }
  }

  const child = node.childNodes[offset];
  if (child !== undefined) {
    const inside = content.segments.find((segment) => child.contains(segment.node));
    if (inside !== undefined) return inside.start;
  }

  let result = 0;
  for (const segment of content.segments) {
    const isBefore =
      child === undefined
        ? node.contains(segment.node) || precedes(segment.node, node)
        : precedes(segment.node, child);
    if (!isBefore) break;
    result = segment.end;
  }
  return result;
}

function beside(node: Node, shift: 0 | 1): DomPosition {
  const parent = node.parentNode;
  if (parent === null) return { node, offset: 0 };
  return { node: parent, offset: Array.from<Node>(parent.childNodes).indexOf(node) + shift };
}

function followsFinalNewline(segment: TextSegment, offset: number): boolean {
  const { node, start } = segment;
  return offset > start && offset - start === node.length && node.data.endsWith('\n');
}

export function toDomPosition(
  root: HTMLElement,
  content: EditorDocument,
  offset: number,
): DomPosition {
  for (const segment of content.segments) {
    if (segment.kind !== 'text' || segment.node.length === 0) continue;
    if (offset < segment.start || offset > segment.end) continue;
    if (!followsFinalNewline(segment, offset)) {
      return { node: segment.node, offset: offset - segment.start };
    }
  }
  for (const segment of content.segments) {
    if (segment.kind === 'text') continue;
    if (offset === segment.start) return beside(segment.node, 0);
    if (offset === segment.end) return beside(segment.node, 1);
  }
  return { node: root, offset: content.segments.length === 0 ? 0 : root.childNodes.length };
}

type NodeSpec =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'card'; readonly card: CardDescriptor }
  | { readonly kind: 'filler'; readonly tag: 'br' | 'img' };

function describeNodes(tokens: readonly PromptToken[]): NodeSpec[] {
  const last = tokens.at(-1);
  if (last === undefined) return [];
  if (last.kind === 'card') {
    return [...tokens, { kind: 'filler', tag: 'img' }, { kind: 'filler', tag: 'br' }];
  }
  return last.text.endsWith('\n') ? [...tokens, { kind: 'filler', tag: 'br' }] : [...tokens];
}

function createFiller(tag: 'br' | 'img'): HTMLElement {
  const filler = document.createElement(tag);
  filler.setAttribute(FILLER_ATTRIBUTE, '');
  if (tag === 'img') filler.setAttribute('alt', '');
  return filler;
}

function matches(
  node: ChildNode | undefined,
  spec: NodeSpec | undefined,
  canReuseText: boolean,
): boolean {
  if (node === undefined || spec === undefined) return false;
  if (spec.kind === 'text') return canReuseText && isTextNode(node) && node.data === spec.text;
  if (!(node instanceof HTMLElement)) return false;
  if (spec.kind === 'card') return node.getAttribute(CARD_ATTRIBUTE) === spec.card.placeholder;
  return node.hasAttribute(FILLER_ATTRIBUTE) && node.tagName === spec.tag.toUpperCase();
}

export function writeDocument(
  root: HTMLElement,
  tokens: readonly PromptToken[],
  createCard: (card: CardDescriptor) => HTMLElement,
  canReuseText: boolean,
): void {
  const specs = describeNodes(tokens);
  const current = Array.from(root.childNodes);
  const shared = Math.min(specs.length, current.length);
  let head = 0;
  while (head < shared && matches(current[head], specs[head], canReuseText)) head += 1;
  let tail = 0;
  while (
    tail < shared - head &&
    matches(current[current.length - 1 - tail], specs[specs.length - 1 - tail], canReuseText)
  ) {
    tail += 1;
  }

  const retired = current.slice(head, current.length - tail);
  const reference = current[current.length - tail] ?? null;
  const spareCards = retired.filter(isCardElement);
  const takeCard = (card: CardDescriptor): HTMLElement => {
    const index = spareCards.findIndex(
      (element) => element.getAttribute(CARD_ATTRIBUTE) === card.placeholder,
    );
    return spareCards.splice(index, index === -1 ? 0 : 1)[0] ?? createCard(card);
  };

  for (const node of retired) node.remove();
  for (const spec of specs.slice(head, specs.length - tail)) {
    let node: Node;
    if (spec.kind === 'text') node = document.createTextNode(spec.text);
    else if (spec.kind === 'card') node = takeCard(spec.card);
    else node = createFiller(spec.tag);
    root.insertBefore(node, reference);
  }
}

export function settleTail(root: HTMLElement): boolean {
  let last = root.lastChild;
  while (last !== null && isTextNode(last) && last.length === 0) last = last.previousSibling;
  if (last === null || !isCardElement(last)) return false;
  root.append(createFiller('img'), createFiller('br'));
  return true;
}

export function insertAtPosition(
  position: DomPosition,
  element: HTMLElement,
  mustKeepTextNodes: boolean,
): void {
  const { node, offset } = position;
  if (!isTextNode(node)) node.insertBefore(element, node.childNodes[offset] ?? null);
  else if (offset === 0) node.before(element);
  else if (offset >= node.length || mustKeepTextNodes) node.after(element);
  else node.splitText(offset).before(element);
}
