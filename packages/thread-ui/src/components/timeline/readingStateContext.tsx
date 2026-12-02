import { createContext, useCallback, useContext, useState } from 'react';
import {
  peekThreadReadingState,
  updateThreadReadingState,
  type ThreadReadingState,
} from './readingState';

export interface ThreadReadingStateContextValue {
  /** Stable per-device + per-thread key, or `undefined` when unkeyed (ephemeral). */
  stateKey: string | undefined;
}

export const ThreadReadingStateContext = createContext<ThreadReadingStateContextValue>({
  stateKey: undefined,
});

export function useThreadReadingStateKey(): string | undefined {
  return useContext(ThreadReadingStateContext).stateKey;
}

/** Read the saved anchor message id (if any) for the active thread. */
export function useIsSavedAnchorMessage(messageId: string | undefined): boolean {
  const stateKey = useThreadReadingStateKey();
  if (!stateKey || !messageId) return false;
  const saved = peekThreadReadingState(stateKey);
  return Boolean(saved && !saved.followingTail && saved.scrollAnchor?.messageId === messageId);
}

/**
 * Boolean choice persisted in a keyed Record on `ThreadReadingState`.
 * Returns `null` (untouched) until the reader explicitly toggles it, so
 * automatic expansion rules continue to apply to untouched elements.
 */
export function usePersistedChoice(
  bucket: 'logItemChoices' | 'peerDisclosureOpen' | 'messageReasoningOpen' | 'logRunRevealed',
  itemKey: string | undefined,
): readonly [boolean | null, (next: boolean) => void] {
  const stateKey = useThreadReadingStateKey();
  const readSaved = () => {
    if (!stateKey || !itemKey) return null;
    const saved = peekThreadReadingState(stateKey)?.[bucket][itemKey];
    return saved === undefined ? null : saved;
  };
  const [local, setLocal] = useState<{ scope: string; value: boolean | null }>(() => ({
    scope: `${stateKey ?? ''}\u0000${itemKey ?? ''}`,
    value: readSaved(),
  }));
  const currentScope = `${stateKey ?? ''}\u0000${itemKey ?? ''}`;
  const value = local.scope === currentScope ? local.value : readSaved();
  const setValue = useCallback(
    (next: boolean) => {
      if (stateKey && itemKey) {
        updateThreadReadingState(stateKey, (current) => ({
          ...current,
          [bucket]: { ...current[bucket], [itemKey]: next },
        }));
      }
      setLocal({ scope: `${stateKey ?? ''}\u0000${itemKey ?? ''}`, value: next });
    },
    [bucket, itemKey, stateKey],
  );
  return [value, setValue] as const;
}

/**
 * Simple persisted boolean disclosure (defaults to `defaultOpen` when untouched).
 */
export function usePersistedBoolean(
  bucket:
    | 'turnFilesOpen'
    | 'turnEarlierAnswersOpen'
    | 'turnEmptyOpen'
    | 'openSoleRun'
    | 'logItemChoices'
    | 'peerDisclosureOpen'
    | 'messageReasoningOpen'
    | 'logRunRevealed',
  itemKey: string | undefined,
  defaultOpen = false,
): readonly [boolean, (update: boolean | ((current: boolean) => boolean)) => void] {
  const stateKey = useThreadReadingStateKey();
  const readSaved = () => {
    if (!stateKey || !itemKey) return defaultOpen;
    return peekThreadReadingState(stateKey)?.[bucket][itemKey] ?? defaultOpen;
  };
  const [local, setLocal] = useState<{ scope: string; value: boolean }>(() => ({
    scope: `${stateKey ?? ''}\u0000${itemKey ?? ''}`,
    value: readSaved(),
  }));
  const currentScope = `${stateKey ?? ''}\u0000${itemKey ?? ''}`;
  const value = local.scope === currentScope ? local.value : readSaved();
  const setValue = useCallback(
    (update: boolean | ((current: boolean) => boolean)) => {
      setLocal((prev) => {
        const scope = `${stateKey ?? ''}\u0000${itemKey ?? ''}`;
        const base =
          prev.scope === scope
            ? prev.value
            : stateKey && itemKey
              ? (peekThreadReadingState(stateKey)?.[bucket][itemKey] ?? defaultOpen)
              : defaultOpen;
        const next = typeof update === 'function' ? update(base) : update;
        if (stateKey && itemKey) {
          updateThreadReadingState(stateKey, (current) => ({
            ...current,
            [bucket]: { ...current[bucket], [itemKey]: next },
          }));
        }
        return { scope, value: next };
      });
    },
    [bucket, defaultOpen, itemKey, stateKey],
  );
  return [value, setValue] as const;
}

export function readTurnReadingState<K extends keyof ThreadReadingState>(
  stateKey: string | undefined,
  field: K,
): ThreadReadingState[K] | undefined {
  return stateKey ? peekThreadReadingState(stateKey)?.[field] : undefined;
}
