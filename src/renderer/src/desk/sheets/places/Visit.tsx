// What another program did when it went through your notes: each note it changed, the ones that lost something first,
// with the very lines that are gone. One can be put back as it was, or have only those lines brought back.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { broughtBack, takenOut, visitSaid, visitsOf, type Visit, type VisitNote } from '../../../../../shared/visits';
import { plural } from '../../../../../shared/words';
import { noticeWhen } from '../../../lib/noticeWhen';
import { putBack } from '../../../parts/story/rewound';
import { tried } from '../../../parts/story/state';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { toast, useApp } from '../../../state/store';
import { bareWords } from '../../../../../shared/plain-text';
import { Btn, Wait } from '../../kit/parts';
import { keep, kept } from '../view/book';
import { called } from './parts';
import { Plainer } from './Plainer';

/** Older than this, a visit is history: Rewind has it. */
const DAYS = 30;
const SEEN = 'nv-visits-seen';
/** A day as it is written in a note, where the year has to stay with it. */
const DAY = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
/** The lines of one note shown before the rest are asked for. */
const LINES = 6;

export const idOf = (v: Visit): string => `visit:${v.at}`;

/** The visits of the last month, newest first; null until they are read. */
export function useVisits(): Visit[] | null {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const revision = useApp((s) => s.revision);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      void window.nv.story.library().then((l) => live && setVisits(l ? visitsOf(l).filter((v) => Date.now() - v.to < DAYS * 864e5) : []), () => live && setVisits([]));
    }, visits ? 1500 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);
  return visits;
}

const heard = new Set<() => void>();
const lastSeen = (): number => kept<number>(SEEN, 0);
/** The newest visit that was looked at or put away, wherever that was done. */
export const useLastSeen = (): number => useSyncExternalStore((fn) => (heard.add(fn), () => void heard.delete(fn)), lastSeen);
export function saw(v: Visit): void {
  if (v.to <= lastSeen()) return;
  keep(SEEN, v.to);
  heard.forEach((fn) => fn());
}

interface Told extends VisitNote {
  now: string;
  gone: string[];
}

/** What each note said before beside what it says today, a few at a time. */
async function read(v: Visit, live: () => boolean): Promise<Told[]> {
  const out: Told[] = [];
  for (let i = 0; i < v.notes.length && live(); i += 8) {
    out.push(...(await Promise.all(v.notes.slice(i, i + 8).map(async (n): Promise<Told> => {
      const [was, now] = await Promise.all([n.before === null ? '' : window.nv.story.read(n.path, n.before).catch(() => ''), docs.readThrough(n.path).catch(() => '')]);
      return { ...n, now, gone: was ? takenOut(was, now) : [] };
    }))));
  }
  return out.sort((a, b) => b.gone.length - a.gone.length || Number(a.made) - Number(b.made) || a.title.localeCompare(b.title));
}

const Line = ({ of }: { of: string }) => <li>{bareWords(of.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '').replace(/^\||\|\s*$/g, '').replace(/\s*\|\s*/g, ' · ')).trim()}</li>;

function OneNote({ of, day, canAct, onDone }: { of: Told; day: string; canAct: boolean; onDone(): void }) {
  const [all, setAll] = useState(false);
  const back = async () => {
    const was = of.now;
    const next = broughtBack(was, of.gone, day);
    if ((await tried(docs.writeThrough(of.path, next, 'rewind'))) === null && docs.text(of.path) === undefined) return;
    onDone();
    toast(`${plural(of.gone.length, 'line')} brought back at the foot of “${called(of.title)}”.`, { label: 'Undo', run: () => void tried(docs.writeThrough(of.path, was, 'rewind')).then(onDone) }, 12_000);
  };
  const shown = all || of.gone.length <= LINES + 1 ? of.gone : of.gone.slice(0, LINES);
  return (
    <section className="pl-change">
      <header className="nv-protected">
        <h3><button type="button" className="d-link" title="Open it as it is now" onClick={(e) => A.openPath(of.path, { where: A.whereOf(e) })}>{called(of.title)}</button></h3>
        <span className="d-gap" />
        {of.before !== null && <Btn kind="quiet" disabled={!canAct} onClick={() => void putBack([{ path: of.path, at: of.before! }], onDone)}>Put it all back as it was</Btn>}
        <Btn disabled={!canAct} onClick={() => void back()}>Bring {of.gone.length === 1 ? 'this line' : 'these lines'} back</Btn>
      </header>
      <ul className="pl-gone" aria-label="Said nowhere in it now">{shown.map((l, i) => <Line key={i} of={l} />)}</ul>
      {shown.length < of.gone.length && <button type="button" className="d-link pl-gone-more" onClick={() => setAll(true)}>{of.gone.length - shown.length} more lines</button>}
    </section>
  );
}

export function VisitLook({ of }: { of: Visit }) {
  const canEdit = useApp((s) => s.canEdit);
  const [told, setTold] = useState<Told[] | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    saw(of);
    void read(of, () => live).then((t) => live && setTold(t));
    return () => {
      live = false;
    };
  }, [of, turn]);
  const again = () => setTurn((n) => n + 1);
  const { lost, kind, made, paths, words } = useMemo(() => ({
    paths: (told ?? []).map((n) => n.path),
    words: (told ?? []).map((n) => ({ path: n.path, was: n.now })),
    lost: (told ?? []).filter((n) => n.gone.length),
    kind: (told ?? []).filter((n) => !n.gone.length && !n.made),
    made: (told ?? []).filter((n) => n.made),
  }), [told]);
  const day = DAY.format(of.at);
  const list = (notes: Told[]) => <ul className="pl-names pl-cols">{notes.map((n) => <li key={n.path}><button type="button" className="d-link" onClick={(e) => A.openPath(n.path, { where: A.whereOf(e) })}>{called(n.title)}</button></li>)}</ul>;
  const lines = lost.reduce((n, x) => n + x.gone.length, 0);
  return (
    <>
      <h2>{visitSaid(of)}</h2>
      <p className="d-facts"><span>{noticeWhen(of.at)}</span></p>
      {!told ? <Wait lines={5} name="Reading what changed" /> : (
        <>
          <p className="d-said pl-said">{lost.length ? `${plural(lines, 'line')} of ${lost.length === 1 ? 'one note is' : `${lost.length} notes are`} said nowhere in ${lost.length === 1 ? 'it' : 'them'} now. The rest was only added to or put another way.` : 'Nothing you had written went missing. It was only added to or put another way.'}</p>
          <Plainer paths={paths} read={words} onDone={again} />
          {lost.map((n) => <OneNote key={n.path} of={n} day={day} canAct={canEdit} onDone={again} />)}
          {kind.length > 0 && <section className="pl-change"><header><h3>Changed, with nothing lost</h3><span className="d-count">{kind.length}</span></header>{list(kind)}</section>}
          {made.length > 0 && <section className="pl-change"><header><h3>New</h3><span className="d-count">{made.length}</span></header>{list(made)}</section>}
        </>
      )}
    </>
  );
}
