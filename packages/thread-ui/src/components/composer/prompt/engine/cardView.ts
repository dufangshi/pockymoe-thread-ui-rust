import { middleNameSplit } from '../../../copy/MiddleName';
import { CARD_ATTRIBUTE } from './domModel';
import type { CardDescriptor, CardKind, EditorLabels } from './types';

export const CARD_ACTION_ATTRIBUTE = 'data-card-action';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const KIND_PATHS: Record<CardKind, readonly string[]> = {
  photo: [
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z',
    'M3.5 17.5 9 12l4 4 2.5-2.5 5 4.5',
    'M15.5 9.2h.01',
  ],
  file: ['M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9Z', 'M13 3v6h6'],
  quote: [
    'M10 13V8a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h4c0 2-1 3.5-3 4',
    'M19 13V8a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h4c0 2-1 3.5-3 4',
  ],
};
const REMOVE_PATHS = ['M7 7l10 10', 'M17 7 7 17'];
const WARNING_PATHS = ['M12 4.5 21 19.5H3Z', 'M12 10v4.5', 'M12 17h.01'];

interface CardParts {
  readonly open: HTMLElement;
  readonly glyph: HTMLElement;
  readonly nameHead: HTMLElement;
  readonly nameTail: HTMLElement;
  readonly badge: HTMLElement;
  readonly remove: HTMLElement;
}

const partsByCard = new WeakMap<HTMLElement, CardParts>();

function createIcon(paths: readonly string[]): SVGSVGElement {
  const icon = document.createElementNS(SVG_NAMESPACE, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  for (const definition of paths) {
    const path = document.createElementNS(SVG_NAMESPACE, 'path');
    path.setAttribute('d', definition);
    icon.append(path);
  }
  return icon;
}

function createPart(name: string): HTMLElement {
  const part = document.createElement('span');
  part.className = `composer-card__${name}`;
  return part;
}

function createAction(name: 'open' | 'remove', tabIndex: number): HTMLElement {
  const action = createPart(name);
  action.setAttribute('role', 'button');
  action.setAttribute(CARD_ACTION_ATTRIBUTE, name);
  action.tabIndex = tabIndex;
  return action;
}

function syncAttribute(element: HTMLElement, name: string, value: string | null): void {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

function buildParts(element: HTMLElement): CardParts {
  const parts: CardParts = {
    open: createAction('open', 0),
    glyph: createPart('glyph'),
    nameHead: document.createElement('span'),
    nameTail: document.createElement('span'),
    badge: createPart('badge'),
    remove: createAction('remove', -1),
  };
  const warning = createPart('warning');
  const name = createPart('name');
  name.classList.add('middle-name');
  parts.nameHead.className = 'middle-name-head';
  parts.nameTail.className = 'middle-name-tail';
  name.append(parts.nameHead, parts.nameTail);
  for (const decoration of [parts.glyph, name, parts.badge, warning]) {
    decoration.setAttribute('aria-hidden', 'true');
  }
  warning.append(createIcon(WARNING_PATHS));
  parts.open.append(parts.glyph, name, parts.badge, warning);
  parts.remove.append(createIcon(REMOVE_PATHS));
  element.className = 'composer-card';
  element.dataset.segmentType = 'attachment';
  element.setAttribute('contenteditable', 'false');
  element.replaceChildren(parts.open, parts.remove);
  partsByCard.set(element, parts);
  return parts;
}

function paintPreview(glyph: HTMLElement, previewUrl: string | undefined): void {
  const existing = glyph.querySelector('img');
  if (previewUrl === undefined) {
    existing?.remove();
    glyph.removeAttribute('data-preview');
    return;
  }
  if (existing?.getAttribute('src') === previewUrl) return;
  const image = existing ?? document.createElement('img');
  if (existing === null) {
    image.alt = '';
    image.decoding = 'async';
    image.draggable = false;
    image.addEventListener('load', () => glyph.setAttribute('data-preview', 'ready'));
    image.addEventListener('error', () => glyph.removeAttribute('data-preview'));
    glyph.append(image);
  }
  image.src = previewUrl;
}

export function isPaintedCard(element: HTMLElement): boolean {
  return partsByCard.has(element);
}

export function paintCard(element: HTMLElement, card: CardDescriptor, labels: EditorLabels): void {
  const parts = partsByCard.get(element) ?? buildParts(element);
  const isNumbered = card.kind === 'quote' && card.ordinal !== undefined;
  const caption = isNumbered ? String(card.ordinal) : card.originalName;
  const split = middleNameSplit(caption);
  if (element.getAttribute('data-kind') !== card.kind || parts.glyph.firstChild === null) {
    parts.glyph.replaceChildren(createIcon(KIND_PATHS[card.kind]));
  }
  syncAttribute(element, CARD_ATTRIBUTE, card.placeholder);
  syncAttribute(element, 'data-kind', card.kind);
  syncAttribute(element, 'data-client-id', card.clientId);
  syncAttribute(element, 'data-warning', card.warning === undefined ? null : '');
  syncAttribute(element, 'data-image-unsupported', card.kind === 'photo' && card.warning ? 'true' : null);
  syncAttribute(element, 'title', card.warning ?? card.originalName);
  syncAttribute(parts.open, 'aria-label', card.accessibleLabel ?? labels.openCard(card));
  syncAttribute(parts.open, 'aria-description', card.warning ?? null);
  syncAttribute(parts.nameHead, 'data-text', caption.slice(0, split));
  syncAttribute(parts.nameTail, 'data-text', caption.slice(split));
  if (parts.badge.textContent !== (card.badge ?? '')) parts.badge.textContent = card.badge ?? '';
  syncAttribute(parts.remove, 'aria-label', labels.removeCard(card));
  paintPreview(parts.glyph, card.kind === 'photo' ? card.previewUrl : undefined);
}

export function createCard(card: CardDescriptor, labels: EditorLabels): HTMLElement {
  const element = document.createElement('span');
  paintCard(element, card, labels);
  return element;
}
