import { translate, useI18n } from '../../../i18n';
import {
  ChevronDown,
  ChevronRight,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  Folder,
  FolderOpen,
  FolderSymlink,
  LoaderCircle,
} from 'lucide-react';
import type { KeyboardEvent, Ref } from 'react';

import { extensionOf, type WorkspaceTreeNode } from '../workspaceTree';
import type { WorkspaceExplorerRowProjection } from './workspaceExplorerTypes';
import { WorkspaceNodeActions, type WorkspaceNodeActionProps } from './WorkspaceNodeActions';
import { useExplorerNameBubble } from './ExplorerNameBubble';
import { LINKED_DIRECTORY_ID_PREFIX } from './workspaceLinkedFiles';
import { MiddleName } from '../../copy/MiddleName';
import { ChangeLetter } from '../../changes/ChangeLetter';
import type { FileChange } from '../../changes/fileChanges';
import { ErrorMark } from '../../copy/ErrorMark';

function iconForNode(node: WorkspaceTreeNode, expanded: boolean) {
  if (node.kind === 'directory') {
    return expanded ? (
      <FolderOpen data-icon="folder-open" className="workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400" />
    ) : (
      <Folder data-icon="folder" className="workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400" />
    );
  }
  const extension = extensionOf(node.name);
  if (extension === 'zip') {
    return <FileArchive data-icon="archive" className="workspace-node-icon is-archive h-4 w-4 text-amber-600" />;
  }
  if (
    node.kind === 'file' &&
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)
  ) {
    return <FileImage data-icon="image" className="workspace-node-icon is-image h-4 w-4 text-sky-500" />;
  }
  if (
    node.kind === 'artifact' ||
    [
      'xyz',
      'extxyz',
      'cif',
      'pdf',
      'json',
      'ts',
      'tsx',
      'js',
      'jsx',
      'md',
      'yaml',
      'yml',
      'py',
    ].includes(extension)
  ) {
    return <FileCode2 data-icon="code" className="workspace-node-icon is-code h-4 w-4 text-emerald-600" />;
  }
  return <File data-icon="file" className="workspace-node-icon is-file h-4 w-4 text-slate-400 dark:text-slate-500" />;
}

/** The tree's icon for a file, where another list names files (the composer's `@` list). */
export function workspaceFileIcon(name: string) {
  return iconForNode({ id: name, name, path: name, kind: 'file', children: [] }, false);
}

/** Opens a row's ⋯ menu; false when the row has none. */
function openRowMenu(row: HTMLElement) {
  const trigger = row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  if (!trigger) return false;
  trigger.click();
  return true;
}

export function WorkspaceExplorerRow({
  row,
  selected,
  focused,
  loading,
  error,
  change,
  changesInside = 0,
  rowRef,
  onFocus,
  onKeyDown,
  onSelect,
  onToggle,
  onPreview,
  onPin,
  onRetry,
  onDownload,
  onOpenInTab,
  onCopyPath,
  onRename,
  onDelete,
}: {
  row: WorkspaceExplorerRowProjection;
  selected: boolean;
  focused: boolean;
  loading: boolean;
  error?: string;
  /** The file's uncommitted change, in the Git panel's letter and colour. */
  change?: FileChange | undefined;
  /** Changed files somewhere inside this folder. */
  changesInside?: number;
  rowRef?: Ref<HTMLDivElement>;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onSelect: (node: WorkspaceTreeNode) => void;
  onToggle: (path: string) => void;
  onPreview?: (node: WorkspaceTreeNode) => void;
  onPin?: (node: WorkspaceTreeNode) => void;
  onRetry?: (path: string) => void;
  onDownload?: (node: WorkspaceTreeNode) => void;
} & WorkspaceNodeActionProps) {
  useI18n();
  // Exception to "a long press opens the menu" (ui-principles): here a long press
  // shows the file's full name while held. The menu is the always-shown ⋯ on
  // touch, a right click or the menu key.
  const nameBubble = useExplorerNameBubble(row.compactPathSegments?.join('/') ?? row.node.source.name);
  const node: WorkspaceTreeNode = {
    ...row.node.source,
    children: [],
  };
  const isDirectory = node.kind === 'directory';
  const linkedDirectory = node.id.startsWith(LINKED_DIRECTORY_ID_PREFIX);
  const canToggleDirectory = isDirectory && Boolean(node.path);
  const expanded = Boolean(row.expanded);
  const paddingLeft = `${row.depth * 0.5 + 0.5}rem`;
  const displayName = row.compactPathSegments?.join('/') ?? node.name;
  const changeLabel = change ? translate(`files.change.${change}`) : changesInside ? translate('files.changesInside', { count: changesInside }) : '';

  return (
    <div
      ref={rowRef}
      role="treeitem"
      aria-label={changeLabel ? `${displayName}, ${changeLabel}` : displayName}
      aria-level={row.depth + 1}
      aria-posinset={row.posInSet}
      aria-setsize={row.setSize}
      aria-selected={selected}
      {...(isDirectory ? { 'aria-expanded': expanded } : {})}
      tabIndex={focused ? 0 : -1}
      data-explorer-node-id={node.id}
      data-explorer-path={node.path}
      className={`thread-graph-tree-row group relative flex min-w-0 items-center text-sm transition ${
        selected ? 'is-selected' : ''
      } ${focused ? 'is-focused' : ''}`}
      style={{ paddingLeft }}
      onFocus={(event) => { onFocus(); nameBubble.rowFocus.onFocus(event); }}
      onBlur={nameBubble.rowFocus.onBlur}
      onKeyDown={(event) => {
        // The menu key and Shift+F10 open the row's menu, as a right click does.
        if ((event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) && openRowMenu(event.currentTarget)) { event.preventDefault(); return; }
        onKeyDown(event);
      }}
      onContextMenu={(event) => { if (openRowMenu(event.currentTarget)) event.preventDefault(); }}
      onDoubleClick={() => { if (!isDirectory) onPin?.(node); }}
    >
      {row.depth > 0 ? (
        <span
          className="thread-graph-tree-indent-guides pointer-events-none absolute inset-y-0 left-0"
          aria-hidden="true"
        >
          {Array.from({ length: row.depth }, (_, index) => (
            <span
              key={index}
              className="absolute inset-y-0 border-l"
              style={{ left: `${index * 0.5 + 0.75}rem` }}
            />
          ))}
        </span>
      ) : null}
      {canToggleDirectory ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${expanded ? translate("files.collapse") : translate("files.expand")} ${node.name}`}
          className="thread-graph-tree-toggle inline-flex h-7 w-7 shrink-0 items-center justify-center sm:h-6 sm:w-6"
          onClick={() => {
            if (node.path) {
              onToggle(node.path);
            }
          }}
        >
          {loading ? (
            <LoaderCircle className="h-3.5 w-3.5 request-spin text-slate-400 motion-reduce:animate-none" />
          ) : expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>
      ) : (
        <span className="h-7 w-7 shrink-0 sm:h-6 sm:w-6" aria-hidden="true" />
      )}
      <button
        type="button"
        tabIndex={-1}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 pr-2 text-left sm:min-h-7 sm:py-1"
        onClick={(event) => {
          onSelect(node);
          // One click opens a folder at every width. The second click of a double
          // click is not another one: it would close the folder again.
          if (canToggleDirectory && event.detail < 2) onToggle(node.path);
        }}
      >
        {linkedDirectory
          ? <FolderSymlink data-icon="folder-link" className="workspace-node-icon is-folder h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          : iconForNode(node, expanded)}
        {linkedDirectory ? (
          // Long host paths keep their meaningful tail visible.
          <span className="workspace-linked-directory-label min-w-0 flex-1" title={`${displayName}\n${translate('files.linkedFilesAreReadOnlyPreviews')}`}>
            <bdi>{displayName}</bdi>
          </span>
        ) : (
          <span ref={nameBubble.label} className="explorer-name flex min-w-0 flex-1" {...nameBubble.handlers}>
            <MiddleName name={displayName} ranges={row.matchRanges} />
          </span>
        )}
      </button>
      {/* The folder did not load: why, and its Retry, behind the mark after its name. */}
      {isDirectory && error ? (
        <ErrorMark
          className="mr-1"
          tabIndex={-1}
          message={error}
          onRetry={onRetry ? () => onRetry(node.path) : undefined}
          retryLabel={translate("files.retryLoading", { value1: node.name })}
        />
      ) : null}
      {change ? (
        <span className="workspace-node-change" title={changeLabel}><ChangeLetter change={change} /></span>
      ) : changesInside ? (
        <span className="workspace-node-change change-dot" title={changeLabel} aria-hidden="true" />
      ) : null}
      {!linkedDirectory && node.path ? <WorkspaceNodeActions node={node}
        {...(onDownload ? {onDownload} : {})} {...(onOpenInTab ? {onOpenInTab} : {})} {...(onCopyPath ? {onCopyPath} : {})}
        {...(onRename && !node.path.startsWith('/') && !/^[a-z]:/i.test(node.path) ? {onRename} : {})}
        {...(onDelete && !node.path.startsWith('/') && !/^[a-z]:/i.test(node.path) ? {onDelete} : {})} /> : null}
      {nameBubble.bubble}
    </div>
  );
}
