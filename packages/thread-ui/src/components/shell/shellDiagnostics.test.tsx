/**
 * @vitest-environment jsdom
 */
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ShellSessionDto } from '@pockymoe/shared';
import { setLocale } from '../../i18n';
import {
  applyShellConnectedDiagnostics,
  applyShellOutputDiagnostics,
  createShellDiagnostics,
  formatByteCount,
  formatShellDiagnosticsReport,
  mergeServerShellDiagnostics,
  utf8ByteLength,
} from './shellDiagnostics';
import { TerminalDetailsDialog } from './TerminalDetailsDialog';

function makeShell(extra: Partial<ShellSessionDto> = {}): ShellSessionDto {
  return {
    id: 'shell-diag-12345678',
    threadId: 'thread-1',
    workspaceId: 'workspace-1',
    label: 'Terminal 1',
    tmuxSessionName: 'pockymoe-pty-shell-diag-12345678',
    backend: 'pty',
    cwd: '/home/ubuntu/.config/dokploy',
    status: 'attached',
    attachedViewerId: 'viewer-1',
    createdAt: '2026-11-30T00:00:00Z',
    updatedAt: '2026-11-30T00:00:00Z',
    lastActivityAt: '2026-11-30T00:00:05Z',
    cols: 120,
    rows: 30,
    diagnostics: {
      ptyBytesRead: 512,
      ptyChunksRead: 6,
      replayBytes: 512,
      replayTrimmed: false,
      laggedChunks: 0,
    },
    ...extra,
  };
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    flushSync(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  setLocale('en', false);
  vi.restoreAllMocks();
});

describe('shellDiagnostics', () => {
  it('measures ASCII and UTF-8 byte lengths accurately', () => {
    expect(utf8ByteLength('')).toBe(0);
    expect(utf8ByteLength('/home/ubuntu\r\n')).toBe(14);
    expect(utf8ByteLength('终端')).toBe(6);
  });

  it('tracks PTY vs delivered replay and live byte counters across attaches', () => {
    let diag = createShellDiagnostics(makeShell());
    expect(diag.ptyBytesRead).toBe(512);
    expect(diag.deliveredBytes).toBe(0);
    expect(diag.attachCount).toBe(0);

    diag = applyShellConnectedDiagnostics(diag, {
      viewerId: 'viewer-1',
      diagnostics: {
        ptyBytesRead: 600,
        ptyChunksRead: 8,
        replayBytes: 600,
        replayTrimmed: false,
        laggedChunks: 0,
      },
    });
    expect(diag.attachCount).toBe(1);
    expect(diag.ptyBytesRead).toBe(600);

    diag = applyShellOutputDiagnostics(
      diag,
      {
        data: '$ pwd\r\n/home/ubuntu/.config/dokploy\r\n',
        replay: true,
        ptyBytesRead: 600,
        ptyChunksRead: 8,
        replayBytes: 600,
        replayTrimmed: false,
        laggedChunks: 0,
      },
      1_000,
    );
    expect(diag.deliveredReplayBytes).toBe(37);
    expect(diag.deliveredLiveBytes).toBe(0);
    expect(diag.deliveredBytes).toBe(37);
    expect(diag.deliveredChunks).toBe(1);

    diag = applyShellOutputDiagnostics(
      diag,
      {
        data: 'pockymoe-api-key\r\n',
        ptyBytesRead: 618,
        ptyChunksRead: 9,
        replayBytes: 618,
        replayTrimmed: false,
        laggedChunks: 2,
      },
      2_000,
    );
    expect(diag.ptyBytesRead).toBe(618);
    expect(diag.ptyChunksRead).toBe(9);
    expect(diag.deliveredLiveBytes).toBe(18);
    expect(diag.deliveredBytes).toBe(55);
    expect(diag.deliveredChunks).toBe(2);
    expect(diag.laggedChunks).toBe(2);
    expect(diag.lastOutputAt).toBe(2_000);

    // An older HTTP shell snapshot must not rewind replayBytes or replayTrimmed.
    const mergedStale = mergeServerShellDiagnostics(diag, {
      ptyBytesRead: 512,
      ptyChunksRead: 6,
      replayBytes: 512,
      replayTrimmed: false,
      laggedChunks: 0,
    });
    expect(mergedStale.ptyBytesRead).toBe(618);
    expect(mergedStale.replayBytes).toBe(618);
    expect(mergedStale.laggedChunks).toBe(2);
  });

  it('formats byte counts and diagnostic reports cleanly', () => {
    expect(formatByteCount(65)).toBe('65 B');
    expect(formatByteCount(2048)).toBe('2.0 KiB (2,048 B)');
    const report = formatShellDiagnosticsReport({
      shell: makeShell(),
      label: 'Terminal 1',
      status: 'Connected',
      diagnostics: {
        ...createShellDiagnostics(makeShell()),
        deliveredBytes: 512,
        deliveredLiveBytes: 128,
        deliveredReplayBytes: 384,
        deliveredChunks: 5,
        attachCount: 1,
      },
    });
    expect(report).toContain('PTY bytes read: 512 (chunks: 6)');
    expect(report).toContain('Delivered to browser: 512 B (live: 128 B, replay: 384 B, chunks: 5)');
  });

  it('renders PTY vs delivered counters and reconnect/close controls in TerminalDetailsDialog', () => {
    const shell = makeShell();
    const onReconnect = vi.fn();
    const onClose = vi.fn();
    const diag = {
      ...createShellDiagnostics(shell),
      ptyBytesRead: 1280,
      ptyChunksRead: 14,
      replayBytes: 1280,
      replayTrimmed: true,
      laggedChunks: 3,
      deliveredBytes: 1280,
      deliveredLiveBytes: 480,
      deliveredReplayBytes: 800,
      deliveredChunks: 12,
      attachCount: 2,
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    flushSync(() => {
      root?.render(
        <TerminalDetailsDialog
          open
          shell={shell}
          label="Terminal 1"
          status="connected"
          getDiagnostics={() => diag}
          onReconnect={onReconnect}
          onClose={onClose}
        />,
      );
    });

    const dialog = document.body.querySelector('[data-testid="terminal-details-dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('[data-testid="terminal-details-pty-bytes"]')?.textContent).toContain('1,280 B');
    expect(dialog.querySelector('[data-testid="terminal-details-pty-bytes"]')?.textContent).toContain('14 chunks');
    expect(dialog.querySelector('[data-testid="terminal-details-delivered-bytes"]')?.textContent).toContain('1,280 B');
    expect(dialog.querySelector('[data-testid="terminal-details-delivered-bytes"]')?.textContent).toContain('Live 480 B');
    expect(dialog.querySelector('[data-testid="terminal-details-delivered-bytes"]')?.textContent).toContain('Replay 800 B');
    expect(dialog.querySelector('[data-testid="terminal-details-replay-bytes"]')?.textContent).toContain('trimmed');
    const lagged = dialog.querySelector('[data-testid="terminal-details-lagged-chunks"]');
    expect(lagged?.textContent).toContain('3 chunks');
    expect(lagged?.getAttribute('data-warn')).toBe('true');
    expect(dialog.textContent).toContain('/home/ubuntu/.config/');
    expect(dialog.textContent).toContain('dokploy');

    const reconnectButton = [...dialog.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Reconnect'),
    );
    flushSync(() => reconnectButton?.click());
    expect(onReconnect).toHaveBeenCalledTimes(1);

    const closeButton = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent === 'Close',
    );
    flushSync(() => closeButton?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
