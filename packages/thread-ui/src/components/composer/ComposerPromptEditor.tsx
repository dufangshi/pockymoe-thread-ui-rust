import { translate, useI18n } from '../../i18n';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CopyButton } from '../copy/CopyButton';
import { attachInputTrace, clearInputTrace, inputTraceCount, inputTraceEnabled, inputTraceReport, subscribeInputTrace } from './inputTrace';
import { GraphWorkspaceImageLightbox } from '../ZoomableImage';
import { AlertTriangle, X } from 'lucide-react';
import type { ComposerAttachmentDraft, ComposerQuoteDraft, PromptSelectionRange } from './composerUtils';
import { PromptEditor, type PromptEditorHandle } from './prompt/PromptEditor';
import type { CardDescriptor, EditorLabels } from './prompt/engine/types';
import type { PromptQuote } from './promptQuotes';
import type { QuoteNote } from '../quotes/quoteNotes';
import { ComposerQuoteStack } from '../quotes/ComposerQuoteStack';
import { QuoteFallbackCard } from '../quotes/QuoteReveal';
import { useQuoteScope } from '../quotes/QuoteScope';
import { AttachmentCard, FloatingCard, ViewAction } from '../attachments/AttachmentTile';
import { fileFamily } from '../attachments/attachmentFiles';
import type { RefObject } from 'react';

interface ComposerPromptEditorProps {
  promptRef: RefObject<HTMLDivElement | null>;
  editorCommand: number | undefined;
  pendingSelectionRef: RefObject<PromptSelectionRange | null> | undefined;
  selectionSnapshotRef?: RefObject<PromptSelectionRange | null> | undefined;
  attachments: ComposerAttachmentDraft[];
  attachmentPreviewUrls: Record<string, string>;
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
  composerPromptRegionClassName: string;
  graphChatInputClassName: string;
  onInput: (text: string, attachments: ComposerAttachmentDraft[]) => void;
  onPaste: (files: File[]) => boolean;
  onKeyDown: (event: KeyboardEvent) => void;
  onBlur: () => void;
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
  editorCommand,
  pendingSelectionRef,
  selectionSnapshotRef,
  attachments,
  attachmentPreviewUrls,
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
  onPaste,
  onKeyDown,
  onBlur,
}: ComposerPromptEditorProps) {
  const i18n = useI18n();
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
  }, [quotes]);
  useEffect(() => {
    if (!arrivedQuote) return;
    const timer = window.setTimeout(() => setArrivedQuote(null), 3200);
    return () => window.clearTimeout(timer);
  }, [arrivedQuote]);
  const quoteScope = useQuoteScope();
  // Off unless the page was opened with ?inputtrace=1: see inputTrace.ts.
  const tracing = inputTraceEnabled();
  const traced = useSyncExternalStore(subscribeInputTrace, inputTraceCount, () => 0);
  const editor = useRef<PromptEditorHandle>(null);
  const lastCommand = useRef(editorCommand);
  const cards = useMemo((): CardDescriptor[] => attachments.map(item => ({
    attachment: item,
    clientId: item.clientId,
    kind: item.kind,
    originalName: item.kind === 'quote' ? quoteChipLabel(item.quote) : item.originalName,
    ordinal: item.kind === 'quote' ? Number(item.placeholder.match(/\d+/)?.[0]) : undefined,
    placeholder: item.placeholder,
    previewUrl: attachmentPreviewUrls[item.clientId],
    badge: item.kind === 'photo' && !imageSupported ? i18n.t('chat.imageUnsupportedBadge') : undefined,
    warning: item.kind === 'photo' && !imageSupported ? i18n.t('chat.imageUnsupportedTitle') : undefined,
  })), [attachments, attachmentPreviewUrls, imageSupported, i18n]);
  const labels = useMemo<EditorLabels>(() => ({
    editorName: i18n.t('chat.prompt'),
    openCard: card => card.originalName,
    removeCard: card => i18n.t('chat.attachmentRemove') + ' ' + card.originalName,
    cardArmed: card => i18n.t('chat.cardArmed', { name: card.originalName }),
    cardRemoved: card => i18n.t('chat.cardRemoved', { name: card.originalName }),
  }), [i18n]);
  useLayoutEffect(() => {
    if (lastCommand.current === editorCommand) return;
    lastCommand.current = editorCommand;
    const selection = pendingSelectionRef?.current;
    if (pendingSelectionRef) pendingSelectionRef.current = null;
    if (!selection && prompt && prompt === editor.current?.snapshot().text) return;
    editor.current?.replace(prompt, { cards, selection: selection ?? undefined, resetHistory: !prompt });
  }, [cards, editorCommand, pendingSelectionRef, prompt]);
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
  const activeFile = attachments.find(item => item.clientId === details?.dataset.clientId);
  const detailsImage = details?.querySelector('img');
  const view = details && detailsImage ? () => {
    previewTrigger.current = details;
    setDetails(null);
    setPreview({ src: detailsImage.src, alt: activeFile?.originalName ?? '' });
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
      <div className={graphChatInputClassName + ' composer__write'} onPointerDown={event => {
        const field = promptRef.current;
        if (!disabled && field === event.target && document.activeElement !== field && hasIOSNativeBridge()) {
          field?.focus({ preventScroll: true });
        }
      }}>
        {prompt.length === 0 && promptPlaceholder && (
          <span
            className={`thread-composer-placeholder pointer-events-none absolute left-3 top-3 truncate text-slate-500 sm:left-4 sm:top-4 dark:text-slate-400 right-3 sm:right-4`}
          >
            {promptPlaceholder}
            {promptPlaceholderHint ? <span className="thread-composer-placeholder-hint">{promptPlaceholderHint}</span> : null}
          </span>
        )}
        <PromptEditor
          ref={editor}
          editableRef={promptRef}
          initialText={prompt}
          cards={cards}
          labels={labels}
          placeholder={promptPlaceholder}
          isDisabled={disabled}
          popupAria={mention ? { 'aria-autocomplete': 'list', 'aria-controls': mention.listId, 'aria-activedescendant': mention.activeId } : undefined}
          onSelectionChange={({ selection }) => {
            if (selectionSnapshotRef) selectionSnapshotRef.current = selection;
          }}
          onChange={({ text, selection, cards: active }, origin) => {
            if (selectionSnapshotRef) selectionSnapshotRef.current = selection;
            if (origin === 'host' || origin === 'load') return;
            onInput(text, active.flatMap(card => card.attachment ?? []));
          }}
          onPasteFiles={files => onPaste([...files])}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onCardOpen={({ anchor, clientId }) => {
            const item = quotes.find(entry => entry.clientId === clientId);
            if (item) {
              setDetails(null);
              revealQuote(item, anchor);
            } else setDetails(current => current === anchor ? null : anchor);
          }}
        />
      </div>
      {details?.isConnected && activeFile && activeFile.kind !== 'quote' ? (
        <FloatingCard anchor={details} onClose={() => setDetails(null)}>
          <AttachmentCard name={activeFile.originalName} family={fileFamily(activeFile.originalName, activeFile.kind, activeFile.file.type)}
            size={activeFile.file.size} thumbnail={detailsImage?.src} onView={view}
            notice={
              details.dataset.kind === 'photo' &&
              !imageSupported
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
                editor.current?.removeCard(activeFile.clientId);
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
