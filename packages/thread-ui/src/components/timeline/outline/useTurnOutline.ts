import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ThreadTurnDto, ThreadTurnOutlineDto } from '@pockymoe/shared';
import { buildTurnOutline, sameOutline, type TurnOutline } from './outlineModel';

/**
 * The open thread's outline. The device is asked for it only while something
 * shows it (`wanted`) and turns are missing here, once; turns that arrive later
 * come from the conversation itself. It is asked again only when the turns
 * known no longer add up to the conversation's total (a gap, a rewind).
 */
export function useTurnOutline({ scope, turns, total, wanted, load }: {
  scope: string;
  turns: readonly ThreadTurnDto[];
  total: number;
  wanted: boolean;
  load?: (() => Promise<ThreadTurnOutlineDto>) | undefined;
}) {
  const [remote, setRemote] = useState<{ scope: string; value: ThreadTurnOutlineDto } | null>(null);
  const [failure, setFailure] = useState<{ scope: string; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const asked = useRef('');
  const loadRef = useRef(load);
  loadRef.current = load;
  const listed = remote?.scope === scope ? remote.value : null;

  const previous = useRef<TurnOutline | null>(null);
  const outline = useMemo(() => {
    const next = buildTurnOutline(listed, turns);
    if (previous.current && sameOutline(previous.current, next)) return previous.current;
    previous.current = next;
    return next;
  }, [listed, turns]);

  const known = outline.order.length;
  const needed = Boolean(load) && wanted && total > 0 && (listed ? known !== total : turns.length < total);
  useEffect(() => {
    if (!needed) return;
    // Once per total: a count that never adds up is not asked for again and again.
    const request = `${scope}:${total}:${attempt}`;
    if (asked.current === request) return;
    asked.current = request;
    let current = true;
    setLoading(true);
    setFailure(null);
    void loadRef.current!().then((value) => {
      if (asked.current === request) setRemote({ scope, value });
    }, (error: unknown) => {
      if (asked.current === request) setFailure({ scope, message: error instanceof Error ? error.message : String(error) });
    }).finally(() => { if (current || asked.current === request) setLoading(false); });
    return () => { current = false; };
  }, [needed, scope, total, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { outline, complete: Boolean(listed) || turns.length >= total, loading: loading && !listed, error: failure?.scope === scope ? failure.message : null, retry };
}
