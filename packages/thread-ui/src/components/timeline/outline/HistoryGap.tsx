import { useState } from 'react';
import { translate, useI18n } from '../../../i18n';
import { ErrorMark } from '../../copy/ErrorMark';

export const GAP_PAGE = 10;

/**
 * Turns missing between two loaded ones, after a jump into older history. A
 * short gap is filled at once; a long one from the end the reader is reading
 * from, the turns after what is above or before what is below.
 */
export function HistoryGap({ count, onLoad }: { count: number; onLoad: (from: 'above' | 'below') => Promise<void> }) {
  useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ from: 'above' | 'below'; message: string } | null>(null);
  const load = (from: 'above' | 'below') => {
    setBusy(true);
    setError(null);
    onLoad(from).catch((caught: unknown) => setError({ from, message: caught instanceof Error ? caught.message : String(caught) })).finally(() => setBusy(false));
  };
  const button = (from: 'above' | 'below', arrow: string, label: string) => (
    <button type="button" className="thread-history-earlier" disabled={busy} aria-busy={busy} onClick={() => load(from)}
      {...(count > GAP_PAGE ? { 'aria-label': translate(from === 'above' ? 'chat.gapNext' : 'chat.gapPrevious', { count: GAP_PAGE }), title: translate(from === 'above' ? 'chat.gapNext' : 'chat.gapPrevious', { count: GAP_PAGE }) } : {})}>
      <span aria-hidden="true">{arrow}</span>{label}
    </button>
  );
  return (
    <div className="thread-graph-history-control thread-history-gap">
      <span className="thread-history-rule" aria-hidden="true" />
      {count > GAP_PAGE ? <>
        {button('above', '↓', String(GAP_PAGE))}
        <span role="status">{busy ? translate('chat.outlineLoading') : translate('chat.gapTurns', { count })}</span>
        {button('below', '↑', String(GAP_PAGE))}
      </> : button('above', '↓', busy ? translate('chat.outlineLoading') : translate('chat.gapTurns', { count }))}
      {error ? <ErrorMark message={error.message} onRetry={() => load(error.from)} /> : null}
      <span className="thread-history-rule" aria-hidden="true" />
    </div>
  );
}
