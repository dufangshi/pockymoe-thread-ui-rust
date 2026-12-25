import * as DialogPrimitive from '@radix-ui/react-dialog';
import { RotateCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { ShellSessionDto } from '@pockymoe/shared';
import { translate as t, useI18n } from '../../i18n';
import { CopyButton } from '../copy/CopyButton';
import { PathChip } from '../copy/PathChip';
import { useModalFocus } from '../menu/useModalFocus';
import {
  createShellDiagnostics,
  formatByteCount,
  formatShellDiagnosticsReport,
  type ShellRuntimeDiagnostics,
} from './shellDiagnostics';
import { statusLabel } from './shellPresentation';
import { TerminalStatusDot, type TerminalStatus } from './TerminalTabs';

interface TerminalDetailsDialogProps {
  open: boolean;
  shell: ShellSessionDto | null;
  label: string;
  status: TerminalStatus;
  getDiagnostics: () => ShellRuntimeDiagnostics | null;
  onReconnect: () => void;
  onClose: () => void;
}

function statusTextFor(status: TerminalStatus) {
  if (status === 'connected') return t('workbench.terminalStatusConnected');
  if (status === 'connecting') return t('workbench.terminalConnecting');
  if (status === 'running') return statusLabel('running');
  return t('workbench.terminalDisconnected');
}

export function TerminalDetailsDialog({
  open,
  shell,
  label,
  status,
  getDiagnostics,
  onReconnect,
  onClose,
}: TerminalDetailsDialogProps) {
  useI18n();
  const windowRef = useRef<HTMLDivElement>(null);
  useModalFocus(windowRef, open, onClose, '[data-initial-focus]');

  const [diagnostics, setDiagnostics] = useState<ShellRuntimeDiagnostics>(() =>
    getDiagnostics() ?? createShellDiagnostics(shell),
  );
  const getDiagnosticsRef = useRef(getDiagnostics);
  getDiagnosticsRef.current = getDiagnostics;

  useEffect(() => {
    if (!open || !shell) return;
    const refresh = () => {
      setDiagnostics(
        getDiagnosticsRef.current() ?? createShellDiagnostics(shell),
      );
    };
    refresh();
    const timer = window.setInterval(refresh, 500);
    return () => window.clearInterval(timer);
  }, [open, shell]);

  if (!open || !shell) {
    return null;
  }

  const statusText = statusTextFor(status);
  const cols = diagnostics.cols ?? shell.cols ?? null;
  const rows = diagnostics.rows ?? shell.rows ?? null;
  const sizeText = cols && rows ? `${cols} × ${rows}` : '—';
  const ptyValue =
    diagnostics.ptyBytesRead !== null
      ? formatByteCount(diagnostics.ptyBytesRead)
      : t('workbench.terminalDetailsUnavailable');
  const ptySub =
    diagnostics.ptyChunksRead !== null
      ? t('workbench.terminalDetailsChunks', { count: diagnostics.ptyChunksRead })
      : null;
  const deliveredValue = formatByteCount(diagnostics.deliveredBytes);
  const deliveredSub = [
    t('workbench.terminalDetailsChunks', { count: diagnostics.deliveredChunks }),
    t('workbench.terminalDetailsDeliveredSplit', {
      value1: formatByteCount(diagnostics.deliveredLiveBytes),
      value2: formatByteCount(diagnostics.deliveredReplayBytes),
    }),
  ].join(' · ');
  const replayValue =
    diagnostics.replayBytes !== null
      ? `${formatByteCount(diagnostics.replayBytes)} / 256 KiB`
      : t('workbench.terminalDetailsUnavailable');
  const laggedValue =
    diagnostics.laggedChunks !== null
      ? t('workbench.terminalDetailsChunks', { count: diagnostics.laggedChunks })
      : t('workbench.terminalDetailsUnavailable');

  return createPortal(
    <DialogPrimitive.Root open={open} modal={false}>
      <div
        className="terminal-details-backdrop"
        data-testid="terminal-details-dialog"
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={t('workbench.closeDialog')}
          onClick={onClose}
          className="terminal-details-scrim"
        />
        <DialogPrimitive.Content
          asChild
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const target = windowRef.current?.querySelector<HTMLElement>(
              '[data-initial-focus]:not(:disabled)',
            );
            (target ?? windowRef.current)?.focus();
          }}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          onFocusOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => event.preventDefault()}
        >
          <div
            ref={windowRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('workbench.terminalDetailsTitle')}
            className="terminal-details-window"
          >
            <div className="terminal-details-header">
              <div className="terminal-details-heading">
                <DialogPrimitive.Title asChild>
                  <h2 className="terminal-details-title">
                    {t('workbench.terminalDetailsTitle')}
                  </h2>
                </DialogPrimitive.Title>
                <DialogPrimitive.Description asChild>
                  <p className="terminal-details-subtitle">{label}</p>
                </DialogPrimitive.Description>
              </div>
              <button
                type="button"
                aria-label={t('workbench.closeDialog')}
                onClick={onClose}
                className="terminal-details-close"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <dl className="terminal-details-meta">
              <div className="terminal-details-row">
                <dt>{t('workbench.terminalDetailsStatus')}</dt>
                <dd className="terminal-details-status">
                  <TerminalStatusDot status={status} />
                  <span>{statusText}</span>
                </dd>
              </div>
              <div className="terminal-details-row">
                <dt>{t('workbench.terminalDetailsSize')}</dt>
                <dd className="terminal-details-num">{sizeText}</dd>
              </div>
              <div className="terminal-details-row is-stacked">
                <dt>{t('workbench.terminalDetailsCwd')}</dt>
                <dd>
                  <PathChip path={shell.cwd} className="terminal-details-path" />
                </dd>
              </div>
              <div className="terminal-details-row is-stacked">
                <dt>{t('workbench.terminalDetailsShellId')}</dt>
                <dd className="terminal-details-id">
                  <code>{shell.id}</code>
                  <CopyButton
                    value={shell.id}
                    label={t('workbench.terminalDetailsCopyId')}
                  />
                </dd>
              </div>
            </dl>

            <section className="terminal-details-counters">
              <div className="terminal-details-section-head">
                <h3>{t('workbench.terminalDetailsOutputHeading')}</h3>
                <CopyButton
                  value={() =>
                    formatShellDiagnosticsReport({
                      shell,
                      label,
                      status: statusText,
                      diagnostics:
                        getDiagnosticsRef.current() ?? diagnostics,
                    })
                  }
                  label={t('workbench.terminalDetailsCopyReport')}
                />
              </div>
              <dl className="terminal-details-list">
                <div className="terminal-details-metric">
                  <dt>{t('workbench.terminalDetailsPtyRead')}</dt>
                  <dd data-testid="terminal-details-pty-bytes">
                    <span className="terminal-details-num">{ptyValue}</span>
                    {ptySub && <small>{ptySub}</small>}
                  </dd>
                </div>
                <div className="terminal-details-metric">
                  <dt>{t('workbench.terminalDetailsDelivered')}</dt>
                  <dd data-testid="terminal-details-delivered-bytes">
                    <span className="terminal-details-num">{deliveredValue}</span>
                    <small>{deliveredSub}</small>
                  </dd>
                </div>
                <div className="terminal-details-metric">
                  <dt>{t('workbench.terminalDetailsReplayBuffer')}</dt>
                  <dd data-testid="terminal-details-replay-bytes">
                    <span className="terminal-details-num">{replayValue}</span>
                    {diagnostics.replayTrimmed && (
                      <small>{t('workbench.terminalDetailsTrimmed')}</small>
                    )}
                  </dd>
                </div>
                <div className="terminal-details-metric">
                  <dt>{t('workbench.terminalDetailsLagged')}</dt>
                  <dd
                    data-testid="terminal-details-lagged-chunks"
                    data-warn={
                      diagnostics.laggedChunks && diagnostics.laggedChunks > 0
                        ? 'true'
                        : undefined
                    }
                  >
                    <span className="terminal-details-num">{laggedValue}</span>
                  </dd>
                </div>
                <div className="terminal-details-metric">
                  <dt>{t('workbench.terminalDetailsAttachments')}</dt>
                  <dd data-testid="terminal-details-attachments">
                    <span className="terminal-details-num">
                      {diagnostics.attachCount}
                    </span>
                  </dd>
                </div>
              </dl>
            </section>

            <div className="terminal-details-footer">
              <button
                type="button"
                className="terminal-details-action"
                onClick={onReconnect}
              >
                <RotateCw size={14} aria-hidden="true" />
                <span>{t('workbench.terminalReconnect')}</span>
              </button>
              <button
                type="button"
                data-initial-focus=""
                className="terminal-details-action is-close"
                onClick={onClose}
              >
                {t('workbench.close')}
              </button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </div>
    </DialogPrimitive.Root>,
    document.body,
  );
}
