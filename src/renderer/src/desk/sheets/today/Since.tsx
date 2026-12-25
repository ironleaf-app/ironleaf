// What changed since yesterday, project by project: what was said of it, what was finished and which notes were written in.
// The documents brought up to date go with them.

import { addDays, isoOf } from '../../../../../shared/hub';
import type { Finished } from '../../../../../shared/pace';
import { plainText } from '../../../../../shared/plain-text';
import type { ChangeGroup, TodayData } from '../../../../../shared/today';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { clockOf } from '../../kit/figures';
import { Part, Row } from '../../kit/parts';
import { factWords } from '../../words';
import { bare, listWords } from '../meeting/say';
import { Some } from '../projects/edit';
import { minuteOf } from './useDay';

interface Changed {
  key: string;
  name: string;
  path: string;
  say?: string;
  did: number;
  files: number;
  /** When (ms). An update knows only its day. */
  at: number;
  timed: boolean;
}

function changedOf(data: TodayData, finished: readonly Finished[]): Changed[] {
  const from = addDays(data.date, -1);
  const did = new Map<string, number>();
  for (const f of finished) if (f.project && f.iso >= from) did.set(f.project, (did.get(f.project) ?? 0) + 1);
  const groups = data.changed.map((g: ChangeGroup): Changed => {
    const updates = g.lines.filter((l) => l.kind === 'update').map((l) => factWords(plainText(l.what)).replace(/[.\s]+$/, ''));
    const notes = [...new Set(g.lines.filter((l) => l.kind !== 'update').map((l) => bare(l.what)))];
    const written = notes.length ? `Written in ${listWords(notes.length > 3 ? [...notes.slice(0, 2), `${notes.length - 2} more`] : notes)}` : '';
    const latest = g.lines.reduce((a, b) => (b.at > a.at ? b : a));
    return { key: g.id, name: g.projectName, path: g.project, say: [...updates.slice(0, 2), written].filter(Boolean).join('. '), did: did.get(g.project) ?? 0, files: g.files, at: latest.at, timed: latest.kind !== 'update' };
  });
  const docs = data.docs.map((d): Changed => ({ key: d.path, name: d.name, path: d.path, say: d.change ? factWords(d.change.replace(/^\d{4}-\d{2}-\d{2}\s*[:—–-]?\s+/, '')) : d.about, did: 0, files: 0, at: d.mtime, timed: true }));
  return [...groups, ...docs].sort((a, b) => b.at - a.at);
}

export function Since({ data, finished }: { data: TodayData | null; finished: readonly Finished[] }) {
  const all = data ? changedOf(data, finished) : [];
  if (!all.length) return null;
  const when = (c: Changed) => (isoOf(c.at) !== data!.date ? 'Yesterday' : c.timed ? clockOf(minuteOf(c.at)) : 'Today');
  return (
    <Part name="Since yesterday">
      <Some of={all} limit={5} name="Since yesterday">
        {(c) => (
          <Row
            key={c.key}
            name={c.name}
            say={c.say || undefined}
            facts={c.did || c.files ? <>{c.did > 0 && <span>{plural(c.did, 'task')} done</span>}{c.files > 0 && <span>{plural(c.files, 'file')} changed</span>}</> : undefined}
            aside={when(c)}
            onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
          />
        )}
      </Some>
    </Part>
  );
}
