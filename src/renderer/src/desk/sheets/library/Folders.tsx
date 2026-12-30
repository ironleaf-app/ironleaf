// The folders inside the one on the page: pressed, each opens in its place.

import { useMemo } from 'react';
import { rowTime } from '../../../../../shared/note-shelf';
import { type NoteListRow, shortWhen } from '../../../../../shared/notes-list';
import { plural } from '../../../../../shared/words';
import { Icon } from '../../../components/Icon';
import { openMenu } from '../../../components/Menu';
import { openNotesFolder } from '../../../state/noteTypes';
import { folderMenu } from './Shelves';

export function Folders({ rows, within, into }: { rows: readonly NoteListRow[]; within: string; into(folder: string): void }) {
  const folders = useMemo(() => {
    const inside = new Map<string, { n: number; at: number }>();
    for (const r of rows) {
      const rest = r.path.slice(within.length + 1);
      if (!rest.includes('/')) continue;
      const name = rest.slice(0, rest.indexOf('/'));
      const had = inside.get(name) ?? { n: 0, at: 0 };
      inside.set(name, { n: had.n + 1, at: Math.max(had.at, rowTime(r)) });
    }
    return [...inside].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [rows, within]);
  // A folder to each note is how they are kept, not a way to find one: the list has them all.
  if (!folders.length || (folders.length > 3 && folders.every(([, { n }]) => n === 1))) return null;
  return (
    <nav className="lb-folders" aria-label="Folders">
      {folders.map(([name, { n, at }]) => {
        const path = `${within}/${name}`;
        return (
          <button key={name} type="button" onClick={(e) => (e.ctrlKey || e.metaKey ? openNotesFolder(path, 'beside') : into(path))} onAuxClick={(e) => e.button === 1 && openNotesFolder(path, 'beside')} onContextMenu={(e) => (e.preventDefault(), openMenu(e, folderMenu(path, into)))}>
            <Icon name="folder" size={18} />
            <b>{name}</b>
            <span>{plural(n, 'note')}, {shortWhen(at)}</span>
          </button>
        );
      })}
    </nav>
  );
}
