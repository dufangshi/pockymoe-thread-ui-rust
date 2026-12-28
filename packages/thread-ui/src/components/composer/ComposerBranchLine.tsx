import { GitBranch } from 'lucide-react';
import { translate, useI18n } from '../../i18n';
import { MiddleName } from '../copy/MiddleName';

export interface ComposerBranch {
  /** The branch, or a short commit when the checkout is detached. */
  name: string;
  /** The checkout's folder when it is not the workspace's main one. */
  worktree?: string | null | undefined;
  /** Opens the thread's Git panel. */
  onOpen: () => void;
}

/** Where the agent works, quietly between the tools and the model of an open
    desktop composer. It only leads to the Git panel; branches are changed there. */
export function ComposerBranchLine({ branch }: { branch: ComposerBranch }) {
  useI18n();
  const label = branch.worktree
    ? translate('chat.branchLineWorktree', { branch: branch.name, worktree: branch.worktree })
    : translate('chat.branchLine', { branch: branch.name });
  return (
    <button type="button" className="composer-branch-line" aria-label={label} title={label} onClick={branch.onOpen}>
      <GitBranch aria-hidden="true" />
      <MiddleName name={branch.name} className="composer-branch-name" />
      {branch.worktree ? <MiddleName name={branch.worktree} className="composer-branch-worktree" /> : null}
    </button>
  );
}
