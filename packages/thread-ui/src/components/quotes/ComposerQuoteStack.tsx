import { Pencil, Quote, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { translate, useI18n } from '../../i18n';
import { FloatingCard } from '../attachments/AttachmentTile';
import type { ComposerQuoteDraft } from '../composer/composerUtils';
import { confirmAsync } from '../menu/confirmAsync';
import { QuoteCommentEditor } from './QuoteCommentEditor';
import type { QuoteNote } from './quoteNotes';
import { quoteExcerpt, type QuoteMenu } from './QuoteScope';

const HOVER_OPEN_MS = 180;
const HOVER_CLOSE_MS = 260;

/**
 * The prompt's quotes as one small chip at the composer's top, "2 annotations",
 * with ⓧ to remove them all (asked first only when a comment would be lost).
 * Pressing the chip (or resting a mouse on it) opens the list above the
 * composer: each quote numbered with a one-line excerpt that goes to it in the
 * conversation, ✏️ for its comment and 🗑 to remove it.
 */
export function ComposerQuoteStack({ quotes, notes = [], menu, arrivedClientId, onReveal, onComment, onRemove, onClearAll }: {
  quotes: ComposerQuoteDraft[];
  /** The same quotes as the host's ⋯ menu takes them. */
  notes?: readonly QuoteNote[];
  menu?: QuoteMenu | undefined;
  /** A quote that just arrived: the chip lights up for a moment. */
  arrivedClientId?: string | null;
  onReveal: (item: ComposerQuoteDraft, from: HTMLElement) => void;
  onComment: (clientId: string, comment: string) => void;
  onRemove: (clientId: string) => void;
  onClearAll: () => void;
}) {
  useI18n();
  const chip = useRef<HTMLButtonElement>(null);
  // Opened by a press it stays; opened by a resting mouse it goes when the mouse leaves.
  const [open, setOpen] = useState<'press' | 'hover' | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (quotes.length === 0) { setOpen(null); setEditing(null); } }, [quotes.length]);
  const hoverIn = (event: { pointerType: string }) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    if (!open) timer.current = window.setTimeout(() => setOpen('hover'), HOVER_OPEN_MS);
  };
  const hoverOut = (event: { pointerType: string }) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen((current) => (current === 'hover' ? null : current)), HOVER_CLOSE_MS);
  };
  if (quotes.length === 0) return null;
  const close = () => { setOpen(null); setEditing(null); };
  const clearAll = async () => {
    if (quotes.some((item) => item.quote.comment)) {
      const confirmed = await confirmAsync({
        title: translate('chat.quoteClearAllTitle'),
        description: translate('chat.quoteClearAllBody', { count: quotes.length }),
        confirmLabel: translate('chat.quoteClearAllConfirm'),
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    close();
    onClearAll();
  };
  const label = translate('chat.quoteAnnotations', { count: quotes.length });
  return (
    <div className="composer-quote-stack" data-just-added={arrivedClientId ? 'true' : undefined}>
      <button ref={chip} type="button" className="composer-quote-stack-open" aria-haspopup="dialog" aria-expanded={Boolean(open)}
        title={translate('chat.quoteAnnotationsOpen')}
        onPointerEnter={hoverIn} onPointerLeave={hoverOut}
        onClick={() => { window.clearTimeout(timer.current); setOpen((current) => (current === 'press' ? null : 'press')); setEditing(null); }}>
        <Quote aria-hidden="true" /><span>{label}</span>
      </button>
      <button type="button" className="composer-quote-stack-clear" aria-label={translate('chat.quoteClearAll')} title={translate('chat.quoteClearAll')}
        onClick={() => { void clearAll(); }}>
        <X aria-hidden="true" />
      </button>
      {open && chip.current ? (
        <FloatingCard anchor={chip.current} onClose={close} placement="above" focusFirst={open === 'press'} className="quote-stack-float">
          <div className="quote-stack" role="group" aria-label={translate('chat.quotes')}
            onPointerEnter={hoverIn} onPointerLeave={hoverOut}
            // Anything done inside keeps it open.
            onPointerDown={() => { window.clearTimeout(timer.current); setOpen('press'); }}
            onFocus={() => { window.clearTimeout(timer.current); setOpen('press'); }}>
            <ol className="quote-stack-list">
              {quotes.map((item) => {
                const n = item.placeholder.match(/\d+/)?.[0] ?? '';
                const comment = item.quote.comment;
                return (
                  <li key={item.clientId} className="quote-stack-item" data-editing={editing === item.clientId || undefined}>
                    <div className="quote-stack-row">
                      <button type="button" className="quote-stack-go" aria-label={`${translate('chat.quoteGoTo', { n })}: ${quoteExcerpt(item.quote).slice(0, 80)}`}
                        data-file-quote={item.quote.path ? 'true' : undefined}
                        onClick={() => { const from = chip.current; close(); if (from) onReveal(item, from); }}>
                        <span className="quote-stack-n">{n}</span>
                        <span className="quote-stack-text">{quoteExcerpt(item.quote)}</span>
                      </button>
                      <button type="button" className="quote-icon-button" aria-label={translate('chat.quoteEditComment', { n })} title={translate('chat.quoteEditComment', { n })}
                        aria-pressed={editing === item.clientId}
                        onClick={() => setEditing((current) => (current === item.clientId ? null : item.clientId))}>
                        <Pencil aria-hidden="true" />
                      </button>
                      <button type="button" className="quote-icon-button is-danger" aria-label={`${translate('chat.quoteRemove')} ${n}`} title={translate('chat.quoteRemove')}
                        onClick={() => onRemove(item.clientId)}>
                        <Trash2 aria-hidden="true" />
                      </button>
                      {menu && chip.current ? menu({ notes: notes.filter((note) => note.id === item.clientId), ...(notes.length > 1 ? { all: notes } : {}), anchor: chip.current, onAct: close }) : null}
                    </div>
                    {editing === item.clientId ? (
                      <QuoteCommentEditor comment={comment ?? ''} autoFocus
                        onSave={(value) => { onComment(item.clientId, value); setEditing(null); }}
                        onCancel={() => setEditing(null)} />
                    ) : comment ? (
                      <p className="quote-stack-comment">{comment}</p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        </FloatingCard>
      ) : null}
    </div>
  );
}
