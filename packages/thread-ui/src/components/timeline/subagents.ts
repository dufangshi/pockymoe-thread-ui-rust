import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import type { ThreadHistoryItemDto } from '@pockymoe/shared';

/** A native sub-agent as its own session records it. */
export interface SubagentInfo {
  id: string;
  /** The tool call that started it. */
  parentToolCallId: string | null;
  name: string | null;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  latestActivity?: string | null;
}

const NOBODY: readonly SubagentInfo[] = [];

/** The thread's sub-agents, written by whoever reads them (the sub-agent window)
    and read by their rows in the transcript. */
export interface SubagentDirectory {
  list: () => readonly SubagentInfo[];
  publish: (agents: readonly SubagentInfo[]) => void;
  /** The window that shows one of them; null while there is none. */
  setOpener: (open: ((id: string) => void) | null) => void;
  open: (id: string) => void;
  canOpen: () => boolean;
  subscribe: (listener: () => void) => () => void;
}

const FIELDS = ['id', 'parentToolCallId', 'name', 'status', 'startedAt', 'completedAt', 'latestActivity'] as const;

export function createSubagentDirectory(): SubagentDirectory {
  let agents = NOBODY;
  let opener: ((id: string) => void) | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    list: () => agents,
    publish: (next) => {
      // The reader polls: the same answer again must not redraw the transcript.
      if (next.length === agents.length && next.every((agent, index) => FIELDS.every((field) => (agent[field] ?? null) === (agents[index]![field] ?? null)))) return;
      agents = [...next];
      tell();
    },
    setOpener: (open) => { if (Boolean(open) !== Boolean(opener)) { opener = open; tell(); } else opener = open; },
    open: (id) => opener?.(id),
    canOpen: () => Boolean(opener),
    subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

const EMPTY_DIRECTORY = createSubagentDirectory();
export const SubagentDirectoryContext = createContext<SubagentDirectory>(EMPTY_DIRECTORY);

/** Items carry their turn's id in front of the harness's own call id. */
const isCall = (itemId: string, callId: string | null | undefined) => Boolean(callId) && (itemId === callId || itemId.endsWith(`:${callId}`));

/** The sub-agent a tool call started, and a way to open it. */
export function useSubagent(itemId: string): { info: SubagentInfo | undefined; open: (() => void) | undefined } {
  const directory = useContext(SubagentDirectoryContext);
  const agents = useSyncExternalStore(directory.subscribe, directory.list, directory.list);
  const canOpen = useSyncExternalStore(directory.subscribe, directory.canOpen, directory.canOpen);
  const info = agents.find((agent) => isCall(itemId, agent.parentToolCallId) || isCall(itemId, agent.id));
  const id = info?.id;
  const open = useMemo(() => (id && canOpen ? () => directory.open(id) : undefined), [id, canOpen, directory]);
  return { info, open };
}

export type SubagentWork = ReadonlyMap<string, readonly ThreadHistoryItemDto[]>;
const NO_WORK: SubagentWork = new Map();
const NO_ITEMS: readonly ThreadHistoryItemDto[] = [];

/** What each sub-agent of the turn being drawn did, by the item that started it. */
export const SubagentWorkContext = createContext(NO_WORK);
export const useSubagentWork = (itemId: string) => useContext(SubagentWorkContext).get(itemId) ?? NO_ITEMS;

/** Takes the operations of sub-agents out of a turn's items: each belongs to the
    row of the agent that ran it. One whose agent is not loaded stays in place. */
export function splitSubagentWork(items: ThreadHistoryItemDto[]): { items: ThreadHistoryItemDto[]; work: SubagentWork } {
  if (!items.some((item) => item.parentToolCallId)) return { items, work: NO_WORK };
  const callers: string[] = [];
  const work = new Map<string, ThreadHistoryItemDto[]>();
  const own: ThreadHistoryItemDto[] = [];
  for (const item of items) {
    // A caller always comes first, so an item can never end up inside itself.
    const caller = item.parentToolCallId ? callers.findLast((id) => isCall(id, item.parentToolCallId)) : undefined;
    if (caller) work.set(caller, [...(work.get(caller) ?? []), item]);
    else own.push(item);
    if (item.kind === 'agentToolCall') callers.push(item.id);
  }
  return work.size ? { items: own, work } : { items, work: NO_WORK };
}

/** The items with what their sub-agents did, for counting. */
export function withSubagentWork(items: readonly ThreadHistoryItemDto[], work: SubagentWork): ThreadHistoryItemDto[] {
  return items.flatMap((item) => {
    const inside = work.get(item.id);
    return inside ? [item, ...withSubagentWork(inside, work)] : [item];
  });
}

/** Codex also reports what it does with a running agent as agent tool calls. */
const HANDLING = /^(wait|send_?input|send_?message|close_?agent|resume_?agent|list_?agents|interrupt|followup)/i;
export const handlesSubagent = (item: ThreadHistoryItemDto) => HANDLING.test(item.text.trim());
