import { describe, expect, it } from 'vitest';
import type { ThreadHistoryItemDto } from '@pockymoe/shared';
import { composeQuotedPrompt, quotePlaceholder } from './promptQuotes';
import { promptHistoryFromTurns, recallablePrompt } from './promptHistory';

const user = (text: string, extra: Partial<ThreadHistoryItemDto> = {}) => ({ id: text, kind: 'userMessage', text, ...extra }) as ThreadHistoryItemDto;
const turn = (...items: ThreadHistoryItemDto[]) => ({ items });

describe('recallablePrompt', () => {
  it('drops the marks of pictures and files', () => {
    expect(recallablePrompt('look at [PHOTO /a/b.png] and fix it')).toBe('look at and fix it');
    expect(recallablePrompt('[PHOTO /a/b.png]\nfix the header')).toBe('fix the header');
    expect(recallablePrompt('[FILE /a/report.pdf]')).toBe('');
  });

  it('gives back only the words of a prompt that quoted something', () => {
    const quotes = new Map([[quotePlaceholder(1), { text: 'an earlier answer', role: 'agent' as const }]]);
    const sent = composeQuotedPrompt(`explain ${quotePlaceholder(1)} again`, quotes as never);
    expect(sent).toContain('an earlier answer');
    expect(recallablePrompt(sent)).toBe('explain again');
  });

  it('keeps ordinary brackets', () => {
    expect(recallablePrompt('say [QUOTE 1] literally')).toBe('say [QUOTE 1] literally');
    expect(recallablePrompt('a[0] = b[1]')).toBe('a[0] = b[1]');
  });
});

describe('promptHistoryFromTurns', () => {
  it('lists the reader\'s own prompts, oldest first, one entry for a repeated one', () => {
    expect(promptHistoryFromTurns([
      turn(user('one'), user('added while it worked')),
      turn({ id: 'a', kind: 'agentMessage', text: 'answer' } as ThreadHistoryItemDto, user('two')),
      turn(user('two')),
      turn(user('[PHOTO /x.png]')),
    ])).toEqual(['one', 'added while it worked', 'two']);
  });

  it('leaves out other people, shortened copies and what the system wrote', () => {
    const turns = [
      turn(user('from a guest', { sender: { userId: 'guest', username: 'Guest' } } as never)),
      turn(user('only the start of', { hasDeferredDetail: true } as never)),
      turn(user('mine')),
    ];
    expect(promptHistoryFromTurns(turns)).toEqual(['mine']);
    expect(promptHistoryFromTurns(turns, 'guest')).toEqual(['from a guest']);
  });
});
