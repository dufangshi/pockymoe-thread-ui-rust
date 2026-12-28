import { useEffect, useRef } from 'react';
import { translate, useI18n } from '../../i18n';
import { MiddleName } from '../copy/MiddleName';
import { workspaceFileIcon } from '../graph-workspace/explorer/WorkspaceExplorerRow';
import { ComposerMenuSurface } from './ComposerMenuSurface';
import { matchedNameRanges, mentionDirectory, mentionFileName, type ComposerFileMatch } from './fileMentions';

export const mentionOptionId = (listId: string, index: number) => `${listId}-${index}`;

/** The files a typed `@` offers. Focus stays in the prompt, which names the
    active row (`aria-activedescendant`). */
export function ComposerMentionList({ id, files, query, active, menuClassName, menuItemClassName, onActive, onPick }: {
  id: string;
  files: ComposerFileMatch[];
  query: string;
  active: number;
  menuClassName: string;
  menuItemClassName: string;
  onActive: (index: number) => void;
  onPick: (path: string) => void;
}) {
  useI18n();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active, files]);
  return (
    <div className="composer-mention-anchor">
      {/* The surface stands on the composer's frame; nothing opens it but typing. */}
      <span data-composer-menu-trigger="true" hidden />
      <ComposerMenuSurface align="start" anchorSelector=".thread-graph-composer-shell" className={`${menuClassName} composer-mention-surface rounded-2xl border bg-stone-900/72 shadow-2xl shadow-stone-950/20`}>
        <div ref={list} id={id} role="listbox" aria-label={translate('chat.mentionFiles')} className="composer-mention-list">
          {files.map((file, index) => {
            const name = mentionFileName(file.path);
            const directory = mentionDirectory(file.path);
            return (
              <div key={file.path} id={mentionOptionId(id, index)} role="option" aria-selected={index === active} aria-label={file.path}
                data-active={index === active || undefined} className={`${menuItemClassName} composer-mention-row`}
                // The prompt keeps focus and its caret through the press.
                onMouseDown={event => event.preventDefault()}
                onMouseMove={() => { if (index !== active) onActive(index); }}
                onClick={() => onPick(file.path)}>
                {workspaceFileIcon(name)}
                <MiddleName name={name} className="composer-mention-name" ranges={matchedNameRanges(name, query)} />
                {directory ? <MiddleName name={directory} className="composer-mention-directory" /> : null}
              </div>
            );
          })}
        </div>
      </ComposerMenuSurface>
    </div>
  );
}
