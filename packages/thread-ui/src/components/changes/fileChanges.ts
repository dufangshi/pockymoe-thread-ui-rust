import { createContext, useContext, useSyncExternalStore } from 'react';
import { normalizeFileSystemPath } from '../workspacePaths';

/** What a file's uncommitted change is, as Git tells it. */
export type FileChange = 'untracked' | 'added' | 'modified' | 'deleted' | 'renamed' | 'copied' | 'conflicted' | 'typeChanged' | 'changed';

/** The one letter each change has, in the Git panel, a diff's heading and the file tree. */
export const CHANGE_LETTER: Record<FileChange, string> = {
  untracked: 'U',
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  copied: 'C',
  conflicted: '!',
  typeChanged: 'T',
  changed: '•',
};

/** The uncommitted changes of the repository a thread works in. */
export interface FileChanges {
  /** The checkout's folder. */
  root: string;
  /** Changed files by absolute path. */
  files: ReadonlyMap<string, FileChange>;
  /** Folders with changed files somewhere inside, by absolute path. */
  folders: ReadonlyMap<string, number>;
  additions: number;
  deletions: number;
}

/** Read by the host, once per thread, and shared by everything that shows it. */
export interface FileChangesSource {
  subscribe(listener: () => void): () => void;
  /** Null when there is nothing to tell: no repository, no access, not read yet. */
  get(): FileChanges | null;
}

export function buildFileChanges(root: string, entries: Iterable<{ path: string; change: FileChange }>, additions = 0, deletions = 0): FileChanges {
  const base = normalizeFileSystemPath(root).replace(/\/+$/, '');
  const files = new Map<string, FileChange>();
  const folders = new Map<string, number>();
  for (const { path, change } of entries) {
    const file = `${base}/${path.replace(/\/+$/, '')}`;
    files.set(file, change);
    for (let end = file.lastIndexOf('/'); end > base.length; end = file.lastIndexOf('/', end - 1)) {
      const folder = file.slice(0, end);
      folders.set(folder, (folders.get(folder) ?? 0) + 1);
    }
  }
  return { root: base, files, folders, additions, deletions };
}

/** A path as `FileChanges` names it: absolute, from the folder it is relative to. */
export function changePath(path: string, root: string) {
  const name = normalizeFileSystemPath(path);
  return name.startsWith('/') || /^[a-z]:\//i.test(name) ? name : `${normalizeFileSystemPath(root).replace(/\/+$/, '')}/${name.replace(/^\.\//, '')}`;
}

export interface FileChangesLink {
  source: FileChangesSource;
  /** Shows the uncommitted changes, at one file when given its absolute path. */
  open(path?: string): void;
}

export const FileChangesContext = createContext<FileChangesSource | null>(null);

const never = () => () => {};
const nothing = () => null;
/** The nearest source's changes, or those of the one given. */
export function useFileChanges(given?: FileChangesSource | null): FileChanges | null {
  const nearest = useContext(FileChangesContext);
  const source = given === undefined ? nearest : given;
  return useSyncExternalStore(source?.subscribe ?? never, source?.get ?? nothing, nothing);
}
