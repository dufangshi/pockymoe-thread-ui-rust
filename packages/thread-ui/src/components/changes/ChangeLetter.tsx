import { CHANGE_LETTER, type FileChange } from './fileChanges';

/** A changed file's letter in its colour. Decorative: the row says the change in words. */
export function ChangeLetter({ change, letter }: { change: FileChange; letter?: string | undefined }) {
  return <span className="change-letter" data-change={change} aria-hidden="true">{letter ?? CHANGE_LETTER[change]}</span>;
}
