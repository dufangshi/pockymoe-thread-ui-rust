import { translate, useI18n } from '../../i18n';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import 'xterm/css/xterm.css';
import type { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from 'xterm';
import { ClipboardPaste, Copy, Eraser, ListChecks, Search, TextSelect } from 'lucide-react';

import type {
  ShellSessionDto,
  ShellStatusDto,
} from '@pockymoe/shared';
import type {
  ShellSocketConnection,
  ThreadShellAdapter,
} from '../../adapters';
import {
  controlSequenceForLetter,
  shellControlSequence,
} from './shellSnapshot';
import {
  deriveShellManualDisconnectAction,
  deriveShellMissingSessionResetAction,
  deriveShellPaneUnmountCleanupAction,
  deriveShellReconnectRequestAction,
  deriveShellReconnectStartAction,
  deriveShellResizeDecision,
  SHELL_RECONNECT_PROMISE_TIMEOUT_MS,
} from './shellEvents';
import {
  getVisibleTerminalText,
  keepTerminalCursorStatic,
  isReplayingShellSnapshot,
  renderShellSnapshot,
} from './shellTerminal';
import { createShellAttachPromiseController } from './shellAttachPromise';
import { installTouchTextInput } from './touchTextInput';
import {
  basenameFromPath,
  buildPromptLabel,
  terminalThemeFor,
} from './shellPresentation';
import {
  shellCanAttach,
  type ShellPaneId,
  type ShellPaneRuntimeState,
} from './shellState';
import { useShellSocketLifecycle } from './useShellSocketLifecycle';
import {
  createShellDiagnostics,
  mergeServerShellDiagnostics,
  type ShellRuntimeDiagnostics,
} from './shellDiagnostics';
import { useDocumentThemeRevision } from '../themeHooks';
import { TerminalMenu } from './TerminalMenu';
import { TerminalFind } from './TerminalFind';
import { TerminalSelection } from './TerminalSelection';
import { installOsc52Clipboard } from './osc52Clipboard';
import { installViewportLinkTaps } from './viewportLinkTaps';
import { terminalPreferences, useTerminalPreferences } from './terminalPreferences';
import {
  activateTerminalLink,
  isTerminalLinkClick,
  TerminalFolders,
  terminalPathProvider,
  terminalUrlProvider,
  type TerminalPathProvider,
  type TerminalPaths,
} from './terminalLinks';
import { copyText, isRiskyPaste, pastedLineCount, readClipboardText } from './terminalClipboard';
import { formatShortcut, isMacPlatform, matchesModKey } from '../shortcuts';

/** A press this long on a touch screen opens text selection. */
const LONG_PRESS_MS = 550;

export type ToolboxFeedbackState = 'idle' | 'done' | 'failed';

export interface ShellPaneHandle {
  disconnect: () => void;
  reconnect: () => Promise<boolean>;
  sendInput: (data: string) => boolean;
  sendCommand: (command: string) => boolean;
  sendControl: (
    action: 'ctrl_c' | 'ctrl_d' | 'esc' | 'tab' | 'up' | 'down' | 'clear',
  ) => boolean;
  copyLastCommandOutput: () => Promise<boolean>;
  /** Paste the clipboard, or offer a paste field where the browser cannot read it. */
  pasteFromClipboard: () => Promise<void>;
  /** Show the terminal's text for the phone's own selection and copy. */
  startSelection: () => void;
  /** Open find in this terminal, or put focus back in its field. */
  openFind: () => void;
  focus: () => void;
  getDiagnostics: () => ShellRuntimeDiagnostics;
  refreshLayout: (options?: {
    focus?: boolean;
    syncBackendSize?: boolean;
  }) => void;
}

interface ShellPaneProps {
  inputTransform?: (data: string) => string;
  paneId: ShellPaneId;
  shell: ShellSessionDto | null;
  isActive: boolean;
  isVisible: boolean;
  /**
   * Take keyboard focus when this active pane becomes visible. Off when the
   * terminal only follows another chat, so it cannot steal the composer's focus.
   */
  autoFocus?: boolean;
  isMobileShell: boolean;
  effectiveTheme: 'light' | 'dark';
  workspacePathMissing: boolean;
  shellAdapter: ThreadShellAdapter;
  /** Files of this workspace named in the output open with a click. */
  paths?: TerminalPaths | undefined;
  onActivate: () => void;
  onShellUpdate: (
    shellId: string,
    updater: (shell: ShellSessionDto) => ShellSessionDto,
    nextState?: ShellStatusDto,
  ) => void;
  onRuntimeStateChange: (state: ShellPaneRuntimeState) => void;
  onFeedback?: (tone: ToolboxFeedbackState, text: string) => void;
}

/** Quiet time after the last host resize before the PTY gets the new size. */
const SHELL_RESIZE_SETTLE_MS = 160;

function refValue<T>(ref: { current: T }) {
  return ref.current;
}

export const ShellPane = forwardRef<ShellPaneHandle, ShellPaneProps>(
  function ShellPane(
    {
      inputTransform,
      paneId,
      shell,
      isActive,
      isVisible,
      autoFocus = true,
      isMobileShell,
      effectiveTheme,
      workspacePathMissing,
      shellAdapter,
      paths,
      onActivate,
      onShellUpdate,
      onRuntimeStateChange,
      onFeedback,
    },
    ref,
  ) {
  useI18n();
    const themeRevision = useDocumentThemeRevision();
    const transformRef = useRef(inputTransform);
    const touchInputRef = useRef<ReturnType<typeof installTouchTextInput> | null>(null);
    transformRef.current = inputTransform;
    const terminalRef = useRef<Terminal | null>(null);
    const oscClipboardRef = useRef<ReturnType<typeof installOsc52Clipboard> | null>(null);
    const preferences = useTerminalPreferences();
    useEffect(() => { if (!preferences.allowProgramClipboard) oscClipboardRef.current?.clear(); }, [preferences.allowProgramClipboard]);
    const fitAddonRef = useRef<FitAddon | null>(null);
    const socketRef = useRef<ShellSocketConnection | null>(null);
    const viewerIdRef = useRef<string | null>(null);
    const shellIdRef = useRef<string | null>(null);
    const reconnectTimerRef = useRef<number | null>(null);
    const attachTimeoutRef = useRef<number | null>(null);
    const attachRetryTimerRef = useRef<number | null>(null);
    const intentionalDisconnectRef = useRef(false);
    const userDisconnectedShellIdRef = useRef<string | null>(null);
    const shellSnapshotRef = useRef('');
    const diagnosticsShellIdRef = useRef<string | null>(shell?.id ?? null);
    const diagnosticsRef = useRef<ShellRuntimeDiagnostics>(
      createShellDiagnostics(shell),
    );
    const pendingCommandRef = useRef<{
      command: string;
      beforeSnapshot: string;
    } | null>(null);
    const lastCommandOutputRef = useRef('');
    const resizeObserverRef = useRef<ResizeObserver | null>(null);
    const lastSentSizeRef = useRef<{ cols: number; rows: number } | null>(null);
    const backendResizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const snapshotCursorRef = useRef<{
      cursorX: number | undefined;
      cursorY: number | undefined;
      paneHeight: number | undefined;
    }>({
      cursorX: undefined,
      cursorY: undefined,
      paneHeight: undefined,
    });
    const pathsRef = useRef(paths);
    pathsRef.current = paths;
    const [folders] = useState(() => new TerminalFolders());
    const pathLinksRef = useRef<TerminalPathProvider | null>(null);
    const terminalInitializingRef = useRef(false);
    const terminalCursorSubscriptionRef = useRef<{ dispose: () => void } | null>(null);
    const terminalInputSubscriptionRef = useRef<{
      dispose: () => void;
    } | null>(null);
    const isVisibleRef = useRef(isVisible);
    const isMobileShellRef = useRef(isMobileShell);
    const sendShellInputRef = useRef<(data: string) => boolean>(() => false);
    const syncTerminalSizeRef = useRef<
      (options?: { syncBackendSize?: boolean; deferBackendSize?: boolean }) => { cols: number; rows: number } | null
    >(() => null);
    const refreshTerminalLayoutRef = useRef<() => void>(() => {});
    const attachPromiseControllerRef = useRef(
      createShellAttachPromiseController({
        clearTimeout: window.clearTimeout,
      }),
    );
    const [terminalHostNode, setTerminalHostNode] =
      useState<HTMLDivElement | null>(null);
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
    const [selecting, setSelecting] = useState<{ point?: { x: number; y: number } } | null>(null);
    const [find, setFind] = useState<{ request: number; query: string } | null>(null);
    const findOpenRef = useRef(false);
    findOpenRef.current = Boolean(find);
    const findQueryRef = useRef('');
    const openFind = useCallback(() => {
      // One selected word or line is what the reader wants to find.
      const selected = terminalRef.current?.getSelection().trim() ?? '';
      if (selected && selected.length <= 200 && !/[\r\n]/.test(selected)) findQueryRef.current = selected;
      setFind(current => ({ request: (current?.request ?? 0) + 1, query: findQueryRef.current }));
    }, []);
    const openFindRef = useRef(openFind);
    openFindRef.current = openFind;
    const [pendingPaste, setPendingPaste] = useState<string | null>(null);
    const [pasteField, setPasteField] = useState(false);
    const onFeedbackRef = useRef(onFeedback);
    onFeedbackRef.current = onFeedback;
    const copyFeedback = useCallback(async (text: string) => {
      const copied = await copyText(text);
      onFeedbackRef.current?.(copied ? 'done' : 'failed', translate(copied ? 'files.copied' : 'files.copyFailed'));
      return copied;
    }, []);
    const copySelection = useCallback(() => {
      const terminal = terminalRef.current;
      if (!terminal?.hasSelection()) return false;
      void copyFeedback(terminal.getSelection());
      terminal.clearSelection();
      return true;
    }, [copyFeedback]);
    /** Paste through xterm (bracketed when the shell asked for it), after a
        confirmation when a shell would run several lines right away. */
    const pasteText = useCallback((text: string) => {
      const terminal = terminalRef.current;
      if (!terminal || !text) return;
      if (terminalPreferences().pasteWarning && isRiskyPaste(text, terminal.modes.bracketedPasteMode)) {
        setPendingPaste(text);
        return;
      }
      terminal.paste(text);
      terminal.focus();
    }, []);
    const pasteFromClipboard = useCallback(async () => {
      const text = await readClipboardText();
      if (text === null) {
        // Plain http or a denied permission: a field the system paste can reach.
        if (isMobileShellRef.current || window.matchMedia?.('(pointer: coarse)').matches) setPasteField(true);
        else onFeedbackRef.current?.('failed', translate('files.terminalClipboardBlocked', { shortcut: formatShortcut('Mod+V') }));
        return;
      }
      pasteText(text);
    }, [pasteText]);
    const clipboardRef = useRef({ copySelection, pasteFromClipboard });
    clipboardRef.current = { copySelection, pasteFromClipboard };
    const [terminalReady, setTerminalReady] = useState(false);
    const [viewerId, setViewerIdState] = useState<string | null>(null);
    const [isConnecting, setIsConnecting] = useState(false);
    const [connectionError, setConnectionError] = useState<string | null>(null);
    const [runtimePromptLabel, setRuntimePromptLabel] = useState<string | null>(
      null,
    );
    const [isCommandRunning, setIsCommandRunning] = useState(false);
    const [reconnectKey, setReconnectKey] = useState(0);
    const shellStatus = shell?.status ?? 'not_created';
    const canAttachShell = shellCanAttach({ shell, workspacePathMissing });
    const fallbackPromptLabel = useMemo(
      () => buildPromptLabel(basenameFromPath(shell?.cwd), null),
      [shell?.cwd],
    );
    const promptLabel = runtimePromptLabel ?? fallbackPromptLabel;

    const setViewerId = useCallback((nextViewerId: string | null) => {
      if (!nextViewerId) oscClipboardRef.current?.clear();
      viewerIdRef.current = nextViewerId;
      setViewerIdState(nextViewerId);
    }, []);

    const settleAttachPromise = useCallback((connected: boolean) => {
      attachPromiseControllerRef.current.settle(connected);
    }, []);

    useEffect(() => {
      isVisibleRef.current = isVisible;
    }, [isVisible]);

    useEffect(() => {
      isMobileShellRef.current = isMobileShell;
    }, [isMobileShell]);

    useEffect(() => {
      shellIdRef.current = shell?.id ?? null;
      if (diagnosticsShellIdRef.current !== (shell?.id ?? null)) {
        diagnosticsShellIdRef.current = shell?.id ?? null;
        diagnosticsRef.current = createShellDiagnostics(shell);
      } else if (shell?.diagnostics) {
        diagnosticsRef.current = mergeServerShellDiagnostics(
          diagnosticsRef.current,
          shell.diagnostics,
        );
      }
    }, [shell]);

    const sendShellInput = useCallback((data: string) => {
      const socket = socketRef.current;
      const shellId = shellIdRef.current;
      const currentViewerId = viewerIdRef.current;
      if (!socket || !shellId || !currentViewerId) {
        return false;
      }

      socket.send({
        type: 'shell.input',
        shellId,
        viewerId: currentViewerId,
        data,
      });
      return true;
    }, []);

    useEffect(() => {
      sendShellInputRef.current = sendShellInput;
    }, [sendShellInput]);

    const sendShellClear = useCallback(() => {
      const socket = socketRef.current;
      const shellId = shellIdRef.current;
      const currentViewerId = viewerIdRef.current;
      if (!socket || !shellId || !currentViewerId) {
        return false;
      }

      socket.send({
        type: 'shell.clear',
        shellId,
        viewerId: currentViewerId,
      });
      return true;
    }, []);

    const isTerminalVisible = useCallback(() => {
      if (!isVisible || !terminalHostNode) {
        return false;
      }
      const rect = terminalHostNode.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }, [isVisible, terminalHostNode]);

    const sendBackendSize = useCallback(() => {
      const terminal = terminalRef.current;
      if (!terminal || terminal.cols <= 0 || terminal.rows <= 0) {
        return;
      }
      const resizeDecision = deriveShellResizeDecision({
        size: { cols: terminal.cols, rows: terminal.rows },
        previousSize: lastSentSizeRef.current,
        shellId: shellIdRef.current,
        viewerId: viewerIdRef.current,
        syncBackendSize: true,
      });
      lastSentSizeRef.current = resizeDecision.nextLastSentSize;
      if (resizeDecision.message && socketRef.current) {
        socketRef.current.send(resizeDecision.message);
      }
    }, []);

    const syncTerminalSize = useCallback(
      (options?: { syncBackendSize?: boolean; deferBackendSize?: boolean }) => {
        const terminal = terminalRef.current;
        const fitAddon = fitAddonRef.current;
        if (!terminal || !fitAddon || !isTerminalVisible()) {
          return null;
        }

        // FitAddon.fit() clears the screen before resizing and xterm repaints on
        // the next frame, so every step of a panel drag flashed a blank terminal.
        // Resizing directly keeps the old rows on screen until they repaint.
        const dimensions = fitAddon.proposeDimensions();
        if (
          dimensions &&
          dimensions.cols > 0 &&
          dimensions.rows > 0 &&
          (dimensions.cols !== terminal.cols || dimensions.rows !== terminal.rows)
        ) {
          // A terminal showing its newest line keeps showing it at any size.
          const following = terminal.buffer.active.viewportY >= terminal.buffer.active.baseY;
          terminal.resize(dimensions.cols, dimensions.rows);
          if (following) terminal.scrollToBottom();
        }
        if (terminal.cols <= 0 || terminal.rows <= 0) {
          return null;
        }

        const size = { cols: terminal.cols, rows: terminal.rows };
        if (options?.syncBackendSize === false) {
          return size;
        }
        // Every PTY resize makes the shell redraw its prompt, so while a panel is
        // being dragged only the size it settles on is sent.
        if (backendResizeTimerRef.current) {
          clearTimeout(backendResizeTimerRef.current);
          backendResizeTimerRef.current = null;
        }
        if (options?.deferBackendSize) {
          backendResizeTimerRef.current = setTimeout(() => {
            backendResizeTimerRef.current = null;
            sendBackendSize();
          }, SHELL_RESIZE_SETTLE_MS);
        } else {
          sendBackendSize();
        }
        return size;
      },
      [isTerminalVisible, sendBackendSize],
    );

    useEffect(() => {
      syncTerminalSizeRef.current = syncTerminalSize;
    }, [syncTerminalSize]);

    const refreshTerminalLayout = useCallback(
      (options?: { focus?: boolean; syncBackendSize?: boolean }) => {
        const terminal = terminalRef.current;
        if (!terminal || !isTerminalVisible()) {
          return;
        }

        syncTerminalSize(
          options?.syncBackendSize === undefined
            ? undefined
            : { syncBackendSize: options.syncBackendSize },
        );
        if (
          shellSnapshotRef.current &&
          !getVisibleTerminalText(terminalHostNode)
        ) {
          renderShellSnapshot(
            terminal,
            shellSnapshotRef.current,
            snapshotCursorRef.current.cursorX,
            snapshotCursorRef.current.cursorY,
            snapshotCursorRef.current.paneHeight,
          );
        } else if (!findOpenRef.current) {
          terminal.scrollToBottom();
        }

        if (options?.focus && !isMobileShell) {
          terminal.focus();
        }
      },
      [isMobileShell, isTerminalVisible, syncTerminalSize, terminalHostNode],
    );

    useEffect(() => {
      refreshTerminalLayoutRef.current = () => refreshTerminalLayout();
    }, [refreshTerminalLayout]);

    useEffect(() => {
      if (!isMobileShell || !isVisible || !terminalReady) return;
      let frame = 0;
      const refresh = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => refreshTerminalLayoutRef.current());
      };
      // Keyboard focus can scroll xterm after its host ResizeObserver runs.
      // Refit and reveal the input after the visual viewport has settled too.
      window.visualViewport?.addEventListener('resize', refresh);
      return () => {
        cancelAnimationFrame(frame);
        window.visualViewport?.removeEventListener('resize', refresh);
      };
    }, [isMobileShell, isVisible, terminalReady]);

    useEffect(() => {
      onRuntimeStateChange({
        status: viewerId ? 'attached' : shellStatus,
        shellInputEnabled: Boolean(viewerId && shell),
        isConnecting,
        isCommandRunning,
        promptLabel,
        error: connectionError,
        hasShell: Boolean(shell),
      });
    }, [
      connectionError,
      isConnecting,
      isCommandRunning,
      onRuntimeStateChange,
      promptLabel,
      shell,
      shellStatus,
      viewerId,
    ]);

    useEffect(() => {
      if (
        !terminalHostNode ||
        terminalRef.current ||
        terminalInitializingRef.current
      ) {
        return;
      }

      let cancelled = false;
      terminalInitializingRef.current = true;

      void (async () => {
        const [terminalModule, fitModule] = await Promise.all([
          import('xterm'),
          import('@xterm/addon-fit'),
        ]);

        if (cancelled || !terminalHostNode) {
          terminalInitializingRef.current = false;
          return;
        }

        // xterm 5 is CommonJS: Vite dev exposes it under default, while
        // production Rollup and tests can expose named exports.
        const TerminalConstructor = terminalModule.Terminal ??
          (terminalModule as unknown as {default: typeof terminalModule}).default.Terminal;
        const FitConstructor = fitModule.FitAddon ??
          (fitModule as unknown as {default: typeof fitModule}).default.FitAddon;
        const terminal = new TerminalConstructor({
          linkHandler: { activate: (event, uri) => {
            if (terminalRef.current && isTerminalLinkClick(terminalRef.current, event)) void activateTerminalLink(event, uri);
          } },
          cursorBlink: false,
          disableStdin: false,
          fontFamily: 'IBM Plex Mono, SFMono-Regular, Menlo, monospace',
          fontSize: 13,
          lineHeight: 1.25,
          scrollback: 3000,
          theme: terminalThemeFor(effectiveTheme, terminalHostNode),
        });
        const fitAddon = new FitConstructor();
        terminal.loadAddon(fitAddon);
        terminal.open(terminalHostNode);
        terminalCursorSubscriptionRef.current = keepTerminalCursorStatic(terminal);
        terminalRef.current = terminal;
        terminal.registerLinkProvider(terminalUrlProvider(terminal));
        pathLinksRef.current = terminalPathProvider(terminal, () => pathsRef.current, folders);
        terminal.registerLinkProvider(pathLinksRef.current);
        oscClipboardRef.current = installOsc52Clipboard(terminal, terminalHostNode, {
          enabled: () => terminalPreferences().allowProgramClipboard,
          interactive: () => terminalRef.current === terminal && isVisibleRef.current && !terminal.options.disableStdin && socketRef.current?.socket.readyState === WebSocket.OPEN,
          connection: () => viewerIdRef.current,
          feedback: copied => onFeedbackRef.current?.(copied ? 'done' : 'failed', translate(copied ? 'files.copied' : 'files.copyFailed')),
        });
        fitAddonRef.current = fitAddon;
        syncTerminalSizeRef.current();
        terminal.attachCustomKeyEventHandler((event) => {
          if (event.type !== 'keydown') {
            return true;
          }

          // Find. Like Ctrl+V below, Ctrl+F stays a key in full-screen programs
          // (less and vim page down with it); there the menu opens find.
          if (matchesModKey(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f'
            && (isMacPlatform() || terminal.buffer.active.type === 'normal')) {
            event.preventDefault();
            openFindRef.current();
            return false;
          }

          // A Mac keeps ⌘C / ⌘V for the clipboard and Ctrl for the terminal.
          if (!isMacPlatform() && event.ctrlKey && !event.altKey && !event.metaKey) {
            const key = event.key.toLowerCase();
            // Ctrl+C copies a selection and interrupts only without one.
            if (key === 'c' && terminal.hasSelection()) {
              event.preventDefault();
              clipboardRef.current.copySelection();
              return false;
            }
            // Ctrl+V pastes at a shell prompt; full-screen programs (vim, less,
            // on the alternate screen) keep it as a key unless set to paste.
            // Returning false leaves the browser's paste to reach xterm.
            if (key === 'v' && (event.shiftKey || terminalPreferences().ctrlV === 'paste' || terminal.buffer.active.type === 'normal')) {
              return false;
            }
          }

          if (
            event.ctrlKey &&
            !event.altKey &&
            !event.metaKey &&
            !event.shiftKey
          ) {
            const sequence = controlSequenceForLetter(event.key);
            if (!sequence) {
              return true;
            }

            if (sendShellInputRef.current(sequence)) {
              event.preventDefault();
              return false;
            }
          }

          return true;
        });
        setTerminalReady(true);
        terminalInitializingRef.current = false;

        let resizeFrame = 0;
        resizeObserverRef.current = new ResizeObserver(() => {
          // Follow the host at most once a frame and keep the buffer as it is:
          // redrawing the snapshot here made the terminal flash while dragging.
          if (resizeFrame) return;
          resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0;
            syncTerminalSizeRef.current({ deferBackendSize: true });
          });
        });
        resizeObserverRef.current.observe(terminalHostNode);

        terminalInputSubscriptionRef.current = terminal.onData((data) => {
          if (isReplayingShellSnapshot(terminal)) return;
          sendShellInputRef.current(transformRef.current?.(data) ?? data);
        });
        // Touch keyboards type into the field as into any other, so their input
        // methods (candidates, predictions) work; the shell gets what changed.
        if (terminal.textarea && (isMobileShellRef.current || window.matchMedia?.('(pointer: coarse)').matches)) {
          touchInputRef.current = installTouchTextInput(terminalHostNode, terminal.textarea, (data) => {
            sendShellInputRef.current(transformRef.current?.(data) ?? data);
          });
        }
      })().catch((error: unknown) => {
        if (cancelled) return;
        terminalInitializingRef.current = false;
        setConnectionError(error instanceof Error ? error.message : translate("files.unableToInitializeTerminal"));
      });

      return () => {
        cancelled = true;
        terminalInitializingRef.current = false;
        terminalCursorSubscriptionRef.current?.dispose();
        terminalCursorSubscriptionRef.current = null;
        terminalInputSubscriptionRef.current?.dispose();
        terminalInputSubscriptionRef.current = null;
        oscClipboardRef.current?.dispose();
        oscClipboardRef.current = null;
        touchInputRef.current?.dispose();
        touchInputRef.current = null;
        resizeObserverRef.current?.disconnect();
        resizeObserverRef.current = null;
        if (backendResizeTimerRef.current) clearTimeout(backendResizeTimerRef.current);
        backendResizeTimerRef.current = null;
        setTerminalReady(false);
        pathLinksRef.current = null;
        terminalRef.current?.dispose();
        terminalRef.current = null;
        fitAddonRef.current = null;
        lastSentSizeRef.current = null;
      };
    }, [effectiveTheme, terminalHostNode]);

    useEffect(() => {
      const host = terminalHostNode;
      if (!host) return;
      // Confirm a risky paste before xterm sends it.
      const paste = (event: ClipboardEvent) => {
        const terminal = terminalRef.current;
        const text = event.clipboardData?.getData('text/plain') ?? '';
        if (!terminal || !terminalPreferences().pasteWarning || !isRiskyPaste(text, terminal.modes.bracketedPasteMode)) return;
        event.preventDefault();
        event.stopPropagation();
        setPendingPaste(text);
      };
      // Copy a mouse selection as soon as the button is released.
      const mouseUp = (event: MouseEvent) => {
        if (event.button !== 0) return;
        window.setTimeout(() => {
          const terminal = terminalRef.current;
          if (terminalPreferences().copyOnSelect && terminal?.hasSelection()) void copyFeedback(terminal.getSelection());
        }, 0);
      };
      let press: { id: number; x: number; y: number; timer: number } | null = null;
      const cancelPress = () => { if (press) window.clearTimeout(press.timer); press = null; };
      const openSelection = (x: number, y: number) => { cancelPress(); setMenu(null); setSelecting({ point: { x, y } }); };
      const pointerDown = (event: PointerEvent) => {
        if (event.pointerType !== 'touch') return;
        cancelPress();
        const { clientX: x, clientY: y } = event;
        press = { id: event.pointerId, x, y, timer: window.setTimeout(() => openSelection(x, y), LONG_PRESS_MS) };
      };
      const pointerMove = (event: PointerEvent) => {
        if (press && press.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
      };
      const contextMenu = (event: MouseEvent) => {
        event.preventDefault();
        // A long press on a touch screen (Android's context menu) selects text.
        if ((event as PointerEvent).pointerType === 'touch' || isMobileShellRef.current) {
          openSelection(event.clientX, event.clientY);
          return;
        }
        if (terminalPreferences().rightClick === 'copyPaste') {
          if (!clipboardRef.current.copySelection()) void clipboardRef.current.pasteFromClipboard();
          return;
        }
        setMenu({ x: event.clientX, y: event.clientY });
      };
      host.addEventListener('paste', paste, true);
      host.addEventListener('mouseup', mouseUp);
      host.addEventListener('pointerdown', pointerDown);
      host.addEventListener('pointermove', pointerMove);
      host.addEventListener('pointerup', cancelPress);
      host.addEventListener('pointercancel', cancelPress);
      host.addEventListener('contextmenu', contextMenu);
      return () => {
        cancelPress();
        host.removeEventListener('paste', paste, true);
        host.removeEventListener('mouseup', mouseUp);
        host.removeEventListener('pointerdown', pointerDown);
        host.removeEventListener('pointermove', pointerMove);
        host.removeEventListener('pointerup', cancelPress);
        host.removeEventListener('pointercancel', cancelPress);
        host.removeEventListener('contextmenu', contextMenu);
      };
    }, [copyFeedback, terminalHostNode]);

    useEffect(() => {
      const resetAction = deriveShellMissingSessionResetAction({
        hasShell: Boolean(shell),
      });
      if (!resetAction) {
        return;
      }
      setViewerId(resetAction.viewerId);
      setIsConnecting(resetAction.isConnecting);
      settleAttachPromise(resetAction.settleAttachPromise);
      setConnectionError(resetAction.connectionError);
      setRuntimePromptLabel(resetAction.runtimePromptLabel);
      setIsCommandRunning(resetAction.isCommandRunning);
      shellSnapshotRef.current = resetAction.shellSnapshot;
      lastCommandOutputRef.current = resetAction.lastCommandOutput;
      pendingCommandRef.current = resetAction.pendingCommand;
      if (resetAction.shouldResetTerminal) {
        terminalRef.current?.reset();
      }
    }, [setViewerId, settleAttachPromise, shell]);

    useEffect(() => {
      const terminal = terminalRef.current;
      if (!terminal) {
        return;
      }

      terminal.options.theme = terminalThemeFor(effectiveTheme, terminalHostNode);
    }, [effectiveTheme, themeRevision, terminalHostNode]);

    useEffect(() => {
      const terminal = terminalRef.current;
      if (!terminal) {
        return;
      }

      terminal.options.disableStdin = false;
    }, [isMobileShell]);

    useEffect(() => {
      if (!isVisible || !terminalReady) {
        return;
      }

      const frame = window.requestAnimationFrame(() => {
        refreshTerminalLayout({ focus: isActive && autoFocus, syncBackendSize: false });
        if (
          !socketRef.current &&
          shell?.id &&
          userDisconnectedShellIdRef.current !== shell.id
        ) {
          setReconnectKey((current) => current + 1);
        }
      });

      return () => {
        window.cancelAnimationFrame(frame);
      };
    }, [autoFocus, isActive, isVisible, refreshTerminalLayout, shell?.id, terminalReady]);

    useEffect(() => {
      const terminal = terminalRef.current;
      if (!terminalReady || !terminal || !isVisible) return;
      // The first fit can run before xterm has measured its font. Host size
      // does not change when those metrics arrive, so ResizeObserver alone
      // leaves the default 24 rows until another navigation/resize.
      let frame = 0;
      let disposed = false;
      const fit = () => {
        if (disposed || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          syncTerminalSizeRef.current({ deferBackendSize: true });
        });
      };
      const rendered = terminal.onRender(fit);
      void document.fonts?.ready.then(fit);
      fit();
      return () => { disposed = true; cancelAnimationFrame(frame); rendered.dispose(); };
    }, [terminalReady, isVisible]);

    useEffect(() => {
      if (!isMobileShell || !terminalReady || !terminalHostNode) return;
      const viewport = terminalHostNode.querySelector<HTMLElement>('.xterm-viewport');
      const screen = terminalHostNode.querySelector<HTMLElement>('.xterm-screen');
      if (!viewport) return;
      // xterm 5's ancestor touchmove handler prevents the browser's default
      // scroll and only moves one delta at a time. Let the native viewport own
      // gestures (including momentum); its scroll event still updates xterm.
      const nativeScroll = (event: Event) => {
        if (terminalRef.current?.buffer.active.type === 'normal') event.stopPropagation();
      };
      // A full-screen program (Codex, Claude Code, less, vim) uses the alternate
      // screen, which has no scrollback: xterm 5 turns the mouse wheel into its
      // mouse reports or arrow keys there, but ignores touch. A vertical drag
      // becomes wheel events for xterm's own wheel handling, one row at a time.
      let lastY: number | null = null;
      let carried = 0;
      const altStart = (event: TouchEvent) => {
        lastY = event.touches.length === 1 && terminalRef.current?.buffer.active.type === 'alternate'
          ? event.touches[0]!.clientY : null;
        carried = 0;
      };
      const altMove = (event: TouchEvent) => {
        const terminal = terminalRef.current;
        if (lastY === null || !terminal || !screen || event.touches.length !== 1) return;
        const y = event.touches[0]!.clientY;
        const row = Math.max(8, screen.clientHeight / Math.max(1, terminal.rows));
        carried += lastY - y;
        lastY = y;
        while (Math.abs(carried) >= row) {
          const step = Math.sign(carried) * row;
          carried -= step;
          const touch = event.touches[0]!;
          screen.dispatchEvent(new WheelEvent('wheel', {
            deltaY: step, deltaMode: WheelEvent.DOM_DELTA_PIXEL, clientX: touch.clientX, clientY: touch.clientY,
            bubbles: true, cancelable: true,
          }));
        }
      };
      const altEnd = () => { lastY = null; };
      const removeLinkTaps = screen ? installViewportLinkTaps(viewport, screen, event => {
        const terminal = terminalRef.current;
        const box = screen.getBoundingClientRect();
        if (!terminal || !box.width || !box.height) return null;
        return pathLinksRef.current?.check({
          x: Math.floor((event.clientX - box.left) / (box.width / terminal.cols)),
          y: Math.floor((event.clientY - box.top) / (box.height / terminal.rows)) + terminal.buffer.active.viewportY,
        }) ?? null;
      }) : undefined;
      viewport.addEventListener('touchstart', nativeScroll, {passive: true});
      viewport.addEventListener('touchmove', nativeScroll, {passive: true});
      viewport.addEventListener('touchstart', altStart, {passive: true});
      viewport.addEventListener('touchmove', altMove, {passive: true});
      viewport.addEventListener('touchend', altEnd, {passive: true});
      viewport.addEventListener('touchcancel', altEnd, {passive: true});
      return () => {
        removeLinkTaps?.();
        viewport.removeEventListener('touchstart', nativeScroll);
        viewport.removeEventListener('touchmove', nativeScroll);
        viewport.removeEventListener('touchstart', altStart);
        viewport.removeEventListener('touchmove', altMove);
        viewport.removeEventListener('touchend', altEnd);
        viewport.removeEventListener('touchcancel', altEnd);
      };
    }, [isMobileShell, terminalReady, terminalHostNode]);

    useShellSocketLifecycle({
      shell,
      shellAdapter,
      canAttachShell,
      terminalReady,
      reconnectKey,
      terminalRef,
      socketRef,
      viewerIdRef,
      shellIdRef,
      reconnectTimerRef,
      attachTimeoutRef,
      attachRetryTimerRef,
      isVisibleRef,
      intentionalDisconnectRef,
      userDisconnectedShellIdRef,
      shellSnapshotRef,
      diagnosticsRef,
      pendingCommandRef,
      lastCommandOutputRef,
      snapshotCursorRef,
      folders,
      syncTerminalSizeRef,
      setReconnectKey,
      setViewerId,
      setIsConnecting,
      setConnectionError,
      setRuntimePromptLabel,
      setIsCommandRunning,
      settleAttachPromise,
      onShellUpdate,
    });

    useEffect(() => {
      return () => {
        const reconnectTimer = refValue(reconnectTimerRef);
        const attachTimeout = refValue(attachTimeoutRef);
        const attachRetry = refValue(attachRetryTimerRef);
        const cleanupAction = deriveShellPaneUnmountCleanupAction({
          hasReconnectTimer: reconnectTimer !== null,
          hasAttachTimeout: attachTimeout !== null,
          hasAttachRetry: attachRetry !== null,
        });
        if (
          cleanupAction.shouldClearReconnectTimer &&
          reconnectTimer !== null
        ) {
          window.clearTimeout(reconnectTimer);
        }
        if (
          cleanupAction.shouldClearAttachTimeout &&
          attachTimeout !== null
        ) {
          window.clearTimeout(attachTimeout);
        }
        if (
          cleanupAction.shouldClearAttachRetry &&
          attachRetry !== null
        ) {
          window.clearTimeout(attachRetry);
        }
        settleAttachPromise(cleanupAction.settleAttachPromise);
      };
    }, [settleAttachPromise]);

    useImperativeHandle(
      ref,
      () => ({
        disconnect() {
          const socket = socketRef.current;
          const shellId = shellIdRef.current;
          const currentViewerId = viewerIdRef.current;
          const action = deriveShellManualDisconnectAction({
            shellId,
            viewerId: currentViewerId,
            hasSocket: Boolean(socket),
          });
          userDisconnectedShellIdRef.current = action.userDisconnectedShellId;
          intentionalDisconnectRef.current = action.intentionalDisconnect;
          if (socket && action.detachMessage) {
            socket.send(action.detachMessage);
          }
          setViewerId(null);
          setIsConnecting(false);
          settleAttachPromise(false);
          if (action.shouldCloseSocket) {
            socket?.socket.close();
          }
          if (action.shouldClearSocketRef) {
            socketRef.current = null;
          }
          if (action.shouldClearLastSentSize) {
            lastSentSizeRef.current = null;
          }
          if (action.shouldDetachShell && shellId) {
            onShellUpdate(
              shellId,
              (entry) => ({
                ...entry,
                status: 'detached',
                attachedViewerId: null,
              }),
              'detached',
            );
          }
        },
        reconnect() {
          const reconnectAction = deriveShellReconnectRequestAction({
            hasShellId: Boolean(shellIdRef.current),
            terminalReady,
            workspacePathMissing,
            hasViewer: Boolean(viewerIdRef.current),
            hasPendingAttach: attachPromiseControllerRef.current.hasPending(),
          });
          if (reconnectAction.type === 'reject') {
            return Promise.resolve(false);
          }
          if (reconnectAction.type === 'alreadyConnected') {
            return Promise.resolve(true);
          }
          if (reconnectAction.type === 'joinPending') {
            return attachPromiseControllerRef.current.joinPending();
          }
          const attachPromise = attachPromiseControllerRef.current.start({
            timeoutMs: SHELL_RECONNECT_PROMISE_TIMEOUT_MS,
            setTimeout: window.setTimeout,
            onTimeout: () => {
              setIsConnecting(false);
            },
          });
          const startAction = deriveShellReconnectStartAction({
            shellId: shellIdRef.current,
            userDisconnectedShellId: userDisconnectedShellIdRef.current,
          });
          if (startAction.shouldClearUserDisconnectedShellId) {
            userDisconnectedShellIdRef.current = null;
          }
          intentionalDisconnectRef.current = startAction.intentionalDisconnect;
          setConnectionError(startAction.connectionError);
          setIsConnecting(startAction.isConnecting);
          if (startAction.shouldIncrementReconnectKey) {
            setReconnectKey((current) => current + 1);
          }
          return attachPromise;
        },
        sendInput(data: string) {
          // A key from the bar (an arrow, Tab) moves the shell's line away from the field.
          touchInputRef.current?.forget();
          return sendShellInput(data);
        },
        sendCommand(command: string) {
          const pendingCommand = {
            command,
            beforeSnapshot: shellSnapshotRef.current,
          };
          pendingCommandRef.current = pendingCommand;
          if (command.trim() === 'clear') {
            const sent = sendShellClear();
            if (!sent && pendingCommandRef.current === pendingCommand) {
              pendingCommandRef.current = null;
            }
            return sent;
          }
          const normalized = command.endsWith('\n') ? command : `${command}\n`;
          const sent = sendShellInput(normalized);
          if (!sent && pendingCommandRef.current === pendingCommand) {
            pendingCommandRef.current = null;
          }
          return sent;
        },
        sendControl(action) {
          if (action === 'clear') {
            return sendShellClear();
          }
          return sendShellInput(shellControlSequence(action));
        },
        async copyLastCommandOutput() {
          const output =
            lastCommandOutputRef.current.trim() ||
            getVisibleTerminalText(terminalHostNode);
          if (!output) {
            onFeedback?.('failed', translate("files.nothingToCopy"));
            return false;
          }

          return copyFeedback(output);
        },
        pasteFromClipboard,
        startSelection() {
          setMenu(null);
          setSelecting({});
        },
        openFind,
        focus() {
          terminalRef.current?.focus();
        },
        getDiagnostics() {
          const terminal = terminalRef.current;
          return {
            ...diagnosticsRef.current,
            cols: terminal?.cols ?? diagnosticsRef.current.cols ?? shell?.cols ?? null,
            rows: terminal?.rows ?? diagnosticsRef.current.rows ?? shell?.rows ?? null,
          };
        },
        refreshLayout(options) {
          refreshTerminalLayout(options);
        },
      }),
      [
        copyFeedback,
        onFeedback,
        onShellUpdate,
        openFind,
        pasteFromClipboard,
        refreshTerminalLayout,
        sendShellClear,
        sendShellInput,
        setViewerId,
        settleAttachPromise,
        shell?.cols,
        shell?.rows,
        terminalHostNode,
        terminalReady,
        workspacePathMissing,
      ],
    );

    return (
      <div
        className={`shell-pane relative min-h-0 flex-1 overflow-hidden ${
          isActive ? 'shell-pane-active' : ''
        }`}
        onPointerDown={onActivate}
        data-pane-id={paneId}
      >
        <div
          ref={setTerminalHostNode}
          className={`shell-pane-host h-full w-full ${
            isMobileShell ? 'mobile-shell-direct' : ''
          }`}
          onClick={() => {
            onActivate();
            terminalRef.current?.focus();
          }}
        />
        {find && terminalReady && terminalRef.current && terminalHostNode && (
          <TerminalFind terminal={terminalRef.current} host={terminalHostNode} request={find.request} initialQuery={find.query}
            onQuery={query => { findQueryRef.current = query; }}
            onClose={keyboard => { setFind(null); if (keyboard || !isMobileShell) terminalRef.current?.focus(); }} />
        )}
        {selecting && terminalRef.current && (
          <TerminalSelection terminal={terminalRef.current} host={terminalHostNode} point={selecting.point}
            onCopy={text => void copyFeedback(text)} onClose={() => setSelecting(null)} />
        )}
        {menu && (
          <TerminalMenu anchor={menu} label={translate('files.terminalMenu')} onClose={() => setMenu(null)}>
            {([
              ['copy', translate('files.terminalCopy'), <Copy key="i" size={15} />, () => { copySelection(); }, !terminalRef.current?.hasSelection()],
              ['paste', translate('files.terminalPaste'), <ClipboardPaste key="i" size={15} />, () => { void pasteFromClipboard(); }, false],
              ['select-all', translate('files.terminalSelectAll'), <TextSelect key="i" size={15} />, () => { terminalRef.current?.selectAll(); }, false],
              ['find', translate('files.terminalFind'), <Search key="i" size={15} />, openFind, false],
              ['last-output', translate('files.terminalCopyLastOutput'), <ListChecks key="i" size={15} />, () => { void copyFeedback(lastCommandOutputRef.current.trim() || getVisibleTerminalText(terminalHostNode)); }, false],
              ['clear', translate('files.terminalClear'), <Eraser key="i" size={15} />, () => { sendShellClear(); }, false],
            ] as const).map(([key, label, icon, run, disabled]) => (
              <button key={key} type="button" role="menuitem" className="terminal-menu-item" disabled={disabled}
                onClick={() => { setMenu(null); run(); if (key !== 'find') terminalRef.current?.focus(); }}>
                {icon}<span>{label}</span>
              </button>
            ))}
          </TerminalMenu>
        )}
        {pendingPaste !== null && (
          <div className="terminal-paste-confirm" role="alertdialog" aria-label={translate('files.terminalPaste')}>
            <span>{translate('files.terminalPasteConfirm', { count: pastedLineCount(pendingPaste) })}</span>
            <button type="button" onClick={() => { setPendingPaste(null); terminalRef.current?.focus(); }}>{translate('files.cancel')}</button>
            <button type="button" className="is-primary" autoFocus onClick={() => {
              const terminal = terminalRef.current;
              setPendingPaste(null);
              terminal?.paste(pendingPaste);
              terminal?.focus();
            }}>{translate('files.terminalPasteAnyway')}</button>
          </div>
        )}
        {pasteField && <TerminalPasteField onSend={text => { setPasteField(false); pasteText(text); }} onCancel={() => setPasteField(false)} />}
      </div>
    );
  },
);

/** Where the browser cannot read the clipboard (plain http, denied): a field
    the system's own paste reaches, to check or edit before sending. */
function TerminalPasteField({ onSend, onCancel }: { onSend: (text: string) => void; onCancel: () => void }) {
  useI18n();
  const [text, setText] = useState('');
  return (
    <form className="terminal-paste-field" onSubmit={event => { event.preventDefault(); if (text) onSend(text); }}>
      <textarea autoFocus value={text} rows={3} aria-label={translate('files.terminalPasteField')}
        placeholder={translate('files.terminalPasteField')} onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') onCancel(); }} />
      <div>
        <button type="button" onClick={onCancel}>{translate('files.cancel')}</button>
        <button type="submit" className="is-primary" disabled={!text}>{translate('files.terminalPasteSend')}</button>
      </div>
    </form>
  );
}
