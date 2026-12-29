import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { AriaAttributes, HTMLAttributes, ReactNode, Ref } from 'react';
import { EditorController } from './engine/editorController';
import type {
  BlurReason,
  CardDescriptor,
  CardEvent,
  ChangeOrigin,
  EditorLabels,
  EditorSnapshot,
  InsertOptions,
  ReplaceOptions,
  TextRange,
} from './engine/types';

export type PopupAria = Pick<
  AriaAttributes,
  | 'aria-activedescendant'
  | 'aria-autocomplete'
  | 'aria-controls'
  | 'aria-expanded'
  | 'aria-haspopup'
>;

export interface PromptEditorHandle {
  snapshot: () => EditorSnapshot;
  focus: () => void;
  blur: () => void;
  select: (range: TextRange, options?: { readonly focus?: boolean | undefined }) => void;
  replace: (text: string, options?: ReplaceOptions) => boolean;
  insert: (text: string, options?: InsertOptions) => boolean;
  removeCard: (clientId: string) => boolean;
  offsetAtPoint: (clientX: number, clientY: number) => number | null;
  undo: () => boolean;
  redo: () => boolean;
}

export interface PromptEditorProps {
  readonly ref?: Ref<PromptEditorHandle> | undefined;
  readonly editableRef?: Ref<HTMLDivElement> | undefined;
  readonly initialText: string;
  readonly cards: readonly CardDescriptor[];
  readonly labels: EditorLabels;
  readonly placeholder: string;
  readonly isDisabled?: boolean | undefined;
  readonly popupAria?: PopupAria | undefined;
  readonly describedBy?: string | undefined;
  readonly enterKeyHint?: HTMLAttributes<HTMLDivElement>['enterKeyHint'];
  readonly onChange?: ((snapshot: EditorSnapshot, origin: ChangeOrigin) => void) | undefined;
  readonly onSelectionChange?: ((snapshot: EditorSnapshot) => void) | undefined;
  readonly onKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  readonly onPasteFiles?: ((files: readonly File[], text: string) => boolean) | undefined;
  readonly onFocus?: (() => void) | undefined;
  readonly onBlur?: ((reason: BlurReason) => void) | undefined;
  readonly onCardOpen?: ((event: CardEvent) => void) | undefined;
  readonly onCardMenu?: ((event: CardEvent) => void) | undefined;
}

const EMPTY_SNAPSHOT: EditorSnapshot = {
  cards: [],
  text: '',
  selection: { start: 0, end: 0 },
  revision: -1,
};

export function PromptEditor(props: PromptEditorProps): ReactNode {
  const { cards, labels, placeholder, isDisabled = false } = props;
  const latest = useRef(props);
  const rootRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<EditorController | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useLayoutEffect(() => {
    latest.current = props;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (root === null) return undefined;
    const initial = latest.current;
    const controller = new EditorController(root, {
      text: initial.initialText,
      cards: initial.cards,
      labels: initial.labels,
      isDisabled: initial.isDisabled,
      callbacks: {
        onChange: (snapshot, origin) => latest.current.onChange?.(snapshot, origin),
        onSelectionChange: (snapshot) => latest.current.onSelectionChange?.(snapshot),
        onKeyDown: (event) => latest.current.onKeyDown?.(event),
        onPasteFiles: (files, text) => latest.current.onPasteFiles?.(files, text) ?? false,
        onFocus: () => latest.current.onFocus?.(),
        onBlur: (reason) => {
          setAnnouncement('');
          latest.current.onBlur?.(reason);
        },
        onCardOpen: (event) => latest.current.onCardOpen?.(event),
        onCardMenu: (event) => {
          latest.current.onCardMenu?.(event);
          return latest.current.onCardMenu !== undefined;
        },
        onAnnounce: setAnnouncement,
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useLayoutEffect(() => controllerRef.current?.setCards(cards), [cards]);

  useLayoutEffect(() => controllerRef.current?.setLabels(labels), [labels]);

  useLayoutEffect(() => controllerRef.current?.setDisabled(isDisabled), [isDisabled]);

  useImperativeHandle(props.editableRef, () => rootRef.current as HTMLDivElement, []);

  useImperativeHandle(
    props.ref,
    (): PromptEditorHandle => ({
      snapshot: () => controllerRef.current?.snapshot() ?? EMPTY_SNAPSHOT,
      focus: () => controllerRef.current?.focus(),
      blur: () => controllerRef.current?.blur(),
      select: (range, options) => controllerRef.current?.select(range, options),
      replace: (text, options) => controllerRef.current?.replace(text, options) ?? false,
      insert: (text, options) => controllerRef.current?.insert(text, options) ?? false,
      removeCard: (clientId) => controllerRef.current?.removeCard(clientId) ?? false,
      offsetAtPoint: (clientX, clientY) =>
        controllerRef.current?.offsetAtPoint(clientX, clientY) ?? null,
      undo: () => controllerRef.current?.undo() ?? false,
      redo: () => controllerRef.current?.redo() ?? false,
    }),
    [],
  );

  return (
    <>
      <div
        {...props.popupAria}
        ref={rootRef}
        className="composer-editor"
        role="textbox"
        tabIndex={isDisabled ? -1 : 0}
        aria-multiline="true"
        aria-label={labels.editorName}
        aria-placeholder={placeholder}
        aria-disabled={isDisabled}
        aria-describedby={props.describedBy}
        inputMode="text"
        spellCheck
        autoCapitalize="sentences"
        enterKeyHint={props.enterKeyHint}
      />
      <span role="status" className="composer-announcement">
        {announcement}
      </span>
    </>
  );
}
