/**
 * @vitest-environment jsdom
 */
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ShellEventEnvelope, ShellSessionDto } from '@pockymoe/shared';
import type {
  ShellSocketConnection,
  ShellSocketHandlers,
  ThreadShellAdapter,
} from '../../adapters';
import {
  ShellPane,
  type ShellPaneHandle,
} from './ShellPane';
import { SHELL_ATTACH_TIMEOUT_MS } from './shellEvents';
import { DEFAULT_TERMINAL_PREFERENCES, setTerminalPreferences } from './terminalPreferences';
import { setHostPlatform } from '../shortcuts';

const terminalInstances: FakeTerminal[] = [];

class FakeTerminal {
  cols = 100;
  rows = 30;
  options: Record<string, unknown>;
  parser = { registerOscHandler: vi.fn(() => ({ dispose() {} })) };
  writes: string[] = [];
  disposed = false;
  private dataHandler: ((data: string) => void) | null = null;

  constructor(options: Record<string, unknown>) {
    this.options = options;
    terminalInstances.push(this);
  }

  loadAddon() {}

  open(host: HTMLElement) {
    host.innerHTML = '<div class="xterm-rows"><div></div></div>';
  }

  keyHandler: ((event: KeyboardEvent) => boolean) | null = null;
  selection = '';
  pastes: string[] = [];
  modes = { bracketedPasteMode: false };
  bufferLines = ['$ ls', 'README.md  src', '$ '];
  buffer = { onBufferChange: () => ({ dispose() {} }), active: {
    baseY: 0,
    cursorY: 0,
    type: 'normal' as 'normal' | 'alternate',
    viewportY: 0,
    get length() { return terminalInstances.at(-1)!.bufferLines.length; },
    getLine: (row: number) => this.bufferLines[row] === undefined ? undefined : {
      isWrapped: false,
      length: this.bufferLines[row]!.length,
      translateToString: () => this.bufferLines[row]!,
      getCell: (x: number) => ({ getChars: () => this.bufferLines[row]![x] ?? '', getWidth: () => 1 }),
    },
  } };

  attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) { this.keyHandler = handler; }
  hasSelection() { return this.selection !== ''; }
  getSelection() { return this.selection; }
  clearSelection() { this.selection = ''; }
  selectAll() { this.selection = this.bufferLines.join('\n'); }
  paste(data: string) { this.pastes.push(data); }

  registerLinkProvider() { return { dispose() {} }; }
  registerMarker() { return { line: 0, dispose() {} }; }
  scrolledTo: number[] = [];
  scrollToLine(line: number) { this.scrolledTo.push(line); }
  onResize() { return { dispose() {} }; }
  focused = 0;

  onRender() { return {dispose() {}}; }
  onWriteParsed() { return { dispose() {} }; }

  onData(handler: (data: string) => void) {
    this.dataHandler = handler;
    return {
      dispose: () => {
        this.dataHandler = null;
      },
    };
  }

  input(value: string) { this.dataHandler?.(value); }

  write(value: string) {
    this.writes.push(value);
  }

  reset() {
    this.writes.push('reset');
  }

  scrollToBottom() {}

  resize(cols: number, rows: number) {
    this.cols = cols;
    this.rows = rows;
  }

  focus() { this.focused += 1; }

  dispose() {
    this.disposed = true;
  }
}

class FakeFitAddon {
  fit() {}
  // Tests set the terminal size directly.
  proposeDimensions() { return undefined; }
}

vi.mock('xterm', () => ({
  Terminal: FakeTerminal,
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: FakeFitAddon,
}));

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

interface FakeShellSocket extends ShellSocketConnection {
  handlers: ShellSocketHandlers;
  sentMessages: unknown[];
  close: () => void;
  emitClose: () => void;
}

function shell(extra: Partial<ShellSessionDto> = {}): ShellSessionDto {
  return {
    id: 'shell-1',
    threadId: 'thread-1',
    workspaceId: 'workspace-1',
    label: null,
    tmuxSessionName: 'tmux-shell-1',
    backend: 'pty',
    cwd: '/repo',
    status: 'running',
    attachedViewerId: null,
    createdAt: '2026-06-10T00:00:00.000Z',
    updatedAt: '2026-06-10T00:00:00.000Z',
    lastActivityAt: null,
    ...extra,
  };
}

function makeShellAdapter() {
  const sockets: FakeShellSocket[] = [];
  const adapter: ThreadShellAdapter = {
    fetchState: vi.fn(),
    createShell: vi.fn(),
    terminateShell: vi.fn(),
    updateShell: vi.fn(),
    connectSocket: vi.fn((handlers: ShellSocketHandlers) => {
      const socket: FakeShellSocket = {
        handlers,
        sentMessages: [],
        socket: new EventTarget() as WebSocket,
        close: vi.fn(),
        emitClose() {
          socket.socket.dispatchEvent(new Event('close'));
        },
        send(message: unknown) {
          socket.sentMessages.push(message);
        },
      };
      Object.defineProperty(socket.socket, 'readyState', {
        configurable: true,
        value: WebSocket.OPEN,
      });
      Object.defineProperty(socket.socket, 'close', {
        configurable: true,
        value: vi.fn(() => {
          socket.close();
          socket.emitClose();
        }),
      });
      sockets.push(socket);
      return socket;
    }),
  };

  return { adapter, sockets };
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function renderShellPane({
  adapter,
  mobile = false,
  inputTransform,
  onShellUpdate = vi.fn(),
  onRuntimeStateChange = vi.fn(),
}: {
  adapter: ThreadShellAdapter;
  mobile?: boolean;
  inputTransform?: (data: string) => string;
  onShellUpdate?: Parameters<typeof ShellPane>[0]['onShellUpdate'];
  onRuntimeStateChange?: Parameters<
    typeof ShellPane
  >[0]['onRuntimeStateChange'];
}) {
  const handleRef = { current: null as ShellPaneHandle | null };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);

  flushSync(() => {
    root?.render(
      <ShellPane
        ref={handleRef}
        paneId="primary"
        shell={shell()}
        isActive
        isVisible
        isMobileShell={mobile}
        {...(inputTransform ? {inputTransform} : {})}
        effectiveTheme="dark"
        workspacePathMissing={false}
        shellAdapter={adapter}
        onActivate={vi.fn()}
        onShellUpdate={onShellUpdate}
        onRuntimeStateChange={onRuntimeStateChange}
      />,
    );
  });

  return { handleRef, onShellUpdate, onRuntimeStateChange };
}

async function waitForConnect(adapter: ThreadShellAdapter) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (vi.mocked(adapter.connectSocket).mock.calls.length > 0) {
      return;
    }
    await Promise.resolve();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
}

function emitConnected(socket: FakeShellSocket, viewerId = 'viewer-1') {
  const connectedEvent: ShellEventEnvelope = {
    type: 'shell.connected',
    shellId: 'shell-1',
    timestamp: '2026-06-10T00:00:00.000Z',
    payload: {
      viewerId,
    },
  };
  flushSync(() => {
    socket.handlers.onShellEvent?.(connectedEvent);
  });
}

async function attachShell(
  adapter: ThreadShellAdapter,
  sockets: FakeShellSocket[],
) {
  await waitForConnect(adapter);
  const socket = sockets[0];
  if (!socket) {
    throw new Error('Expected shell socket to be connected.');
  }
  flushSync(() => {
    socket.handlers.onConnected?.({});
  });
  emitConnected(socket);
  return socket;
}

describe('ShellPane', () => {
  beforeEach(() => {
    (
      globalThis as typeof globalThis & {
        IS_REACT_ACT_ENVIRONMENT: boolean;
        ResizeObserver: typeof FakeResizeObserver;
      }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.ResizeObserver = FakeResizeObserver;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 400,
      top: 0,
      right: 800,
      bottom: 400,
      left: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    terminalInstances.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (root) {
      flushSync(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    vi.restoreAllMocks();
  });

  it('accepts mobile IME text and applies touch control modifiers to direct input', async () => {
    const { adapter, sockets } = makeShellAdapter();
    renderShellPane({ adapter, mobile: true, inputTransform: data => data === 'c' ? '\x03' : data });
    const socket = await attachShell(adapter, sockets);
    expect(terminalInstances[0]!.options.disableStdin).toBe(false);
    expect(terminalInstances[0]!.options.cursorBlink).toBe(false);
    terminalInstances[0]!.input('中文');
    terminalInstances[0]!.input('c');
    expect(socket.sentMessages).toContainEqual({type:'shell.input',shellId:'shell-1',viewerId:'viewer-1',data:'中文'});
    expect(socket.sentMessages).toContainEqual({type:'shell.input',shellId:'shell-1',viewerId:'viewer-1',data:'\x03'});
  });

  it('attaches with the measured terminal size and handles connected events', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const onShellUpdate = vi.fn();
    renderShellPane({ adapter, onShellUpdate });

    await waitForConnect(adapter);
    flushSync(() => {
      sockets[0]?.handlers.onConnected?.({});
    });

    expect(adapter.connectSocket).toHaveBeenCalledTimes(1);
    expect(sockets[0]?.sentMessages).toContainEqual({
      type: 'shell.attach',
      shellId: 'shell-1',
      cols: 100,
      rows: 30,
    });

    emitConnected(sockets[0]);

    expect(onShellUpdate).toHaveBeenCalledWith(
      'shell-1',
      expect.any(Function),
      'attached',
    );
  });

  it('sends detach and marks the shell detached on manual disconnect', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const onShellUpdate = vi.fn();
    const { handleRef } = renderShellPane({ adapter, onShellUpdate });

    const socket = await attachShell(adapter, sockets);

    flushSync(() => {
      handleRef.current?.disconnect();
    });

    expect(socket.sentMessages).toContainEqual({
      type: 'shell.detach',
      shellId: 'shell-1',
      viewerId: 'viewer-1',
    });
    expect(socket.close).toHaveBeenCalledTimes(1);
    expect(onShellUpdate).toHaveBeenCalledWith(
      'shell-1',
      expect.any(Function),
      'detached',
    );
  });

  it('reconnects after manual disconnect and resolves when reattached', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const { handleRef } = renderShellPane({ adapter });

    const firstSocket = await attachShell(adapter, sockets);
    flushSync(() => {
      handleRef.current?.disconnect();
    });

    const reconnectPromise = handleRef.current?.reconnect();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (sockets.length > 1) {
        break;
      }
      await Promise.resolve();
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }

    expect(firstSocket.close).toHaveBeenCalled();
    expect(adapter.connectSocket).toHaveBeenCalledTimes(2);

    const secondSocket = sockets[1];
    expect(secondSocket).toBeDefined();
    flushSync(() => {
      secondSocket.handlers.onConnected?.({});
    });
    expect(secondSocket.sentMessages).toContainEqual({
      type: 'shell.attach',
      shellId: 'shell-1',
      cols: 100,
      rows: 30,
    });

    emitConnected(secondSocket, 'viewer-2');

    await expect(reconnectPromise).resolves.toBe(true);
  });

  it('marks detached and schedules reconnect after an unexpected socket close', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const onShellUpdate = vi.fn();
    renderShellPane({ adapter, onShellUpdate });

    const firstSocket = await attachShell(adapter, sockets);
    vi.useFakeTimers();
    flushSync(() => {
      firstSocket.emitClose();
    });

    expect(onShellUpdate).toHaveBeenCalledWith(
      'shell-1',
      expect.any(Function),
      'detached',
    );

    flushSync(() => {
      vi.advanceTimersByTime(800);
    });
    await Promise.resolve();

    expect(adapter.connectSocket).toHaveBeenCalledTimes(2);
  });

  it('times out a socket that opens without a shell.connected event', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const onRuntimeStateChange = vi.fn();
    renderShellPane({ adapter, onRuntimeStateChange });

    await waitForConnect(adapter);
    const socket = sockets[0];
    expect(socket).toBeDefined();

    vi.useFakeTimers();
    flushSync(() => {
      socket.handlers.onConnected?.({});
    });

    expect(socket.sentMessages).toContainEqual({
      type: 'shell.attach',
      shellId: 'shell-1',
      cols: 100,
      rows: 30,
    });

    flushSync(() => {
      vi.advanceTimersByTime(SHELL_ATTACH_TIMEOUT_MS);
    });

    expect(socket.close).toHaveBeenCalled();
    expect(onRuntimeStateChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        isConnecting: false,
        error: 'Shell connection timed out. Reconnecting...',
      }),
    );
  });

  it('syncs backend size when refreshLayout sees a new attached terminal size', async () => {
    const { adapter, sockets } = makeShellAdapter();
    const { handleRef } = renderShellPane({ adapter });

    const socket = await attachShell(adapter, sockets);
    const terminal = terminalInstances[0];
    expect(terminal).toBeDefined();

    terminal.cols = 132;
    terminal.rows = 42;

    flushSync(() => {
      handleRef.current?.refreshLayout({ syncBackendSize: true });
    });

    expect(socket.sentMessages).toContainEqual({
      type: 'shell.resize',
      shellId: 'shell-1',
      viewerId: 'viewer-1',
      cols: 132,
      rows: 42,
    });
  });

  describe('find', () => {
    const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init });
    const field = () => container!.querySelector<HTMLInputElement>('.terminal-find input');
    const count = () => container!.querySelector('.terminal-find-count')?.textContent;
    const type = (value: string) => {
      const input = field()!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      flushSync(() => { input.dispatchEvent(new Event('input', { bubbles: true })); });
    };
    beforeEach(() => setHostPlatform('linux'));
    afterEach(() => setHostPlatform(null));

    async function openPane() {
      const { adapter, sockets } = makeShellAdapter();
      const view = renderShellPane({ adapter });
      const socket = await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      terminal.bufferLines = ['one error', 'fine', 'two errors', '$ '];
      return { ...view, socket, terminal };
    }

    it('opens on Ctrl+F, steps through the matches from the newest, and gives focus back on Esc', async () => {
      const { terminal, socket } = await openPane();
      const press = key({ key: 'f', ctrlKey: true });
      let kept = true;
      flushSync(() => { kept = terminal.keyHandler!(press); });
      expect(kept).toBe(false);
      expect(press.defaultPrevented).toBe(true);
      expect(socket.sentMessages).not.toContainEqual(expect.objectContaining({ type: 'shell.input' }));
      expect(document.activeElement).toBe(field());
      type('error');
      await vi.waitFor(() => expect(count()).toBe('2/2'));
      flushSync(() => { field()!.dispatchEvent(key({ key: 'Enter' })); });
      expect(count()).toBe('1/2');
      flushSync(() => { field()!.dispatchEvent(key({ key: 'Enter', shiftKey: true })); });
      expect(count()).toBe('2/2');
      type('nothing like it');
      await vi.waitFor(() => expect(count()).toBe('No matches'));
      const focused = terminal.focused;
      flushSync(() => { field()!.dispatchEvent(key({ key: 'Escape' })); });
      expect(field()).toBeNull();
      expect(terminal.focused).toBe(focused + 1);
    });

    it('starts from the selected word and keeps the last search', async () => {
      const { terminal, handleRef } = await openPane();
      terminal.selection = 'errors';
      flushSync(() => handleRef.current!.openFind());
      expect(field()!.value).toBe('errors');
      flushSync(() => { field()!.dispatchEvent(key({ key: 'Escape' })); });
      terminal.selection = 'two\nlines';
      flushSync(() => handleRef.current!.openFind());
      expect(field()!.value).toBe('errors');
    });

    it('leaves Ctrl+F to full-screen programs, and to the shell on a Mac', async () => {
      const { terminal, socket } = await openPane();
      terminal.buffer.active.type = 'alternate';
      flushSync(() => { terminal.keyHandler!(key({ key: 'f', ctrlKey: true })); });
      expect(field()).toBeNull();
      expect(socket.sentMessages).toContainEqual(expect.objectContaining({ type: 'shell.input', data: '\x06' }));
      setHostPlatform('darwin');
      terminal.buffer.active.type = 'normal';
      flushSync(() => { terminal.keyHandler!(key({ key: 'f', ctrlKey: true })); });
      expect(field()).toBeNull();
      flushSync(() => { terminal.keyHandler!(key({ key: 'f', metaKey: true })); });
      expect(field()).not.toBeNull();
    });
  });

  describe('clipboard', () => {
    let writeText: ReturnType<typeof vi.fn>;
    let readText: ReturnType<typeof vi.fn>;
    const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { cancelable: true, ...init });
    const host = () => container!.querySelector('.shell-pane-host')!;
    const flush = async () => { for (let i = 0; i < 3; i += 1) await new Promise(resolve => window.setTimeout(resolve, 0)); };

    beforeEach(() => {
      writeText = vi.fn().mockResolvedValue(undefined);
      readText = vi.fn().mockResolvedValue('echo hi');
      Object.defineProperty(navigator, 'clipboard', { value: { writeText, readText }, configurable: true });
      localStorage.clear();
      setTerminalPreferences(DEFAULT_TERMINAL_PREFERENCES);
      setHostPlatform('linux');
    });
    afterEach(() => setHostPlatform(null));

    it('leaves Ctrl+C and Ctrl+V to the terminal on a Mac, where ⌘C and ⌘V are the clipboard', async () => {
      setHostPlatform('darwin');
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      const socket = await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      terminal.selection = 'README.md';
      expect(terminal.keyHandler!(key({ key: 'c', ctrlKey: true }))).toBe(false);
      expect(writeText).not.toHaveBeenCalled();
      expect(socket.sentMessages).toContainEqual(expect.objectContaining({ type: 'shell.input', data: '\x03' }));
      terminal.keyHandler!(key({ key: 'v', ctrlKey: true }));
      expect(socket.sentMessages).toContainEqual(expect.objectContaining({ type: 'shell.input', data: '\x16' }));
    });

    it('copies a selection with Ctrl+C and interrupts without one', async () => {
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      const socket = await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      terminal.selection = 'README.md';
      expect(terminal.keyHandler!(key({ key: 'c', ctrlKey: true }))).toBe(false);
      expect(writeText).toHaveBeenCalledWith('README.md');
      expect(terminal.selection).toBe('');
      expect(socket.sentMessages).not.toContainEqual(expect.objectContaining({ data: '\x03' }));
      expect(terminal.keyHandler!(key({ key: 'c', ctrlKey: true }))).toBe(false);
      expect(socket.sentMessages).toContainEqual(expect.objectContaining({ type: 'shell.input', data: '\x03' }));
    });

    it('pastes with Ctrl+V at a prompt and keeps it a key in full-screen programs', async () => {
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      const socket = await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      const ctrlV = key({ key: 'v', ctrlKey: true });
      // False without preventDefault: the browser's own paste reaches xterm.
      expect(terminal.keyHandler!(ctrlV)).toBe(false);
      expect(ctrlV.defaultPrevented).toBe(false);
      expect(socket.sentMessages).not.toContainEqual(expect.objectContaining({ data: '\x16' }));
      terminal.buffer.active.type = 'alternate';
      terminal.keyHandler!(key({ key: 'v', ctrlKey: true }));
      expect(socket.sentMessages).toContainEqual(expect.objectContaining({ type: 'shell.input', data: '\x16' }));
      setTerminalPreferences({ ctrlV: 'paste' });
      const count = socket.sentMessages.length;
      expect(terminal.keyHandler!(key({ key: 'v', ctrlKey: true }))).toBe(false);
      expect(socket.sentMessages).toHaveLength(count);
    });

    it('confirms a multi-line paste a shell would run, and lets bracketed paste through', async () => {
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      const paste = (text: string) => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
        flushSync(() => { host().querySelector('.xterm-rows')!.dispatchEvent(event); });
        return event;
      };
      expect(paste('make\nmake install\n').defaultPrevented).toBe(true);
      const confirm = container!.querySelector('[role="alertdialog"]')!;
      expect(confirm.textContent).toContain('2 lines');
      flushSync(() => { [...confirm.querySelectorAll('button')].find(button => button.textContent === 'Paste')!.click(); });
      expect(terminal.pastes).toEqual(['make\nmake install\n']);
      terminal.modes.bracketedPasteMode = true;
      expect(paste('a\nb').defaultPrevented).toBe(false);
      expect(paste('one line\n').defaultPrevented).toBe(false);
    });

    it('copies a mouse selection on release unless turned off', async () => {
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      await attachShell(adapter, sockets);
      terminalInstances[0]!.selection = 'src';
      host().dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      await flush();
      expect(writeText).toHaveBeenCalledWith('src');
      writeText.mockClear();
      setTerminalPreferences({ copyOnSelect: false });
      host().dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
      await flush();
      expect(writeText).not.toHaveBeenCalled();
    });

    it('opens a menu on right-click, or copies and pastes directly when set to', async () => {
      const { adapter, sockets } = makeShellAdapter();
      renderShellPane({ adapter });
      await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      flushSync(() => { host().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 })); });
      const menu = container!.querySelector('[role="menu"]')!;
      expect([...menu.querySelectorAll('[role="menuitem"]')].map(item => item.textContent)).toEqual(['Copy', 'Paste', 'Select all', 'Find', 'Copy last output', 'Clear']);
      expect(menu.querySelector<HTMLButtonElement>('[role="menuitem"]')!.disabled).toBe(true);
      flushSync(() => { menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[1]!.click(); });
      await flush();
      expect(terminal.pastes).toEqual(['echo hi']);
      setTerminalPreferences({ rightClick: 'copyPaste' });
      terminal.selection = 'README.md';
      flushSync(() => { host().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
      await flush();
      expect(writeText).toHaveBeenCalledWith('README.md');
      expect(container!.querySelector('[role="menu"]')).toBeNull();
    });

    it('shows the lines as selectable text on a phone and offers a paste field without clipboard access', async () => {
      const { adapter, sockets } = makeShellAdapter();
      const { handleRef } = renderShellPane({ adapter, mobile: true });
      await attachShell(adapter, sockets);
      const terminal = terminalInstances[0]!;
      flushSync(() => handleRef.current!.startSelection());
      const overlay = container!.querySelector('[role="dialog"][aria-label="Select text"]')!;
      expect(overlay.querySelector('.terminal-selection-text')!.textContent).toContain('README.md  src');
      flushSync(() => { [...overlay.querySelectorAll('button')].find(button => button.textContent === 'Done')!.click(); });
      expect(container!.querySelector('.terminal-selection')).toBeNull();
      readText.mockRejectedValue(new Error('denied'));
      await handleRef.current!.pasteFromClipboard();
      await flush();
      const field = container!.querySelector<HTMLTextAreaElement>('.terminal-paste-field textarea')!;
      expect(field).not.toBeNull();
      flushSync(() => {
        const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
        setValue.call(field, 'git status');
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      flushSync(() => { container!.querySelector<HTMLButtonElement>('.terminal-paste-field button[type="submit"]')!.click(); });
      expect(terminal.pastes).toEqual(['git status']);
    });

    it('tracks PTY vs delivered byte diagnostics across replay and live output', async () => {
      const { adapter, sockets } = makeShellAdapter();
      const { handleRef } = renderShellPane({ adapter });
      await waitForConnect(adapter);
      const socket = sockets[0]!;
      flushSync(() => {
        socket.handlers.onShellEvent?.({
          type: 'shell.connected',
          shellId: 'shell-1',
          timestamp: '2026-06-10T00:00:00.000Z',
          payload: {
            viewerId: 'viewer-1',
            diagnostics: {
              ptyBytesRead: 120,
              ptyChunksRead: 2,
              replayBytes: 120,
              replayTrimmed: false,
              laggedChunks: 0,
            },
          },
        });
        socket.handlers.onShellEvent?.({
          type: 'shell.output',
          shellId: 'shell-1',
          timestamp: '2026-06-10T00:00:01.000Z',
          payload: {
            data: '$ pwd\r\n/repo\r\n',
            replay: true,
            ptyBytesRead: 120,
            ptyChunksRead: 2,
            replayBytes: 120,
            replayTrimmed: false,
            laggedChunks: 0,
          },
        });
        socket.handlers.onShellEvent?.({
          type: 'shell.output',
          shellId: 'shell-1',
          timestamp: '2026-06-10T00:00:02.000Z',
          payload: {
            data: 'pockymoe-api-key\r\n',
            ptyBytesRead: 138,
            ptyChunksRead: 3,
            replayBytes: 138,
            replayTrimmed: false,
            laggedChunks: 0,
          },
        });
      });

      const diag = handleRef.current!.getDiagnostics();
      expect(diag.attachCount).toBe(1);
      expect(diag.ptyBytesRead).toBe(138);
      expect(diag.ptyChunksRead).toBe(3);
      expect(diag.deliveredReplayBytes).toBe(14);
      expect(diag.deliveredLiveBytes).toBe(18);
      expect(diag.deliveredBytes).toBe(32);
      expect(diag.deliveredChunks).toBe(2);
      expect(diag.cols).toBe(100);
      expect(diag.rows).toBe(30);
    });
  });
});
