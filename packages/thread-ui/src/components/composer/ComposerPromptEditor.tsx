import { translate, useI18n } from '../../i18n';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CopyButton } from '../copy/CopyButton';
import { attachInputTrace, clearInputTrace, inputTraceCount, inputTraceEnabled, inputTraceReport, subscribeInputTrace } from './inputTrace';
import { GraphWorkspaceImageLightbox } from '../ZoomableImage';
import { AlertTriangle, X } from 'lucide-react';
import type { ComposerQuoteDraft } from './composerUtils';
import { type PromptEditor, removeEditorAttachment } from './contentEditablePrompt';
import { guardPromptRewrites } from './promptRewrite';
import { guardNativePrompt } from './nativePrompt';
import type { PromptQuote } from './promptQuotes';
import type { QuoteNote } from '../quotes/quoteNotes';
import { ComposerQuoteStack } from '../quotes/ComposerQuoteStack';
import { QuoteFallbackCard } from '../quotes/QuoteReveal';
import { useQuoteScope } from '../quotes/QuoteScope';
import { AttachmentCard, FloatingCard, ViewAction } from '../attachments/AttachmentTile';
import type { FileFamily } from '../attachments/attachmentFiles';
import type {
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  PointerEvent,
  RefObject,
} from 'react';

interface ComposerPromptEditorProps {
  promptRef: RefObject<PromptEditor | null>;
  prompt: string;
  /** The quotes the prompt refers to, in its order: one "N annotations" chip above it. */
  quotes?: ComposerQuoteDraft[];
  onQuoteComment?: (clientId: string, comment: string) => void;
  onRemoveQuote?: (clientId: string) => void;
  onClearQuotes?: () => void;
  /** True when a photo is attached while the active model does not read images. */
  hasUnsupportedImage?: boolean;
  /** Whether the active model accepts image attachments. */
  imageSupported?: boolean;
  disabled: boolean;
  /** The open `@` list: focus stays here, the list names its active row. */
  mention?: { listId: string; activeId: string } | null;
  promptPlaceholder: string;
  /** How to send, shown after the placeholder where there is a keyboard. */
  promptPlaceholderHint?: string;
  canInterrupt: boolean;
  interruptLabel: string;
  composerPromptRegionClassName: string;
  graphChatInputClassName: string;
  onInterrupt?: () => Promise<void> | void;
  onInput: () => void;
  onPointerDown?: (event: PointerEvent<PromptEditor>) => void;
  onPaste: (event: ClipboardEvent<PromptEditor>) => void;
  onKeyDown: (event: KeyboardEvent<PromptEditor>) => void;
  onKeyUp: () => void;
  onMouseUp: () => void;
  onBlur: () => void;
  onDragEnter: (event: DragEvent<PromptEditor>) => void;
  onDragOver: (event: DragEvent<PromptEditor>) => void;
  onDragLeave: (event: DragEvent<PromptEditor>) => void;
  onDrop: (event: DragEvent<PromptEditor>) => void;
}

function hasIOSNativeBridge() {
  const nativeWindow = window as Window & {
    webkit?: {
      messageHandlers?: {
        remoteCodex?: unknown;
      };
    };
  };
  return Boolean(nativeWindow.webkit?.messageHandlers?.remoteCodex);
}

/** A quote's short label: file basename + line(s) for code quotes, else first few characters. */
function quoteChipLabel(quote: PromptQuote) {
  if (quote.path) {
    const base = quote.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || quote.path;
    const start = quote.startLine ?? 1;
    const end = quote.endLine ?? start;
    return end !== start ? `${base}:${start}–${end}` : `${base}:${start}`;
  }
  const points = Array.from(quote.text.replace(/\s+/g, ' ').trim());
  return points.length > 8 ? `${points.slice(0, 8).join('')}…` : points.join('');
}

export function ComposerPromptEditor({
  promptRef,
  prompt,
  quotes = [],
  onQuoteComment,
  onRemoveQuote,
  onClearQuotes,
  hasUnsupportedImage = false,
  imageSupported = true,
  disabled,
  mention = null,
  promptPlaceholder,
  promptPlaceholderHint = '',
  composerPromptRegionClassName,
  graphChatInputClassName,
  onInput,
  onPointerDown,
  onPaste,
  onKeyDown,
  onKeyUp,
  onMouseUp,
  onBlur,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}: ComposerPromptEditorProps) {
  useI18n();
  const previewTrigger = useRef<HTMLElement | null>(null);
  const [preview, setPreview] = useState<{src: string; alt: string} | null>(null);
  // An attachment tile opens its card: name, kind, size, and view or remove.
  const [details, setDetails] = useState<HTMLElement | null>(null);
  const seenQuoteIdsRef = useRef<Set<string>>(new Set(quotes.map(item => item.clientId)));
  const [arrivedQuote, setArrivedQuote] = useState<{ clientId: string; label: string } | null>(null);
  useEffect(() => {
    const seen = seenQuoteIdsRef.current;
    const newest = quotes.findLast(item => !seen.has(item.clientId));
    for (const item of quotes) seen.add(item.clientId);
    if (!newest) return;
    setArrivedQuote({ clientId: newest.clientId, label: quoteChipLabel(newest.quote) });
    const timer = window.setTimeout(() => {
      setArrivedQuote(current => (current?.clientId === newest.clientId ? null : current));
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [quotes]);
  const quoteScope = useQuoteScope();
  // Off unless the page was opened with ?inputtrace=1: see inputTrace.ts.
  const tracing = inputTraceEnabled();
  const traced = useSyncExternalStore(subscribeInputTrace, inputTraceCount, () => 0);
  const native = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const Editor = native ? 'textarea' : 'div';
  useEffect(() => {
    const editor = promptRef.current;
    if (editor) return editor instanceof HTMLTextAreaElement ? guardNativePrompt(editor) : guardPromptRewrites(editor);
  }, [promptRef]);
  useEffect(() => (tracing && promptRef.current ? attachInputTrace(promptRef.current) : undefined), [promptRef, tracing]);
  // A quote, wherever it is pressed (the annotations list or its tile in the
  // text), goes to its passage in the conversation, which offers its comment.
  // Outside a conversation pane there is nowhere to go: the quote's card opens.
  const [cardQuote, setCardQuote] = useState<{ item: ComposerQuoteDraft; from: HTMLElement } | null>(null);
  const annotationFor = (item: ComposerQuoteDraft) => ({
    id: item.clientId,
    save: (comment: string) => onQuoteComment?.(item.clientId, comment),
    remove: () => onRemoveQuote?.(item.clientId),
  });
  const noteActions = useRef(annotationFor);
  noteActions.current = annotationFor;
  const notes = quotes.map((item): QuoteNote => ({
    id: item.clientId, n: item.placeholder.match(/\d+/)?.[0] ?? '', quote: item.quote,
    save: (comment) => noteActions.current(item).save(comment), remove: () => noteActions.current(item).remove(),
  }));
  // The diffs beside this composer show the comments on their lines.
  const noteStore = quoteScope?.notes;
  useEffect(() => { noteStore?.publish(notes); });
  useEffect(() => () => noteStore?.publish([]), [noteStore]);
  const revealQuote = (item: ComposerQuoteDraft, from: HTMLElement) => {
    if (!quoteScope) { setCardQuote({ item, from }); return; }
    quoteScope.reveal(item.quote, item.placeholder.match(/\d+/)?.[0] ?? '', from, annotationFor(item));
  };
  function attachmentTile(target: EventTarget | null) {
    return target instanceof Element ? target.closest<HTMLElement>('[data-segment-type="attachment"]') : null;
  }
  // A quote's tile goes to the quote; a file's or photo's opens its card.
  const openTile = (tile: HTMLElement) => {
    const item = tile.dataset.kind === 'quote' ? quotes.find(quote => quote.clientId === tile.dataset.clientId) : undefined;
    if (item) { setDetails(null); revealQuote(item, tile); return; }
    if (tile.dataset.kind !== 'quote') setDetails(current => current === tile ? null : tile);
  };
  const detailsImage = details?.querySelector('img');
  const view = details && detailsImage ? () => {
    previewTrigger.current = details;
    setDetails(null);
    setPreview({ src: detailsImage.src, alt: details.dataset.name ?? '' });
  } : undefined;
  return (
    <div
      data-slot="input-group-control"
      className={`${composerPromptRegionClassName} relative w-full`}
    >
      {quotes.length > 0 && onRemoveQuote && onQuoteComment && onClearQuotes ? (
        <ComposerQuoteStack quotes={quotes} notes={notes} menu={quoteScope?.menu} arrivedClientId={arrivedQuote?.clientId ?? null}
          onReveal={revealQuote} onComment={onQuoteComment} onRemove={onRemoveQuote} onClearAll={onClearQuotes} />
      ) : null}
      {arrivedQuote ? <span className="sr-only" role="status">{arrivedQuote.label}</span> : null}
      {tracing ? (
        <div className="composer-input-trace" data-composer-input-trace>
          <span>{translate('chat.inputTraceLabel', { count: traced })}</span>
          <CopyButton value={inputTraceReport} label={translate('chat.inputTraceCopy')} />
          <button type="button" onClick={clearInputTrace}>{translate('chat.inputTraceClear')}</button>
        </div>
      ) : null}
      {hasUnsupportedImage ? (
        <div
          className="composer-image-unsupported-notice"
          role="status"
          data-composer-image-unsupported
        >
          <AlertTriangle aria-hidden="true" />
          <div className="composer-image-unsupported-notice-body">
            <strong>{translate('chat.imageUnsupportedTitle')}</strong>
            <span>{translate('chat.imageUnsupportedFix')}</span>
          </div>
        </div>
      ) : null}
      <div className={graphChatInputClassName}>
        {prompt.length === 0 && promptPlaceholder && (
          <span
            className={`thread-composer-placeholder pointer-events-none absolute left-3 top-3 truncate text-slate-500 sm:left-4 sm:top-4 dark:text-slate-400 right-3 sm:right-4`}
          >
            {promptPlaceholder}
            {promptPlaceholderHint ? <span className="thread-composer-placeholder-hint">{promptPlaceholderHint}</span> : null}
          </span>
        )}
        {native && <div data-prompt-tiles="" className="flex flex-wrap gap-1 empty:hidden"
          onClick={event => { const tile = attachmentTile(event.target); if (tile) openTile(tile); }}
          onKeyDown={event => {
            const tile = attachmentTile(event.target);
            if (tile && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openTile(tile); }
          }} />}
        <Editor
          ref={(node: PromptEditor | null) => { promptRef.current = node; }}
          role="textbox"
          aria-label={translate("chat.prompt")}
          aria-multiline="true"
          {...(mention ? { 'aria-autocomplete': 'list' as const, 'aria-controls': mention.listId, 'aria-activedescendant': mention.activeId } : {})}
          {...(native ? { rows: 1, disabled } : { contentEditable: disabled ? false : 'plaintext-only' as const })}
          inputMode="text"
          suppressContentEditableWarning
          // Lines scrolled out above fade at the top edge (§17: hidden, not missing).
          onScroll={event => {
            const box = event.currentTarget;
            if (box.scrollTop > 0) box.dataset.scrolled = 'true';
            else delete box.dataset.scrolled;
          }}
          onClick={event => {
            const tile = attachmentTile(event.target);
            if (tile) { event.preventDefault(); openTile(tile); }
          }}
          onPointerDown={(event) => {
            if (attachmentTile(event.target)) { event.preventDefault(); return; }
            if (
              !disabled &&
              document.activeElement !== event.currentTarget &&
              hasIOSNativeBridge()
            ) {
              // WKWebView only opens the software keyboard reliably when focus
              // is requested synchronously from the user's touch gesture.
              event.currentTarget.focus({ preventScroll: true });
            }
            onPointerDown?.(event);
          }}
          onCompositionStart={event => {
            event.currentTarget.dataset.imeComposing = 'true';
          }}
          onCompositionEnd={event => {
            delete event.currentTarget.dataset.imeComposing;
            onInput();
          }}
          onInput={onInput}
          onPaste={onPaste}
          onKeyDown={event => {
            if (event.currentTarget.dataset.imeComposing === 'true' || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            const tile = attachmentTile(event.target);
            if (tile && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault(); openTile(tile); return;
            }
            onKeyDown(event);
          }}
          onKeyUp={onKeyUp}
          onMouseUp={onMouseUp}
          onBlur={onBlur}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`relative z-[1] min-h-[4.25rem] whitespace-pre-wrap break-words pb-2 outline-none sm:min-h-[4.25rem] ${disabled ? 'cursor-not-allowed text-slate-500' : ''}`}
        />
      </div>
      {details?.isConnected && details.dataset.kind !== 'quote' ? (
        <FloatingCard anchor={details} onClose={() => setDetails(null)}>
          <AttachmentCard name={details.dataset.name ?? ''} family={(details.dataset.family ?? 'other') as FileFamily}
            size={details.dataset.size ? Number(details.dataset.size) : undefined} thumbnail={detailsImage?.src} onView={view}
            notice={
              details.dataset.kind === 'photo' &&
              (!imageSupported || details.dataset.imageUnsupported === 'true')
                ? {
                    title: translate('chat.imageUnsupportedTitle'),
                    detail: translate('chat.imageUnsupportedFix'),
                  }
                : null
            }
            actions={<>
              {view ? <ViewAction onClick={view} /> : null}
              <button type="button" className="is-danger" onClick={() => {
                setDetails(null);
                if (!promptRef.current) return;
                removeEditorAttachment(promptRef.current, details);
                onInput();
              }}><X aria-hidden="true" />{translate('chat.attachmentRemove')}</button>
            </>} />
        </FloatingCard>
      ) : null}
      {cardQuote?.from.isConnected ? (
        <QuoteFallbackCard quote={cardQuote.item.quote} n={cardQuote.item.placeholder.match(/\d+/)?.[0] ?? ''} anchor={cardQuote.from}
          annotation={annotationFor(cardQuote.item)} missing={false} onClose={() => setCardQuote(null)} />
      ) : null}
      {preview ? <GraphWorkspaceImageLightbox src={preview.src} alt={preview.alt} onClose={() => {
        setPreview(null);
        previewTrigger.current?.focus({preventScroll: true});
      }} /> : null}
    </div>
  );
}
