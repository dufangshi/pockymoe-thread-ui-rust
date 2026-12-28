import { describe, expect, it } from 'vitest';

import type { WorkspaceTreeNode } from '../workspaceTree';
import { createWorkspaceExplorerModel } from './workspaceExplorerModel';
import { projectWorkspaceExplorerRows } from './workspaceExplorerProjection';

function node(
  path: string,
  kind: 'file' | 'directory',
  children: WorkspaceTreeNode[] = [],
): WorkspaceTreeNode {
  return {
    id: `workspace:${path}`,
    name: path.split('/').at(-1) || 'workspace',
    path,
    kind,
    children,
    ...(kind === 'directory'
      ? { childrenLoaded: true, hasChildren: children.length > 0 }
      : {}),
  };
}

describe('projectWorkspaceExplorerRows', () => {
  it("leaves out Git's own store, listed or searched, folder or worktree file", () => {
    const unread = { ...node('.git', 'directory'), childrenLoaded: false, hasChildren: true };
    const model = createWorkspaceExplorerModel(node('', 'directory', [
      unread, node('.gitignore', 'file'), node('lib', 'directory', [node('lib/.git', 'file'), node('lib/git.ts', 'file')]),
    ]));
    const listed = projectWorkspaceExplorerRows(model, new Set(['lib']));
    expect(listed.rows.map((row) => row.node.path)).toEqual(['', 'lib', 'lib/git.ts', '.gitignore']);
    expect(listed.rows[1]).toMatchObject({ posInSet: 1, setSize: 2 });
    // It is left out on purpose, so a search over the rest is complete.
    expect(listed.hasUnresolvedDirectories).toBe(false);
    const found = projectWorkspaceExplorerRows(model, new Set(), { filterQuery: 'git', filterMode: 'filter' });
    expect(found.rows.map((row) => row.node.path)).toEqual(['', 'lib', 'lib/git.ts', '.gitignore']);
    expect(found.matchCount).toBe(2);
  });

  it('flattens expanded nodes with directory-first sorting and ARIA positions', () => {
    const model = createWorkspaceExplorerModel(
      node('', 'directory', [
        node('zeta.ts', 'file'),
        node('src', 'directory', [
          node('src/z.ts', 'file'),
          node('src/a.ts', 'file'),
        ]),
        node('alpha.ts', 'file'),
      ]),
    );
    const projection = projectWorkspaceExplorerRows(model, new Set(['src']));

    expect(projection.rows.map((row) => row.node.path)).toEqual([
      '',
      'src',
      'src/a.ts',
      'src/z.ts',
      'alpha.ts',
      'zeta.ts',
    ]);
    expect(projection.rows[1]).toMatchObject({
      depth: 1,
      posInSet: 1,
      setSize: 3,
      expanded: true,
    });
    expect(projection.rows[2]).toMatchObject({
      depth: 2,
      posInSet: 1,
      setSize: 2,
      expanded: undefined,
    });
    expect(projection.indexById.get('workspace:src/z.ts')).toBe(3);
  });

  it('omits descendants of collapsed directories', () => {
    const model = createWorkspaceExplorerModel(
      node('', 'directory', [
        node('src', 'directory', [node('src/index.ts', 'file')]),
      ]),
    );
    const projection = projectWorkspaceExplorerRows(model, new Set());

    expect(projection.rows.map((row) => row.node.path)).toEqual(['', 'src']);
    expect(projection.indexById.has('workspace:src/index.ts')).toBe(false);
  });

  it('filters loaded matches with their ancestors without mutating expansion', () => {
    const model = createWorkspaceExplorerModel(
      node('', 'directory', [
        node('src', 'directory', [
          node('src/components', 'directory', [
            node('src/components/Explorer.tsx', 'file'),
          ]),
          node('src/index.ts', 'file'),
        ]),
        node('README.md', 'file'),
      ]),
    );
    const projection = projectWorkspaceExplorerRows(model, new Set(), {
      filterQuery: 'explorer',
      filterMode: 'filter',
    });

    expect(projection.rows.map((row) => row.node.path)).toEqual([
      '',
      'src',
      'src/components',
      'src/components/Explorer.tsx',
    ]);
    expect(projection.matchCount).toBe(1);
  });

  it('compresses resolved single-directory chains', () => {
    const model = createWorkspaceExplorerModel(
      node('', 'directory', [
        node('src', 'directory', [
          node('src/features', 'directory', [
            node('src/features/explorer', 'directory', [
              node('src/features/explorer/index.ts', 'file'),
            ]),
          ]),
        ]),
      ]),
    );
    const projection = projectWorkspaceExplorerRows(
      model,
      new Set(['src/features/explorer']),
      { compactFolders: true },
    );

    expect(projection.rows.map((row) => row.node.path)).toEqual([
      '',
      'src/features/explorer',
      'src/features/explorer/index.ts',
    ]);
    expect(projection.rows[1]?.compactPathSegments).toEqual([
      'src',
      'features',
      'explorer',
    ]);
  });
});
