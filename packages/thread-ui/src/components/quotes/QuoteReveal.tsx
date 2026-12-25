import { Quote } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { translate, useI18n } from '../../i18n';
import { FloatingCard } from '../attachments/AttachmentTile';
import type { PromptQuote } from '../composer/promptQuotes';
import { shellThemeProps } from '../themeHooks';
import { QuoteCard } from './QuoteCard';
import { QuoteCommentEditor } from './QuoteCommentEditor';
import { quoteSource, type QuoteAnnotation } from './QuoteScope';

const HIGHLIGHT = 'pockymoe-quote';
const touchPrimary = () => window.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;
const squash = (text: string) => text.replace(/\s+/g, '');

/** The quoted passage inside a message, as a range: whitespace is ignored. */
export function passageRange(element: HTMLElement, text: string) {
  const positions: Array<{ node: Text; offset: number }> = [];
  let joined = '';
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (let offset = 0; offset < node.data.length; offset += 1) {
      if (/\s/.test(node.data[offset]!)) continue;
      joined += node.data[offset];
      positions.push({ node, offset });
    }
  }
  // A long quote keeps its start and end joined by " … ": mark from one to the other.
  const parts = text.split(' … ').map(squash).filter(Boolean);
  const first = parts[0] ?? '';
  const at = first ? joined.indexOf(first) : -1;
  if (at < 0) return null;
  const last = parts.length > 1 ? parts.at(-1)! : '';
  const tail = last ? joined.indexOf(last, at + first.length) : -1;
  const end = tail >= 0 ? tail + last.length - 1 : at + first.length - 1;
  const range = document.createRange();
  range.setStart(positions[at]!.node, positions[at]!.offset);
  range.setEnd(positions[end]!.node, positions[end]!.offset + 1);
  return range;
}

function scrollParent(element: HTMLElement) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}

type Place = { badge: { left: number; top: number }; card: CSSProperties; docked: boolean };

/** A composer host a card can sit on: positioned, so the card rides along with it. */
const dockHost = (dock: RefObject<HTMLElement | null> | undefined) => {
  const host = dock?.current;
  return host && (window.matchMedia?.('(pointer: coarse)').matches ?? false) && host.getBoundingClientRect().height > 0
    && getComputedStyle(host).position !== 'static' ? host : null;
};

/**
 * A quote marked where it was: the passage highlighted in its message with the
 * quote's number beside it. A quote still in the composer offers its comment
 * there; a sent one shows its comment, if any. It goes with Esc, a press
 * elsewhere, or when the passage scrolls out of the conversation's view (not
 * while its comment is being written). On touch the card docks just above the
 * composer, as the selection pill does: the phone's keyboard moves the page
 * under a card held by the text, and the card would cover the passage.
 */
export function QuoteMark({ message, quote, n, from, annotation, dock, onClose }: {
  message: HTMLElement;
  /** The composer, which a card docks above on touch. */
  dock?: RefObject<HTMLElement | null> | undefined;
  quote: PromptQuote;
  n: number | string;
  from: HTMLElement | null;
  annotation?: QuoteAnnotation | undefined;
  onClose: () => void;
}) {
  useI18n();
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const hasCard = Boolean(annotation || quote.comment);
  const finish = () => {
    close.current();
    if (from?.isConnected) from.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const range = passageRange(message, quote.text);
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
    if (range && registry && typeof Highlight !== 'undefined') registry.set(HIGHLIGHT, new Highlight(range));
    const view = scrollParent(message) ?? message.closest<HTMLElement>('.thread-timeline-surface');
    // The timeline brought the message's start into view; a long one may hold
    // the passage further down: bring the passage up, with room for its card.
    const target = (range ?? message).getBoundingClientRect();
    if (view) {
      const box = view.getBoundingClientRect();
      // On touch the composer floats over the conversation's foot, and a card docks above it.
      const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const room = (hasCard ? 180 : 48) + (touch ? 110 : 0);
      if (target.top < box.top + 24 || target.bottom > box.bottom - room) {
        view.scrollTop += target.top - box.top - Math.max(32, (box.height - Math.min(target.height, box.height)) / 4);
      }
    }
    let frame = 0;
    // The phone's keyboard moves the composer a few frames after the viewport
    // changes: keep placing the card until things have settled.
    let settleUntil = 0;
    const settle = () => { settleUntil = performance.now() + 600; position(); };
    const position = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (performance.now() < settleUntil) position();
        if (!message.isConnected) { close.current(); return; }
        const rects = range ? [...range.getClientRects()].filter((rect) => rect.width > 0) : [];
        const first = rects[0] ?? message.getBoundingClientRect();
        const last = rects.at(-1) ?? first;
        const box = view?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        const writing = Boolean(card.current?.contains(document.activeElement));
        // Out of the conversation's view: the mark does not stay on the screen.
        if ((last.bottom < box.top || first.top > box.bottom) && !writing) { close.current(); return; }
        const badge = { left: Math.max(4, first.left - 11), top: Math.max(4, first.top - 10) };
        // On touch the card sits on the composer and moves with it (the keyboard
        // moves the composer; page coordinates and fixed ones part ways on iOS).
        if (dockHost(dock)) { setPlace({ badge, docked: true, card: {} }); return; }
        // A composer that is not positioned: the card is placed above it instead.
        const composer = (window.matchMedia?.('(pointer: coarse)').matches ?? false) ? dock?.current?.getBoundingClientRect() : undefined;
        if (composer && composer.height > 0) {
          setPlace({ badge, docked: false, card: { left: composer.left + 8, width: composer.width - 16, top: composer.top - 8, transform: 'translateY(-100%)' } });
          return;
        }
        const width = card.current?.offsetWidth ?? 300;
        const height = card.current?.offsetHeight ?? 140;
        const below = last.bottom + 8 + height <= Math.min(box.bottom, window.innerHeight) - 8;
        setPlace({
          badge,
          docked: false,
          card: {
            left: Math.max(8, Math.min(last.left, window.innerWidth - width - 8)),
            top: below ? last.bottom + 8 : Math.max(8, first.top - 8 - height),
          },
        });
      });
    };
    position();
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', settle);
    window.visualViewport?.addEventListener('resize', settle);
    window.visualViewport?.addEventListener('scroll', settle);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', settle);
      window.visualViewport?.removeEventListener('resize', settle);
      window.visualViewport?.removeEventListener('scroll', settle);
      registry?.delete(HIGHLIGHT);
    };
  }, [message, quote.text, hasCard, dock]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      finish();
    };
    // Without a card, the mark is a glance: the reader's next press ends it.
    const press = (event: Event) => {
      if (hasCard && card.current?.contains(event.target as Node)) return;
      close.current();
    };
    const arm = window.setTimeout(() => {
      document.addEventListener('pointerdown', press, true);
      if (!hasCard) document.addEventListener('keydown', press, true);
    }, 0);
    document.addEventListener('keydown', escape, true);
    return () => {
      window.clearTimeout(arm);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', press, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [hasCard]);

  const theme = shellThemeProps(message);
  const host = place?.docked ? dockHost(dock) : null;
  const cardElement = hasCard ? (
    <div ref={card} role="dialog" aria-modal="false" aria-label={translate('chat.quoteDetails', { n })} className="quote-mark-card"
      data-docked={host ? 'true' : undefined} style={host ? undefined : place?.card ?? { left: -9999, top: -9999 }}>
      <div className="quote-mark-card-head">
        <Quote aria-hidden="true" /><strong>{n}</strong><span>{quoteSource(quote)}</span>
      </div>
      {annotation ? (
        <QuoteCommentEditor comment={quote.comment ?? ''} autoFocus={!touchPrimary()}
          onSave={(comment) => { annotation.save(comment); finish(); }}
          onCancel={finish}
          onRemove={() => { annotation.remove(); close.current(); }} />
      ) : (
        <p className="quote-mark-comment">{quote.comment}</p>
      )}
    </div>
  ) : null;
  return createPortal(
    <div className={`thread-ui-shell quote-mark-layer ${theme.themeClass}`.trim()} data-theme-effective={theme['data-theme-effective']}>
      <span className="sr-only" role="status">{translate('chat.quoteMarked', { n })}</span>
      {place ? <span className="quote-mark-badge" aria-hidden="true" style={place.badge}>{n}</span> : null}
      {host ? null : cardElement}
      {host && cardElement ? createPortal(cardElement, host) : null}
    </div>,
    document.body,
  );
}

/**
 * A quote whose message is not in the conversation (a file quote, or history
 * that could not be loaded): its card by the control that asked, with the
 * comment editor while it is still in the composer.
 */
export function QuoteFallbackCard({ quote, n, anchor, annotation, missing, onClose }: {
  quote: PromptQuote;
  n: number | string;
  anchor: HTMLElement;
  annotation?: QuoteAnnotation | undefined;
  /** The quote has a source that could not be shown. */
  missing: boolean;
  onClose: () => void;
}) {
  useI18n();
  const { comment: _comment, ...plain } = quote;
  return (
    <FloatingCard anchor={anchor} onClose={onClose} focusFirst={!annotation}>
      {missing ? <p className="quote-card-note">{translate('chat.quoteNotLoaded')}</p> : null}
      <QuoteCard quote={annotation ? plain : quote} n={n} />
      {annotation ? (
        <div className="quote-card-comment-editor">
          <QuoteCommentEditor comment={quote.comment ?? ''} autoFocus={!touchPrimary()}
            onSave={(comment) => { annotation.save(comment); onClose(); anchor.focus({ preventScroll: true }); }}
            onCancel={() => { onClose(); anchor.focus({ preventScroll: true }); }}
            onRemove={() => { annotation.remove(); onClose(); }} />
        </div>
      ) : null}
    </FloatingCard>
  );
}
