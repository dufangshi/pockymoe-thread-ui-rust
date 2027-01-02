import { RotateCw } from 'lucide-react';
import { translate } from '../../i18n';
import { ErrorMark } from '../copy/ErrorMark';
import { relativeCache } from './MapChrome';
import type { ThreadMapDevice } from './model';

type Retry = ((deviceId: string) => void) | undefined;

/** What a shell says: a device read and found without threads is empty, not loading. */
export const shellState = (device: ThreadMapDevice | undefined) => device?.state === 'loading' || device?.state === 'error' ? device.state : 'empty';

/** Why a read failed, with Retry where there is no button beside it. The host may not know why. */
export function ReadError({ message, detail, onRetry }: { message: string; detail?: string | null | undefined; onRetry?: (() => void) | undefined }) {
  const reason = detail?.trim();
  return <ErrorMark message={message} detail={reason && reason !== message ? reason : undefined} onRetry={onRetry} announce={false} />;
}

export function RetryButton({ label, onRetry }: { label: string; onRetry: () => void }) {
  return <button type="button" className="thread-map-shell-retry" aria-label={label} onClick={event => { event.stopPropagation(); onRetry(); }}>
    <RotateCw aria-hidden="true" />{translate('workbench.threadMapRetry')}</button>;
}

/**
 * Inside a device that has no threads to show: placeholders while it is read,
 * the failure with Retry, or that it is empty. The device's name stays in its
 * header, and its threads later fill the same block.
 */
export function DeviceShell({ device, width, height, top, onRetry }: {
  device: ThreadMapDevice; width: number; height: number; top: number; onRetry: Retry;
}) {
  const state = shellState(device);
  const columns = Math.max(1, Math.min(4, Math.floor(width / 130))), rows = Math.max(1, Math.min(3, Math.floor(height / 44)));
  return <div className="thread-map-device-shell" data-state={state} style={{ top, height }}>
    {state === 'loading' ? <div className="thread-map-device-skeleton" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
      {/* A short read, which the host ends in a failure (ui-principles §6 loading skeleton). */}
      {Array.from({ length: columns * rows }, (_, index) => <span key={index} className="request-pulse" />)}
    </div> : state === 'error' ? <>
      <span>{translate('workbench.threadMapFailed')}</span>
      <ReadError message={translate('workbench.threadMapFailed')} detail={device.error} />
      {onRetry && <RetryButton label={`${translate('workbench.threadMapRetry')} · ${device.name}`} onRetry={() => onRetry(device.id)} />}
    </> : <span>{translate('workbench.threadMapEmpty')}</span>}
  </div>;
}

/** Beside a name: what is shown is from an earlier read, which is under way again or failed. */
export function DeviceFreshness({ device, onRetry, compact = false }: { device: ThreadMapDevice | undefined; onRetry: Retry; compact?: boolean }) {
  if (!device || device.state !== 'loading' && device.state !== 'error' || !device.workspaces.some(workspace => workspace.threads.length)) return null;
  const loading = device.state === 'loading';
  const ago = device.cachedAt ? relativeCache(device.cachedAt) : '';
  const cached = ago ? translate('workbench.threadMapCacheAt', { ago }) : translate('workbench.threadMapCached');
  const label = `${cached} · ${translate(loading ? 'workbench.threadMapUpdating' : 'workbench.threadMapStale')}`;
  return <span className="thread-map-freshness" data-state={device.state} title={label}>
    {loading && <span className="thread-opening-ring" aria-hidden="true" />}
    <span aria-hidden="true">{compact ? translate('workbench.threadMapCached') : cached}</span>
    <span className="sr-only">{label}</span>
    {!loading && <ReadError message={label} detail={device.error} onRetry={onRetry && (() => onRetry(device.id))} />}
  </span>;
}
