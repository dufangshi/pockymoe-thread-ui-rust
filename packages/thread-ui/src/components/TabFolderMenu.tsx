import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, ChevronRight, FolderMinus, Pencil, PencilLine, X } from 'lucide-react';
import { translate, useI18n } from '../i18n';
import type { WorkbenchThread } from './MatterWorkbench';
import { agentThreadCounts, agentThreadsLabel, threadGroupActivity } from './threadGroups';
import { useMenuKeyboard } from './menu/useMenuKeyboard';
import type { TabGroup, WorkbenchTabFolder } from './tabFolders';

/**
 * A tab folder's one menu, however it is opened: its conversations, then what can
 * be done with the folder (always in reach under a long list). A phone's thread
 * sheet lists the conversations itself and opens it without them (`groups` absent).
 */
export function TabFolderMenu({ folder, groups, at, anchor, currentKey, openingKey, onNavigate, onCloseTab, onThreadMenu, onPrefetch, onRename, onDissolve, onClose }: {
  folder: WorkbenchTabFolder;
  groups?: TabGroup[] | undefined;
  at: { left: number; top: number };
  /** The control it belongs to: it takes focus back, and the menu closes when it moves away. */
  anchor: HTMLElement | null;
  currentKey?: string;
  openingKey?: string | null | undefined;
  onNavigate?: (href: string) => void;
  onCloseTab?: ((rootKey: string) => void) | undefined;
  onThreadMenu?: ((thread: WorkbenchThread, x: number, y: number, isTab: boolean) => void) | undefined;
  onPrefetch?: ((href: string) => void) | undefined;
  onRename: () => void;
  onDissolve: () => void;
  onClose: () => void;
}) {
  useI18n();
  const menu = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const rows = '.matter-tab-folder-row';
  useMenuKeyboard(menu, true, restore => { close.current(); if (restore) anchor?.focus(); }, '[role="menuitem"]:not([disabled], [data-secondary])');
  useEffect(() => { menu.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus(); }, []);
  useEffect(() => {
    const before = anchor?.getBoundingClientRect();
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !anchor?.contains(event.target as Node)) close.current();
    };
    // Scrolling elsewhere (a conversation that is being written) leaves it open.
    const scroll = () => {
      const now = anchor?.getBoundingClientRect();
      if (now && before && (now.left !== before.left || now.top !== before.top)) close.current();
    };
    const resize = () => close.current();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, [anchor]);
  // The whole menu stays on screen, whatever it holds.
  const [place, setPlace] = useState(at);
  useLayoutEffect(() => {
    const box = menu.current;
    if (!box) return;
    const left = Math.max(8, Math.min(at.left, window.innerWidth - box.offsetWidth - 8));
    const top = Math.max(8, Math.min(at.top, window.innerHeight - box.offsetHeight - 8));
    if (left !== place.left || top !== place.top) setPlace({ left, top });
  });
  // Closing tabs from here keeps the menu open for the next one; focus moves to
  // the row that takes the closed one's place.
  const refocus = useRef<number | null>(null);
  const listed = groups?.map(group => group.root.key).join('\n');
  useLayoutEffect(() => {
    const row = refocus.current;
    refocus.current = null;
    if (row === null || !menu.current) return;
    const left = menu.current.querySelectorAll<HTMLElement>(rows);
    (left[Math.min(row, left.length - 1)] ?? menu.current.querySelector<HTMLElement>('[role="menuitem"]'))?.focus();
  }, [listed]);
  const closeTab = (key: string) => {
    refocus.current = [...menu.current?.querySelectorAll<HTMLElement>(rows) ?? []].findIndex(row => row.dataset.threadKey === key);
    onCloseTab?.(key);
  };
  // Agent threads stay under their conversation, folded unless one of them is open.
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});

  // Focus is back on the folder first: a name window returns it there, and the
  // strip knows where it was when the folder goes.
  const act = (action: () => void) => { close.current(); anchor?.focus(); action(); };

  const row = (thread: WorkbenchThread, group?: TabGroup) => {
    const children = group?.children ?? [];
    const activity = threadGroupActivity(thread, children);
    const opening = Boolean(openingKey && thread.key === openingKey);
    const current = thread.key === currentKey;
    const open = unfolded[thread.key] ?? children.some(child => child.key === currentKey);
    const agents = agentThreadCounts(children);
    const canClose = Boolean(group && onCloseTab);
    return <div key={thread.key} role="none" className="matter-tab-folder-entry" data-agents={children.length > 0 || undefined} data-closable={canClose || undefined}>
      <a role="menuitem" tabIndex={-1} href={thread.href} className={`matter-agent-threads-item ${group ? 'matter-tab-folder-row' : 'matter-tab-folder-agent'}`} data-thread-key={thread.key}
        aria-current={current ? 'page' : undefined} data-opening={opening || undefined} aria-busy={opening || undefined} data-closed={thread.closedAt ? '' : undefined}
        aria-expanded={children.length > 0 ? open : undefined}
        title={`${thread.title}\n${[thread.subtitle, opening ? translate('workbench.openingThread') : activity.label].filter(Boolean).join(' · ')}`}
        onClick={event => { event.preventDefault(); if (opening) return; close.current(); onNavigate?.(thread.href); }}
        onPointerEnter={onPrefetch ? () => onPrefetch(thread.href) : undefined}
        onPointerDown={onPrefetch ? () => onPrefetch(thread.href) : undefined}
        onAuxClick={canClose ? event => { if (event.button === 1) { event.preventDefault(); closeTab(thread.key); } } : undefined}
        onContextMenu={onThreadMenu ? event => { event.preventDefault(); close.current(); onThreadMenu(thread, event.clientX, event.clientY, Boolean(group)); } : undefined}
        onKeyDown={event => {
          if (onThreadMenu && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
            event.preventDefault();
            const box = event.currentTarget.getBoundingClientRect();
            close.current();
            onThreadMenu(thread, box.left, box.bottom + 4, Boolean(group));
          } else if (event.key === ' ') { event.preventDefault(); event.currentTarget.click(); }
          else if (event.key === 'Delete' && canClose) { event.preventDefault(); closeTab(thread.key); }
          else if (children.length && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) { event.preventDefault(); setUnfolded(folds => ({ ...folds, [thread.key]: event.key === 'ArrowRight' })); }
        }}>
        {thread.agent && <span className="matter-thread-avatar" data-agent={thread.agent} aria-hidden="true" />}
        {opening
          ? <span className="thread-opening-ring" role="img" aria-label={translate('workbench.openingThread')} />
          : <span className="matter-status-dot" role="img" aria-label={activity.label} data-status={activity.status} />}
        <span className="matter-tab-folder-copy">
          <span>{thread.title}</span>
          {group && thread.subtitle ? <small>{thread.subtitle}</small> : null}
        </span>
        {thread.draft && !current ? <PencilLine className="matter-tab-draft" role="img" aria-label={translate('workbench.hasUnsentDraft')} /> : null}
      </a>
      {children.length > 0 && <button type="button" role="menuitem" data-secondary="" tabIndex={-1} className="matter-tab-folder-agents" data-running={agents.running > 0 || undefined}
        aria-expanded={open} aria-label={agentThreadsLabel(thread.title, agents)} title={agentThreadsLabel(thread.title, agents)}
        onClick={() => setUnfolded(folds => ({ ...folds, [thread.key]: !open }))}>
        <Bot aria-hidden="true" /><span>{agents.total}</span><ChevronRight data-icon="expand" aria-hidden="true" />
      </button>}
      {canClose && <button type="button" role="menuitem" data-secondary="" tabIndex={-1} className="matter-tab-folder-close" aria-label={translate('workbench.closeTab', { title: thread.title })}
        title={translate('workbench.closeTab', { title: thread.title })} onClick={() => closeTab(thread.key)}><X aria-hidden="true" /></button>}
      {children.length > 0 && open && <div role="group" className="matter-tab-folder-children" aria-label={translate('workbench.agentThreads_187f89', { value1: thread.title })}>
        {children.map(child => row(child))}
      </div>}
    </div>;
  };
  return createPortal(<div ref={menu} role="menu" aria-label={folder.name} className="matter-agent-threads-menu matter-tab-folder-menu" data-folder-key={folder.key} style={place}>
    {groups && <div role="none" className="matter-tab-folder-list">
      {groups.length ? groups.map(group => row(group.root, group)) : <p role="presentation">{translate('workbench.tabFolderEmpty')}</p>}
    </div>}
    {groups && <div role="separator" className="matter-tab-folder-separator" />}
    <button type="button" role="menuitem" tabIndex={-1} className="matter-tab-folder-action" onClick={() => act(onRename)}>
      <Pencil data-icon="rename" aria-hidden="true" />{translate('workbench.renameTabFolder')}</button>
    <button type="button" role="menuitem" tabIndex={-1} className="matter-tab-folder-action" title={translate('workbench.dissolveTabFolderHint')} onClick={() => act(onDissolve)}>
      <FolderMinus data-icon="ungroup" aria-hidden="true" />{translate('workbench.dissolveTabFolder')}</button>
  </div>, document.body);
}
