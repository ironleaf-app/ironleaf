// A day's own note: the day in words (the file keeps its date) and what came of it in one sentence, above what is
// written there. At its foot, what happened that day in the order it happened, and what the same day held before
// (shared/day-story.ts).

import { useEffect, useMemo, useState } from 'react';
import { STORY_KINDS, STORY_WORDS, type DayStory, type PastDay, type StoryItem, type StoryKind } from '../../../../../shared/day-story';
import { dailyPageTitle } from '../../../../../shared/notes-list';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { useApp } from '../../../state/store';
import { Btn, Part, PickOne, Row, Rows } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import { dayWords, plainLine } from '../../words';

const DID: Record<StoryKind, string> = { wrote: 'Written', met: 'Met', made: 'New note', ticked: 'Done', changed: 'Changed', saved: 'Saved', named: 'Names this day' };
const SHOWN = 6;

/** The day in a daily note's name, when it is one. */
const dayOf = (title: string): string => /^(\d{4}-\d{2}-\d{2})/.exec(title.trim())?.[1] ?? '';

/** Read once, and again a moment after the notes change (typing saves often). */
function useDay<T>(read: (iso: string) => Promise<T>, iso: string): T | null {
  const revision = useApp((s) => s.revision);
  const [got, setGot] = useState<{ iso: string; value: T } | null>(null);
  useEffect(() => {
    let here = true;
    const t = setTimeout(() => iso && void read(iso).then((value) => here && setGot({ iso, value }), () => undefined), got?.iso === iso ? 900 : 50);
    return () => {
      here = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, revision]);
  return got?.iso === iso ? got.value : null;
}
const story = (iso: string) => window.nv.dayStory.get(iso);
const past = (iso: string) => window.nv.dayStory.past(iso);

const timeOf = (i: StoryItem): string => {
  const d = i.at === undefined ? null : new Date(i.at);
  return !d ? i.time ?? '' : Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
};

export function DayHead({ title }: { title: string }) {
  const words = dailyPageTitle(title);
  const got = useDay<DayStory>(story, dayOf(title));
  return words ? <><h1 className="d-title n-title">{words}</h1>{got?.summary && <p className="d-lede">{got.summary}</p>}</> : null;
}

export function DayFoot({ title }: { title: string }) {
  const iso = dayOf(title);
  const got = useDay<DayStory>(story, iso);
  const before = useDay<PastDay[]>(past, iso);
  const [only, setOnly] = useState<StoryKind | 'all'>('all');
  const [every, setEvery] = useState(false);
  // The note itself is the page you are on, so it is left out of its own day.
  const items = useMemo(() => (got?.items ?? []).filter((i) => i.kind !== 'wrote'), [got]);
  const kinds = STORY_KINDS.filter((k) => items.some((i) => i.kind === k));
  const now = only !== 'all' && kinds.includes(only) ? only : 'all';
  const shown = now === 'all' ? items : items.filter((i) => i.kind === now);
  return (
    <>
      {items.length > 0 && (
        <Part name="What happened" acts={shown.length > SHOWN && <Btn kind="quiet" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'The first few' : `All ${shown.length}`}</Btn>}>
          {kinds.length > 1 && items.length > SHOWN && <PickOne<StoryKind | 'all'> name="What to show" value={now} onChange={setOnly} of={[{ id: 'all', label: 'Everything' }, ...kinds.map((k) => ({ id: k, label: STORY_WORDS[k].label, count: items.filter((i) => i.kind === k).length }))]} />}
          <Rows name="What happened">
            {(every ? shown : shown.slice(0, SHOWN)).map((i) => {
              const name = saidTitle(i.title);
              return <Row key={`${i.kind}\n${i.path}\n${i.words ?? ''}`} name={i.kind === 'ticked' && i.words ? plainLine(i.words) : name} facts={<><span>{DID[i.kind]}</span>{i.kind === 'ticked' && i.words && <span>{name}</span>}{!!i.people?.length && <span>with {i.people.join(', ')}</span>}</>} aside={timeOf(i)} onOpen={(e) => A.openPath(i.path, { where: A.whereOf(e), line: i.line })} menu={() => fileMenu(i.path)} />;
            })}
          </Rows>
        </Part>
      )}
      {!!before?.length && (
        <Part name="On this day before">
          <Rows name="On this day before">
            {before.map((d) => {
              const to = d.daily?.path ?? d.items[0]?.path;
              return <Row key={d.key} name={d.label} say={d.daily?.line ? plainLine(d.daily.line) : d.summary} facts={d.items.length > 0 && d.items.map((i) => <span key={`${i.kind}\n${i.path}`}>{saidTitle(i.title)}</span>)} aside={dayWords(d.iso)} onOpen={to ? (e) => A.openPath(to, { where: A.whereOf(e) }) : undefined} menu={() => d.items.map((i) => ({ label: `Open ${saidTitle(i.title)}`, run: () => A.openPath(i.path) }))} />;
            })}
          </Rows>
        </Part>
      )}
    </>
  );
}
