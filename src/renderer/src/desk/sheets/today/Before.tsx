// What was done and written on a day, and on the same day in other years.

import { useEffect, useMemo, useState } from 'react';
import type { PastDay } from '../../../../../shared/day-story';
import { longDay, type HubDay, type HubNoteRef } from '../../../../../shared/hub';
import { dailyPageTitle } from '../../../../../shared/notes-list';
import { splitLineIdentity } from '../../../../../shared/one-task';
import type { Finished } from '../../../../../shared/pace';
import { plainText } from '../../../../../shared/plain-text';
import { doneWords } from '../../../../../shared/tasks';
import * as A from '../../../state/actions';
import { Part, Row, Rows } from '../../kit/parts';
import { Some } from '../projects/edit';

/** A note by the name it goes by: "Thursday 10 December", "Harbour Street planning". */
const named = (title: string) => dailyPageTitle(title) || title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '');
/** Where one was: its project or its note; nothing for the day's own note, on its own day. */
function whereOf(f: Finished): string {
  const title = A.titleOf(f.project ?? f.path);
  return title === f.iso ? '' : named(title);
}

/** Tasks ticked, each with whose it was and the project or the note it was in. */
export function Done({ of, name, limit }: { of: readonly Finished[]; name: string; limit?: number }) {
  if (!of.length) return null;
  return (
    <Part name={name} count={of.length}>
      <Some of={of} name={name} limit={limit}>
        {(f) => {
          const { owner } = splitLineIdentity(f.words);
          const facts = [whereOf(f), owner && plainText(owner)].filter(Boolean);
          return <Row key={`${f.path}:${f.words}`} name={doneWords(f.words)} facts={facts.length ? facts.map((x) => <span key={x}>{x}</span>) : undefined} onOpen={(e) => A.openPath(f.path, { where: A.whereOf(e) })} />;
        }}
      </Some>
    </Part>
  );
}

/** What was done lately, day by day, the last first. */
export function DoneLately({ finished, today }: { finished: readonly Finished[]; today: string }) {
  const days = useMemo(() => {
    const by = new Map<string, Finished[]>();
    for (const f of finished) by.set(f.iso, [...(by.get(f.iso) ?? []), f]);
    return [...by].sort(([a], [b]) => b.localeCompare(a)).slice(0, 7);
  }, [finished]);
  return days.length ? <>{days.map(([iso, of]) => <Done key={iso} of={of} name={iso === today ? 'Done today' : `Done ${longDay(iso, today).replace(/ \d.*/, '')}`} limit={12} />)}</> : <p className="d-said">Nothing has been ticked lately.</p>;
}

function NoteList({ name, notes, all }: { name: string; notes: readonly HubNoteRef[]; all: number }) {
  if (!notes.length) return null;
  return (
    <Part name={name} count={all || undefined}>
      <Rows name={name}>{notes.map((n) => <Row key={n.path} name={named(n.title)} onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })} />)}</Rows>
    </Part>
  );
}
export function Written({ hub, only }: { hub: HubDay; only?: 'made' | 'changed' }) {
  return (
    <>
      {only !== 'changed' && <NoteList name="Made" notes={hub.made} all={hub.counts.made} />}
      {only !== 'made' && <NoteList name="Changed" notes={hub.changed} all={hub.counts.changed} />}
      {!only && <NoteList name="Saved" notes={hub.saved} all={hub.counts.saved} />}
      {!only && <NoteList name="Names this day" notes={hub.linked} all={hub.counts.linked} />}
    </>
  );
}

export function OnThisDay({ day }: { day: string }) {
  const [days, setDays] = useState<PastDay[]>([]);
  useEffect(() => {
    let live = true;
    setDays([]);
    const t = setTimeout(() => void window.nv.dayStory.past(day).then((d) => live && setDays(d), () => undefined), 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [day]);
  if (!days.length) return null;
  return (
    <Part name="On this day">
      <Rows name="On this day">
        {days.map((d) => (
          <Row key={d.key} name={d.label} say={d.daily?.line || d.items.map((i) => doneWords(named(i.title))).join(', ') || d.summary} onOpen={(e) => (d.daily ? A.openPath(d.daily.path, { where: A.whereOf(e) }) : A.openDay(d.iso, A.whereOf(e)))} />
        ))}
      </Rows>
    </Part>
  );
}
