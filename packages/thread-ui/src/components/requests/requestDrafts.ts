import { useCallback, useState } from 'react';
import type { ThreadActionRequestDto } from '@pockymoe/shared';

export interface RequestDraft {
  /** Chosen option labels by question. */
  picked: Record<string, string[]>;
  /** The person's own answer by question. */
  custom: Record<string, string>;
  /** What to tell the agent with a refusal; null while that field is closed. */
  words: string | null;
  /** Which question is shown, when they are asked one at a time. */
  step?: number;
}

const EMPTY: RequestDraft = { picked: {}, custom: {}, words: null };
const PREFIX = 'pockymoe.request-draft.v1:';
const drafts = new Map<string, RequestDraft>();

function load(id: string): RequestDraft {
  const held = drafts.get(id);
  if (held) return held;
  try {
    const value = JSON.parse(sessionStorage.getItem(PREFIX + id) ?? 'null') as Partial<RequestDraft> | null;
    if (value && typeof value === 'object') return { ...EMPTY, ...value };
  } catch { /* Nothing readable was kept. */ }
  return EMPTY;
}

export function forgetRequestDraft(id: string) {
  drafts.delete(id);
  try { sessionStorage.removeItem(PREFIX + id); } catch { /* Kept for this visit only. */ }
}

/** A half-written answer survives looking at another thread, and a phone that
    drops the page in the background. A secret answer is held in memory only. */
export function useRequestDraft(request: ThreadActionRequestDto) {
  const [draft, setDraft] = useState(() => load(request.id));
  const update = useCallback((change: (current: RequestDraft) => RequestDraft) => {
    setDraft((current) => {
      const next = change(current);
      drafts.set(request.id, next);
      const secret = new Set(request.questions.filter((question) => question.isSecret).map((question) => question.id));
      const custom = Object.fromEntries(Object.entries(next.custom).filter(([id]) => !secret.has(id)));
      try { sessionStorage.setItem(PREFIX + request.id, JSON.stringify({ ...next, custom })); } catch { /* Kept for this visit only. */ }
      return next;
    });
  }, [request]);
  return [draft, update] as const;
}
