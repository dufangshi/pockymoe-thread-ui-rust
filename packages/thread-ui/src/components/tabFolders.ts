import { translate } from '../i18n';
import { navigationStatusLabel } from './StatusMark';
import type { WorkbenchThread } from './MatterWorkbench';

/** A folder in the tab strip. It always takes one place; its conversations are in its menu. */
export interface WorkbenchTabFolder {
  /** Never a thread's key, so both can be told apart in the strip's order. */
  key: string;
  name: string;
  /** Root thread keys of its conversations, in order. */
  tabs: string[];
}
/** How the open tabs are kept in folders, and what the strip's menus do with them. */
export interface WorkbenchTabFolders {
  list: WorkbenchTabFolder[];
  /** The strip, first to last: folder keys and the root keys of tabs in no folder. */
  order: string[];
  /** With a conversation, the new folder takes its place and holds it; then `withKey`, dropped onto it. */
  onCreate: (name: string, rootKey?: string, withKey?: string) => void;
  /** Into a folder, or (null) out of the one it is in. */
  onMove: (rootKey: string, folderKey: string | null) => void;
  onRename: (folderKey: string, name: string) => void;
  /** Its conversations stay open, in its place. */
  onDissolve: (folderKey: string) => void;
}
/** What a tab's (or an open conversation's row's) menu offers about folders. */
export interface TabFolderActions {
  /** The folder it is in. */
  current: string | null;
  list: { key: string; name: string }[];
  moveTo: (folderKey: string) => void;
  /** Absent outside a folder. */
  moveOut?: (() => void) | undefined;
  /** Asks for a name, then makes the folder with this conversation in it. */
  create: () => void;
}

export interface TabGroup { root: WorkbenchThread; children: WorkbenchThread[] }
export type TabStripItem = { folder: WorkbenchTabFolder; groups: TabGroup[] } | { folder?: undefined; group: TabGroup };

/** The strip's items in order. A conversation no folder or order names still has its tab, at the end. */
export function tabStripItems(groups: TabGroup[], folders: Pick<WorkbenchTabFolders, 'list' | 'order'> | undefined): TabStripItem[] {
  if (!folders) return groups.map(group => ({ group }));
  const left = new Map(groups.map(group => [group.root.key, group]));
  const take = (key: string) => { const group = left.get(key); left.delete(key); return group ? [group] : []; };
  const filed = new Map(folders.list.map(folder => [folder.key, folder.tabs.flatMap(take)]));
  return [
    ...folders.order.flatMap((key): TabStripItem[] => {
      const folder = folders.list.find(entry => entry.key === key);
      return folder ? [{ folder, groups: filed.get(key) ?? [] }] : take(key).map(group => ({ group }));
    }),
    ...[...left.values()].map(group => ({ group })),
  ];
}

/**
 * The tab to open when `key` closes: its neighbour among the tabs kept with it
 * (the same folder, or the tabs in none), the one after it before the one
 * before; then the nearest tab in no folder, then the nearest of all. `strip`
 * lists the tabs in order, a folder's as one list.
 */
export function tabAfterClosing(strip: readonly (string | readonly string[])[], key: string): string | null {
  const all = strip.flatMap(item => typeof item === 'string' ? [item] : [...item]);
  const at = all.indexOf(key);
  if (at < 0) return null;
  const unfiled = strip.filter((item): item is string => typeof item === 'string');
  const kept = strip.find((item): item is readonly string[] => typeof item !== 'string' && item.includes(key)) ?? unfiled;
  for (const among of [kept, unfiled, all]) {
    const next = all.find((other, index) => index > at && among.includes(other)) ?? all.findLast((other, index) => index < at && among.includes(other));
    if (next) return next;
  }
  return null;
}

/** What a folder's one mark says for its conversations. Work in hand comes before
    a failure: a failed mark stays after it was read, and would hide the work. */
const FOLDER_STATUS = ['waiting', 'running', 'agents-running', 'failed', 'unread', 'interrupted', 'unknown', 'idle'];
export function folderActivity(name: string, statuses: string[]) {
  const counted = FOLDER_STATUS.map(status => ({ status, count: statuses.filter(other => other === status).length })).filter(entry => entry.count > 0);
  const count = translate('workbench.tabFolderCount', { name, count: statuses.length });
  const busy = counted.filter(entry => entry.status !== 'idle');
  return {
    status: counted[0]?.status ?? 'idle',
    label: busy.length ? `${count} · ${busy.map(entry => `${navigationStatusLabel(entry.status)} ${entry.count}`).join(' · ')}` : count,
  };
}
