import { Pencil, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { translate, useI18n } from '../../i18n';
import { QuoteCommentEditor } from './QuoteCommentEditor';
import { useQuoteScope } from './QuoteScope';
import type { QuoteNote } from './quoteNotes';

/** A comment on lines of a diff, under them until its prompt is sent: the same
    annotation as in the composer's list, with the same number and actions. */
export function LineNote({ note }: { note: QuoteNote }) {
  useI18n();
  const [editing, setEditing] = useState(false);
  const menu = useQuoteScope()?.menu;
  const [card, setCard] = useState<HTMLDivElement | null>(null);
  return (
    <div ref={setCard} className="line-note" data-line-note={note.id} data-editing={editing || undefined} tabIndex={-1} role="group" aria-label={translate('chat.quoteDetails', { n: note.n })}>
      <span className="quote-stack-n" aria-hidden="true">{note.n}</span>
      {editing ? (
        <QuoteCommentEditor comment={note.quote.comment ?? ''} autoFocus
          onSave={(value) => { note.save(value); setEditing(false); }} onCancel={() => setEditing(false)} />
      ) : <>
        <p className="line-note-text" data-empty={!note.quote.comment || undefined}>{note.quote.comment || translate('chat.lineNoteQuoted')}</p>
        <span className="line-note-actions">
          <button type="button" className="quote-icon-button" aria-label={translate('chat.quoteEditComment', { n: note.n })} title={translate('chat.quoteEditComment', { n: note.n })} onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
          </button>
          <button type="button" className="quote-icon-button is-danger" aria-label={`${translate('chat.quoteRemove')} ${note.n}`} title={translate('chat.quoteRemove')} onClick={note.remove}>
            <Trash2 aria-hidden="true" />
          </button>
          {menu && card ? menu({ notes: [note], anchor: card }) : null}
        </span>
      </>}
    </div>
  );
}

/** Where a comment on lines is written: under the last of them. */
export function LineNoteEditor({ label, ...editor }: Omit<ComponentProps<typeof QuoteCommentEditor>, 'autoFocus' | 'onRemove'>) {
  const frame = useRef<HTMLDivElement>(null);
  // Opened by a press on the line, so the keyboard is expected; the box it scrolls in may cut it.
  useLayoutEffect(() => { frame.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  return <div ref={frame} className="line-note" data-editing="true"><QuoteCommentEditor {...editor} label={label} autoFocus /></div>;
}
