import { useRef } from 'react';
import { translate, useI18n } from '../i18n';
import { AgentChip, useAgentArt } from './AgentChip';
import { StatusMark, navigationStatusLabel } from './StatusMark';
import { themeAgentName } from './themeAgent';
import { displayThreadTitle } from './threadTitle';

export interface ThreadOpeningMeta {
  title?: string | null;
  agent?: string | null;
  agentName?: string | null;
  status?: string | null;
  deviceLabel?: string | null;
  workspaceLabel?: string | null;
  modelLabel?: string | null;
}

/**
 * Thin indeterminate progress bar shown at the top of the content area within
 * one frame of opening a thread. Under `prefers-reduced-motion: reduce`, the
 * animated bar is hidden and a static "Opening…" / "正在打开…" label is shown.
 */
export function ThreadOpeningBar({
  active,
  label,
  className,
}: {
  active: boolean;
  label?: string;
  className?: string;
}) {
  useI18n();
  if (!active) return null;
  const statusLabel = label ?? translate('workbench.openingThread');
  return (
    <div
      className={`thread-opening-bar${className ? ` ${className}` : ''}`}
      role="progressbar"
      aria-label={statusLabel}
      aria-busy="true"
      data-testid="thread-opening-bar"
    >
      <span className="thread-opening-bar-track" aria-hidden="true">
        <span className="thread-opening-bar-fill" />
      </span>
      <span
        className="thread-opening-bar-static"
        role="status"
        aria-live="polite"
        data-testid="thread-opening-static-label"
      >
        {statusLabel}
      </span>
    </div>
  );
}

/**
 * Visible non-jumping indicator shown over cached thread content while fresh
 * detail is being fetched. Reuses the top progress sweep and inline ring from
 * `timeline-shell.css`, keeping scroll position steady and respecting
 * `prefers-reduced-motion: reduce`.
 */
export function ThreadRefreshingBanner({
  active,
  label,
}: {
  active: boolean;
  label?: string;
}) {
  useI18n();
  if (!active) return null;
  const statusLabel = label ?? translate('chat.refreshingThread');
  return (
    <div
      className="thread-refreshing-banner"
      data-testid="thread-refreshing-banner"
    >
      <span className="thread-opening-bar-track" aria-hidden="true">
        <span className="thread-opening-bar-fill" />
      </span>
      <span
        className="thread-refreshing-pill"
        role="status"
        aria-live="polite"
        aria-busy="true"
        data-testid="thread-refreshing-indicator"
      >
        <span className="thread-opening-ring" aria-hidden="true" />
        <span>{statusLabel}</span>
      </span>
    </div>
  );
}

/**
 * Non-blank loading surface for a thread whose detail has not arrived yet.
 * Shows everything already known from the thread directory (title, agent mark,
 * status, device, workspace) above a transcript skeleton in the shared
 * `product-skeleton` visual language.
 */
export function ThreadOpeningSkeleton({
  meta,
  label,
}: {
  meta?: ThreadOpeningMeta | null;
  label?: string;
}) {
  useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  useAgentArt(rootRef, [meta?.agent]);

  const title = meta?.title?.trim() ? displayThreadTitle(meta.title) : null;
  const agentDisplay = meta?.agentName?.trim() || (meta?.agent ? themeAgentName(meta.agent) : null);
  const statusText = meta?.status ? navigationStatusLabel(meta.status) : null;
  const subtitle = [
    meta?.deviceLabel?.trim() || null,
    meta?.workspaceLabel?.trim() || null,
    agentDisplay,
    meta?.modelLabel?.trim() || null,
    statusText,
  ]
    .filter(Boolean)
    .join(' · ');
  const statusLabel = label ?? translate('workbench.openingThread');

  return (
    <div
      ref={rootRef}
      className="thread-graph-scroll-container thread-opening-scroll min-h-0 flex-1 overflow-y-auto"
      data-testid="thread-scroll-container"
    >
      <div
        className="thread-loading-indicator thread-opening-skeleton"
        role="status"
        aria-live="polite"
        aria-busy="true"
        data-testid="thread-loading-skeleton"
      >
        <div className="thread-opening-skeleton-header">
          <div className="thread-opening-skeleton-title-row">
            {meta?.agent ? <AgentChip agent={meta.agent} /> : null}
            {meta?.status ? <StatusMark status={meta.status} /> : null}
            {title ? (
              <h2 className="thread-opening-skeleton-title">{title}</h2>
            ) : (
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-skeleton-title-bar" aria-hidden="true" />
            )}
          </div>
          {subtitle ? (
            <p className="thread-opening-skeleton-meta">{subtitle}</p>
          ) : (
            <span className="product-skeleton thread-opening-skeleton-bar thread-opening-skeleton-meta-bar" aria-hidden="true" />
          )}
          <span className="thread-loading-caption thread-opening-skeleton-status">
            <span className="thread-loading-ring" aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="thread-opening-skeleton-turns" aria-hidden="true">
          <div className="thread-opening-skeleton-turn">
            <div className="thread-opening-skeleton-prompt">
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-72" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-44" />
            </div>
            <div className="thread-opening-skeleton-reply">
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-skeleton-step thread-opening-w-36" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-92" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-80" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-56" />
            </div>
          </div>

          <div className="thread-opening-skeleton-turn">
            <div className="thread-opening-skeleton-prompt is-short">
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-52" />
            </div>
            <div className="thread-opening-skeleton-reply">
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-skeleton-step thread-opening-w-28" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-86" />
              <span className="product-skeleton thread-opening-skeleton-bar thread-opening-w-64" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
