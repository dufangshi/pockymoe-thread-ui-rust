import { expect, it } from 'vitest';
import { buildFileChanges, changePath } from './fileChanges';

it('names changed files and every folder above them by absolute path, up to the repository', () => {
  const changes = buildFileChanges('/repo/', [
    { path: 'src/a/one.ts', change: 'modified' }, { path: 'src/two.ts', change: 'untracked' }, { path: 'README.md', change: 'deleted' },
  ], 4, 2);
  expect([...changes.files]).toEqual([['/repo/src/a/one.ts', 'modified'], ['/repo/src/two.ts', 'untracked'], ['/repo/README.md', 'deleted']]);
  expect([...changes.folders]).toEqual([['/repo/src/a', 1], ['/repo/src', 2]]);
  expect(changes).toMatchObject({ additions: 4, deletions: 2 });
});

it('matches paths written relative to a folder of the repository, or absolute, on either system', () => {
  expect(changePath('a/one.ts', '/repo/src')).toBe('/repo/src/a/one.ts');
  expect(changePath('./one.ts', '/repo/src/')).toBe('/repo/src/one.ts');
  expect(changePath('/repo/src/one.ts', '/elsewhere')).toBe('/repo/src/one.ts');
  expect(changePath('C:\\repo\\one.ts', '/elsewhere')).toBe('C:/repo/one.ts');
});
