import { translate, useI18n } from '../../../i18n';
import { relativeWorkspacePath } from '../../workspacePaths';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  AgentRuntimeStatusDto,
  ThreadArtifactDto,
  ThreadDetailDto,
} from '@pockymoe/shared';
import type { ThreadWorkspaceAdapter } from '../../../adapters';
import {
  ancestorDirectoryPaths,
  collectAncestorPaths,
  collectWorkspaceItems,
  findFirstPreviewNode,
  flattenWorkspaceNodes,
  hasWorkspacePath,
  workspaceRelativeFocusPath,
  workspaceTreeNodeToGraphNode,
  type WorkspaceTreeNode,
} from '../workspaceTree';
import {
  createWorkspaceExplorerModel,
  findWorkspaceExplorerNodeByPath,
  hasWorkspaceExplorerPath,
  mergeWorkspaceExplorerSubtree,
  workspaceExplorerModelToTree,
} from './workspaceExplorerModel';
import type { WorkspaceExplorerModel } from './workspaceExplorerTypes';
import { useWorkspaceExplorerPersistence } from './useWorkspaceExplorerPersistence';
import { linkedDirectoryNodes, linkedParentDirectory } from './workspaceLinkedFiles';

/** How long a first load waits for a saved open folder before showing the tree. */
const RESTORE_WAIT_MS = 2500;

export interface UseWorkspaceExplorerControllerInput {
  activeView: 'chat' | 'shell';
  detail: ThreadDetailDto;
  artifacts: ThreadArtifactDto[];
  status: AgentRuntimeStatusDto | null;
  focusPathRequest?: { path: string; line?: number; requestId: number } | null;
  workspaceAdapter?: ThreadWorkspaceAdapter | null;
  /** False: the tree's saved state is neither read nor written (a file's own tab). */
  remember?: boolean;
}

function selectedPathForId(
  selectedId: string | null,
  nodeMap: Map<string, WorkspaceTreeNode>,
) {
  if (!selectedId) {
    return null;
  }
  const mappedPath = nodeMap.get(selectedId)?.path;
  if (mappedPath !== undefined) {
    return mappedPath;
  }
  return selectedId.startsWith('workspace:')
    ? selectedId.slice('workspace:'.length)
    : null;
}

export function useWorkspaceExplorerController({
  activeView,
  detail,
  artifacts,
  status,
  focusPathRequest = null,
  workspaceAdapter,
  remember = true,
}: UseWorkspaceExplorerControllerInput) {
  const { locale } = useI18n();
  const workspaceIdentity = useMemo(
    () => ({
      threadId: detail.thread.id,
      workspaceId: detail.workspace.id ?? detail.thread.workspaceId ?? null,
    }),
    [detail.thread.id, detail.thread.workspaceId, detail.workspace.id],
  );
  const persistence = useWorkspaceExplorerPersistence(workspaceIdentity, remember);
  const fallbackTree = useMemo(
    () => collectWorkspaceItems(detail, artifacts, status, activeView),
    [activeView, artifacts, detail, status, locale],
  );
  const fallbackFirstSelectableNode = findFirstPreviewNode(fallbackTree);
  const initialPersistedState = useRef(persistence.read());
  // The folders saved open when this workspace was opened, for its first load
  // only (later expansions are loaded as they happen).
  const restorePathsRef = useRef<string[]>(initialPersistedState.current.expandedPaths ?? []);
  const [adapterModel, setAdapterModel] =
    useState<WorkspaceExplorerModel | null>(null);
  const adapterTree = useMemo(
    () => (adapterModel ? workspaceExplorerModelToTree(adapterModel) : null),
    [adapterModel],
  );
  const [linkedFiles, setLinkedFiles] = useState<WorkspaceTreeNode[]>([]);
  const tree = useMemo(() => {
    const root = adapterTree ?? fallbackTree;
    return linkedFiles.length
      ? { ...root, children: [...root.children, ...linkedDirectoryNodes(linkedFiles)] }
      : root;
  }, [adapterTree, fallbackTree, linkedFiles, locale]);
  const nodeMap = useMemo(() => flattenWorkspaceNodes(tree), [tree]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(() => {
    const selectedPath = focusPathRequest ? workspaceRelativeFocusPath(focusPathRequest.path, detail.workspace.absPath) : initialPersistedState.current.selectedPath;
    return selectedPath
      ? `workspace:${selectedPath}`
      : (fallbackFirstSelectableNode?.id ?? null);
  });
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () =>
      new Set([
        '',
        'artifacts',
        'thread-events',
        'live',
        ...initialPersistedState.current.expandedPaths,
        ...collectAncestorPaths(fallbackFirstSelectableNode?.path ?? ''),
      ]),
  );
  const [filterQuery, setFilterQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'highlight' | 'filter'>(
    () => initialPersistedState.current.filterMode ?? 'filter',
  );
  const [loadingTree, setLoadingTree] = useState(false);
  const [loadingDirectoryPaths, setLoadingDirectoryPaths] = useState<
    Set<string>
  >(() => new Set());
  const [directoryErrors, setDirectoryErrors] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  // A link whose file or folder is not on this device: shown calmly in the
  // viewer with its path, not as a raw error.
  const [missingPath, setMissingPath] = useState<string | null>(null);

  const activeNode =
    selectedNodeId === null
      ? null
      : (nodeMap.get(selectedNodeId) ?? null);
  const liveNodes = useMemo(
    () => tree.children.find((node) => node.path === 'live')?.children ?? [],
    [tree],
  );

  const adapterModelRef = useRef(adapterModel);
  const nodeMapRef = useRef(nodeMap);
  const treeRef = useRef(tree);
  const activeNodeRef = useRef(activeNode);
  const expandedPathsRef = useRef(expandedPaths);
  const loadingDirectoryPathsRef = useRef(loadingDirectoryPaths);
  const fallbackFirstSelectableNodeRef = useRef(fallbackFirstSelectableNode);
  adapterModelRef.current = adapterModel;
  nodeMapRef.current = nodeMap;
  treeRef.current = tree;
  activeNodeRef.current = activeNode;
  expandedPathsRef.current = expandedPaths;
  loadingDirectoryPathsRef.current = loadingDirectoryPaths;
  fallbackFirstSelectableNodeRef.current = fallbackFirstSelectableNode;

  const refreshGenerationRef = useRef(0);
  const focusGenerationRef = useRef(0);
  const focusPendingRef = useRef(false);
  const handledFocusRequestRef = useRef<string | null>(null);
  const workspaceGenerationRef = useRef(0);
  const directoryRequestGenerationsRef = useRef(new Map<string, number>());
  const skipPersistenceWriteRef = useRef(true);

  // A first load brings back the folders the reader had open (as saved), a
  // level at a time with each level's folders read together, before the tree
  // shows: one change instead of a jump for each folder as its listing arrives.
  // A folder slower than RESTORE_WAIT_MS is left to the per-folder load.
  const restoreExpandedDirectories = useCallback(
    async (model: NonNullable<typeof adapterModel>, isCurrent: () => boolean) => {
      if (!workspaceAdapter) return model;
      const saved = new Set(restorePathsRef.current);
      restorePathsRef.current = [];
      const levels = new Map<number, string[]>();
      for (const path of saved) {
        if (!path) continue;
        const depth = path.split('/').length;
        levels.set(depth, [...(levels.get(depth) ?? []), path]);
      }
      let next = model;
      for (const depth of [...levels.keys()].sort((a, b) => a - b)) {
        const wanted = levels.get(depth)!.filter((path) => {
          const node = findWorkspaceExplorerNodeByPath(next, path);
          return node?.kind === 'directory' && node.childrenState !== 'resolved';
        });
        const listed = await Promise.all(wanted.map((path) => Promise.race([
          workspaceAdapter.listTree({ ...workspaceIdentity, path })
            // A folder that fails is left to the per-folder load, which shows why.
            .then(workspaceTreeNodeToGraphNode, () => null),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), RESTORE_WAIT_MS)),
        ])));
        if (!isCurrent()) return null;
        for (const node of listed) if (node) next = mergeWorkspaceExplorerSubtree(next, node);
      }
      return next;
    },
    [workspaceAdapter, workspaceIdentity],
  );

  const refreshWorkspaceTree = useCallback(
    async (preferredPath?: string | null) => {
      if (!workspaceAdapter) {
        return;
      }
      const workspaceGeneration = workspaceGenerationRef.current;
      const refreshGeneration = refreshGenerationRef.current + 1;
      refreshGenerationRef.current = refreshGeneration;
      const currentSelectedPath =
        preferredPath ?? activeNodeRef.current?.path ?? null;
      setLoadingTree(true);
      setWorkspaceError(null);
      try {
        const refreshedTree = workspaceTreeNodeToGraphNode(
          await workspaceAdapter.listTree({ ...workspaceIdentity, path: '' }),
        );
        if (
          workspaceGenerationRef.current !== workspaceGeneration ||
          refreshGenerationRef.current !== refreshGeneration
        ) {
          return;
        }
        const currentModel = adapterModelRef.current;
        let nextModel = createWorkspaceExplorerModel(
          refreshedTree,
          currentModel,
        );
        if (!currentModel) {
          const restored = await restoreExpandedDirectories(nextModel, () =>
            workspaceGenerationRef.current === workspaceGeneration &&
            refreshGenerationRef.current === refreshGeneration);
          if (!restored) return;
          nextModel = restored;
        } else {
          const expandedDirectories = [...expandedPathsRef.current]
            .filter((path) => path)
            .sort(
              (left, right) => left.split('/').length - right.split('/').length,
            );
          for (const path of expandedDirectories) {
            const previousNode = findWorkspaceExplorerNodeByPath(
              currentModel,
              path,
            );
            if (
              previousNode?.kind !== 'directory' ||
              previousNode.childrenState !== 'resolved'
            ) {
              continue;
            }
            const refreshedNode = workspaceTreeNodeToGraphNode(
              await workspaceAdapter.listTree({ ...workspaceIdentity, path }),
            );
            if (
              workspaceGenerationRef.current !== workspaceGeneration ||
              refreshGenerationRef.current !== refreshGeneration
            ) {
              return;
            }
            nextModel = mergeWorkspaceExplorerSubtree(nextModel, refreshedNode);
          }
        }
        adapterModelRef.current = nextModel;
        setAdapterModel(nextModel);
        setSelectedNodeId((current) => {
          const fallbackPath =
            currentSelectedPath ??
            selectedPathForId(current, nodeMapRef.current);
          if (
            fallbackPath !== null &&
            hasWorkspaceExplorerPath(nextModel, fallbackPath)
          ) {
            return `workspace:${fallbackPath}`;
          }
          // Nothing is opened for the reader: the first file in the tree may
          // be a large log, and a selection also becomes the ask-bar target.
          return null;
        });
      } catch (error) {
        if (
          workspaceGenerationRef.current !== workspaceGeneration ||
          refreshGenerationRef.current !== refreshGeneration
        ) {
          return;
        }
        setWorkspaceError(
          error instanceof Error ? error.message : translate("files.failedToLoadWorkspace"),
        );
        setAdapterModel(null);
      } finally {
        if (
          workspaceGenerationRef.current === workspaceGeneration &&
          refreshGenerationRef.current === refreshGeneration
        ) {
          setLoadingTree(false);
        }
      }
    },
    [restoreExpandedDirectories, workspaceAdapter, workspaceIdentity],
  );

  /** Load the folders the reader has not opened, so the filter covers the whole
      workspace. Dependency, build and VCS folders stay closed, and a large
      workspace stops after a bounded number of folders. */
  const [workspaceSearch, setWorkspaceSearch] = useState<'idle' | 'loading' | 'done' | 'limited'>('idle');
  const searchWholeWorkspace = useCallback(async () => {
    if (!workspaceAdapter || !adapterModelRef.current) return;
    const workspaceGeneration = workspaceGenerationRef.current;
    const attempted = new Set<string>();
    let loaded = 0;
    setWorkspaceSearch('loading');
    for (;;) {
      const model = adapterModelRef.current;
      if (!model || workspaceGenerationRef.current !== workspaceGeneration) return;
      const pending = [...model.nodes.values()].filter(node =>
        node.kind === 'directory' && node.childrenState !== 'resolved'
        && !attempted.has(node.path) && !node.path.split('/').some(part => WORKSPACE_SEARCH_SKIP.has(part)));
      if (!pending.length) { setWorkspaceSearch('done'); return; }
      if (loaded >= WORKSPACE_SEARCH_MAX_FOLDERS) { setWorkspaceSearch('limited'); return; }
      const batch = pending.slice(0, Math.min(8, WORKSPACE_SEARCH_MAX_FOLDERS - loaded));
      batch.forEach(node => attempted.add(node.path));
      loaded += batch.length;
      const listed = await Promise.all(batch.map(node =>
        workspaceAdapter.listTree({ ...workspaceIdentity, path: node.path }).then(workspaceTreeNodeToGraphNode, () => null)));
      if (workspaceGenerationRef.current !== workspaceGeneration) return;
      let next: WorkspaceExplorerModel = adapterModelRef.current ?? model;
      for (const node of listed) if (node) next = mergeWorkspaceExplorerSubtree(next, node);
      adapterModelRef.current = next;
      setAdapterModel(next);
    }
  }, [workspaceAdapter, workspaceIdentity]);
  useEffect(() => setWorkspaceSearch('idle'), [workspaceIdentity]);

  const loadDirectoryChildren = useCallback(
    async (path: string) => {
      if (!workspaceAdapter || !adapterModelRef.current) {
        return;
      }
      const workspaceGeneration = workspaceGenerationRef.current;
      const generation =
        (directoryRequestGenerationsRef.current.get(path) ?? 0) + 1;
      directoryRequestGenerationsRef.current.set(path, generation);
      setLoadingDirectoryPaths((current) => {
        if (current.has(path)) {
          return current;
        }
        const next = new Set(current);
        next.add(path);
        return next;
      });
      setWorkspaceError(null);
      setDirectoryErrors((current) => {
        if (!current.has(path)) {
          return current;
        }
        const next = new Map(current);
        next.delete(path);
        return next;
      });
      try {
        const loadedNode = workspaceTreeNodeToGraphNode(
          await workspaceAdapter.listTree({ ...workspaceIdentity, path }),
        );
        if (
          workspaceGenerationRef.current !== workspaceGeneration ||
          directoryRequestGenerationsRef.current.get(path) !== generation
        ) {
          return;
        }
        setAdapterModel((current) =>
          current
            ? mergeWorkspaceExplorerSubtree(current, loadedNode)
            : current,
        );
        setDirectoryErrors((current) => {
          if (!current.has(path)) {
            return current;
          }
          const next = new Map(current);
          next.delete(path);
          return next;
        });
      } catch (error) {
        if (
          workspaceGenerationRef.current !== workspaceGeneration ||
          directoryRequestGenerationsRef.current.get(path) !== generation
        ) {
          return;
        }
        const message =
          error instanceof Error ? error.message : translate("files.failedToLoadDirectory");
        setWorkspaceError(message);
        setDirectoryErrors((current) => new Map(current).set(path, message));
      } finally {
        if (
          workspaceGenerationRef.current === workspaceGeneration &&
          directoryRequestGenerationsRef.current.get(path) === generation
        ) {
          setLoadingDirectoryPaths((current) => {
            if (!current.has(path)) {
              return current;
            }
            const next = new Set(current);
            next.delete(path);
            return next;
          });
        }
      }
    },
    [workspaceAdapter, workspaceIdentity],
  );

  const focusWorkspacePath = useCallback(
    async (path: string) => {
      const targetPath = workspaceRelativeFocusPath(
        path,
        detail.workspace.absPath,
      );
      if (!targetPath) {
        return;
      }
      const workspaceGeneration = workspaceGenerationRef.current;
      const generation = ++focusGenerationRef.current;
      ++refreshGenerationRef.current;
      focusPendingRef.current = true;
      const isCurrent = () => workspaceGenerationRef.current === workspaceGeneration && focusGenerationRef.current === generation;
      setSelectedNodeId(`workspace:${targetPath}`);
      setFilterQuery('');
      setMissingPath(null);
      const external = relativeWorkspacePath(path, detail.workspace.absPath) === null;
      const ancestors = external ? [linkedParentDirectory(targetPath)] : ancestorDirectoryPaths(targetPath);
      setExpandedPaths((current) => {
        const next = new Set(current);
        next.add('');
        for (const ancestor of ancestors) {
          next.add(ancestor);
        }
        return next;
      });

      if (!workspaceAdapter) {
        if (hasWorkspacePath(treeRef.current, targetPath)) {
          setSelectedNodeId(`workspace:${targetPath}`);
        }
        return;
      }

      setLoadingTree(true);
      setWorkspaceError(null);
      try {
        const firstLoad = !adapterModelRef.current;
        let nextModel =
          adapterModelRef.current ??
          createWorkspaceExplorerModel(
            workspaceTreeNodeToGraphNode(
              await workspaceAdapter.listTree({
                ...workspaceIdentity,
                path: '',
              }),
            ),
          );
        if (!isCurrent()) {
          return;
        }
        if (external) {
          if (!workspaceAdapter.statLinkedFile) throw new Error(translate("files.onlyTheDeviceOwnerCanPreviewFiles"));
          const node = await workspaceAdapter.statLinkedFile({...workspaceIdentity, path: targetPath});
          if (!isCurrent()) return;
          const linked = workspaceTreeNodeToGraphNode({...node, path: targetPath});
          setLinkedFiles(current => [...current.filter(item => item.path !== targetPath), linked]);
          adapterModelRef.current = nextModel;
          setAdapterModel(nextModel);
          return;
        }
        for (const ancestor of ancestors) {
          const existing = findWorkspaceExplorerNodeByPath(nextModel, ancestor);
          if (
            existing?.kind === 'directory' &&
            existing.childrenState === 'resolved'
          ) {
            continue;
          }
          const loadedNode = workspaceTreeNodeToGraphNode(
            await workspaceAdapter.listTree({
              ...workspaceIdentity,
              path: ancestor,
            }),
          );
          if (!isCurrent()) {
            return;
          }
          nextModel = mergeWorkspaceExplorerSubtree(nextModel, loadedNode);
        }
        const target = findWorkspaceExplorerNodeByPath(nextModel, targetPath);
        if (target?.kind === 'directory') {
          const loadedNode = workspaceTreeNodeToGraphNode(await workspaceAdapter.listTree({ ...workspaceIdentity, path: targetPath }));
          if (!isCurrent()) return;
          nextModel = mergeWorkspaceExplorerSubtree(nextModel, loadedNode);
          setExpandedPaths(current => new Set(current).add(targetPath));
        }
        if (firstLoad) {
          const restored = await restoreExpandedDirectories(nextModel, isCurrent);
          if (!restored) return;
          nextModel = restored;
        }
        // A cached listing can predate the file (an agent just wrote it): read the
        // root and every ancestor again before calling the target missing.
        if (!firstLoad && !hasWorkspaceExplorerPath(nextModel, targetPath)) {
          for (const directoryPath of ['', ...ancestors]) {
            const reloaded = workspaceTreeNodeToGraphNode(
              await workspaceAdapter.listTree({ ...workspaceIdentity, path: directoryPath }),
            );
            if (!isCurrent()) return;
            nextModel = mergeWorkspaceExplorerSubtree(nextModel, reloaded);
          }
          const reloadedTarget = findWorkspaceExplorerNodeByPath(nextModel, targetPath);
          if (reloadedTarget?.kind === 'directory') {
            const loadedNode = workspaceTreeNodeToGraphNode(await workspaceAdapter.listTree({ ...workspaceIdentity, path: targetPath }));
            if (!isCurrent()) return;
            nextModel = mergeWorkspaceExplorerSubtree(nextModel, loadedNode);
            setExpandedPaths(current => new Set(current).add(targetPath));
          }
        }
        adapterModelRef.current = nextModel;
        setAdapterModel(nextModel);
        if (!hasWorkspaceExplorerPath(nextModel, targetPath)) {
          throw new MissingTargetError(translate("files.fileNotFound", { value1: targetPath }));
        }
        setSelectedNodeId(`workspace:${targetPath}`);
      } catch (error) {
        if (!isCurrent()) {
          return;
        }
        if (isMissingTarget(error)) {
          setMissingPath(external ? path : targetPath);
          return;
        }
        setWorkspaceError(
          error instanceof Error
            ? error.message
            : translate("files.failedToOpen", { value1: targetPath }),
        );
      } finally {
        if (isCurrent()) {
          focusPendingRef.current = false;
          setLoadingTree(false);
        }
      }
    },
    [detail.workspace.absPath, restoreExpandedDirectories, workspaceAdapter, workspaceIdentity],
  );

  const toggleDirectory = useCallback(
    (path: string) => {
      if (!path) {
        return;
      }
      const node = nodeMapRef.current.get(`workspace:${path}`);
      const isExpanded = expandedPathsRef.current.has(path);
      const shouldLoad =
        node?.kind === 'directory' &&
        node.hasChildren &&
        !node.childrenLoaded &&
        !loadingDirectoryPathsRef.current.has(path);
      setExpandedPaths((current) => {
        const next = new Set(current);
        if (next.has(path)) {
          next.delete(path);
        } else {
          next.add(path);
        }
        return next;
      });
      if (!isExpanded && shouldLoad) {
        void loadDirectoryChildren(path);
      }
    },
    [loadDirectoryChildren],
  );

  const collapseAll = useCallback(() => {
    setExpandedPaths(new Set(['']));
  }, []);

  useEffect(() => {
    setLinkedFiles([]);
    skipPersistenceWriteRef.current = true;
    const persisted = persistence.read();
    restorePathsRef.current = persisted.expandedPaths ?? [];
    const fallbackNode = fallbackFirstSelectableNodeRef.current;
    const selectedPath = focusPathRequest ? workspaceRelativeFocusPath(focusPathRequest.path, detail.workspace.absPath) : persisted.selectedPath;
    const nextSelectedId = selectedPath
      ? `workspace:${selectedPath}`
      : (fallbackNode?.id ?? null);
    setExpandedPaths(
      new Set([
        '',
        'artifacts',
        'thread-events',
        'live',
        ...persisted.expandedPaths,
        ...collectAncestorPaths(fallbackNode?.path ?? ''),
      ]),
    );
    setSelectedNodeId(nextSelectedId);
    setFilterQuery('');
    setFilterMode(persisted.filterMode ?? 'filter');
  }, [persistence]);

  useEffect(() => {
    if (skipPersistenceWriteRef.current) {
      skipPersistenceWriteRef.current = false;
      return;
    }
    persistence.write({
      expandedPaths: [...expandedPaths],
      ...(selectedPathForId(selectedNodeId, nodeMap)
        ? { selectedPath: selectedPathForId(selectedNodeId, nodeMap)! }
        : {}),
      filterMode,
    });
  }, [expandedPaths, filterMode, nodeMap, persistence, selectedNodeId]);

  useEffect(() => {
    if (!workspaceAdapter || !adapterModel || focusPendingRef.current) {
      return;
    }
    for (const node of nodeMap.values()) {
      if (
        node.path &&
        node.kind === 'directory' &&
        expandedPaths.has(node.path) &&
        node.hasChildren &&
        !node.childrenLoaded &&
        !loadingDirectoryPaths.has(node.path) &&
        !directoryErrors.has(node.path)
      ) {
        void loadDirectoryChildren(node.path);
      }
    }
  }, [
    adapterModel,
    directoryErrors,
    expandedPaths,
    loadDirectoryChildren,
    loadingDirectoryPaths,
    nodeMap,
    workspaceAdapter,
  ]);

  useEffect(() => {
    workspaceGenerationRef.current += 1;
    refreshGenerationRef.current += 1;
    directoryRequestGenerationsRef.current.clear();
    adapterModelRef.current = null;
    setAdapterModel(null);
    setLoadingDirectoryPaths(new Set());
    setDirectoryErrors(new Map());
    setWorkspaceError(null);
    handledFocusRequestRef.current = null;
    if (!focusPathRequest) {
      const persistedPath = persistence.read().selectedPath;
      if (persistedPath) void focusWorkspacePath(persistedPath);
      else void refreshWorkspaceTree();
    }
  }, [refreshWorkspaceTree]);

  useEffect(() => {
    if (focusPathRequest) {
      const key = `${workspaceIdentity.threadId}:${focusPathRequest.requestId}`;
      if (handledFocusRequestRef.current === key) return;
      handledFocusRequestRef.current = key;
      void focusWorkspacePath(focusPathRequest.path);
    }
  }, [focusPathRequest, focusWorkspacePath]);

  useEffect(() => {
    if (!workspaceAdapter?.subscribeWorkspaceChanged) {
      return;
    }
    let refreshTimer: number | null = null;
    const unsubscribe = workspaceAdapter.subscribeWorkspaceChanged(
      workspaceIdentity,
      () => {
        if (refreshTimer !== null) {
          window.clearTimeout(refreshTimer);
        }
        refreshTimer = window.setTimeout(() => {
          refreshTimer = null;
          void refreshWorkspaceTree(activeNodeRef.current?.path ?? null);
        }, 180);
      },
    );
    return () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      unsubscribe?.();
    };
  }, [refreshWorkspaceTree, workspaceAdapter, workspaceIdentity]);

  return {
    activeNode,
    adapterModel,
    collapseAll,
    directoryErrors,
    expandedPaths,
    filterMode,
    filterQuery,
    focusWorkspacePath,
    liveNodes,
    loadingDirectoryPaths,
    loadingTree,
    missingPath,
    nodeMap,
    refreshWorkspaceTree,
    retryDirectory: loadDirectoryChildren,
    searchWholeWorkspace,
    workspaceSearch,
    selectedNodeId,
    setFilterMode,
    setFilterQuery,
    setLoadingTree,
    setSelectedNodeId: (id: string | null) => {
      ++focusGenerationRef.current;
      ++refreshGenerationRef.current;
      focusPendingRef.current = false;
      setLoadingTree(false);
      setWorkspaceError(null);
      setMissingPath(null);
      setSelectedNodeId(id);
    },
    setWorkspaceError,
    toggleDirectory,
    tree,
    workspaceError,
    workspaceIdentity,
  };
}

const WORKSPACE_SEARCH_MAX_FOLDERS = 400;
const WORKSPACE_SEARCH_SKIP = new Set(['.git', 'node_modules', 'target', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', '.cache']);

class MissingTargetError extends Error {}

/** A linked target that is not there: a workspace path absent from the tree,
    or a file outside it that the Supervisor cannot find. */
function isMissingTarget(error: unknown) {
  if (error instanceof MissingTargetError) return true;
  const code = (error as { code?: unknown; payload?: { code?: unknown } } | null)?.payload?.code ?? (error as { code?: unknown } | null)?.code;
  return code === 'file_unavailable' || (error instanceof Error && /no such file|not found|cannot find/i.test(error.message));
}
