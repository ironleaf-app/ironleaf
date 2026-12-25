// How each bookmark stands: a project by how far along it is, a note by what is still to do in it, a folder by how much it
// holds, a search by how much it finds, a file by its size.

import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { kindIdOf } from '../../../../../shared/note-shelf';
import { type NoteListRow, shortWhen } from '../../../../../shared/notes-list';
import { todayDay } from '../../../../../shared/timeline';
import { plural } from '../../../../../shared/words';
import { fileIcon, Icon, type IconName } from '../../../components/Icon';
import { sizeWords } from '../../../lib/projectLook';
import * as A from '../../../state/actions';
import type { Bookmark } from '../../../state/bookmarks';
import { useApp } from '../../../state/store';
import { useJobs } from '../../work/jobs';
import { useNoteRows } from '../../work/notes';
import { useKeptApart } from '../library/apart';
import { useKinds } from '../library/kinds';
import { sayOf, whenOf } from '../library/List';
import { useWords } from '../library/words';
import { called } from '../places/parts';
import { dayOfCard, Far, nextOf, standOf } from '../projects/bits';
import { isLate, useCards } from '../projects/cards';

export type Kept = Exclude<Bookmark, { type: 'group' }>;
export const pathOf = (b: Kept): string | null => ('path' in b ? b.path : null);
export const fileName = (p: string): string => called(A.titleOf(p));
export const nameOf = (b: Kept): string => b.title || (b.type === 'search' ? b.query : b.type === 'heading' ? b.heading : fileName(b.path));

export interface Standing {
  /** What it is, drawn: a project's own ring, or a kind's icon. */
  lead: ReactNode;
  say?: string;
  /** Its folders. */
  where?: string;
  how?: string;
  late?: boolean;
  /** When it last changed (ms), and in words. */
  changed?: number;
  when?: string;
}

const NOWHERE: ReadonlyMap<string, string> = new Map();
/** How many notes say what each search looks for. */
function useFound(all: readonly Kept[]): ReadonlyMap<string, number> {
  const [found, setFound] = useState<ReadonlyMap<string, number>>(new Map());
  const revision = useApp((s) => s.revision);
  const words = all.flatMap((b) => (b.type === 'search' ? [b.query] : [])).join('\n');
  useEffect(() => {
    if (!words) return;
    let live = true;
    void Promise.all(words.split('\n').map(async (q) => [q, (await window.nv.index.search(q)).filter((h) => !h.meaning).length] as const)).then((sums) => live && setFound(new Map(sums)), () => undefined);
    return () => void (live = false);
  }, [words, revision]);
  return found;
}

export function useStands(all: readonly Kept[]): (b: Kept) => Standing {
  const listed = useNoteRows();
  const apart = useKeptApart();
  const rows = useMemo<NoteListRow[]>(() => [...listed, ...apart], [listed, apart]);
  const files = useApp((s) => s.files);
  const kinds = useKinds();
  const cards = useCards();
  const { jobs } = useJobs();
  const found = useFound(all);
  const byPath = useMemo(() => new Map(rows.map((r) => [r.path, r])), [rows]);
  const sizes = useMemo(() => new Map(files.map((f) => [f.rel, f])), [files]);
  useWords(useMemo(() => all.flatMap((b) => (b.type === 'file' && byPath.has(b.path) ? [byPath.get(b.path)!] : [])), [all, byPath]));
  const today = todayDay();
  const draw = (icon: IconName, name: string) => <span className="bk-lead" title={name}><Icon name={icon} size={17} /></span>;
  const folders = (path: string) => path.split('/').slice(0, -1);
  const note = (r: NoteListRow): Standing => {
    const kind = kinds(kindIdOf(r));
    const changed = { changed: r.mtime, when: whenOf(r) };
    const card = cards?.find((c) => c.path === r.path);
    if (card) {
      const day = dayOfCard(card, today);
      const how = [standOf(card, today).words, day && !day.late && `due ${day.words.replace(/^Due /, '')}`].filter(Boolean).join(', ');
      const next = nextOf(card);
      // A project has a folder of its own name, which says nothing more.
      const where = folders(r.path).filter((f, i, of) => i < of.length - 1 || f !== A.titleOf(r.path));
      return { lead: <span className="bk-lead"><Far c={card} today={today} size={24} /></span>, say: next ? `Next: ${next}` : undefined, where: where.join(' / '), how: day?.late ? day.words : how, late: day?.late, ...changed };
    }
    const open = (jobs ?? []).filter((j) => j.t.path === r.path);
    const late = open.filter(isLate).length;
    return { lead: draw(kind.icon, kind.one), say: sayOf(r, NOWHERE) || undefined, where: folders(r.path).join(' / '), how: open.length ? `${open.length} to do${late ? `, ${late} late` : ''}` : undefined, late: late > 0, ...changed };
  };
  return (b) => {
    if (b.type === 'search') return { lead: draw('search', 'A search'), how: found.has(b.query) ? plural(found.get(b.query)!, 'note') : undefined };
    if (b.type === 'folder') {
      const within = rows.filter((r) => r.path.startsWith(`${b.path}/`));
      const changed = within.length ? Math.max(...within.map((r) => r.mtime)) : undefined;
      return { lead: draw('folder', 'A folder'), where: folders(b.path).join(' / '), how: plural(within.length, 'note'), changed, when: changed === undefined ? undefined : shortWhen(changed) };
    }
    const r = byPath.get(b.path);
    if (b.type === 'heading') return { lead: draw('heading', 'A heading'), say: `In ${fileName(b.path)}`, where: folders(b.path).join(' / '), changed: r?.mtime, when: r && whenOf(r) };
    if (r) return note(r);
    const file = sizes.get(b.path);
    return { lead: draw(fileIcon(b.path), A.nameOf(b.path)), where: folders(b.path).join(' / '), how: file?.size ? sizeWords(file.size) : undefined, changed: file?.mtime, when: file && shortWhen(file.mtime) };
  };
}
