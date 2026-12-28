import type { TranslationKey } from '../../i18n';

/** What a command does that cannot be taken back. */
export type CommandDanger = 'delete' | 'discard' | 'publish' | 'remote' | 'system';

export const DANGER_TEXT: Record<CommandDanger, TranslationKey> = {
  delete: 'chat.dangerDelete',
  discard: 'chat.dangerDiscard',
  publish: 'chat.dangerPublish',
  remote: 'chat.dangerRemote',
  system: 'chat.dangerSystem',
};

/** Output that a build makes again: removing it loses nothing. */
const REBUILT = /^(?:\.\/)?(?:[\w@.-]+\/)*(?:node_modules|dist|build|out|target|coverage|\.cache|\.next|\.turbo|\.vite|__pycache__|\.pytest_cache|\*\.log|\*\.tmp)\/?\*?$/;

/** Where a command starts: at the beginning, or after another one. */
const START = String.raw`(?:^|[;&|(\n]|\b(?:sudo|then|do|xargs|env|time|nohup)\s)\s*(?:sudo\s+)?`;
const at = (rest: string, flags = 'i') => new RegExp(START + rest, flags);

const RULES: Array<[CommandDanger, RegExp]> = [
  ['remote', /\b(?:curl|wget)\b[^\n;]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/i],
  ['remote', /\b(?:ba|z)?sh\b\s+(?:-c\s+)?["']?(?:<\(|\$\()\s*(?:curl|wget)\b/i],
  ['delete', /\bfind\b[^\n;|]*\s-delete\b/i],
  ['delete', at(String.raw`(?:shred|mkfs(?:\.\w+)?|wipefs)\b`)],
  ['delete', at(String.raw`dd\b[^\n;|]*\bof=/dev/`)],
  ['delete', /\b(?:drop\s+(?:table|database|schema)|truncate\s+table)\b/i],
  ['delete', /\bdelete\s+from\s+[\w."`]+\s*(?:;|["']|$)/i],
  ['delete', at(String.raw`(?:terraform|tofu)\s+(?:destroy|apply\b[^\n;|]*-auto-approve)\b`)],
  ['delete', at(String.raw`(?:kubectl|helm)\s+(?:delete|uninstall)\b`)],
  ['delete', at(String.raw`docker\s+(?:volume\s+(?:rm|prune)|system\s+prune|compose\s+down\b[^\n;|]*\s(?:-v|--volumes)\b)`)],
  ['delete', at(String.raw`gh\s+(?:repo|release)\s+delete\b`)],
  ['discard', at(String.raw`git\b[^\n;|&]*\spush\b[^\n;|&]*\s(?:--force(?:-with-lease)?\b|-[a-z]*f\b|\+\S)`)],
  ['discard', at(String.raw`git\b[^\n;|&]*\sreset\b[^\n;|&]*\s--hard\b`)],
  ['discard', at(String.raw`git\b[^\n;|&]*\sclean\b[^\n;|&]*\s-[a-z]*f`)],
  ['discard', at(String.raw`git\b[^\n;|&]*\s(?:checkout|restore)\b[^\n;|&]*\s(?:--\s+)?\.(?:\s|$)`)],
  ['discard', at(String.raw`git\b[^\n;|&]*\s(?:stash\s+(?:drop|clear)|branch\b[^\n;|&]*\s-D)\b`, '')],
  ['publish', at(String.raw`(?:npm|pnpm|yarn|cargo|bun|poetry|twine)\s+(?:npm\s+)?(?:publish|upload)\b(?![^\n;|&]*--dry-run)`)],
  ['publish', at(String.raw`(?:gh\s+release\s+create|docker\s+push|gem\s+push)\b`)],
  ['system', at(String.raw`(?:shutdown|reboot|poweroff|halt)\b`)],
  ['system', at(String.raw`ch(?:mod|own)\b[^\n;|&]*\s-[a-z]*R[a-z]*\b[^\n;|&]*\s/(?:\s|$|etc|usr|var|home)`, '')],
  ['system', /\bkill(?:all)?\s+-(?:9|KILL)\s+-1\b/],
];

/** `rm -r` of anything a build would not make again. */
function removes(command: string): boolean {
  const pattern = at(String.raw`rm\s+([^\n;|&)]*)`, 'gi');
  for (const [, rest] of command.matchAll(pattern)) {
    const words = rest!.trim().split(/\s+/).filter(Boolean);
    if (!words.some((word) => /^-[a-z]*r/i.test(word) || word === '--recursive')) continue;
    if (words.some((word) => !word.startsWith('-') && !/^\d?>/.test(word) && !REBUILT.test(word.replace(/^["']|["']$/g, '')))) return true;
  }
  return false;
}

/** Why a command deserves a second look before it runs, or null. A hint for the
    reader, not a safeguard: a command can hide what it does. */
export function commandDanger(command: string): CommandDanger | null {
  if (removes(command)) return 'delete';
  return RULES.find(([, pattern]) => pattern.test(command))?.[0] ?? null;
}
