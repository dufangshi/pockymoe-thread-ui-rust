import type {
  ShellDiagnosticsDto,
  ShellEventPayloadMap,
  ShellSessionDto,
} from '@pockymoe/shared';

export const SHELL_REPLAY_LIMIT_BYTES = 256 * 1024;

export interface ShellRuntimeDiagnostics {
  /** Total raw bytes read by the Supervisor from the PTY master since spawn. */
  ptyBytesRead: number | null;
  /** Total non-empty UTF-8 output chunks published by the Supervisor. */
  ptyChunksRead: number | null;
  /** Current replay buffer size in bytes on the Supervisor. */
  replayBytes: number | null;
  /** Whether older output has been trimmed from the Supervisor replay buffer. */
  replayTrimmed: boolean | null;
  /** Total output chunks skipped across lagged viewers on this shell. */
  laggedChunks: number | null;
  /** Total UTF-8 bytes delivered to xterm in this browser pane (live + replay). */
  deliveredBytes: number;
  /** UTF-8 bytes delivered via replay/replace frames in this browser pane. */
  deliveredReplayBytes: number;
  /** UTF-8 bytes delivered via live streaming frames in this browser pane. */
  deliveredLiveBytes: number;
  /** Total non-empty output frames delivered to xterm in this browser pane. */
  deliveredChunks: number;
  /** Number of attach handshakes completed in this browser pane. */
  attachCount: number;
  /** Timestamp (ms since epoch) of the most recent output frame, if any. */
  lastOutputAt: number | null;
  /** Live xterm columns / rows when mounted. */
  cols: number | null;
  rows: number | null;
}

const utf8Encoder =
  typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function utf8ByteLength(text: string): number {
  if (!text) return 0;
  let ascii = true;
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) {
      ascii = false;
      break;
    }
  }
  if (ascii) return text.length;
  if (utf8Encoder) return utf8Encoder.encode(text).length;
  return unescape(encodeURIComponent(text)).length;
}

export function createShellDiagnostics(
  shell?: Pick<ShellSessionDto, 'cols' | 'rows' | 'diagnostics'> | null,
): ShellRuntimeDiagnostics {
  const seed = shell?.diagnostics;
  return {
    ptyBytesRead: typeof seed?.ptyBytesRead === 'number' ? seed.ptyBytesRead : null,
    ptyChunksRead: typeof seed?.ptyChunksRead === 'number' ? seed.ptyChunksRead : null,
    replayBytes: typeof seed?.replayBytes === 'number' ? seed.replayBytes : null,
    replayTrimmed: typeof seed?.replayTrimmed === 'boolean' ? seed.replayTrimmed : null,
    laggedChunks: typeof seed?.laggedChunks === 'number' ? seed.laggedChunks : null,
    deliveredBytes: 0,
    deliveredReplayBytes: 0,
    deliveredLiveBytes: 0,
    deliveredChunks: 0,
    attachCount: 0,
    lastOutputAt: null,
    cols: typeof shell?.cols === 'number' ? shell.cols : null,
    rows: typeof shell?.rows === 'number' ? shell.rows : null,
  };
}

export function mergeServerShellDiagnostics(
  current: ShellRuntimeDiagnostics,
  seed?: ShellDiagnosticsDto | null,
): ShellRuntimeDiagnostics {
  if (!seed) return current;
  const seedIsAtLeastAsNew =
    current.ptyBytesRead === null ||
    (typeof seed.ptyBytesRead === 'number' &&
      seed.ptyBytesRead >= current.ptyBytesRead &&
      (current.ptyChunksRead === null ||
        (typeof seed.ptyChunksRead === 'number' &&
          seed.ptyChunksRead >= current.ptyChunksRead)));
  return {
    ...current,
    ptyBytesRead:
      seedIsAtLeastAsNew && typeof seed.ptyBytesRead === 'number'
        ? seed.ptyBytesRead
        : current.ptyBytesRead,
    ptyChunksRead:
      seedIsAtLeastAsNew && typeof seed.ptyChunksRead === 'number'
        ? seed.ptyChunksRead
        : current.ptyChunksRead,
    replayBytes:
      seedIsAtLeastAsNew && typeof seed.replayBytes === 'number'
        ? seed.replayBytes
        : current.replayBytes,
    replayTrimmed:
      seedIsAtLeastAsNew && typeof seed.replayTrimmed === 'boolean'
        ? seed.replayTrimmed
        : current.replayTrimmed,
    laggedChunks:
      typeof seed.laggedChunks === 'number'
        ? Math.max(current.laggedChunks ?? 0, seed.laggedChunks)
        : current.laggedChunks,
  };
}

export function applyShellConnectedDiagnostics(
  current: ShellRuntimeDiagnostics,
  payload: ShellEventPayloadMap['shell.connected'],
): ShellRuntimeDiagnostics {
  const merged = mergeServerShellDiagnostics(current, payload.diagnostics);
  return {
    ...merged,
    attachCount: merged.attachCount + 1,
  };
}

export function applyShellOutputDiagnostics(
  current: ShellRuntimeDiagnostics,
  payload: ShellEventPayloadMap['shell.output'],
  now = Date.now(),
): ShellRuntimeDiagnostics {
  const data = typeof payload.data === 'string' ? payload.data : '';
  const bytes = utf8ByteLength(data);
  const isReplay = payload.replay === true || payload.replace === true;
  return {
    ...current,
    ptyBytesRead:
      typeof payload.ptyBytesRead === 'number'
        ? payload.ptyBytesRead
        : current.ptyBytesRead,
    ptyChunksRead:
      typeof payload.ptyChunksRead === 'number'
        ? payload.ptyChunksRead
        : current.ptyChunksRead,
    replayBytes:
      typeof payload.replayBytes === 'number'
        ? payload.replayBytes
        : current.replayBytes,
    replayTrimmed:
      typeof payload.replayTrimmed === 'boolean'
        ? payload.replayTrimmed
        : current.replayTrimmed,
    laggedChunks:
      typeof payload.laggedChunks === 'number'
        ? payload.laggedChunks
        : current.laggedChunks,
    deliveredBytes: current.deliveredBytes + bytes,
    deliveredReplayBytes: current.deliveredReplayBytes + (isReplay ? bytes : 0),
    deliveredLiveBytes: current.deliveredLiveBytes + (isReplay ? 0 : bytes),
    deliveredChunks: current.deliveredChunks + (bytes > 0 ? 1 : 0),
    lastOutputAt: bytes > 0 ? now : current.lastOutputAt,
  };
}

export function formatByteCount(bytes: number): string {
  const exact = `${bytes.toLocaleString('en-US')} B`;
  if (bytes < 1024) return exact;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB (${exact})`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB (${exact})`;
}

export function formatShellDiagnosticsReport({
  shell,
  label,
  status,
  diagnostics,
}: {
  shell: ShellSessionDto;
  label: string;
  status: string;
  diagnostics: ShellRuntimeDiagnostics;
}): string {
  const size =
    diagnostics.cols && diagnostics.rows
      ? `${diagnostics.cols}x${diagnostics.rows}`
      : shell.cols && shell.rows
        ? `${shell.cols}x${shell.rows}`
        : 'unknown';
  const lines = [
    `Terminal: ${label}`,
    `Shell ID: ${shell.id}`,
    `Status: ${status}`,
    `Size: ${size}`,
    `Working directory: ${shell.cwd}`,
    `PTY bytes read: ${diagnostics.ptyBytesRead ?? 'unavailable'} (chunks: ${diagnostics.ptyChunksRead ?? 'unavailable'})`,
    `Delivered to browser: ${diagnostics.deliveredBytes} B (live: ${diagnostics.deliveredLiveBytes} B, replay: ${diagnostics.deliveredReplayBytes} B, chunks: ${diagnostics.deliveredChunks})`,
    `Replay buffer: ${diagnostics.replayBytes ?? 'unavailable'} / ${SHELL_REPLAY_LIMIT_BYTES} B${diagnostics.replayTrimmed ? ' (trimmed)' : ''}`,
    `Lagged chunks: ${diagnostics.laggedChunks ?? 'unavailable'}`,
    `Attachments: ${diagnostics.attachCount}`,
  ];
  return lines.join('\n');
}
