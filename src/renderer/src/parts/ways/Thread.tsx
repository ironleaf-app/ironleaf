// One thread pulled: a step at the top, and under it all that hangs from it, each at its own day. Slipped a week, whatever
// has no room to stay is drawn in pencil where it would have to go.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { addDays, daysApart } from '../../../../shared/hub';
import { inWords, midDay, plural, quote, shortDay, upper } from '../../../../shared/noticed/say';
import { longWords } from '../../../../shared/noticed/finders/took';
import { askOf } from '../../../../shared/project-ways/asks';
import { threadCounts, type Hung, type Thread } from '../../../../shared/project-ways/thread';
import { monthsAlong, useWidth } from '../../desk/kit/figures';
import { Btn, Pick, PickOne, Slip, Word } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { openPersonByName } from '../../state/openRef';
import { showError, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import { changesFor, pencilIn } from './pencil';

/** What a week's slip comes to, said in one go. */
function says(t: Thread): string {
  const c = threadCounts(t);
  const top = t.of[0];
  const first = c.steps ? `${upper(inWords(c.steps))} ${c.steps === 1 ? 'step hangs' : 'steps hang'} from it.` : 'No other step waits on it.';
  if (!top.day) return `${first} It has no day, so nothing can be said about what a slip would move.`;
  const room = t.stay ? ` The other${t.stay === 1 ? '' : ` ${inWords(t.stay)}`} ${t.stay === 1 ? 'has' : 'have'} room to stay where ${t.stay === 1 ? 'it is' : 'they are'}.` : '';
  const end = c.past === null ? '' : ` It would run ${longWords(c.past)} past ${t.of.find((h) => h.is === 'end' && h.to) ? 'the day it is due' : 'a key date'}.`;
  return `${first} A week’s slip ${c.moves ? `would move ${c.moves === 1 ? 'one of them' : c.moves === c.steps ? 'every one of them' : `${inWords(c.moves)} of them`}` : c.steps ? 'moves none of them' : 'moves nothing else'}.${c.moves ? room : ''}${end}`;
}
/** The room before the first day, for the word Today. */
const EDGE = 26;
const KIND: Partial<Record<Hung['is'], string>> = { date: 'Key date', meeting: 'Meeting' };

/** Everything at its own day, left to right, its words beside it. */
function Drawing({ t, slip, go, person }: { t: Thread; slip: boolean; go(path: string, line?: number): void; person(name: string): void }) {
  const [box, width] = useWidth<HTMLOListElement>();
  const days = t.of.flatMap((h) => [h.day, h.to].filter((d): d is string => !!d));
  const lo = addDays([t.today, ...days].sort()[0], -1);
  const long = Math.max(21, daysApart(lo, [t.today, ...days].sort().at(-1)!) + 1);
  // The marks have the first part of the width, so the last of them still has room for its words after it.
  const track = Math.max(120, width - Math.max(300, width * 0.42));
  const along = (iso: string) => EDGE + (daysApart(lo, iso) / long) * (track - EDGE);
  const at = new Map<string, { row: number; x: number; to: number | null }>();
  t.of.forEach((h, row) => {
    const up = at.get(h.from);
    const least = up ? up.x + 20 : EDGE;
    const x = Math.max(least, h.day ? along(h.day) : least);
    at.set(h.key, { row, x, to: h.to && h.day ? Math.max(x + 14, along(h.to)) : null });
  });
  const months = width ? monthsAlong(lo, long, track - EDGE, t.today).map((m) => ({ ...m, x: EDGE + m.at * (track - EDGE) })) : [];
  const now = along(t.today);
  return (
    <div className="x-thread">
      <div className="x-thread-days" aria-hidden="true">
        {months.map((m) => <span key={m.at} style={{ left: m.x }}>{m.words}</span>)}
        <b style={{ left: now }}>Today</b>
      </div>
      <ol ref={box} aria-label={`What hangs from ${t.of[0].words}, by day`}>
        {width > 0 && <li className="x-thread-now" aria-hidden="true" style={{ left: now }} />}
        {width > 0 && t.of.map((h, i) => {
          const me = at.get(h.key)!;
          const up = at.get(h.from);
          const moved = slip && me.to !== null;
          const late = !!h.day && h.day < t.today;
          return (
            <li key={h.key} data-is={h.is} data-top={!i || undefined} data-late={late || undefined} data-moved={moved || undefined} style={{ '--at': `${me.x}px`, '--to': `${me.to ?? me.x}px`, '--up': `${up?.x ?? 0}px`, '--words': `${(moved ? me.to! : me.x) + 22}px` } as CSSProperties}>
              {/* A line down from what it hangs from, past whatever lies between. */}
              {ups(t.of, i).map((k) => <i key={k} className="x-thread-by" data-on={k === h.from || undefined} data-last={last(t.of, k) === i || undefined} style={{ left: at.get(k)!.x }} aria-hidden="true" />)}
              {last(t.of, h.key) > i && <i className="x-thread-by" data-first aria-hidden="true" />}
              {up && <i className="x-thread-in" aria-hidden="true" />}
              <i className="x-thread-mark" aria-hidden="true" />
              {moved && <><i className="x-thread-far" aria-hidden="true" /><i className="x-thread-mark" data-pencil aria-hidden="true" /></>}
              <div>
                <p>
                  <button type="button" className="g-press" title="Open it where it is written" onClick={() => go(h.path, h.line)}><b>{h.words}</b></button>
                  <span className="x-thread-day">
                    {h.day ? <span data-was={moved || undefined}>{shortDay(h.day, t.today)}</span> : <span>No day</span>}
                    {moved && <em>{h.is === 'step' ? shortDay(h.to!, t.today) : `${upper(longWords(daysApart(h.day!, h.to!)))} over`}</em>}
                  </span>
                </p>
                <small>
                  {KIND[h.is] && <span>{KIND[h.is]}</span>}
                  {h.project && <span>In {h.project}</span>}
                  {h.why === 'part' && <span>Done when its parts are</span>}
                  {h.who && <span><Word title={`Open ${h.who}`} onClick={() => person(h.who)}>{h.who}</Word></span>}
                  {h.money.map((m) => <span key={`${m.path}${m.line}`}><Word title={`Where ${m.title} says it`} onClick={() => go(m.path, m.line)}>{m.said}</Word>{m.path === h.path && m.line === h.line ? '' : ` for the ${m.words}`}</span>)}
                  {h.letters.map((l) => <span key={l.path}>Letter <Word title={l.words} onClick={() => go(l.path, l.line)}>{l.title}</Word>{l.day ? `, ${midDay(shortDay(l.day, t.today))}` : ''}</span>)}
                </small>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
/** The things above row `i` whose line down is still running there: the nearest last. */
function ups(of: readonly Hung[], i: number): string[] {
  const out: string[] = [];
  for (const h of of.slice(0, i)) if (last(of, h.key) >= i) out.push(h.key);
  return out;
}
const last = (of: readonly Hung[], key: string): number => of.findLastIndex((h) => h.from === key);

export function ThreadSlip({ with: given, onClose }: SlipOf) {
  const [t, setT] = useState(given as Thread);
  const [slip, setSlip] = useState(false);
  const top = t.of[0];
  const moves = useMemo(() => t.of.filter((h) => h.is === 'step' && h.to && !h.project), [t]);
  const go = (path: string, line?: number) => { onClose(); void (line === undefined ? A.openPath(path, { where: 'current' }) : A.openAtLine(path, line, 'current')); };
  const person = (name: string) => { onClose(); void openPersonByName(name, 'current'); };
  const pull = (key: string) => void window.nv.noticed.ask<Thread | null>('thread', askOf(t.path, key)).then((v) => v && setT(v), showError);
  // The plan changed underneath: the drawing is of the plan as it is.
  const revision = useApp((s) => s.revision);
  const drawn = useRef(revision);
  useEffect(() => { if (drawn.current !== revision) (drawn.current = revision, pull(top.key)); });
  const pencil = async () => { if (await pencilIn(t.path, 'A week’s slip', (plan) => changesFor(plan, moves.map((h) => ({ what: h.words, day: h.to! }))))) onClose(); };
  return (
    <Slip name="Pull one thread" className="x-ways-wide" onClose={onClose}>
      <div className="d-slip-in">
        <h2>What hangs from {quote(top.words, 120)}</h2>
        <p className="d-slip-say">{says(t)}</p>
        <div className="x-ways-bar">
          {top.day && <PickOne name="Which days to show" value={slip ? 'slip' : 'plan'} onChange={(v) => setSlip(v === 'slip')} of={[{ id: 'plan', label: 'As planned' }, { id: 'slip', label: 'If it slips a week' }]} />}
          <span className="d-gap" />
          {t.others.length > 0 && <Pick name="Pull another step" menu={() => t.others.map((o) => ({ label: o.words, hint: plural(o.n, 'thing'), run: () => pull(o.key) }))}>Pull another step</Pick>}
        </div>
        <Drawing t={t} slip={slip} go={go} person={person} />
        {t.people.length > 0 && (
          <section className="x-thread-who">
            <h3 className="d-sub">Who would need to know</h3>
            <ul>{t.people.map((p) => <li key={p.name}><Word title={`Open ${p.name}`} onClick={() => person(p.name)}>{p.name}</Word> <span>{p.why}</span></li>)}</ul>
          </section>
        )}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {slip && moves.length > 0 && <Btn kind="main" title="Lays the later days on the plan in pencil. Nothing is written until you keep it" onClick={() => void pencil()}>Try it in pencil</Btn>}
        </div>
      </div>
    </Slip>
  );
}
