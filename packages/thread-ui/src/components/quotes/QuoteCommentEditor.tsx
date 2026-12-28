import { Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { translate, useI18n } from '../../i18n';
import { matchesModKey } from '../shortcuts';

/**
 * A quote's optional comment: one input, remove, Cancel and Save. Enter saves
 * (Shift+Enter starts a new line); Esc cancels. The only way a comment is
 * written, in the composer's annotations and at the passage alike. A review
 * comment is `prose`: Enter starts a new line, Mod+Enter saves.
 */
export function QuoteCommentEditor({ comment, autoFocus, prose = false, label, placeholder, saveLabel, secondary, onDraft, onSave, onCancel, onRemove }: {
  comment: string;
  /** Take focus on open (not on touch, where it would raise the keyboard unasked). */
  autoFocus?: boolean;
  /** Longer text that cannot be empty. */
  prose?: boolean;
  label?: string | undefined;
  placeholder?: string | undefined;
  saveLabel?: string | undefined;
  /** Another thing to do with the text, before the main button. */
  secondary?: { label: string; run: (comment: string) => void } | undefined;
  /** Every change, for a host that keeps what is typed. */
  onDraft?: ((comment: string) => void) | undefined;
  onSave: (comment: string) => void;
  onCancel: () => void;
  /** Removes the quote; left out where its row already has 🗑. */
  onRemove?: (() => void) | undefined;
}) {
  useI18n();
  const [value, setValue] = useState(comment);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight + 2, prose ? 240 : 120)}px`;
  }, [value, prose]);
  useLayoutEffect(() => {
    if (!autoFocus) return;
    const node = input.current;
    node?.focus({ preventScroll: true });
    node?.setSelectionRange(node.value.length, node.value.length);
  }, [autoFocus]);
  const empty = prose && !value.trim();
  const save = () => { if (!empty) onSave(value); };
  return (
    <div className="quote-comment-editor" data-owns-escape>
      <textarea
        ref={input}
        rows={prose ? 3 : 1}
        value={value}
        {...(prose ? {} : { maxLength: 2000 })}
        aria-label={label ?? translate('chat.quoteCommentLabel')}
        placeholder={placeholder ?? translate('chat.quoteCommentPlaceholder')}
        onChange={(event) => { setValue(event.target.value); onDraft?.(event.target.value); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter' && (prose ? matchesModKey(event) : !event.shiftKey)) { event.preventDefault(); save(); }
          else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); }
        }}
      />
      <div className="quote-comment-actions">
        {onRemove ? (
          <button type="button" className="quote-icon-button is-danger" aria-label={translate('chat.quoteRemove')} title={translate('chat.quoteRemove')} onClick={onRemove}>
            <Trash2 aria-hidden="true" />
          </button>
        ) : <span />}
        <span className="quote-comment-actions-end">
          <button type="button" className="quote-text-button" onClick={onCancel}>{translate('chat.quoteCancel')}</button>
          {secondary ? <button type="button" className="quote-text-button" disabled={empty} onClick={() => secondary.run(value.trim())}>{secondary.label}</button> : null}
          <button type="button" className="quote-text-button is-primary" disabled={empty} onClick={save}>{saveLabel ?? translate('chat.quoteSave')}</button>
        </span>
      </div>
    </div>
  );
}
