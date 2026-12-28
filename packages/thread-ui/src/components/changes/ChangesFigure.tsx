import { GitBranch } from 'lucide-react';
import { translate, useI18n } from '../../i18n';
import { useFileChanges, type FileChanges, type FileChangesLink } from './fileChanges';

function changesLabel(changes: FileChanges) {
  return [
    translate('files.uncommitted', { count: changes.files.size }),
    changes.additions || changes.deletions ? `+${changes.additions} −${changes.deletions}` : '',
  ].filter(Boolean).join(' · ');
}

/** "+11 −1"; a change without lines (a binary file, a new name) counts its files. */
function Figure({ changes }: { changes: FileChanges }) {
  if (!changes.additions && !changes.deletions) return <span className="changes-figure">{translate('files.changedCount', { count: changes.files.size })}</span>;
  return (
    <span className="changes-figure">
      {changes.additions ? <span className="is-add">+{changes.additions}</span> : null}
      {changes.deletions ? <span className="is-remove">−{changes.deletions}</span> : null}
    </span>
  );
}

/**
 * How much the thread's checkout has uncommitted, leading to those changes in the
 * Git panel. Nothing at all while it is clean, is no repository or cannot be read.
 */
export function ChangesButton({ link, tile = false, onOpen }: {
  link: FileChangesLink;
  /** As a tile of a phone's sheet: with its icon, the figure as the name. */
  tile?: boolean;
  onOpen?: () => void;
}) {
  useI18n();
  const changes = useFileChanges(link.source);
  if (!changes?.files.size) return null;
  const label = changesLabel(changes);
  return (
    <button type="button" className={tile ? 'changes-tile' : 'changes-button'} aria-label={label} title={`${label}\n${translate('files.openChanges')}`}
      onClick={() => { onOpen?.(); link.open(); }}>
      {tile ? <GitBranch data-icon="changes" aria-hidden="true" /> : null}
      <Figure changes={changes} />
    </button>
  );
}
