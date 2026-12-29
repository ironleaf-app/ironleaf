// Who is carrying too much: a line for everybody with something to do, across every project, and a box for each of the next
// four weeks. The box is what they usually finish in one; what is due fills it, and what won't fit stands out past it. Under
// whoever has too much is what could go to somebody with room. What works it out is src/shared/carrying.ts.

import { useMemo, useState } from 'react';
import { carrying, handings, type Carrier, type Did, type Handing, type Held } from '../../../../../shared/carrying';
import { dueDayWords, midDay } from '../../../../../shared/hub';
import { askLetter, firstName, type Letter as Words } from '../../../../../shared/letters';
import { plainText } from '../../../../../shared/plain-text';
import { doneWords } from '../../../../../shared/tasks';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { openPersonByName } from '../../../state/openRef';
import { getState } from '../../../state/store';
import { dayShort, Who } from '../../kit/figures';
import { Btn, None, Part, Row, Rows, Wait } from '../../kit/parts';
import type { Job, JobsApi } from '../../work/jobs';
import { Letter } from '../../work/Letter';
import { usePast } from '../../work/past';
import { listWords } from '../meeting/say';
import { whoHas } from '../projects/Band';

const DONE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u;
const KEEP = 'nv:theirs';
const LINES = 8;
const HAND = 6;
const readTheirs = (): string[] => { try { return JSON.parse(localStorage.getItem(KEEP) ?? '[]') as string[]; } catch { return []; } };

export interface Carrying {
  of: Carrier[];
  hand: { h: Handing; j: Job }[];
}
/** Null until everything is read, or while there is nobody but the person themselves to say anything of. */
export function useCarrying(api: JobsApi): Carrying | null {
  const past = usePast();
  const { jobs, today } = api;
  return useMemo(() => {
    if (!jobs || !past) return null;
    const ticked = new Map(past.finished.map((f) => [`${f.path}\n${f.words}`, f.iso]));
    // What is kept on somebody's page to say to them is nobody else's to do.
    const between = new Set(getState().notes.filter((n) => n.props?.type === 'person').map((n) => n.path));
    const people = new Set(getState().notes.filter((n) => n.props?.type === 'person').map((n) => n.title.toLowerCase()));
    // "Ola and Dana" is both of them, when both have a page.
    const names = (j: Job): string[] => {
      const who = whoHas(plainText(j.who || ''));
      const each = who.split(/\s*(?:,|&|\+|\/|\band\b)\s*/i).filter(Boolean);
      return each.length > 1 && each.every((n) => people.has(n.toLowerCase())) ? each : [who];
    };
    const held: Held[] = [];
    const did: Did[] = [];
    const by = new Map<string, Job>();
    for (const j of jobs) {
      const whos = names(j);
      if (j.t.done) {
        const day = DONE.exec(j.t.text)?.[1] ?? ticked.get(`${j.t.path}\n${j.t.words}`);
        if (day) for (const who of whos) did.push({ who, day, project: j.t.project });
      } else if (!j.t.someday && !j.t.reminder) {
        by.set(j.t.key, j);
        for (const who of whos) held.push({ key: j.t.key, who, due: j.t.due ?? null, project: j.t.project ?? null, fixed: !!j.t.time || whos.length > 1 || between.has(j.t.path) });
      }
    }
    const of = carrying(held, did, today);
    if (of.filter((c) => c.is !== 'unknown').length < 2) return null;
    const theirs = new Set(readTheirs());
    return { of, hand: handings(of, held.filter((h) => !theirs.has(h.key)), did).flatMap((h) => { const j = by.get(h.key); return j ? [{ h, j }] : []; }) };
  }, [jobs, past, today]);
}

const nameOf = (who: string): string => who || 'You';
/** "about 3 a week", "about one every 2 weeks" */
const paceWords = (pace: number): string => (pace >= 0.75 ? `about ${Math.round(pace) === 1 ? 'one' : Math.round(pace)} a week` : `about one every ${Math.round(1 / pace)} weeks`);
const saysOf = (c: Carrier): string => (c.is === 'over' ? `About ${c.by} too many by ${dayShort(c.until!).replace(' ', '\u00a0')}` : c.is === 'room' ? `Room for about ${c.by} more` : 'About right');
const underOf = (c: Carrier): string => [`${c.due} due`, c.late && `${c.late} late`, `finishes ${paceWords(c.pace!)}`].filter(Boolean).join(', ');

export function CarryingToo({ api, got }: { api: JobsApi; got: Carrying | null }) {
  const [all, setAll] = useState(false);
  const [every, setEvery] = useState(false);
  const [writing, setWriting] = useState<Words | null>(null);
  const [, again] = useState(0);
  if (!got) {
    return api.jobs ? <None title="Too little to go on yet.">Once things are ticked off with whose they were, this shows how much each person usually finishes in a week, beside what they have to do in the next four.</None> : <Wait lines={5} name="Everybody’s weeks" />;
  }
  const known = got.of.filter((c) => c.is !== 'unknown');
  const unknown = got.of.filter((c) => c.is === 'unknown');
  const over = known.filter((c) => c.is === 'over');
  const shown = all ? known : known.slice(0, LINES);
  // Everybody's own usual week is the same box, so what doesn't fit reads alike whether they finish one or ten. It is drawn as
  // far as a week and a quarter over, and torn off there: the number says the rest.
  const BOX = 38;
  const wide = (n: number) => `${(n * BOX).toFixed(1)}%`;
  const give = ({ h, j }: Carrying['hand'][number]) => void api.change([j.t], () => ({ who: h.to }), () => (h.to ? `${h.to} has it.` : 'It is yours.'));
  const leave = (key: string) => {
    localStorage.setItem(KEEP, JSON.stringify([...readTheirs().filter((k) => k !== key), key].slice(-200)));
    again((n) => n + 1);
  };
  const theirs = new Set(readTheirs());
  const words = (j: Job) => plainText(doneWords(j.info.title || j.t.words));
  const could = got.hand.filter((x) => !theirs.has(x.h.key));
  const hand = every ? could : could.slice(0, HAND);
  return (
    <Part name={over.length ? 'Who is carrying too much' : 'Who is carrying what'}>
      <p className="d-said">A box is what somebody usually finishes in a week, going by what was ticked off in the last eight. What is due fills it{over.length ? ', and what won’t fit is red' : ''}.</p>
      <div className="pp-carry" role="table" aria-label="Everybody’s next four weeks">
        <div role="row" className="pp-carry-top">
          <span role="columnheader">Who</span>
          {known[0].weeks.map((w, i) => <span key={w.week} role="columnheader">{i ? `From ${dayShort(w.week)}` : 'This week'}</span>)}
          <span />
        </div>
        {shown.map((c) => (
          <div key={c.who} role="row" data-is={c.is}>
            <span role="rowheader" className="pp-carry-who">
              <Who name={c.who || api.me || 'You'} />
              {c.who ? <button type="button" onClick={(e) => void openPersonByName(c.who, A.whereOf(e))}>{c.who}</button> : <b>You</b>}
            </span>
            {c.weeks.map((w, i) => {
              const [can, has, over] = [w.can / c.pace!, Math.min(w.can, w.on + w.n) / c.pace!, w.over / c.pace!];
              return (
              <span key={w.week} role="cell" className="pp-carry-week" title={`${plural(w.n, 'task')} due${Math.round(w.on) ? `, and about ${Math.round(w.on)} left from the week before` : ''}. ${i ? 'They usually finish' : 'What is left of the week usually holds'} about ${Math.round(w.can * 10) / 10}`}>
                <i style={{ width: wide(can) }} />
                <i data-in style={{ width: wide(has) }} />
                {over >= 0.05 && <i data-over data-long={over > 1.25 || undefined} style={{ left: wide(can), width: wide(Math.min(over, 1.25)) }} />}
                {w.n > 0 && <b style={{ left: wide(can + Math.min(over, 1.25)) }}>{w.n}</b>}
              </span>
              );
            })}
            <span role="cell" className="pp-carry-says"><b>{saysOf(c)}</b><small>{underOf(c)}</small></span>
          </div>
        ))}
      </div>
      {known.length > LINES && <Btn kind="quiet" onClick={() => setAll(!all)}>{all ? 'Fewer' : `All ${known.length}`}</Btn>}
      {api.canEdit && hand.length > 0 && (
        <>
          <h3 className="pp-carry-could">What could go to somebody with room</h3>
          <Rows name="What could go to somebody with room" className="pp-carry-hand">
            {hand.map(({ h, j }) => {
              const project = A.titleOf(h.project);
              const due = midDay(dueDayWords(j.t.due!, api.today));
              const write = () => setWriting(askLetter({ who: h.to, from: h.from, words: words(j), due: due.replace(/^(?=\p{Lu})/u, 'on '), project }));
              return (
                <Row
                  key={h.key}
                  name={words(j)}
                  say={`${h.from ? `${h.from} has` : 'You have'} it, due ${due}. ${h.to ? `${h.to} is on ${project} too and has` : `You are on ${project} too and have`} room.`}
                  always
                  acts={<>
                    {h.to && <Btn kind="quiet" onClick={write}>Ask first</Btn>}
                    <Btn onClick={() => give({ h, j })}>{h.to ? `Give it to ${firstName(h.to)}` : 'Take it on'}</Btn>
                  </>}
                  onOpen={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))}
                  menu={() => [{ label: `Leave it with ${h.from ? firstName(h.from) : 'me'}`, icon: 'close', run: () => leave(h.key) }]}
                />
              );
            })}
          </Rows>
          {could.length > HAND && <Btn kind="quiet" onClick={() => setEvery(!every)}>{every ? 'Fewer' : `All ${could.length}`}</Btn>}
        </>
      )}
      {unknown.length > 0 && <p className="d-said">Too little has been ticked off by {listWords(unknown.slice(0, 4).map((c) => nameOf(c.who)).concat(unknown.length > 4 ? [`${unknown.length - 4} more`] : []))} to know how much {unknown.length === 1 && !unknown[0].who ? 'you finish' : 'they finish'} in a week.</p>}
      {writing && <Letter of={writing} onClose={() => setWriting(null)} />}
    </Part>
  );
}
