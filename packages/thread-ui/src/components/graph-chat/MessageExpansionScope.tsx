import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  peekThreadReadingState,
  updateThreadReadingState,
} from '../timeline/readingState';
import { useThreadReadingStateKey } from '../timeline/readingStateContext';

type ExpansionCache = {
  turnId: string | undefined;
  messages: Map<string, boolean>;
  live: { text: string; expanded: boolean } | null;
};
const ExpansionContext = createContext<ExpansionCache | null>(null);

function persistedMessageKey(turnId: string | undefined, messageId: string): string {
  return turnId ? `${turnId}:${messageId}` : messageId;
}

// Keep disclosure choices above history grouping and streaming/final renderers.
// Each turn owns its cache, so another message/thread cannot inherit the choice.
// Inside a keyed ThreadTimeline, choices are mirrored into the per-thread
// reading state store so switching tabs preserves "Show more" expansions.
export function MessageExpansionScope({
  turnId,
  children,
}: {
  turnId?: string | undefined;
  children: ReactNode;
}) {
  const [cache] = useState<ExpansionCache>(() => ({ turnId, messages: new Map(), live: null }));
  cache.turnId = turnId;
  return <ExpansionContext.Provider value={cache}>{children}</ExpansionContext.Provider>;
}

export function useMessageExpansion(messageId: string | undefined, text: string, streaming: boolean) {
  const cache = useContext(ExpansionContext);
  const stateKey = useThreadReadingStateKey();
  const persistedKey =
    messageId && messageId !== 'live-agent-message'
      ? persistedMessageKey(cache?.turnId, messageId)
      : undefined;
  const persisted =
    stateKey && persistedKey
      ? peekThreadReadingState(stateKey)?.expandedMessages[persistedKey]
      : undefined;
  const remembered = messageId ? (cache?.messages.get(messageId) ?? persisted) : undefined;
  // Unstructured streaming uses a temporary ID; promote only a matching prefix
  // to the persisted message. Ordinary message IDs remain independent.
  const inherited = remembered ?? (cache?.live && text.startsWith(cache.live.text)
    ? cache.live.expanded : false);
  const scope = `${stateKey ?? ''}\u0000${messageId ?? ''}`;
  const [choice, setChoice] = useState({ scope, expanded: inherited });
  const expanded = choice.scope === scope ? choice.expanded : inherited;
  const setExpanded = (next: boolean) => {
    if (messageId) cache?.messages.set(messageId, next);
    if (cache && messageId === 'live-agent-message') cache.live = { text, expanded: next };
    if (stateKey && persistedKey) {
      updateThreadReadingState(stateKey, (current) => ({
        ...current,
        expandedMessages: { ...current.expandedMessages, [persistedKey]: next },
      }));
    }
    setChoice({ scope, expanded: next });
  };
  useEffect(() => {
    if (!streaming) return;
    if (messageId) cache?.messages.set(messageId, true);
    if (cache && messageId === 'live-agent-message' && text) cache.live = { text, expanded: true };
    if (stateKey && persistedKey) {
      updateThreadReadingState(stateKey, (current) =>
        current.expandedMessages[persistedKey] === true
          ? current
          : {
              ...current,
              expandedMessages: { ...current.expandedMessages, [persistedKey]: true },
            },
      );
    }
    // Streaming text is already fully visible; finalization must not hide it.
    setChoice(current => current.scope === scope && current.expanded ? current : { scope, expanded: true });
  }, [cache, messageId, persistedKey, scope, stateKey, streaming, text]);
  return [expanded, setExpanded] as const;
}
