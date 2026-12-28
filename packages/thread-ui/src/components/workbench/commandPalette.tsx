import { createContext, useContext, type ReactNode } from 'react';
import { LayoutDashboard, Moon, Plus, Settings, Sun } from 'lucide-react';
import { useAppShellNav } from '../../app-shell/AppShellNavContext';
import { translate, useI18n } from '../../i18n';
import type { WorkbenchThread } from '../MatterWorkbench';

/** What the one search field is opened for (docs/ui-principles.md §19):
    `find` looks through the open thread, `palette` starts from recent threads and actions. */
export type SearchMode = 'find' | 'palette';

/** One thing the palette can do. The host lists only what this reader may do now. */
export interface WorkbenchCommand {
  id: string;
  label: string;
  icon?: ReactNode;
  /** Its binding as `formatShortcut` takes it, such as `Mod+F`. */
  shortcut?: string | undefined;
  run: () => void;
}
export interface WorkbenchPalette {
  /** Shown before anything is typed, newest first. */
  recents: WorkbenchThread[];
  /** Every thread this page knows, searched by title and place. */
  threads: WorkbenchThread[];
  commands: WorkbenchCommand[];
  onNavigate: (href: string) => void;
}

export const RECENT_LIMIT = 5;
export const THREAD_LIMIT = 8;

/** Given to the host's search field by the workbench around it. */
export const WorkbenchPaletteContext = createContext<WorkbenchPalette | null>(null);
export const useWorkbenchPalette = () => useContext(WorkbenchPaletteContext);

/** Conversations to go back to, in the order given: roots only, each once, without
    the open one and closed ones. */
export function recentConversations(threads: WorkbenchThread[], currentKey: string): WorkbenchThread[] {
  const current = threads.find(thread => thread.key === currentKey);
  const open = current?.rootKey ?? currentKey;
  const listed = new Set<string>();
  return threads.filter(thread => {
    if (thread.key === open || thread.closedAt || (thread.rootKey && thread.rootKey !== thread.key) || listed.has(thread.key)) return false;
    listed.add(thread.key);
    return true;
  }).slice(0, RECENT_LIMIT);
}

/** Every typed word is somewhere in the text, in any order. */
const holds = (text: string, query: string) => {
  const folded = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(word => folded.includes(word));
};
export const matchingThreads = (threads: WorkbenchThread[], query: string) => {
  const titled = threads.filter(thread => holds(thread.title, query));
  const placed = threads.filter(thread => !titled.includes(thread) && holds(`${thread.title} ${thread.subtitle}`, query));
  return [...titled, ...placed].slice(0, THREAD_LIMIT);
};
/** The id counts too, so an English word finds an action in any language. */
export const matchingCommands = (commands: WorkbenchCommand[], query: string) =>
  commands.filter(command => holds(`${command.label} ${command.id.replace(/-/g, ' ')}`, query));

/** The app's own actions, for every page with a palette. A host leaves out the
    ones a reader may not use; the map and the theme come from the app shell. */
export function useAppCommands({ onNewThread, onOpenSettings }: {
  onNewThread?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
}): { first: WorkbenchCommand[]; last: WorkbenchCommand[] } {
  useI18n();
  const shell = useAppShellNav();
  const dark = shell?.effectiveTheme === 'dark';
  return {
    first: onNewThread ? [{ id: 'new-thread', label: translate('workbench.newThread'), icon: <Plus data-icon="new-thread" />, run: onNewThread }] : [],
    last: [
      ...(shell?.openThreadMap ? [{ id: 'thread-map', label: translate('workbench.threadMap'), icon: <LayoutDashboard data-icon="thread-map" />, shortcut: shell.threadMapShortcut, run: shell.openThreadMap }] : []),
      ...(shell ? [{ id: `theme-${dark ? 'light' : 'dark'}`, label: translate(dark ? 'search.toLight' : 'search.toDark'), icon: dark ? <Sun /> : <Moon />, run: () => shell.setThemeMode(dark ? 'light' : 'dark') }] : []),
      ...(onOpenSettings ? [{ id: 'settings', label: translate('workbench.settings'), icon: <Settings data-icon="settings" />, run: onOpenSettings }] : []),
    ],
  };
}

/** A window or sheet over `root` keeps the page's shortcuts from opening something under it. */
export function coveredByWindow(root: Element | null | undefined): boolean {
  if (!root || root.closest('[aria-hidden="true"], [inert], [hidden]')) return true;
  return Array.from(document.querySelectorAll('[aria-modal="true"]')).some(window => window.getClientRects().length > 0);
}
