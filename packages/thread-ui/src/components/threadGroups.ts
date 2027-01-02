import { translate } from '../i18n';
import type { WorkbenchThread } from './MatterWorkbench';
import { navigationStatusLabel } from './StatusMark';

const statusLabels: Record<string, string> = new Proxy({}, { get: (_, status) => navigationStatusLabel(String(status)) });

// This is a navigation indicator. The parent's own execution state stays intact.
export function threadGroupActivity(root: WorkbenchThread, children: WorkbenchThread[] = []) {
  const open = children.filter(child => !child.closedAt);
  const waiting = open.filter(child => child.status === 'waiting').length;
  const running = open.filter(child => child.status === 'running').length;
  const label = statusLabels[root.status] ?? root.status;
  // Someone has to answer before the work goes on: that outranks everything
  // else the conversation does, also when only one of its agents asks.
  if (waiting && root.status !== 'waiting') {
    return { status: 'waiting', label: translate('workbench.agentThreadsWaiting', { label, count: waiting }) };
  }
  if (running && (root.status === 'idle' || root.status === 'unread')) {
    return {
      status: 'agents-running',
      label: translate('workbench.agentThreadsRunning', { label, count: running }),
    };
  }
  return { status: root.status, label };
}

/**
 * A conversation's agent threads, as its robot badge counts them: every agent
 * thread of the root, closed ones included, and how many of them run. The
 * same numbers in the sidebar, the tabs and the thread map.
 */
export function agentThreadCounts(children: readonly Pick<WorkbenchThread, 'status' | 'closedAt'>[]) {
  return { total: children.length, running: children.filter(child => !child.closedAt && (child.status === 'running' || child.status === 'waiting')).length };
}
/** The badge's name: the conversation, its agent threads and how many run. */
export function agentThreadsLabel(title: string, counts: { total: number; running: number }) {
  return counts.running > 0
    ? translate('workbench.agentThreadCountRunning', { title, count: counts.total, running: counts.running })
    : translate('workbench.agentThreadCount', { title, count: counts.total });
}

export function groupThreads(threads: WorkbenchThread[]) {
  // Navigation data can briefly contain the same thread from both the live
  // list and a fetched family. Keep one row per stable thread identity before
  // building groups; titles are not identities because different threads may
  // legitimately have the same title.
  const unique = new Map<string, WorkbenchThread>();
  for (const thread of threads) unique.set(thread.key, thread);
  // One pass: this runs for several lists on every render of the sidebar.
  const isRoot = (thread: WorkbenchThread) => !thread.rootKey || thread.rootKey === thread.key || !unique.has(thread.rootKey);
  const childrenOf = new Map<string, { open: WorkbenchThread[]; closed: WorkbenchThread[] }>();
  for (const thread of unique.values()) {
    if (isRoot(thread)) continue;
    let children = childrenOf.get(thread.rootKey!);
    if (!children) childrenOf.set(thread.rootKey!, children = { open: [], closed: [] });
    (thread.closedAt ? children.closed : children.open).push(thread);
  }
  return [...unique.values()].filter(isRoot).map(root => {
    const children = childrenOf.get(root.key);
    return { root, children: children ? [...children.open, ...children.closed] : [] };
  });
}
