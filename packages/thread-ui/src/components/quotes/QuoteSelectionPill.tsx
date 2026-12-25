import { MessageCircleQuestion, MessageSquareText, Quote } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { shellThemeProps } from '../themeHooks';
import { translate, useI18n } from '../../i18n';
import type { PromptQuote } from '../composer/promptQuotes';
import { useQuoteScope } from './QuoteScope';

const MESSAGE = '[data-testid="chat-message"]';

/** What a selection in this pane's conversation quotes, if it lies in one message. */
function selectedQuote(root: HTMLElement, turnNumber: (turnId: string) => number | null): { quote: PromptQuote; rect: DOMRect; view: DOMRect } | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const element = (node: Node | null) => (node instanceof Element ? node : node?.parentElement) ?? null;
  const start = element(range.startContainer)?.closest<HTMLElement>(MESSAGE);
  const end = element(range.endContainer)?.closest<HTMLElement>(MESSAGE);
  // One message, in this pane's conversation (not the composer, not a dialog).
  const surface = start?.closest<HTMLElement>('.thread-timeline-surface');
  if (!start || start !== end || !root.contains(start) || !surface) return null;
  const text = selection.toString().trim();
  if (!text) return null;
  const turnId = start.closest<HTMLElement>('[data-turn-id]')?.dataset.turnId ?? null;
  return {
    quote: {
      text,
      from: start.dataset.role === 'user' ? 'user' : 'assistant',
      turn: turnId ? turnNumber(turnId) : null,
      turnId,
      itemId: start.dataset.messageId ?? null,
    },
    rect: range.getBoundingClientRect(),
    view: surface.getBoundingClientRect(),
  };
}

type Offer = { quote: PromptQuote; left: number; top: number; place: 'above' | 'below' | 'docked' };

/**
 * Selecting text in one message offers "Add to chat" and, as the second part,
 * "Ask aside" (a quick ask) where the pane offers one, else "Ask in side chat"
 * where it has that, in a small two-part pill. With a mouse it floats just
 * above the selection (below it when there is no room), follows it as the
 * conversation scrolls and goes when it leaves the view. On touch the system's
 * own selection menu takes the space by the selection and browsers give pages
 * no way into it, so the pill docks just above the composer, by the thumb.
 * Tab from the selection reaches it; ←/→ move inside; Esc puts it away.
 */
export function QuoteSelectionPill({ root, composerRef, turnNumber, onQuote }: {
  root: RefObject<HTMLElement | null>;
  composerRef: RefObject<HTMLElement | null>;
  turnNumber: (turnId: string) => number | null;
  onQuote: (quote: PromptQuote) => void;
}) {
  useI18n();
  const scope = useQuoteScope();
  const askInSideChat = scope?.onAskInSideChat;
  const quickAsk = scope?.onQuickAsk;
  const [offer, setOffer] = useState<Offer | null>(null);
  const pill = useRef<HTMLDivElement>(null);
  const pressing = useRef(false);
  // Esc puts the pill away until the selection changes.
  const dismissed = useRef<string | null>(null);
  const number = useRef(turnNumber);
  number.current = turnNumber;

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Pressing the pill can clear the selection (iOS) before its click, and
        // a keyboard on it keeps the selection: keep the offer either way.
        if (pressing.current || pill.current?.contains(document.activeElement)) return;
        const pane = root.current;
        const found = pane ? selectedQuote(pane, number.current) : null;
        if (!found || dismissed.current === found.quote.text) {
          if (!found) dismissed.current = null;
          setOffer(null);
          return;
        }
        const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
        const composer = composerRef.current?.getBoundingClientRect();
        if (touch && composer && composer.height > 0) {
          setOffer({ quote: found.quote, left: composer.left + composer.width / 2, top: composer.top - 10, place: 'docked' });
          return;
        }
        const { rect, view } = found;
        // Scrolled out of the conversation's view: the pill goes with it.
        if (rect.bottom < view.top || rect.top > view.bottom) { setOffer(null); return; }
        const width = pill.current?.offsetWidth ?? 220;
        const left = Math.max(8 + width / 2, Math.min(rect.left + rect.width / 2, window.innerWidth - 8 - width / 2));
        const above = rect.top - 8 - 36 >= Math.max(8, view.top);
        setOffer({ quote: found.quote, left, top: above ? rect.top - 8 : Math.min(rect.bottom + 8, view.bottom - 44), place: above ? 'above' : 'below' });
      });
    };
    // Tab from a selection in the conversation goes to the pill.
    const tab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.shiftKey || event.defaultPrevented) return;
      const first = pill.current?.querySelector<HTMLElement>('button');
      if (!first || pill.current?.contains(document.activeElement)) return;
      event.preventDefault();
      first.focus({ preventScroll: true });
    };
    document.addEventListener('selectionchange', update);
    document.addEventListener('keydown', tab, true);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('keydown', tab, true);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [root, composerRef]);

  if (!offer) return null;
  const finish = () => {
    pressing.current = false;
    window.getSelection()?.removeAllRanges();
    setOffer(null);
  };
  const add = () => { onQuote(offer.quote); finish(); };
  const { turnId, itemId } = offer.quote;
  // The second segment: a quick ask where the host offers one, else a side chat.
  const second = quickAsk ?? askInSideChat;
  const ask = second && turnId && itemId
    ? () => { second({ text: offer.quote.text, turnId, itemId, ref: `${turnId}/${itemId}` }); finish(); }
    : null;
  const keys = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      buttons[(at + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismissed.current = offer.quote.text;
      setOffer(null);
    }
  };
  // Keep the selection while pressing: a mouse press would clear it before the click.
  const hold = { onPointerDown: (event: { preventDefault: () => void }) => { pressing.current = true; event.preventDefault(); }, onPointerCancel: () => { pressing.current = false; } };
  const theme = shellThemeProps(root.current);
  // On the page's body: a transformed pane would move a fixed element with it.
  return createPortal(
    <div className={`thread-ui-shell quote-selection-layer ${theme.themeClass}`.trim()} data-theme-effective={theme['data-theme-effective']}>
      <div ref={pill} role="toolbar" aria-label={translate('chat.quoteSelectionActions')} className="quote-selection-pill"
        data-place={offer.place} style={{ left: offer.left, top: offer.top }} onKeyDown={keys}>
        <button type="button" className="quote-selection-action" title={translate('chat.quoteSelectionHint')} {...hold} onClick={add}>
          <Quote aria-hidden="true" />{translate('chat.quoteSelection')}
        </button>
        {ask ? (
          <button type="button" className="quote-selection-action" {...hold} onClick={ask}
            title={quickAsk ? translate('chat.quoteQuickAskHint') : undefined}>
            {quickAsk
              ? <><MessageCircleQuestion aria-hidden="true" />{translate('chat.quoteQuickAsk')}</>
              : <><MessageSquareText aria-hidden="true" />{translate('chat.quoteAskSideChat')}</>}
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
