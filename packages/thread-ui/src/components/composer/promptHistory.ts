import type { ThreadHistoryItemDto, ThreadTurnDto } from '@pockymoe/shared';
import { parsePromptEnvelope } from '../graph-chat/PromptEnvelope';
import { isWakeEnvelope } from '../timeline/peerWork';
import { parseQuotedPrompt } from './promptQuotes';

const MARK = /([ \t]*)\[(?:(?:PHOTO|FILE)\s+[^\]\n]+|QUOTE \d+)\]([ \t]*)/g;
const FILE_MARK = /([ \t]*)\[(?:PHOTO|FILE)\s+[^\]\n]+\]([ \t]*)/g;
/** Prompts a reader steps back through at most. */
const MAX_ENTRIES = 200;

/** A sent prompt as text to type again: its quotes and files are not brought
    back, so their marks go too. Empty when nothing else was written. */
export function recallablePrompt(text: string) {
  const quoted = parseQuotedPrompt(text);
  const body = quoted?.body ?? text;
  return body.replace(quoted ? MARK : FILE_MARK, (_mark: string, before: string, after: string, at: number) =>
    at === 0 || body[at - 1] === '\n' ? '' : before || after ? ' ' : '')
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** The prompts this reader sent in the thread, oldest first. Wakes, messages of
    other agents and prompts of other people are not theirs. `selfUserId` is a
    guest's account: their own prompts carry it, the owner's carry no sender. */
export function promptHistoryFromTurns(turns: ReadonlyArray<Pick<ThreadTurnDto, 'items'>>, selfUserId: string | null = null) {
  const own = (item: ThreadHistoryItemDto) => item.kind === 'userMessage'
    && !isWakeEnvelope(item)
    // Only a shortened copy is here; half a prompt is worse than none.
    && !item.hasDeferredDetail
    && (item.sender?.userId ?? null) === selfUserId
    && !parsePromptEnvelope(item.text);
  const prompts: string[] = [];
  for (let index = turns.length - 1; index >= 0 && prompts.length < MAX_ENTRIES; index -= 1) {
    for (const item of [...(turns[index]!.items ?? [])].reverse()) {
      if (!own(item)) continue;
      const text = recallablePrompt(item.text);
      if (text && prompts.at(-1) !== text) prompts.push(text);
    }
  }
  return prompts.reverse();
}
