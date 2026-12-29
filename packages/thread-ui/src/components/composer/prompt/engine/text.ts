import type { TextRange } from './types';

export interface TextChange {
  readonly start: number;
  readonly removedEnd: number;
  readonly insertedEnd: number;
}

const isHighSurrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

export const collapsedAt = (offset: number): TextRange => ({ start: offset, end: offset });

export const isCollapsed = (range: TextRange): boolean => range.start === range.end;

export function isSameRange(first: TextRange, second: TextRange | null): boolean {
  return second !== null && first.start === second.start && first.end === second.end;
}

export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

export function spliceText(text: string, range: TextRange, insertion: string): string {
  return text.slice(0, range.start) + insertion + text.slice(range.end);
}

export function findChange(before: string, after: string): TextChange {
  const sharedLength = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < sharedLength && before.charCodeAt(prefix) === after.charCodeAt(prefix)) {
    prefix += 1;
  }
  if (prefix > 0 && isHighSurrogate(before.charCodeAt(prefix - 1))) prefix -= 1;

  let suffix = 0;
  while (
    suffix < sharedLength - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  if (suffix > 0 && isLowSurrogate(before.charCodeAt(before.length - suffix))) suffix -= 1;

  return {
    start: prefix,
    removedEnd: before.length - suffix,
    insertedEnd: after.length - suffix,
  };
}

export function mapOffset(change: TextChange, offset: number): number {
  if (offset <= change.start) return offset;
  if (offset >= change.removedEnd) return offset + change.insertedEnd - change.removedEnd;
  return change.insertedEnd;
}

export function mapRange(change: TextChange, range: TextRange): TextRange {
  return { start: mapOffset(change, range.start), end: mapOffset(change, range.end) };
}
