import { translate, useI18n } from '../../i18n';
import {
  useLayoutEffect,
  useRef,
  type MutableRefObject,
  type RefObject,
} from 'react';

import {
  attachmentDisplayLabel,
  basenameFromAttachmentPath,
  isQuoteDraft,
  type ComposerQuoteDraft,
  type PromptSegment,
  type PromptSelectionRange,
} from './composerUtils';
import { FILE_GLYPH_SVG, fileBadge, fileFamily, shortFileName } from '../attachments/attachmentFiles';
import { type PromptEditor, restoreSelectionAfterInsertedAttachments } from './contentEditablePrompt';
import { traceInput } from './inputTrace';

interface UseComposerPromptDomSyncInput {
  promptRef: RefObject<PromptEditor | null>;
  isShellView: boolean;
  prompt: string;
  promptSegments: PromptSegment[];
  attachmentPreviewUrls: Record<string, string>;
  previewSignature: string;
  /** False when the active model is known not to accept images; photo chips warn before send. */
  imageSupported?: boolean;
  pendingSelectionRef: MutableRefObject<PromptSelectionRange | null>;
  pendingInsertedAttachmentIdsRef: MutableRefObject<string[]>;
  selectionSnapshotRef: MutableRefObject<PromptSelectionRange | null>;
  renderedPreviewSignatureRef: MutableRefObject<string>;
  serializeEditorPrompt: () => string;
  restoreSelection: (selection: PromptSelectionRange | null) => void;
  /** The text the editor last reported as its own (an input event). */
  editorTextRef: MutableRefObject<string | null>;
  /** The editor holds newer text than the state: take it in. */
  adoptEditorText: () => void | (() => void);
}

/** Lucide's quote mark, for tiles built outside React. */
export const QUOTE_GLYPH_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/></svg>';

/** Lucide's triangle-alert mark, for unsupported-image photo chips built outside React. */
const WARNING_GLYPH_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';

/** A quote where the prompt refers to it: its mark and number. Tapping it goes
    to the quote (ComposerPromptEditor finds it by the token's client id). */
function createPromptQuoteToken(attachment: ComposerQuoteDraft) {
  const n = attachment.placeholder.match(/\d+/)?.[0] ?? '';
  const token = document.createElement('span');
  token.dataset.segmentType = 'attachment';
  token.dataset.clientId = attachment.clientId;
  token.dataset.placeholder = attachment.placeholder;
  token.dataset.kind = 'quote';
  token.contentEditable = 'false';
  token.className = 'quote-tile';
  token.setAttribute('role', 'button');
  token.setAttribute('aria-label', translate('chat.quoteGoTo', { n }));
  token.title = attachment.quote.text.slice(0, 120);
  token.tabIndex = 0;
  const icon = document.createElement('span');
  icon.className = 'quote-tile-icon';
  icon.innerHTML = QUOTE_GLYPH_SVG;
  const label = document.createElement('span');
  label.className = 'quote-tile-number';
  label.textContent = n;
  token.append(icon, label);
  return token;
}

// The same tile as a sent prompt's attachment: a glyph (or a photo's thumbnail)
// over its shortened name. Tapping it opens its card (see ComposerPromptEditor),
// which reads the details kept on the token.
function createPromptAttachmentToken(
  segment: Extract<PromptSegment, { type: 'attachment' }>,
  attachmentPreviewUrls: Record<string, string>,
  imageSupported: boolean,
) {
  const { attachment } = segment;
  if (isQuoteDraft(attachment)) return createPromptQuoteToken(attachment);
  const name = basenameFromAttachmentPath(attachment.originalName || attachmentDisplayLabel(attachment)) || attachmentDisplayLabel(attachment);
  const family = fileFamily(name, attachment.kind, attachment.file?.type);
  const imageUnsupported = attachment.kind === 'photo' && !imageSupported;
  const token = document.createElement('span');
  token.dataset.segmentType = 'attachment';
  token.dataset.clientId = attachment.clientId;
  token.dataset.placeholder = attachment.placeholder;
  token.dataset.family = family;
  token.dataset.kind = attachment.kind;
  token.dataset.name = name;
  if (imageUnsupported) token.dataset.imageUnsupported = 'true';
  if (attachment.file) token.dataset.size = String(attachment.file.size);
  token.contentEditable = 'false';
  token.className = 'attachment-tile';
  token.setAttribute('role', 'button');
  token.setAttribute(
    'aria-label',
    imageUnsupported
      ? translate('chat.attachmentDetailsImageUnsupported', { name })
      : translate('chat.attachmentDetails', { name }),
  );
  token.title = imageUnsupported
    ? `${name} — ${translate('chat.imageUnsupportedTitle')}`
    : name;
  token.tabIndex = 0;

  const icon = document.createElement('span');
  icon.className = 'attachment-tile-icon';
  const previewUrl = attachment.kind === 'photo' ? attachmentPreviewUrls[attachment.clientId] : undefined;
  if (previewUrl) {
    const image = document.createElement('img');
    image.src = previewUrl;
    image.alt = '';
    image.draggable = false;
    icon.append(image);
  } else {
    const glyph = document.createElement('span');
    glyph.className = 'attachment-tile-glyph';
    glyph.innerHTML = FILE_GLYPH_SVG;
    icon.append(glyph);
    const badge = fileBadge(name);
    if (badge) {
      const mark = document.createElement('b');
      mark.textContent = badge;
      icon.append(mark);
    }
  }
  const label = document.createElement('span');
  label.className = 'attachment-tile-name';
  label.textContent = shortFileName(name);
  token.append(icon, label);
  if (imageUnsupported) {
    const warning = document.createElement('span');
    warning.className = 'attachment-tile-warning';
    warning.setAttribute('aria-hidden', 'true');
    warning.innerHTML = `${WARNING_GLYPH_SVG}<span></span>`;
    warning.lastElementChild!.textContent = translate('chat.imageUnsupportedBadge');
    token.append(warning);
  }
  return token;
}

function buildPromptFragment(
  promptSegments: PromptSegment[],
  attachmentPreviewUrls: Record<string, string>,
  imageSupported: boolean,
) {
  const fragment = document.createDocumentFragment();

  for (const segment of promptSegments) {
    if (segment.type === 'text') {
      fragment.append(
        document.createTextNode(segment.text === ' ' ? '\u00a0' : segment.text),
      );
      continue;
    }

    fragment.append(createPromptAttachmentToken(segment, attachmentPreviewUrls, imageSupported));
  }

  return fragment;
}

export function useComposerPromptDomSync({
  promptRef,
  isShellView,
  prompt,
  promptSegments,
  attachmentPreviewUrls,
  previewSignature,
  imageSupported = true,
  pendingSelectionRef,
  pendingInsertedAttachmentIdsRef,
  selectionSnapshotRef,
  renderedPreviewSignatureRef,
  serializeEditorPrompt,
  restoreSelection,
  editorTextRef,
  adoptEditorText,
}: UseComposerPromptDomSyncInput) {
  useI18n();
  const lastSync = useRef<{ editor: PromptEditor; prompt: string } | null>(null);
  useLayoutEffect(() => {
    const editor = promptRef.current;
    if (!editor || isShellView) {
      lastSync.current = null;
      return;
    }
    if (editor.dataset.imeComposing === 'true') return;

    const pendingSelection = pendingSelectionRef.current;
    const differs = serializeEditorPrompt() !== prompt;
    // The state is what the editor itself reported, and the editor has moved on
    // since: a keyboard is in the middle of a sequence (a voice keyboard deleting
    // what it wrote to insert the tidied text, a composition that just ended).
    // Rebuilding the prompt from the older state here would put back text the
    // keyboard has already replaced and move the caret under it, so its next
    // step lands in the wrong place. The editor is right; the state follows.
    const lastEditorChanged = lastSync.current?.editor !== editor;
    const unchangedDraft = !lastEditorChanged && lastSync.current?.prompt === prompt;
    const fromInput = editorTextRef.current === prompt && document.activeElement === editor;
    const shouldAdopt = differs && pendingSelection === null && (unchangedDraft || fromInput);
    const shouldSyncDom = differs && !shouldAdopt;
    lastSync.current = { editor, prompt };

    if (shouldSyncDom) {
      traceInput(editor, 'sync-replace', `state=${prompt.length}:focused=${document.activeElement === editor}`);
      if (editor instanceof HTMLTextAreaElement) {
        editor.value = prompt;
        editor.dispatchEvent(new Event('prompt-sync'));
      } else editor.replaceChildren(buildPromptFragment(promptSegments, attachmentPreviewUrls, imageSupported));
      editorTextRef.current = null;
    }
    let signature = previewSignature;
    if (editor instanceof HTMLTextAreaElement) {
      signature += JSON.stringify(promptSegments.flatMap(segment => segment.type === 'attachment'
        ? [[segment.attachment.clientId, segment.attachment.placeholder]] : []));
      if (renderedPreviewSignatureRef.current !== signature || lastEditorChanged) {
        editor.parentElement?.querySelector('[data-prompt-tiles]')?.replaceChildren(
          ...promptSegments.flatMap(segment => segment.type === 'attachment'
            ? [createPromptAttachmentToken(segment, attachmentPreviewUrls, imageSupported)] : []),
        );
      }
    } else if (!shouldSyncDom && renderedPreviewSignatureRef.current !== previewSignature) {
      // A thumbnail becoming available (or the active model's image support changing)
      // must not replace the text nodes tracked by native dictation/autocorrection,
      // or disturb its live selection.
      const attachments = new Map(promptSegments.flatMap(segment =>
        segment.type === 'attachment' ? [[segment.attachment.clientId, segment] as const] : [],
      ));
      for (const token of editor.querySelectorAll<HTMLElement>('[data-segment-type="attachment"]')) {
        const segment = attachments.get(token.dataset.clientId ?? '');
        if (segment) token.replaceWith(createPromptAttachmentToken(segment, attachmentPreviewUrls, imageSupported));
      }
    }
    renderedPreviewSignatureRef.current = signature;

    if (pendingSelection !== null) {
      editor.focus({ preventScroll: true });
      if (
        editor instanceof HTMLTextAreaElement || !restoreSelectionAfterInsertedAttachments(
          editor,
          pendingInsertedAttachmentIdsRef.current,
        )
      ) {
        restoreSelection(pendingSelection);
      }
      selectionSnapshotRef.current = pendingSelection;
      if (pendingSelection.start === prompt.length && pendingSelection.end === prompt.length) {
        editor.scrollTop = editor.scrollHeight - editor.clientHeight;
      }
    } else if (document.activeElement === editor && shouldSyncDom) {
      // Replacing the content drops the caret to the start. Without a known
      // position, the end is where typing continues, never the start.
      restoreSelection(selectionSnapshotRef.current ?? { start: prompt.length, end: prompt.length });
    }

    pendingSelectionRef.current = null;
    pendingInsertedAttachmentIdsRef.current = [];
    if (shouldAdopt) {
      traceInput(editor, 'sync-skipped', `state=${prompt.length}`);
      return adoptEditorText();
    }
  }, [
    attachmentPreviewUrls,
    imageSupported,
    isShellView,
    previewSignature,
    prompt,
    promptRef,
    promptSegments,
    pendingInsertedAttachmentIdsRef,
    pendingSelectionRef,
    renderedPreviewSignatureRef,
    restoreSelection,
    selectionSnapshotRef,
    serializeEditorPrompt,
    editorTextRef,
    adoptEditorText,
  ]);
}
