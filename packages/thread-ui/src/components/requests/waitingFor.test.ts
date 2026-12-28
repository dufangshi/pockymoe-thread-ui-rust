import { afterEach, describe, expect, it } from 'vitest';
import type { ThreadPendingRequestDto } from '@pockymoe/shared';
import { setLocale } from '../../i18n';
import { decidableInList, pendingRequestOf, waitingLine } from './waitingFor';

afterEach(() => setLocale('en', false));
const pending = (over: Partial<ThreadPendingRequestDto> = {}): ThreadPendingRequestDto => ({
  count: 1, kind: 'permissionRequest', createdAt: '2026-12-28T10:00:00Z', id: 'r', operation: 'command', subject: 'npm install', ...over,
});

describe('what a list says a thread waits for', () => {
  it('names the operation or the question', () => {
    setLocale('zh-CN', false);
    expect(waitingLine(pending())).toBe('等你批准：npm install');
    expect(waitingLine(pending({ kind: 'requestUserInput', operation: null, subject: '用哪个数据库？' }))).toBe('等你回答：用哪个数据库？');
    expect(waitingLine(pending({ operation: 'plan', subject: 'Ready to code?' }))).toBe('等你看计划');
    // An older device says only that it waits.
    expect(waitingLine(pending({ id: null, subject: null, operation: null }))).toBe('等待你');
  });
  it('decides only on a harmless command that it shows whole', () => {
    expect(decidableInList(pending())).toBe(true);
    for (const over of [{ truncated: true }, { count: 2 }, { operation: 'edit' as const }, { kind: 'requestUserInput' as const }, { subject: 'git push -f' }, { id: null }]) {
      expect(decidableInList(pending(over))).toBe(false);
    }
  });
  it('is the same line for an open thread', () => {
    const request = { id: 'r', kind: 'permissionRequest' as const, title: 'ls', description: null, turnId: null, itemId: null, createdAt: '', operation: 'command' as const,
      questions: [{ id: 'p', header: '', question: 'ls\nrm -rf /', isOther: false, isSecret: false, options: [] }] };
    expect(pendingRequestOf([request])).toMatchObject({ count: 1, subject: 'ls rm -rf /', truncated: true, operation: 'command' });
    expect(pendingRequestOf([])).toBeNull();
  });
});
