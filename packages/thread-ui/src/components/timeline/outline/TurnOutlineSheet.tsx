import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { translate, useI18n } from '../../../i18n';
import { ErrorMark } from '../../copy/ErrorMark';
import { ComposerSheet } from '../../composer/ComposerSheet';
import { useModalFocus } from '../../menu/useModalFocus';
import { StatusMark } from '../../StatusMark';
import { formatMessageTimestamp } from '../../threadPresentation';
import { outlineEntryLabel, outlineEntryMark, outlineEntryText, type OutlineEntry } from './outlineModel';

/** Every prompt of the conversation, from the bottom of the screen; the current one is in view. */
export function TurnOutlineSheet({ entries, current, loading, error, onRetry, onJump, onClose, trigger }: {
  entries: readonly OutlineEntry[];
  current: string | null;
  /** Older prompts are still being listed. */
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onJump: (entry: OutlineEntry) => Promise<void>;
  onClose: () => void;
  trigger: HTMLElement | null;
}) {
  useI18n();
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  useModalFocus(panel, true, onClose, '[aria-current="true"]');
  // Older prompts are added above: the current one stays in view.
  useEffect(() => { list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'center' }); }, [entries.length]);
  const jump = (entry: OutlineEntry) => {
    if (busy) return;
    setBusy(entry.key);
    setFailed(null);
    onJump(entry).then(onClose, (caught: unknown) => {
      setBusy(null);
      setFailed({ key: entry.key, message: caught instanceof Error ? caught.message : String(caught) });
    });
  };
  return (
    <ComposerSheet label={translate('chat.outline')} closeLabel={translate('chat.outlineClose')} trigger={trigger} onClose={onClose} className="turn-outline-sheet">
      <div ref={panel} className="thread-context-panel" tabIndex={-1}>
        <header className="thread-context-header">
          <div className="thread-context-title-block">
            <h2 className="thread-context-title">{translate('chat.outline')}</h2>
            <span className="thread-context-subtitle" role="status">{loading ? translate('chat.outlineLoading') : translate('chat.outlineCount', { count: entries.length })}</span>
            {error ? <ErrorMark message={error} onRetry={onRetry} /> : null}
          </div>
          <button type="button" className="thread-context-close" aria-label={translate('chat.outlineClose')} onClick={onClose}><X aria-hidden="true" size={16} /></button>
        </header>
        <ol ref={list} className="turn-outline-list">
          {entries.map((entry) => {
            const mark = outlineEntryMark(entry), label = outlineEntryLabel(entry);
            return (
              <li key={entry.key} data-added={entry.added || undefined}>
                <button type="button" aria-current={entry.key === current ? 'true' : undefined} aria-busy={busy === entry.key || undefined} onClick={() => jump(entry)}>
                  <span className="turn-outline-row-mark">{busy === entry.key ? <span className="thread-opening-ring" aria-hidden="true" /> : mark ? <StatusMark status={mark.status} label={mark.label} /> : null}</span>
                  <span className="turn-outline-row-text">{label ? <span className="turn-outline-row-label">{label}</span> : null}{outlineEntryText(entry)}</span>
                  {entry.at ? <time dateTime={entry.at}>{formatMessageTimestamp(entry.at)}</time> : null}
                </button>
                {failed?.key === entry.key ? <ErrorMark message={failed.message} onRetry={() => jump(entry)} /> : null}
              </li>
            );
          })}
        </ol>
      </div>
    </ComposerSheet>
  );
}
