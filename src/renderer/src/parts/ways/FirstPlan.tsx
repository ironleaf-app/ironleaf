// A first plan for a new project, from the finished ones like it: their steps in the order they were really done, each to
// keep, change or leave out. Nothing is made until the project is.

import { useMemo, useState } from 'react';
import { lineOf } from '../../../../shared/capture';
import { howLong } from '../../../../shared/day-hours';
import { dayWords } from '../../../../shared/days';
import { dateOf, isIsoDay, isoOf } from '../../../../shared/hub';
import { fullDay, inWords, joinNames, quote, upper } from '../../../../shared/noticed/say';
import { daysBack, type LikeStep, type PlanLike } from '../../../../shared/project-ways/like';
import { longWords } from '../../../../shared/noticed/finders/took';
import { plural } from '../../../../shared/words';
import type { MenuItem } from '../../components/Menu';
import { WithAi } from '../../desk/kit/doors';
import { Btn, Field, Row, Rows, Switch, Tick } from '../../desk/kit/parts';
import { Fold, Write } from '../../desk/sheets/projects/edit';
import { askedToStop } from '../../lib/errors';
import { showError, toast } from '../../state/store';

export interface FirstStep { what: string; who?: string; when?: string }
const before = (n: number): string => (n < 1 ? 'done last' : `${longWords(n)} before the end`);

export function FirstPlan({ job, like, but, onBut, busy, onBack, onMake }: { job: string; like: PlanLike; but: readonly string[]; onBut(path: string, out: boolean): void; busy: boolean; onBack(): void; onMake(steps: FirstStep[], due: string): void }) {
  const today = isoOf(new Date());
  const [due, setDue] = useState('');
  /** Ticks somebody changed: a shared step is in until it is taken out, one that only one had is out until it is put in. */
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<ReadonlyMap<string, string>>(new Map());
  const [fitted, setFitted] = useState<ReadonlyMap<string, string>>(new Map());
  const [writing, setWriting] = useState('');
  const [same, setSame] = useState(false);
  const [asking, setAsking] = useState(false);
  // Everything ever gone by stays to be ticked again.
  const [known] = useState(() => new Map<string, PlanLike['like'][number]>());
  for (const p of like.like) known.set(p.path, p);

  const all = useMemo(() => [...like.steps, ...like.more], [like]);
  const isIn = (s: LikeStep) => like.steps.includes(s) !== turned.has(s.key);
  const kept = all.filter(isIn);
  const back = useMemo(() => (isIsoDay(due) && due >= today ? daysBack(all.filter((s) => like.steps.includes(s) !== turned.has(s.key)).toSorted((a, b) => (b.before ?? -1) - (a.before ?? -1)), due, today) : null), [due, today, all, like, turned]);
  const words = (s: LikeStep) => said.get(s.key) ?? fitted.get(s.key) ?? s.words;
  const has = all.some((s) => s.always);
  const turn = (s: LikeStep) => setTurned((t) => { const n = new Set(t); if (!n.delete(s.key)) n.add(s.key); return n; });
  const put = (key: string, to: string | null) => { if (to) setSaid((m) => new Map(m).set(key, to)); };
  const asItWas = (key: string) => { setSaid((m) => { const n = new Map(m); n.delete(key); return n; }); setFitted((m) => { const n = new Map(m); n.delete(key); return n; }); };

  const fit = async () => {
    if (asking) return void window.nv.ways.stop();
    setAsking(true);
    try {
      const got = await window.nv.ways.fit(job, all.map((s) => s.words), like.like.map((p) => p.path));
      const next = new Map(Object.entries(got).flatMap(([i, w]) => (all[Number(i)] ? [[all[Number(i)].key, w] as const] : [])));
      setFitted(next);
      toast(next.size ? `${plural(next.size, 'step')} put in words for this job. Each says what it was.` : 'Every step already reads right for this job.');
    } catch (e) {
      if (!askedToStop(e)) showError(e);
    } finally {
      setAsking(false);
    }
  };

  const facts = (s: LikeStep) => {
    const was = fitted.has(s.key) && !said.has(s.key) ? s.words : '';
    const still = !was && !said.has(s.key) ? s.still : undefined;
    return (
      <>
        {s.before !== undefined && <span>{upper(before(s.before))}</span>}
        {s.min ? <span>Took {howLong(s.min)}</span> : s.days ? <span>Took {plural(s.days, 'day')}</span> : null}
        {s.who && <span>{s.who} did it{s.always ? (s.in.length === 2 ? ' both times' : ' each time') : ''}</span>}
        {s.of > 1 && s.in.length < s.of && s.in.length > 1 && <span>In {inWords(s.in.length)} of the {inWords(s.of)}</span>}
        {s.of > 1 && s.in.length === 1 && <span>Only in {s.in[0].name}</span>}
        {still && <span className="x-ways-still">Still says {quote(still)}</span>}
        {was && <span>It was {quote(was, 90)}</span>}
      </>
    );
  };
  const menu = (s: LikeStep) => (): MenuItem[] => [
    { label: 'Change the words', icon: 'pencil', run: () => setWriting(s.key) },
    ...(said.has(s.key) || fitted.has(s.key) ? [{ label: 'The words as they were', icon: 'undo' as const, run: () => asItWas(s.key) }] : []),
  ];
  const row = (s: LikeStep) => {
    const on = isIn(s);
    const day = on ? back?.day.get(s.key) : undefined;
    return (
      <Row
        key={s.key}
        tick={<Tick on={on} name={`${on ? 'Leave out' : 'Keep'} ${words(s)}`} onChange={() => turn(s)} />}
        name={writing === s.key ? <Write value={words(s)} name="The step’s words" onDone={(w) => (setWriting(''), put(s.key, w))} /> : fitted.has(s.key) && !said.has(s.key) ? <span className="x-ways-fitted">{words(s)}</span> : words(s)}
        title={writing === s.key ? undefined : 'Change the words'}
        onOpen={writing === s.key ? undefined : () => setWriting(s.key)}
        facts={facts(s)}
        aside={day && dayWords(dateOf(day))}
        menu={menu(s)}
        data={{ 'data-out': on ? undefined : '' }}
      />
    );
  };

  const from = [...known.values()];
  const make = () => onMake(kept.map((s) => { const day = back?.day.get(s.key); return { what: words(s), ...(same && s.always ? { who: s.who } : {}), ...(day ? { when: lineOf(dateOf(day)) } : {}) }; }), back ? due : '');
  return (
    <form className="d-slip-in" onSubmit={(e) => (e.preventDefault(), make())}>
      <h2>A first plan for {quote(job, 80)}</h2>
      <p className="d-slip-say">
        {from.length === 1 ? `The steps of ${quote(from[0].name, 90)}, the one finished project like it, in the order they were done.` : `What ${joinNames(from.filter((p) => !but.includes(p.path)).map((p) => quote(p.name, 60)))} ${like.like.length > 1 ? 'share' : 'had'}, in the order it was really done.`}
        {' '}Take out what doesn’t belong; press a step to change its words.
      </p>
      {from.length > 1 && (
        <div className="x-ways-from" role="group" aria-label="Which finished projects to go by">
          {from.map((p) => (
            <label key={p.path}>
              <Tick on={!but.includes(p.path)} name={`Go by ${p.name}`} disabled={!but.includes(p.path) && like.like.length < 2} onChange={(on) => onBut(p.path, !on)} />
              <span>{p.name}<small>{[p.days !== null && `${longWords(p.days)}`, p.to && `finished ${fullDay(p.to, today)}`].filter(Boolean).join(', ')}</small></span>
            </label>
          ))}
        </div>
      )}
      <div className="x-ways-set">
        <Field name="When is it due?" help={back?.tight ? `The last ones took ${longWords(back.tight.took)} and there ${back.tight.has === 1 ? 'is' : 'are'} ${longWords(back.tight.has)}, so the days are closer together.` : back ? 'The days are worked back from it.' : 'With a day, each step gets one, worked back from it.'}>
          <input className="d-box" type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        {has && <label className="x-ways-same"><Switch on={same} name="Put the same people on it" onChange={setSame} /><span>Put the same people on what they did every time</span></label>}
      </div>
      <section>
        <header className="x-ways-head">
          <h3 className="d-sub">Its steps</h3><span className="d-count">{kept.length}</span><span className="d-gap" />
          <WithAi><Btn kind="quiet" title="The AI puts the old steps in words for this job. You see what each was" onClick={() => void fit()}>{asking ? 'Stop' : 'Fit the words to this job'}</Btn></WithAi>
        </header>
        <Rows name="Its steps">{like.steps.map(row)}</Rows>
        {like.more.length > 0 && <Fold name="Only one of them had these" n={like.more.length}><Rows name="Only one of them had these">{like.more.map(row)}</Rows></Fold>}
      </section>
      <div className="d-slip-acts">
        <Btn kind="quiet" onClick={onBack}>Back</Btn>
        <Btn kind="main" type="submit" disabled={!kept.length || busy}>Make it with {plural(kept.length, 'step')}</Btn>
      </div>
    </form>
  );
}
