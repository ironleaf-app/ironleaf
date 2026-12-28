// Private notes, while it is open: a list that is searched here and nowhere else. They open as sheets like any note.

import { useEffect, useMemo, useState } from 'react';
import type { PrivateEntry } from '../../../../../shared/types';
import { prompt } from '../../../components/Dialogs';
import { whenAgo } from '../../../lib/projectLook';
import * as A from '../../../state/actions';
import { reloadPrivateList } from '../../../state/private';
import { showError, useApp } from '../../../state/store';
import { Btn, Part, Row, Rows } from '../../kit/parts';

export async function newPrivateNote(): Promise<void> {
  const name = await prompt('New private note', { ok: 'Make it', placeholder: 'Its name' });
  if (!name) return;
  try {
    const path = await window.nv.private.create('', name);
    await reloadPrivateList();
    A.openPath(path, { where: 'tab' });
  } catch (err) {
    showError(err);
  }
}

export function PrivateNotes({ notes, find }: { notes: PrivateEntry[]; find: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [hits, setHits] = useState<{ path: string; line: string }[] | null>(null);
  useEffect(() => {
    if (!find.trim()) return setHits(null);
    const t = setTimeout(() => void window.nv.private.search(find).then(setHits, showError), 180);
    return () => clearTimeout(t);
  }, [find]);
  const shown = useMemo(() => notes.filter((n) => !hits || hits.some((h) => h.path === n.path)).sort((a, b) => b.modified - a.modified), [notes, hits]);
  return (
    <Part name="Private notes" count={hits ? `${shown.length} of ${notes.length}` : notes.length} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => void newPrivateNote()}>New note</Btn>}>
      <Rows name="Private notes">
        {shown.map((n) => {
          const inside = n.path.replace(/^Private notes\//i, '').replace(/\.md$/i, '').split('/');
          return (
            <Row
              key={n.path}
              name={inside.pop()}
              say={hits?.find((h) => h.path === n.path)?.line || undefined}
              facts={inside.length ? inside.join(' / ') : undefined}
              aside={whenAgo(n.modified)}
              onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })}
              menu={() => [
                { label: 'Open beside', icon: 'splitRight', run: () => A.openPath(n.path, { where: 'tab' }) },
                { label: 'Rename', icon: 'edit', disabled: !canEdit, run: () => void A.askRename(n.path) },
                { separator: true },
                { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(n.path) },
              ]}
            />
          );
        })}
      </Rows>
      {!shown.length && <p className="d-said">{notes.length ? 'No private note has those words.' : 'None yet. They open like any note and save as you type, and only this page can find them.'}</p>}
    </Part>
  );
}
