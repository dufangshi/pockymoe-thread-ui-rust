import { translate, useI18n } from '../i18n';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Circle, FileCode2, Folder, PencilLine, X } from 'lucide-react';
import type { WorkbenchFileTab, WorkbenchThread } from './MatterWorkbench';
import { MiddleName } from './copy/MiddleName';
import { useExclusiveSecondary } from './menu/useExclusiveSecondary';
import { TabFolderMenu } from './TabFolderMenu';
import { folderActivity, tabStripItems, type TabGroup, type WorkbenchTabFolder, type WorkbenchTabFolders } from './tabFolders';
import { agentThreadCounts, agentThreadsLabel, groupThreads, threadGroupActivity } from './threadGroups';

export { agentThreadCounts, agentThreadsLabel, groupThreads, threadGroupActivity } from './threadGroups';

export function GroupedThreadTabs({ threads, currentKey, openingKey, onNavigate, onClose, onThreadMenu, onPrefetch, currentFile, onCloseFile, folders, onRenameFolder }: {
  threads: WorkbenchThread[]; currentKey: string; openingKey?: string | null; onNavigate: (href: string) => void;
  /** Tabs that can be closed (the desktop's open conversations): a ✕, and a middle click. */
  onClose?: ((rootKey: string) => void) | undefined;
  /** Right-click or the menu key on a tab, or on a row of its agent-threads list,
      opens that thread's own menu here. `fromTab` is false for a row: it is not a
      tab, so the menu must not offer to close one (that would be its parent's). */
  onThreadMenu?: ((thread: WorkbenchThread, x: number, y: number, returnFocus: HTMLElement | undefined, fromTab: boolean) => void) | undefined;
  /** Warm a conversation before it is opened, so the switch shows it at once. */
  onPrefetch?: ((href: string) => void) | undefined;
  /** Lists each conversation's own file tabs after it, and the one being read. */
  onCloseFile?: ((file: WorkbenchFileTab) => void) | undefined;
  currentFile?: string | null | undefined;
  /** Folders among the tabs. Each takes one place and lists its conversations in a
      menu; the open conversation's tab stands beside its folder while it is open. */
  folders?: WorkbenchTabFolders | undefined;
  onRenameFolder?: ((folder: WorkbenchTabFolder) => void) | undefined;
}) {
  useI18n();
  const [folderMenu, setFolderMenu] = useState<{ key: string; left: number; top: number; anchor: HTMLElement } | null>(null);
  useEffect(() => { setFolderMenu(null); }, [currentKey]);
  const [menu, setMenu] = useState<{ key: string; left: number; top: number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenu(null); }, [currentKey]);
  // One menu at a time: any other menu that opens replaces this list.
  useExclusiveSecondary(popup, Boolean(menu), () => setMenu(null));
  // A row's menu replaces the list, so focus returns to the badge that opened it.
  const openRowMenu = (thread: WorkbenchThread, x: number, y: number) => {
    setMenu(null);
    onThreadMenu?.(thread, x, y, trigger.current ?? undefined, false);
  };
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!popup.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(null); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    const resize = () => setMenu(null);
    window.addEventListener('resize', resize);
    popup.current?.querySelector<HTMLAnchorElement>('[aria-current="page"], a')?.focus();
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); window.removeEventListener('resize', resize); };
  }, [menu]);
  const groups = groupThreads(threads);
  const items = tabStripItems(groups, folders);
  const activeMenu = groups.find(group => group.root.key === menu?.key);
  // Where each tab's icon and agent slot are, measured: a theme decides whether an
  // icon shows and how big it is. A shown icon carries the status on its corner;
  // the agent count sits in the slot right after it.
  const groupNodes = useRef(new Map<string, HTMLDivElement>());
  useLayoutEffect(() => {
    const measure = () => {
      for (const group of groupNodes.current.values()) {
        const tab = group.querySelector<HTMLElement>(':scope > .matter-group-tab');
        if (!tab) continue;
        const base = group.getBoundingClientRect(), link = tab.getBoundingClientRect();
        const avatar = tab.querySelector<HTMLElement>(':scope > .matter-thread-avatar')?.getBoundingClientRect();
        const shown = Boolean(avatar && avatar.width > 0);
        group.toggleAttribute('data-avatar', shown);
        if (shown) {
          tab.style.setProperty('--tab-icon-right', `${avatar!.right - link.left}px`);
          tab.style.setProperty('--tab-icon-bottom', `${avatar!.bottom - link.top}px`);
        }
        const slot = tab.querySelector<HTMLElement>(':scope > .matter-tab-agents-slot');
        const badge = group.querySelector<HTMLElement>(':scope > .matter-group-toggle');
        if (slot && badge) {
          slot.style.width = `${badge.offsetWidth}px`;
          group.style.setProperty('--tab-agents-x', `${slot.getBoundingClientRect().left - base.left}px`);
        }
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const group of groupNodes.current.values()) observer?.observe(group);
    const theme = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure);
    theme?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme-preset', 'data-theme-effective'] });
    return () => { observer?.disconnect(); theme?.disconnect(); };
  });
  const family = ({ root, children }: TabGroup, fromFolder = false) => {
      const agents = agentThreadCounts(children);
      const agentsLabel = agentThreadsLabel(root.title, agents);
      const selected = children.find(child => child.key === currentKey);
      const active = root.key === currentKey || !!selected;
      const opening = Boolean(openingKey && (root.key === openingKey || children.some(child => child.key === openingKey)));
      const activity = threadGroupActivity(root, children);
      // The open tab's draft is in its composer; marking it there would only
      // make the tab change width while typing.
      const showDraft = !!root.draft && !active;
      const files = onCloseFile ? root.files ?? [] : [];
      // Where another tab is dropped to be kept with this one: in its folder when it has one.
      const groupKey = folders ? folders.list.find(folder => folder.tabs.includes(root.key))?.key ?? root.key : undefined;
      const tab = <div key={root.key} ref={node => { if (node) groupNodes.current.set(root.key, node); else groupNodes.current.delete(root.key); }}
        className="matter-thread-group" data-reorder-key={files.length || fromFolder ? undefined : root.key} data-group-key={groupKey}
        data-reorder-ignore={fromFolder ? '' : undefined} data-from-folder={fromFolder || undefined} data-opening={opening || undefined} style={{ display: 'flex', flexShrink: 0, minWidth: 0 }}>
        <a className="matter-group-tab" href={root.href} aria-current={active && !currentFile ? 'page' : undefined}
          data-opening={opening || undefined} aria-busy={opening || undefined}
          title={`${selected ? `${root.title} · ${selected.title}` : root.title}\n${opening ? translate('workbench.openingThread') : activity.label}${showDraft ? `\n${translate('workbench.hasUnsentDraft')}` : ''}`}
          onClick={event => { event.preventDefault(); if (openingKey && root.key === openingKey) return; onNavigate(root.href); }}
          onPointerEnter={onPrefetch ? () => onPrefetch(root.href) : undefined}
          onPointerDown={onPrefetch ? () => onPrefetch(root.href) : undefined}
          onAuxClick={onClose ? event => { if (event.button === 1) { event.preventDefault(); onClose(root.key); } } : undefined}
          onContextMenu={onThreadMenu ? event => { if (event.defaultPrevented) return; event.preventDefault(); onThreadMenu(root, event.clientX, event.clientY, event.currentTarget, true); } : undefined}
          onKeyDown={onThreadMenu ? event => {
            if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
            event.preventDefault();
            const box = event.currentTarget.getBoundingClientRect();
            onThreadMenu(root, box.left, box.bottom + 4, event.currentTarget, true);
          } : undefined}>
          {root.agent && <span className="matter-thread-avatar" data-agent={root.agent} aria-hidden="true" />}
          <span className="matter-status-dot" role="img" aria-label={activity.label} data-status={activity.status} />
          {opening && <span className="thread-opening-ring matter-tab-opening-ring" aria-hidden="true" />}
          {children.length > 0 && <span className="matter-tab-agents-slot" aria-hidden="true" />}
          <span className="matter-tab-title">{root.title}{selected ? ` · ${selected.title}` : ''}</span>
          {showDraft ? <PencilLine className="matter-tab-draft" role="img" aria-label={translate('workbench.hasUnsentDraft')} /> : null}
        </a>
        {children.length > 0 && <button type="button" className="matter-group-toggle is-badge" aria-label={agentsLabel} title={agentsLabel}
          aria-expanded={menu?.key === root.key} aria-controls="matter-agent-threads" data-running={agents.running > 0 || undefined} onClick={event => {
            const bounds = event.currentTarget.getBoundingClientRect(); trigger.current = event.currentTarget;
            setMenu(menu?.key === root.key ? null : { key: root.key, left: Math.max(8, Math.min(bounds.left, window.innerWidth - 296)), top: bounds.bottom + 4 });
          }}><Bot aria-hidden="true" /><span>{agents.total}</span></button>}
        {onClose && <button type="button" className="matter-tab-close" aria-label={translate('workbench.closeTab', { title: root.title })}
          title={translate('workbench.closeTab', { title: root.title })} onClick={() => onClose(root.key)}><X aria-hidden="true" /></button>}
      </div>;
      if (!files.length) return tab;
      // A conversation and its files move together when dragged by its own tab.
      return <div key={root.key} className="matter-thread-family" data-reorder-key={fromFolder ? undefined : root.key}>
        {tab}
        {files.map(file => <div key={file.key} className="matter-thread-group matter-file-tab" data-reorder-ignore="" data-dirty={file.dirty || undefined}
          style={{ display: 'flex', flexShrink: 0, minWidth: 0 }}>
          <a className="matter-group-tab" href={file.href} aria-current={file.key === currentFile ? 'page' : undefined} title={file.path}
            onClick={event => { event.preventDefault(); onNavigate(file.href); }}
            onAuxClick={event => { if (event.button === 1) { event.preventDefault(); onCloseFile!(file); } }}>
            <FileCode2 data-icon="code" aria-hidden="true" />
            <MiddleName name={file.name} className="matter-tab-title" />
          </a>
          <button type="button" className="matter-tab-close" aria-label={translate(file.dirty ? 'workbench.closeTabUnsaved' : 'workbench.closeTab', { title: file.name })}
            title={translate(file.dirty ? 'workbench.closeTabUnsaved' : 'workbench.closeTab', { title: file.name })} onClick={() => onCloseFile!(file)}>
            {file.dirty ? <Circle data-icon="unsaved" aria-hidden="true" /> : <X aria-hidden="true" />}</button>
        </div>)}
      </div>;
  };
  const isOpen = (group: TabGroup) => group.root.key === currentKey || group.children.some(child => child.key === currentKey);
  const shownMenu = items.find(item => item.folder && item.folder.key === folderMenu?.key);
  return <>
    {items.map(item => {
      if (!item.folder) return family(item.group);
      const { folder, groups: kept } = item;
      const open = kept.find(isOpen);
      const activity = folderActivity(folder.name, kept.map(group => threadGroupActivity(group.root, group.children).status));
      const opening = Boolean(openingKey && kept.some(group => group !== open && (group.root.key === openingKey || group.children.some(child => child.key === openingKey))));
      const openMenu = (button: HTMLElement) => {
        const box = button.getBoundingClientRect();
        setFolderMenu({ key: folder.key, left: box.left, top: box.bottom + 4, anchor: button });
      };
      const expanded = folderMenu?.key === folder.key;
      // The folder and what stands beside it for now are one thing to drag.
      return <div key={folder.key} className="matter-thread-family matter-tab-folder-family" data-reorder-key={folder.key}>
        <div className="matter-thread-group matter-tab-folder" data-folder-key={folder.key} data-group-key={folder.key} data-current={open ? '' : undefined}>
          <button type="button" className="matter-group-tab matter-tab-folder-button" data-reorder-handle="" aria-haspopup="menu" aria-expanded={expanded}
            data-opening={opening || undefined} aria-busy={opening || undefined} aria-label={activity.label} title={activity.label}
            onClick={event => { if (expanded) setFolderMenu(null); else openMenu(event.currentTarget); }}
            onContextMenu={event => { event.preventDefault(); openMenu(event.currentTarget); }}
            onKeyDown={event => {
              if (event.key !== 'ArrowDown' && event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
              event.preventDefault();
              openMenu(event.currentTarget);
            }}>
            <Folder data-icon="folder" aria-hidden="true" />
            {opening ? <span className="thread-opening-ring" aria-hidden="true" /> : <span className="matter-status-dot" data-status={activity.status} aria-hidden="true" />}
            <span className="matter-tab-title">{folder.name}</span>
            <span className="matter-tab-folder-count" aria-hidden="true">{kept.length}</span>
          </button>
        </div>
        {open && family(open, true)}
      </div>;
    })}
    {folders && folderMenu && shownMenu?.folder && <TabFolderMenu key={folderMenu.key} folder={shownMenu.folder} groups={shownMenu.groups} at={folderMenu} anchor={folderMenu.anchor}
      currentKey={currentKey} openingKey={openingKey} onNavigate={onNavigate} onCloseTab={onClose} onPrefetch={onPrefetch}
      onThreadMenu={onThreadMenu ? (thread, x, y, isTab) => onThreadMenu(thread, x, y, folderMenu.anchor, isTab) : undefined}
      onRename={() => onRenameFolder?.(shownMenu.folder)} onDissolve={() => folders.onDissolve(shownMenu.folder.key)} onClose={() => setFolderMenu(null)} />}
    {menu && activeMenu && createPortal(<div ref={popup} id="matter-agent-threads" className="matter-agent-threads-menu" role="region" aria-label={translate("workbench.agentThreads_187f89", { value1: activeMenu.root.title })}
      style={{ position: 'fixed', left: menu.left, top: menu.top, zIndex: 1000, width: 'min(280px, calc(100vw - 16px))', maxHeight: 'min(420px, 65dvh)', overflowY: 'auto', background: 'var(--theme-surface)', color: 'var(--theme-fg)', border: '1px solid var(--theme-border)', borderRadius: 8, padding: 6, boxShadow: '0 8px 24px #0004' }}>
      {[activeMenu.root, ...activeMenu.children].map(thread => {
        const activity = threadGroupActivity(thread, thread.key === activeMenu.root.key ? activeMenu.children : []);
        const itemOpening = Boolean(openingKey && thread.key === openingKey);
        return <a key={thread.key} href={thread.href} className="matter-agent-threads-item"
        aria-current={thread.key === currentKey ? 'page' : undefined}
        data-opening={itemOpening || undefined}
        aria-busy={itemOpening || undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 4, background: thread.key === currentKey ? 'var(--theme-hover)' : undefined, color: thread.closedAt ? 'var(--theme-fg-muted)' : 'inherit' }}
        onClick={event => { event.preventDefault(); if (itemOpening) return; setMenu(null); onNavigate(thread.href); }}
        onContextMenu={onThreadMenu ? event => { if (event.defaultPrevented) return; event.preventDefault(); openRowMenu(thread, event.clientX, event.clientY); } : undefined}
        onKeyDown={onThreadMenu ? event => {
          if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          openRowMenu(thread, box.left, box.bottom + 4);
        } : undefined}>
        {thread.agent && <span className="matter-thread-avatar" data-agent={thread.agent} aria-hidden="true" />}
        {itemOpening
          ? <span className="thread-opening-ring" role="img" aria-label={translate('workbench.openingThread')} />
          : <span className="matter-status-dot" role="img" aria-label={activity.label} data-status={activity.status} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{thread.title}</span>
      </a>; })}
    </div>, document.body)}
  </>;
}
