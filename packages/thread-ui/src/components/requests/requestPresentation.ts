import type { ThreadActionQuestionDto, ThreadActionRequestDto, ThreadHistoryItemDto } from '@pockymoe/shared';
import { translate, type TranslationKey } from '../../i18n';

export type RequestTopic = 'command' | 'edit' | 'network' | 'read' | 'plan' | 'question' | 'tool';
export type RequestOption = NonNullable<ThreadActionQuestionDto['options']>[number];

const TITLES: Record<RequestTopic, TranslationKey> = {
  command: 'chat.requestCommand',
  edit: 'chat.requestEdit',
  network: 'chat.requestNetwork',
  read: 'chat.requestRead',
  plan: 'chat.requestPlan',
  question: 'chat.requestQuestion',
  tool: 'chat.requestTool',
};

const TOPIC_BY_WORD: Record<string, RequestTopic> = {
  execute: 'command', edit: 'edit', delete: 'edit', move: 'edit', fetch: 'network', search: 'network', read: 'read', 'switch mode': 'plan',
};

/** ACP says the kind of operation in words: "execute: ls", "Review this edit operation before continuing." */
const ACP_KIND = /^(?:(execute|edit|delete|move|read|fetch|search|think|switch mode|other|operation):\s|Review this (.+?) operation before continuing\.$)/;

/** What a request is about, from its timeline item where one is known, else from its own words. */
export function requestTopic(request: ThreadActionRequestDto, item?: ThreadHistoryItemDto | null): RequestTopic {
  if (request.kind === 'planDecision' || /^(approve plan|implement this plan\?)$/i.test(request.title.trim())) return 'plan';
  if (request.kind === 'requestUserInput') return 'question';
  if (request.operation && request.operation !== 'tool') return request.operation;
  if (/^network: /m.test(request.description ?? '')) return 'network';
  if (item?.kind === 'commandExecution') return 'command';
  if (item?.kind === 'fileChange') return 'edit';
  if (item?.kind === 'fileRead') return 'read';
  if (item?.kind === 'webSearch') return 'network';
  const word = ACP_KIND.exec(request.description ?? '');
  const topic = word && TOPIC_BY_WORD[(word[1] ?? word[2] ?? '').trim()];
  if (topic) return topic;
  if (/^edit files$/i.test(request.title.trim())) return 'edit';
  return 'tool';
}

export function requestTitle(topic: RequestTopic): string {
  return translate(TITLES[topic]);
}

/** The operation itself: a command, or the file or tool the request names. */
export function requestSubject(request: ThreadActionRequestDto): string {
  const question = request.questions[0]?.question.trim();
  return (question || request.title).trim();
}

/** The request's explanation, without words that only repeat its subject. */
export function requestReason(request: ThreadActionRequestDto): string | null {
  const text = request.description?.trim();
  if (!text) return null;
  const kind = ACP_KIND.exec(text);
  if (kind?.[2]) return null;
  const rest = kind ? text.slice(kind[0].length).trim() : text;
  return [request.title, ...request.questions.map((question) => question.question)].some((said) => said.trim() === rest) ? null : rest;
}

/** `other`: its source does not say, and its words are new to us. */
export type OptionTone = 'once' | 'always' | 'reject' | 'other';

/** What choosing an option does; its source says so in the option's description. */
export function optionTone(option: RequestOption, index: number): OptionTone {
  const kind = option.description.trim().toLowerCase();
  if (/^(reject|deny)/.test(kind)) return 'reject';
  if (kind === 'allow always') return 'always';
  if (kind === 'allow once') return 'once';
  if (/^(no\b|reject|deny|cancel|decline)/i.test(option.label.trim())) return 'reject';
  if (index === 0) return 'once';
  const label = option.label.trim();
  return /\b(?:always|don't ask again|for this session|in the future)\b/i.test(label) || LABELS.some(([pattern]) => pattern.test(label)) ? 'always' : 'other';
}

/** Codex's "No, and tell Codex what to do differently" stops the turn and
    expects words; with a field for them the two are one action. */
export const asksForWords = (label: string) => /^no, and tell .+ what to do differently$/i.test(label.trim());

/** The wording harnesses use most, in the reader's language. The label that is
    sent stays the harness's own. */
const LABELS: Array<[RegExp, TranslationKey]> = [
  [/^(yes|yes, proceed|allow|allow once|approve|accept|yes, just this once)$/i, 'chat.optionAllowOnce'],
  [/^(always allow|allow always)$/i, 'chat.optionAllowAlways'],
  [/^(no|reject|deny|decline)$/i, 'chat.denyRequest'],
  [/^no, continue without (running it|these changes|permissions)$/i, 'chat.optionRejectContinue'],
  [/^no, and tell .+ what to do differently$/i, 'chat.optionRejectTell'],
  [/^yes, and don't ask again for this command in this session$/i, 'chat.optionCommandSession'],
  [/^yes, and don't ask again for these files$/i, 'chat.optionFilesSession'],
  [/^yes, (?:and don't ask again this session|(?:grant|and allow) these permissions for this session)$/i, 'chat.optionSession'],
  [/^yes, grant these permissions for this turn$/i, 'chat.optionTurn'],
  [/^yes, and don't ask again for commands that start with `(.+)`$/i, 'chat.optionCommandPrefix'],
  [/^yes, and don't ask again for `(.+)` commands$/i, 'chat.optionCommandNamed'],
  [/^yes, and don't ask again for similar commands$/i, 'chat.optionSimilarCommands'],
  [/^yes, and don't ask again for (.+)$/i, 'chat.optionTool'],
  [/^yes, allow all edits during this session$/i, 'chat.optionEditsSession'],
  [/^yes, (?:and always allow access to|allow reading from) (.+)$/i, 'chat.optionAccess'],
  [/^yes, and allow this host for this conversation$/i, 'chat.optionHostSession'],
  [/^yes, and allow this host in the future$/i, 'chat.optionHostAlways'],
  [/^no, and block this host in the future$/i, 'chat.optionHostBlock'],
  [/^yes, (?:and )?manually approve edits$/i, 'chat.optionPlanManual'],
  [/^yes, and use auto mode$/i, 'chat.optionPlanAuto'],
  [/^yes, and auto-accept edits$/i, 'chat.optionPlanEdits'],
  [/^no, keep planning$/i, 'chat.optionPlanKeep'],
  [/^yes, implement this plan$/i, 'chat.optionPlanImplement'],
];

export function permissionOptionLabel(label: string): string {
  const text = label.replace(/\s*\(recommended\)\s*$/i, '').trim();
  for (const [pattern, key] of LABELS) {
    const match = pattern.exec(text);
    if (match) return translate(key, match[1] ? { value: match[1] } : {});
  }
  return text;
}

/** The timeline item a request is about: harnesses prefix item ids with their turn. */
export function requestItem(
  request: ThreadActionRequestDto,
  items: Iterable<ThreadHistoryItemDto>,
): ThreadHistoryItemDto | null {
  if (!request.itemId) return null;
  for (const item of items) {
    if (item.id === request.itemId || item.id.endsWith(`:${request.itemId}`)) return item;
  }
  return null;
}
