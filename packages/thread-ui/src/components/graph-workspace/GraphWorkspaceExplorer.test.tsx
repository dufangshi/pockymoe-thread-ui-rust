// @vitest-environment jsdom

import { setLocale } from '../../i18n';
import { act, type ComponentProps, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ThreadDetailDto } from '@pockymoe/shared';
import type {
  ThreadWorkspaceAdapter,
  ThreadWorkspaceFilePreview,
  ThreadWorkspaceTreeNode,
} from '../../adapters';
import { createDefaultPluginContextValue } from '../../plugins/plugin-context';
import { GraphWorkspaceExplorer } from './GraphWorkspaceExplorer';
import { documentListeners, documentStores, editDraft } from './explorer/workspaceDocuments';

vi.mock('./GraphWorkspacePreviewPane', () => ({
  graphWorkspacePreviewTargetFromNode: (
    node: { kind: string; path: string } | null,
  ) => (node ? { kind: node.kind, node } : null),
  GraphWorkspacePreviewPane: ({
    focusLine,
    mobileNavigation,
    onCollapse,
    onExpandExplorer,
    pdfUrl,
    previewFile,
  }: {
    pdfUrl?: string | null;
    focusLine?: number | null;
    mobileNavigation?: boolean;
    onCollapse?: () => void;
    onExpandExplorer?: () => void;
    previewFile?: ThreadWorkspaceFilePreview | null;
  }) => (
    <div data-testid="preview-file" data-focus-line={focusLine ?? undefined} data-pdf-url={pdfUrl ?? undefined}
      data-truncated={previewFile?.truncated} data-content={previewFile?.content}>
      {previewFile?.path ?? 'none'}
      {onCollapse ? (
        <button type="button" aria-label="Hide Editor" onClick={onCollapse} />
      ) : null}
      {onExpandExplorer ? (
        <button
          type="button"
          aria-label={mobileNavigation ? "Back to files" : "Show Explorer"}
          onClick={onExpandExplorer}
        />
      ) : null}
    </div>
  ),
}));

vi.mock('./GraphResizablePanels', () => ({
  ResizablePanelGroup: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  ResizablePanel: ({ children }: { children: ReactNode }) => (
    <div>{children}</div>
  ),
  ResizableHandle: () => <div role="separator" />,
}));

const detail = {
  thread: {
    id: 'thread-1',
    workspaceId: 'workspace-1',
    activeTurnId: null,
    status: 'idle',
  },
  workspace: {
    id: 'workspace-1',
    label: 'Demo workspace',
    absPath: '/workspace/demo',
  },
  turns: [],
  liveItems: null,
} as unknown as ThreadDetailDto;

function directory(
  path: string,
  children: ThreadWorkspaceTreeNode[] = [],
  childrenLoaded = true,
): ThreadWorkspaceTreeNode {
  return {
    name: path.split('/').at(-1) || 'Demo workspace',
    path,
    kind: 'directory',
    children,
    childrenLoaded,
    hasChildren: children.length > 0 || !childrenLoaded,
  };
}

function file(path: string): ThreadWorkspaceTreeNode {
  return {
    name: path.split('/').at(-1) ?? path,
    path,
    kind: 'file',
    size: 18,
  };
}

function filePreview(path: string): ThreadWorkspaceFilePreview {
  return {
    path,
    name: path.split('/').at(-1) ?? path,
    content: `content:${path}`,
    language: 'typescript',
    size: 18,
    truncated: false,
    nextOffset: 18,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function createAdapter() {
  const rootTree = directory('', [
    directory('src', [], false),
    file('README.md'),
  ]);
  const srcTree = directory('src', [file('src/index.ts')]);
  const listTree = vi.fn<ThreadWorkspaceAdapter['listTree']>(
    async ({ path }) => (path === 'src' ? srcTree : rootTree),
  );
  const readFile = vi.fn<ThreadWorkspaceAdapter['readFile']>(async ({ path }) =>
    filePreview(path),
  );
  return {
    adapter: { listTree, readFile } satisfies ThreadWorkspaceAdapter,
    listTree,
    readFile,
  };
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;
let mobileViewport = false;

async function renderExplorer(
  adapter: ThreadWorkspaceAdapter,
  focusPathRequest?: { path: string; line?: number; requestId: number } | null,
  props: Partial<ComponentProps<typeof GraphWorkspaceExplorer>> = {},
) {
  await act(async () => {
    root?.render(
      <GraphWorkspaceExplorer
        activeView="chat"
        detail={detail}
        artifacts={[]}
        plugins={createDefaultPluginContextValue()}
        status={null}
        workspaceAdapter={adapter}
        focusPathRequest={focusPathRequest}
        {...props}
      />,
    );
  });
}

function buttonNamed(name: string) {
  return [...(host?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => button.textContent?.trim() === name,
  );
}

describe('GraphWorkspaceExplorer', () => {
  beforeEach(() => {
    setLocale('en', false);
    mobileViewport = false;
    (
      globalThis as typeof globalThis & {
        IS_REACT_ACT_ENVIRONMENT: boolean;
      }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({
        matches: mobileViewport,
        media: '(max-width: 639px)',
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    window.requestAnimationFrame = vi.fn((callback) => {
      callback(0);
      return 1;
    });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
    }
    root = null;
    host?.remove();
    host = null;
    setLocale('en', false);
    window.localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lists an external linked file under its real parent directory, not a virtual folder', async () => {
    const { adapter, listTree } = createAdapter();
    const statLinkedFile = vi.fn(async () => file('/outside/docs/notes.txt'));
    await renderExplorer({ ...adapter, statLinkedFile }, { path: '/outside/docs/notes.txt', requestId: 1 });
    const parent = () => host?.querySelector('[data-explorer-path="/outside/docs"]');
    await vi.waitFor(() => expect(parent()?.getAttribute('aria-expanded')).toBe('true'));
    expect(parent()?.textContent).toContain('/outside/docs');
    expect(host?.querySelector('[data-explorer-path="/outside/docs/notes.txt"]')?.getAttribute('aria-selected')).toBe('true');
    expect(host?.textContent).not.toContain('Linked files');
    const calls = listTree.mock.calls.length;
    act(() => setLocale('zh-CN', false));
    expect(host?.textContent).not.toContain('链接文件');
    expect(host?.textContent).toContain('notes.txt');
    // Locale changes neither refetch nor list the host directory.
    expect(listTree).toHaveBeenCalledTimes(calls);
    expect(listTree.mock.calls.some(([input]) => String(input.path).startsWith('/outside'))).toBe(false);
    expect(statLinkedFile).toHaveBeenCalledTimes(1);
  });

  it.each(['complete', 'unavailable', 'oversized'])('handles truncated HTML when the full file is %s', async state => {
    const { adapter } = createAdapter();
    const path = 'report.HTML';
    const content = '<h1>Full report</h1>';
    const readRawFile = vi.fn(async () => {
      if (state === 'unavailable') throw new Error('Offline');
      return Object.assign(new Blob([content]), { text: async () => content });
    });
    await renderExplorer({ ...adapter, readRawFile, listTree: async () => directory('', [file(path)]),
      readFile: async () => ({ ...filePreview(path), truncated: true, size: state === 'oversized' ? 9_000_000 : 90_000 }),
    }, { path, requestId: 1 });
    const preview = () => host?.querySelector('[data-testid="preview-file"]');
    await vi.waitFor(() => expect(preview()?.getAttribute('data-content')).toBe(state === 'complete' ? content : `content:${path}`));
    expect(preview()?.getAttribute('data-truncated')).toBe(String(state !== 'complete'));
    expect(readRawFile).toHaveBeenCalledTimes(state === 'oversized' ? 0 : 1);
  });

  it('previews a PDF from bytes read through the adapter, not from a navigable URL', async () => {
    const { adapter } = createAdapter();
    const pdf = new Blob(['%PDF-1.4'], { type: 'application/octet-stream' });
    const readRawFile = vi.fn<NonNullable<ThreadWorkspaceAdapter['readRawFile']>>(async () => pdf);
    const getRawFileUrl = vi.fn(() => 'https://relay.example/relay/devices/d/api/raw');
    const created: Blob[] = [];
    const createObjectURL = vi.fn((blob: Blob) => { created.push(blob); return `blob:test/${created.length}`; });
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    await renderExplorer({ ...adapter, readRawFile, getRawFileUrl, listTree: async () => directory('', [file('report.pdf')]) }, { path: 'report.pdf', requestId: 1 });
    const preview = () => host?.querySelector('[data-testid="preview-file"]');
    await vi.waitFor(() => expect(preview()?.getAttribute('data-pdf-url')).toBe('blob:test/1'));
    expect(readRawFile).toHaveBeenCalledWith(expect.objectContaining({ threadId: 'thread-1', workspaceId: 'workspace-1', path: 'report.pdf' }));
    expect(created[0]?.type).toBe('application/pdf');
    act(() => root?.unmount());
    root = null;
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });

  it('loads the root without opening a file, previews a chosen one, and preserves expanded directories on refresh', async () => {
    const { adapter, listTree, readFile } = createAdapter();
    await renderExplorer(adapter);

    await vi.waitFor(() => {
      expect(listTree).toHaveBeenCalledWith({
        threadId: 'thread-1',
        workspaceId: 'workspace-1',
        path: '',
      });
      expect(buttonNamed('README.md')).not.toBeUndefined();
    });
    // Nothing opens by itself: the first file may be a large log.
    expect(readFile).not.toHaveBeenCalled();
    expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('none');
    await act(async () => buttonNamed('README.md')?.click());
    await vi.waitFor(() => {
      expect(readFile).toHaveBeenCalledWith({
        threadId: 'thread-1',
        workspaceId: 'workspace-1',
        path: 'README.md',
        limit: 24_000,
      });
    });
    expect(
      host?.querySelector('[data-testid="preview-file"]')?.textContent,
    ).toBe('README.md');

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Expand src"]')
        ?.click();
    });
    await vi.waitFor(() => {
      expect(
        listTree.mock.calls.filter(([input]) => input.path === 'src'),
      ).toHaveLength(1);
      expect(buttonNamed('index.ts')).not.toBeUndefined();
    });

    await act(async () =>
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Refresh workspace"]')
        ?.click(),
    );
    await vi.waitFor(() => {
      expect(
        listTree.mock.calls.filter(([input]) => input.path === ''),
      ).toHaveLength(2);
      expect(
        listTree.mock.calls.filter(([input]) => input.path === 'src'),
      ).toHaveLength(2);
      expect(buttonNamed('index.ts')).not.toBeUndefined();
    });
    expect(
      host?.querySelector('[data-testid="preview-file"]')?.textContent,
    ).toBe('README.md');
  });

  it('does not preview a fallback file while opening a deep link and ignores stale root refreshes', async () => {
    const staleRoot = deferred<ThreadWorkspaceTreeNode>();
    const targetRoot = directory('', [directory('src', [], false), file('WRONG.md')]);
    let rootReads = 0;
    const readFile = vi.fn<ThreadWorkspaceAdapter['readFile']>(async ({path})=>filePreview(path));
    const adapter: ThreadWorkspaceAdapter = {
      listTree: vi.fn(async ({path}) => path === 'src' ? directory('src', [file('src/index.ts')]) : ++rootReads === 1 ? staleRoot.promise : targetRoot),
      readFile,
    };
    await renderExplorer(adapter);
    await renderExplorer(adapter, {path:'/workspace/demo/src/index.ts', requestId:1});
    await vi.waitFor(()=>expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('src/index.ts'));
    await act(async()=>staleRoot.resolve(directory('', [file('OLDER.md')])));
    expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('src/index.ts');
    expect(readFile.mock.calls.map(([input])=>input.path)).toEqual(['src/index.ts']);
  });

  it('brings back the folders saved open in one change, not one jump per folder', async () => {
    window.localStorage.setItem('remote-codex:graphchat:workspace:expanded:workspace-1:thread-1', JSON.stringify({ version: 2, expandedPaths: ['', 'docs', 'docs/deep', 'src'] }));
    const docs = deferred<ThreadWorkspaceTreeNode>();
    const deep = deferred<ThreadWorkspaceTreeNode>();
    const adapter: ThreadWorkspaceAdapter = {
      listTree: vi.fn(async ({ path }) => path === 'docs' ? docs.promise : path === 'docs/deep' ? deep.promise
        : path === 'src' ? directory('src', [file('src/a.ts')])
        : directory('', [directory('docs', [], false), directory('src', [], false)])),
      readFile: vi.fn(async ({ path }) => filePreview(path)),
    };
    const rows = () => [...(host?.querySelectorAll('[role="treeitem"]') ?? [])].map((row) => row.getAttribute('aria-label'));
    await renderExplorer(adapter);
    // The root and src are in, docs is not: nothing shows yet.
    expect(rows()).not.toContain('a.ts');
    await act(async () => docs.resolve(directory('docs', [directory('docs/deep', [], false), file('docs/b.md')])));
    expect(rows()).not.toContain('b.md');
    await act(async () => deep.resolve(directory('docs/deep', [file('docs/deep/c.md')])));
    await vi.waitFor(() => expect(rows()).toEqual(expect.arrayContaining(['docs', 'deep', 'c.md', 'b.md', 'src', 'a.ts'])));
    window.localStorage.clear();
  });

  it('the newest link wins when ancestor loads finish out of order', async () => {
    const slow = deferred<ThreadWorkspaceTreeNode>();
    const readFile = vi.fn<ThreadWorkspaceAdapter['readFile']>(async ({path})=>filePreview(path));
    const adapter: ThreadWorkspaceAdapter = {
      listTree: vi.fn(async ({path}) => path === 'src' ? slow.promise : path === 'docs' ? directory('docs',[file('docs/new.md')]) : directory('',[directory('src',[],false),directory('docs',[],false)])), readFile,
    };
    await renderExplorer(adapter, {path:'src/old.md',requestId:1});
    await renderExplorer(adapter, {path:'docs/new.md',requestId:2});
    await vi.waitFor(()=>expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('docs/new.md'));
    await act(async()=>slow.resolve(directory('src',[file('src/old.md')])));
    expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('docs/new.md');
    expect(readFile.mock.calls.map(([input])=>input.path)).toEqual(['docs/new.md']);
  });

  it('loads missing ancestors and selects a deep focus request', async () => {
    const { adapter, listTree, readFile } = createAdapter();
    await renderExplorer(adapter);
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());

    await renderExplorer(adapter, {
      path: '/workspace/demo/src/index.ts',
      line: 7,
      requestId: 1,
    });

    await vi.waitFor(() => {
      expect(listTree.mock.calls.some(([input]) => input.path === 'src')).toBe(
        true,
      );
      expect(
        readFile.mock.calls.some(([input]) => input.path === 'src/index.ts'),
      ).toBe(true);
      expect(
        host?.querySelector('[data-testid="preview-file"]')?.textContent,
      ).toBe('src/index.ts');
      expect(
        host
          ?.querySelector('[data-testid="preview-file"]')
          ?.getAttribute('data-focus-line'),
      ).toBe('7');
    });
  });

  it('reads a cached directory again when a linked file is not in it yet', async () => {
    let created = false;
    const listTree = vi.fn<ThreadWorkspaceAdapter['listTree']>(async ({ path }) => {
      if (path === 'docs') return directory('docs', created ? [file('docs/old.md'), file('docs/new.md')] : [file('docs/old.md')]);
      return directory('', [directory('docs', [], false)]);
    });
    const readFile = vi.fn<ThreadWorkspaceAdapter['readFile']>(async ({ path }) => filePreview(path));
    const adapter = { listTree, readFile } satisfies ThreadWorkspaceAdapter;
    await renderExplorer(adapter, { path: '/workspace/demo/docs/old.md', requestId: 1 });
    await vi.waitFor(() => expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('docs/old.md'));

    // The agent writes a new file into the directory already listed above.
    created = true;
    await renderExplorer(adapter, { path: '/workspace/demo/docs/new.md', requestId: 2 });
    await vi.waitFor(() => expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toBe('docs/new.md'));
    expect(host?.querySelector('.workspace-missing-file')).toBeNull();
  });

  it('ignores a stale root response after a newer refresh completes', async () => {
    const firstRoot = deferred<ThreadWorkspaceTreeNode>();
    let rootRequestCount = 0;
    const listTree = vi.fn<ThreadWorkspaceAdapter['listTree']>(async () => {
      rootRequestCount += 1;
      if (rootRequestCount === 1) {
        return firstRoot.promise;
      }
      return directory('', [file('latest.ts')]);
    });
    const readFile = vi.fn<ThreadWorkspaceAdapter['readFile']>(
      async ({ path }) => filePreview(path),
    );
    const adapter = { listTree, readFile } satisfies ThreadWorkspaceAdapter;

    act(() => {
      root?.render(
        <GraphWorkspaceExplorer
          activeView="chat"
          detail={detail}
          artifacts={[]}
          plugins={createDefaultPluginContextValue()}
          status={null}
          workspaceAdapter={adapter}
        />,
      );
    });
    expect(listTree).toHaveBeenCalledTimes(1);

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Refresh workspace"]')
        ?.click();
    });
    await vi.waitFor(() => {
      expect(host?.textContent).toContain('latest.ts');
    });
    expect(readFile).not.toHaveBeenCalled();

    await act(async () => {
      firstRoot.resolve(directory('', [file('stale.ts')]));
    });
    expect(host?.textContent).not.toContain('stale.ts');
    expect(
      readFile.mock.calls.some(([request]) => request.path === 'stale.ts'),
    ).toBe(false);
  });

  it('forwards upload and download capabilities through the adapter', async () => {
    const { adapter, listTree } = createAdapter();
    const uploadFile = vi.fn<NonNullable<ThreadWorkspaceAdapter['uploadFile']>>(
      async ({ file: uploadedFile }) => ({
        kind: 'file',
        file: {
          path: uploadedFile.name,
          name: uploadedFile.name,
          size: uploadedFile.size,
        },
      }),
    );
    const downloadNode =
      vi.fn<NonNullable<ThreadWorkspaceAdapter['downloadNode']>>();
    const capableAdapter = { ...adapter, uploadFile, downloadNode };
    await renderExplorer(capableAdapter);
    await vi.waitFor(() => expect(listTree).toHaveBeenCalled());

    const more = host!.querySelector<HTMLButtonElement>('[aria-label="More actions for README.md"]');
    expect(more).not.toBeNull();
    await act(async () => { more!.click(); });
    const download = document.querySelector<HTMLButtonElement>('[role="menuitem"]');
    expect(download?.textContent).toBe('Download file');
    await act(async () => { download!.click(); });
    expect(downloadNode).toHaveBeenCalledWith({
      threadId: 'thread-1',
      workspaceId: 'workspace-1',
      path: 'README.md',
      kind: 'file',
    });

    const input = host?.querySelector<HTMLInputElement>(
      '[data-testid="workspace-upload-file-input"]',
    );
    const uploadedFile = new File(['hello'], 'notes.txt', {
      type: 'text/plain',
    });
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [uploadedFile],
    });
    await act(async () => {
      input?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(uploadFile).toHaveBeenCalledWith({
      threadId: 'thread-1',
      workspaceId: 'workspace-1',
      path: 'notes.txt',
      file: uploadedFile,
    });
    expect(
      listTree.mock.calls.filter(([request]) => request.path === ''),
    ).toHaveLength(2);
  });

  it('opens the mobile Viewer when a file row is selected', async () => {
    mobileViewport = true;
    const { adapter } = createAdapter();
    await renderExplorer(adapter);
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());

    expect(host?.querySelector('[data-testid="preview-file"]')).toBeNull();
    await act(async () => buttonNamed('README.md')?.click());
    expect(
      host?.querySelector('[data-testid="preview-file"]')?.textContent,
    ).toBe('README.md');
    expect(host?.querySelector('[role="tree"]')).toBeNull();
    await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="Back to files"]')!.click());
    expect(host?.querySelector('[role="tree"]')).toBeTruthy();
    expect(host?.querySelector('[data-testid="preview-file"]')).toBeNull();
    expect(host?.querySelector('[data-testid="workspace-upload-file-input"]')).toBeTruthy();
  });

  it('restores split view after either pane is hidden', async () => {
    const { adapter, readFile } = createAdapter();
    await renderExplorer(adapter);
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());
    await act(async () => buttonNamed('README.md')?.click());
    await vi.waitFor(() => expect(readFile).toHaveBeenCalled());

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Hide Explorer"]')
        ?.click();
    });
    expect(host?.querySelector('[role="tree"]')).toBeNull();
    expect(
      host?.querySelector('[aria-label="Show Explorer"]'),
    ).toBeTruthy();

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Show Explorer"]')
        ?.click();
    });
    expect(host?.querySelector('[role="tree"]')).toBeTruthy();
    expect(host?.querySelector('[data-testid="preview-file"]')).toBeTruthy();

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Hide Editor"]')
        ?.click();
    });
    expect(host?.querySelector('[data-testid="preview-file"]')).toBeNull();
    expect(host?.querySelector('[aria-label="Show Editor"]')).toBeTruthy();

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Show Editor"]')
        ?.click();
    });
    expect(host?.querySelector('[role="tree"]')).toBeTruthy();
    expect(host?.querySelector('[data-testid="preview-file"]')).toBeTruthy();
  });

  it('folds the tree when a file opens in a narrow panel, and keeps it once brought back until the next file', async () => {
    let width = 600;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    const { adapter } = createAdapter();
    const tree = () => Boolean(host?.querySelector('[role="tree"]'));
    await renderExplorer(adapter);
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());
    expect(tree()).toBe(true);
    await act(async () => buttonNamed('README.md')?.click());
    expect(tree()).toBe(false);
    const show = () => act(async () => host?.querySelector<HTMLButtonElement>('[aria-label="Show Explorer"]')?.click());
    await show();
    // Beside the file again, also while folders open and close.
    expect(tree()).toBe(true);
    expect(host?.querySelector('[data-testid="preview-file"]')).toBeTruthy();
    await act(async () => buttonNamed('src')?.click());
    expect(tree()).toBe(true);
    await vi.waitFor(() => expect(buttonNamed('index.ts')).not.toBeUndefined());
    await act(async () => buttonNamed('index.ts')?.click());
    expect(tree()).toBe(false);
    // One opened from the conversation folds it too, once.
    await show();
    await renderExplorer(adapter, { path: 'README.md', requestId: 1 });
    expect(tree()).toBe(false);
    await show();
    await renderExplorer(adapter, { path: 'README.md', requestId: 1 });
    expect(tree()).toBe(true);
    // With room for both, both stay.
    width = 720;
    await act(async () => buttonNamed('README.md')?.click());
    expect(tree()).toBe(true);
  });

  it('shows one file alone in its own tab, without touching the tree\'s saved state', async () => {
    const saved = JSON.stringify({ version: 2, expandedPaths: ['src'], selectedPath: 'src/index.ts' });
    const key = 'remote-codex:graphchat:workspace:expanded:workspace-1:thread-1';
    window.localStorage.setItem(key, saved);
    const { adapter } = createAdapter();
    const fileTab = { onOpenFile: vi.fn(), onDirtyChange: vi.fn(), closing: false, onClose: vi.fn(), onKeep: vi.fn() };
    await renderExplorer(adapter, { path: 'README.md', requestId: 1 }, { fileTab });
    await vi.waitFor(() => expect(host?.querySelector('[data-testid="preview-file"]')?.textContent).toContain('README.md'));
    expect(host?.querySelector('[role="tree"]')).toBeNull();
    expect(host?.querySelector('button')).toBeNull();
    expect(window.localStorage.getItem(key)).toBe(saved);
    expect(fileTab.onDirtyChange).toHaveBeenLastCalledWith(false);
    // Nothing unsaved: the × closes at once.
    await renderExplorer(adapter, { path: 'README.md', requestId: 1 }, { fileTab: { ...fileTab, closing: true } });
    expect(fileTab.onClose).toHaveBeenCalledOnce();
  });

  it('asks about unsaved edits before a file\'s own tab closes', async () => {
    const { adapter } = createAdapter();
    const snapshot = { path: 'README.md', name: 'README.md', language: 'text', workspaceRevision: '1', fileIdentity: 'i', contentHash: 'h', content: 'one', size: 3, encoding: 'utf-8', bom: false, eol: 'lf', readOnlyReason: null, truncated: false } as const;
    const full = { ...adapter, resourceScopeKey: 'file-tab-test', readDocument: vi.fn(async () => snapshot), saveDocument: vi.fn() } as unknown as ThreadWorkspaceAdapter;
    const fileTab = { onOpenFile: vi.fn(), onDirtyChange: vi.fn(), closing: false, onClose: vi.fn(), onKeep: vi.fn() };
    const focus = { path: 'README.md', requestId: 1 };
    await renderExplorer(full, focus, { fileTab });
    const drafts = () => [...documentStores.values()].find(store => store.get('README.md'));
    await vi.waitFor(() => expect(drafts()).toBeTruthy());
    await act(async () => { const store = drafts()!; store.set('README.md', editDraft(store.get('README.md')!, 'two')); documentListeners.forEach(listener => listener()); });
    expect(fileTab.onDirtyChange).toHaveBeenLastCalledWith(true);
    const press = (name: string) => act(async () => { [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button, [role="alertdialog"] button')].find(button => button.textContent === name)!.click(); });
    await renderExplorer(full, focus, { fileTab: { ...fileTab, closing: true } });
    expect(document.body.textContent).toContain('Close README.md?');
    await press('Keep editing');
    expect(fileTab.onKeep).toHaveBeenCalledOnce();
    expect(fileTab.onClose).not.toHaveBeenCalled();
    await press('Discard');
    expect(fileTab.onClose).toHaveBeenCalledOnce();
    expect(drafts()).toBeUndefined();
  });

  it('offers a file, not a folder, a tab of its own', async () => {
    const { adapter } = createAdapter();
    const onOpenInTab = vi.fn();
    await renderExplorer(adapter, null, { onOpenInTab });
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());
    const menu = async (name: string) => {
      await act(async () => host?.querySelector<HTMLButtonElement>(`[aria-label="More actions for ${name}"]`)?.click());
      return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    };
    expect((await menu('src')).map(item => item.textContent)).not.toContain('Open in tab');
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    const item = (await menu('README.md')).find(entry => entry.textContent === 'Open in tab');
    await act(async () => item!.click());
    expect(onOpenInTab).toHaveBeenCalledWith('README.md');
  });

  it('collapses folders and filters across loaded descendants', async () => {
    const { adapter } = createAdapter();
    await renderExplorer(adapter);
    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Expand src"]')
        ?.click();
    });
    await vi.waitFor(() => expect(buttonNamed('index.ts')).not.toBeUndefined());

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Collapse folders"]')
        ?.click();
    });
    expect(buttonNamed('index.ts')).toBeUndefined();

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Filter workspace"]')
        ?.click();
    });
    const filter = host?.querySelector<HTMLInputElement>(
      '[aria-label="Filter workspace files"]',
    );
    await act(async () => {
      if (filter) {
        const valueSetter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )?.set;
        valueSetter?.call(filter, 'index');
        filter.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    expect(buttonNamed('index.ts')).not.toBeUndefined();
    expect(host?.textContent).toContain('1 match');
  });

  it('searches the folders it has not opened when asked', async () => {
    const { adapter, listTree } = createAdapter();
    await renderExplorer(adapter);
    await vi.waitFor(() => expect(buttonNamed('README.md')).not.toBeUndefined());
    await act(async () => {
      host?.querySelector<HTMLButtonElement>('[aria-label="Filter workspace"]')?.click();
    });
    const filter = host?.querySelector<HTMLInputElement>('[aria-label="Filter workspace files"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(filter, 'index');
      filter?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host?.textContent).toContain('No “index” in the opened folders');
    await act(async () => buttonNamed('Search the whole workspace')?.click());
    await vi.waitFor(() => expect(buttonNamed('index.ts')).not.toBeUndefined());
    expect(listTree.mock.calls.some(([input]) => input.path === 'src')).toBe(true);
    expect(buttonNamed('Search the whole workspace')).toBeUndefined();
  });

  it('coalesces workspace change notifications into a refresh', async () => {
    vi.useFakeTimers();
    const { adapter, listTree } = createAdapter();
    let notifyChanged: (() => void) | null = null;
    const unsubscribe = vi.fn();
    const subscribedAdapter: ThreadWorkspaceAdapter = {
      ...adapter,
      subscribeWorkspaceChanged(_identity, onChanged) {
        notifyChanged = onChanged;
        return unsubscribe;
      },
    };
    await renderExplorer(subscribedAdapter);
    expect(listTree).toHaveBeenCalledTimes(1);

    act(() => {
      notifyChanged?.();
      notifyChanged?.();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(180);
    });
    expect(listTree).toHaveBeenCalledTimes(2);

    act(() => root?.unmount());
    root = null;
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('shows a directory-scoped retry after lazy loading fails', async () => {
    let srcRequests = 0;
    const listTree = vi.fn<ThreadWorkspaceAdapter['listTree']>(
      async ({ path }) => {
        if (path !== 'src') {
          return directory('', [directory('src', [], false)]);
        }
        srcRequests += 1;
        if (srcRequests === 1) {
          throw new Error('Directory unavailable');
        }
        return directory('src', [file('src/index.ts')]);
      },
    );
    const adapter = {
      listTree,
      readFile: vi.fn<ThreadWorkspaceAdapter['readFile']>(async ({ path }) =>
        filePreview(path),
      ),
    } satisfies ThreadWorkspaceAdapter;
    await renderExplorer(adapter);

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[aria-label="Expand src"]')
        ?.click();
    });
    // The folder's row gets a mark; its bubble holds the reason and the Retry.
    await vi.waitFor(() =>
      expect(
        host?.querySelector('[data-explorer-path="src"] .error-mark'),
      ).not.toBeNull(),
    );
    expect(host?.querySelector('[data-explorer-path="src"] [role="alert"]')?.textContent).toBe('Directory unavailable');

    await act(async () => {
      host
        ?.querySelector<HTMLButtonElement>('[data-explorer-path="src"] .error-mark')
        ?.click();
    });
    const retry = [...document.body.querySelectorAll<HTMLButtonElement>('.error-mark-retry')]
      .find((button) => button.textContent === 'Retry loading src');
    expect(retry).toBeDefined();
    await act(async () => {
      retry?.click();
    });
    await vi.waitFor(() => expect(buttonNamed('index.ts')).not.toBeUndefined());
  });
});
