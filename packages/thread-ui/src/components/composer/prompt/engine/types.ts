import type { ComposerAttachmentDraft } from '../../composerUtils';

export type CardKind = 'photo' | 'file' | 'quote';

export interface CardDescriptor {
  readonly attachment?: ComposerAttachmentDraft;
  readonly clientId: string;
  readonly kind: CardKind;
  readonly placeholder: string;
  readonly originalName: string;
  readonly ordinal?: number | undefined;
  readonly previewUrl?: string | undefined;
  readonly accessibleLabel?: string | undefined;
  readonly warning?: string | undefined;
  readonly badge?: string | undefined;
}

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface CardSpan extends TextRange {
  readonly placeholder: string;
}

export interface SerializedPrompt {
  readonly text: string;
  readonly cards: readonly CardSpan[];
}

export interface EditorSnapshot {
  readonly cards: readonly CardDescriptor[];
  readonly text: string;
  readonly selection: TextRange;
  readonly revision: number;
}

export type ChangeOrigin = 'input' | 'history' | 'card' | 'host' | 'load';

export type BlurReason = 'window' | 'element';

export interface CardEvent {
  readonly clientId: string;
  readonly card: CardDescriptor;
  readonly anchor: HTMLElement;
}

export interface EditorLabels {
  readonly editorName: string;
  readonly openCard: (card: CardDescriptor) => string;
  readonly removeCard: (card: CardDescriptor) => string;
  readonly cardArmed: (card: CardDescriptor) => string;
  readonly cardRemoved: (card: CardDescriptor) => string;
}

export interface ReplaceOptions {
  readonly selection?: TextRange | undefined;
  readonly cards?: readonly CardDescriptor[] | undefined;
  readonly focus?: boolean | undefined;
  readonly ifRevision?: number | undefined;
  readonly resetHistory?: boolean | undefined;
}

export interface InsertOptions {
  readonly range?: TextRange | undefined;
  readonly selection?: TextRange | 'preserve' | undefined;
  readonly cards?: readonly CardDescriptor[] | undefined;
  readonly focus?: boolean | undefined;
  readonly ifRevision?: number | undefined;
}
