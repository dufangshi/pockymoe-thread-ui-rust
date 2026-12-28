import type { ThreadOutlinePromptDto, ThreadTurnDto, ThreadTurnOutlineDto } from '@pockymoe/shared';
import { parsePromptEnvelope, promptEnvelopeSummary, type PromptEnvelope } from '../../graph-chat/PromptEnvelope';
import { plainSearchText } from '../../ConversationSearchControls';
import { quotedPromptPreview } from '../../composer/promptQuotes';
import { translate } from '../../../i18n';

/**
 * The outline of a conversation: one entry per prompt somebody wrote, in order,
 * whether or not its turn is loaded. A person's prompts count (the turn's own
 * and those added while it worked), and so do messages another thread sent (a
 * task, a question). What the Supervisor writes on an agent's behalf (wakes,
 * inbox reminders, resumes) does not: it asks for nothing new.
 */
export interface OutlineEntry {
  key: string;
  turnId: string;
  /** Null when only the turn is known (an older device). */
  itemId: string | null;
  text: string;
  /** Sent by another thread. */
  envelope: Extract<PromptEnvelope, { type: 'peer' }> | null;
  at: string | null;
  /** The turn's state, on the prompt that started it. */
  status: ThreadTurnDto['status'] | null;
  /** Added while the turn was already working. */
  added: boolean;
}

export interface TurnOutline {
  entries: OutlineEntry[];
  /** Turns missing between two loaded ones, by the turn after them. */
  gaps: ReadonlyMap<string, TurnGap>;
  /** How many turns are before the first loaded one; null while unknown. */
  leading: number | null;
  /** Each known turn's place in the whole conversation, from 0. */
  index: ReadonlyMap<string, number>;
  order: readonly string[];
}

export interface TurnGap { count: number; afterTurnId: string }

/** Fewer prompts than this need no outline: the conversation is at hand. */
export const OUTLINE_MIN_PROMPTS = 5;
const TEXT_LIMIT = 280;

function entriesOf(turn: { id: string; status: ThreadTurnDto['status']; startedAt: string | null }, prompts: readonly ThreadOutlinePromptDto[]): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  for (const [position, prompt] of prompts.entries()) {
    if (prompt.origin === 'system') continue;
    const envelope = parsePromptEnvelope(prompt.text);
    if (envelope?.type === 'notice') continue;
    const words = envelope ? envelope.subject || envelope.body : quotedPromptPreview(prompt.text);
    entries.push({
      key: `${turn.id}:${prompt.itemId ?? position}`,
      turnId: turn.id,
      itemId: prompt.itemId,
      text: plainSearchText(words.slice(0, TEXT_LIMIT * 2)).slice(0, TEXT_LIMIT),
      envelope,
      at: prompt.createdAt ?? turn.startedAt,
      status: position === 0 ? turn.status : null,
      added: position > 0,
    });
  }
  return entries;
}

// A turn object is replaced when it changes, so its entries are read once.
const loadedEntries = new WeakMap<ThreadTurnDto, OutlineEntry[]>();
function entriesOfLoaded(turn: ThreadTurnDto) {
  const known = loadedEntries.get(turn);
  if (known) return known;
  const entries = entriesOf(turn, turn.items.filter((item) => item.kind === 'userMessage')
    // Marks a wake whose words an older summary left out.
    .map((item) => ({ itemId: item.id, text: item.text, createdAt: item.createdAt ?? null, origin: item.peerWork ? 'system' : item.origin ?? null })));
  loadedEntries.set(turn, entries);
  return entries;
}

/** The outline from what the device listed (`remote`) and the turns loaded here, which are newer. */
export function buildTurnOutline(remote: ThreadTurnOutlineDto | null, turns: readonly ThreadTurnDto[]): TurnOutline {
  const loaded = new Map(turns.map((turn) => [turn.id, turn]));
  const order = (remote?.turns ?? []).map((turn) => turn.turnId);
  const index = new Map(order.map((id, at) => [id, at]));
  for (const turn of turns) if (!index.has(turn.id)) { index.set(turn.id, order.length); order.push(turn.id); }
  const listed = new Map((remote?.turns ?? []).map((turn) => [turn.turnId, turn]));
  const entries = order.flatMap((id) => {
    const turn = loaded.get(id);
    if (turn) return entriesOfLoaded(turn);
    const row = listed.get(id)!;
    return entriesOf({ id, status: row.status, startedAt: row.startedAt }, row.prompts);
  });
  const gaps = new Map<string, TurnGap>();
  if (remote) turns.forEach((turn, at) => {
    const before = turns[at - 1];
    const count = before ? index.get(turn.id)! - index.get(before.id)! - 1 : 0;
    if (before && count > 0) gaps.set(turn.id, { count, afterTurnId: before.id });
  });
  const first = turns[0];
  return { entries, gaps, order, index, leading: remote && first && listed.has(first.id) ? index.get(first.id)! : null };
}

export function sameOutline(a: TurnOutline, b: TurnOutline) {
  return a.leading === b.leading && a.entries.length === b.entries.length && a.gaps.size === b.gaps.size && a.order.length === b.order.length
    && a.entries.every((entry, at) => { const other = b.entries[at]!; return entry === other || (entry.key === other.key && entry.text === other.text && entry.status === other.status); })
    && [...a.gaps].every(([id, gap]) => { const other = b.gaps.get(id); return other?.count === gap.count && other.afterTurnId === gap.afterTurnId; })
    && a.order.every((id, at) => id === b.order[at]);
}

/** What a list row says before the words: who sent it, when that was not the reader. */
export function outlineEntryLabel(entry: OutlineEntry) {
  if (entry.envelope) return promptEnvelopeSummary(entry.envelope).label;
  return entry.added ? translate('chat.outlineAdded') : null;
}
export const outlineEntryText = (entry: OutlineEntry) => entry.text || translate('chat.outlineNoText');

/** A turn's state as a status mark (docs/ui-principles.md §6). */
export function outlineEntryMark(entry: OutlineEntry): { status: string; label: string } | null {
  switch (entry.status) {
    case null: return null;
    case 'inProgress': return { status: 'running', label: translate('chat.running') };
    case 'failed': return { status: 'failed', label: translate('chat.failed') };
    case 'interrupted': return { status: 'interrupted', label: translate('chat.interrupted') };
    case 'completed': return { status: 'idle', label: translate('chat.completed') };
    default: return { status: 'unknown', label: translate('chat.confirmingStatus') };
  }
}

/** Prompts share a tick once there are more of them than ticks the height holds. */
export function outlineTicks(count: number, height: number, pitch: number) {
  const size = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(height / pitch))));
  return Array.from({ length: Math.ceil(count / size) }, (_, at) => ({ from: at * size, to: Math.min(count, (at + 1) * size) }));
}

/** The page of turns to load so a jump lands with its surroundings: a few turns after it, the rest before. */
export function pageAround(outline: Pick<TurnOutline, 'order' | 'index'>, turnId: string, size = 10, after = 3) {
  const at = outline.index.get(turnId);
  if (at === undefined) return null;
  const end = Math.min(outline.order.length, at + 1 + after);
  const beforeTurnId = outline.order[end];
  return { limit: Math.min(size, end), ...(beforeTurnId ? { beforeTurnId } : {}) };
}

/**
 * The entry the reader is at: the last one whose prompt has reached the top of
 * the view; at the end of the conversation, the last one.
 */
export function currentOutlineKey(container: HTMLElement, entries: readonly OutlineEntry[]): string | null {
  if (!entries.length) return null;
  if (container.scrollHeight - container.scrollTop - container.clientHeight <= 2) return entries.at(-1)!.key;
  const line = container.getBoundingClientRect().top + Math.min(120, container.clientHeight / 4);
  const reached = (element: Element | null | undefined) => Boolean(element && element.getBoundingClientRect().top <= line);
  const groups = [...container.querySelectorAll<HTMLElement>('[data-timeline-turn]')];
  const group = groups.findLast(reached) ?? groups[0];
  if (!group) return null;
  // Wakes nest in the task they continue; a prompt added to one is still an entry.
  const ids = new Set([group.dataset.turnId, ...[...group.querySelectorAll<HTMLElement>('[data-turn-id]')].map((node) => node.dataset.turnId)]);
  const inside = entries.filter((entry) => ids.has(entry.turnId));
  const shown = inside.findLast((entry, at) => at === 0 || (entry.itemId !== null
    && reached(group.querySelector(`[data-message-id="${CSS.escape(entry.itemId)}"]`))));
  if (shown) return shown.key;
  // A turn nobody asked for belongs to the prompt before it.
  const before = groups.slice(0, groups.indexOf(group)).findLast((node) => entries.some((entry) => entry.turnId === node.dataset.turnId));
  return before ? entries.findLast((entry) => entry.turnId === before.dataset.turnId)!.key : null;
}
