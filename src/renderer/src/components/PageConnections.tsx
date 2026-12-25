// A light addition under a meeting's fields: the people it links to in its words that its attendees field doesn't already
// show, as "Also mentioned" (a second row also called People read as the same field twice). Read from the vault's index in
// the window (src/shared/note-page.ts); nothing is written. A person's own note has its band instead
// (desk/sheets/people/Band.tsx).

import { useMemo } from 'react';
import { isMeetingNote, meetingPeople, mentionedPeople, readType } from '../../../shared/note-page';
import { isPrivatePath } from '../../../shared/private';
import { resolveNote } from '../lib/resolve';
import { useApp } from '../state/store';
import { LinkChip } from './NoteFields';

export function PageConnections({ path, onOpenLink }: { path: string; onOpen(path: string, newTab: boolean): void; onOpenLink(target: string, newTab: boolean): void }) {
  const notes = useApp((s) => s.notes);
  const me = useApp((s) => s.byPath.get(path));

  // Neither its attendees field nor its "also" field, which is this same list written down (item 5).
  const extraPeople = useMemo(() => {
    if (!me || !isMeetingNote(me)) return [];
    const listed = new Set([...meetingPeople(me.props), ...mentionedPeople(me.props)].map((p) => resolveNote(p.target, path) ?? p.target.toLowerCase()));
    const out: string[] = [];
    for (const l of me.links) {
      const p = resolveNote(l.target, path);
      if (!p || listed.has(p) || out.includes(p)) continue;
      if (readType(notes.find((n) => n.path === p)?.props) === 'person') out.push(p);
    }
    return out;
  }, [me, notes, path]);

  if (!extraPeople.length || isPrivatePath(path)) return null;
  return (
    <div className="page-connections">
      <div className="page-people">
        <span className="page-people-label" title="People this meeting names in its words but not in its People field">Also mentioned</span>
        <div className="page-people-chips">
          {extraPeople.map((p) => (
            <LinkChip key={p} link={{ target: p.replace(/\.md$/i, '') }} from={path} onOpen={onOpenLink} />
          ))}
        </div>
      </div>
    </div>
  );
}
