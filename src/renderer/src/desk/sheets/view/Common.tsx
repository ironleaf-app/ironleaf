// What the notes of a kind have in common, drawn at the top of their page: how far each has come, how many stand where, a
// number they all have, and the days ahead. A line or a bar narrows the page to what it counts; a name opens its note.

import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { fitOnLine } from '../../../../../shared/area-sums';
import { type FarOne, type InCommon, inCommon, type Stage, standsAt } from '../../../../../shared/in-common';
import { weekStart } from '../../../../../shared/note-shelf';
import { longDay } from '../../../../../shared/hub';
import { isoDay, readDay, todayDay } from '../../../../../shared/timeline';
import { FIELD_TAGS, movedDate, propWords, valueOf, type ViewRow } from '../../../../../shared/views';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { fileMenu } from '../../../state/menus';
import { useAllNoteTypes } from '../../../state/noteTypes';
import { setProp } from '../../../state/savedViews';
import { useApp } from '../../../state/store';
import { moneyText } from '../../../views/workspace/recordParts';
import { Bars, Dates, farWords, Lines, Run, type Sum, type Tone, useWidth } from '../../kit/figures';
import { Btn, Pick } from '../../kit/parts';
import { saidTitle } from '../../work/notes';
import { keep, kept } from './book';

type Which = 'all' | 'over' | 'late' | 'soon' | 'week' | 'quiet';
/** What the page is narrowed to: a number at the top, a line of the count, or a step of the measure. */
export type Only = { by: Which } | { by: 'stage'; key: string; id: string } | { by: 'step'; id: string };
const ALL: Only = { by: 'all' };
const FEW = 6;
const DUE = /^(due|by|deadline|next_due|rego_due)$/i;
const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export interface Common {
  /** Nothing to draw and nothing to count. */
  none: boolean;
  sums: Sum<Which>[];
  only: Only;
  setOnly(next: Only): void;
  fits(r: ViewRow): boolean;
  /** Where they all stand and which comes next, as the page's sentence: "All on track. The next is due Fri 12 Feb." */
  says: string;
  /** "with status exploring": what it is narrowed to, inside a sentence. */
  said: string;
  band: ReactNode;
}

const wrote = (path: string, key: string, value: string) => void setProp(path, key, value);

/** `type`: the kind they are. What was chosen to count them by is remembered for it. */
export function useCommon({ rows, words: [one, many], type, label = propWords, write = wrote }: { rows: readonly ViewRow[]; words: [string, string]; type: string; label?(key: string): string; write?(path: string, key: string, value: string): void }): Common {
  const canEdit = useApp((s) => s.canEdit);
  const fields = useAllNoteTypes().find((t) => t.id === type)?.fields;
  const orderOf = useCallback((key: string) => fields?.find((f) => f.key.toLowerCase() === key.toLowerCase())?.options ?? [], [fields]);
  const [asked, setAsked] = useState<{ stage?: string; measure?: string }>({});
  useEffect(() => (setAsked(kept(`nv-common-${type}`, {})), setOnly(ALL)), [type]);
  const [only, setOnly] = useState<Only>(ALL);
  const today = todayDay();
  const c = useMemo(() => inCommon(rows, isoDay(today), { ...asked, orderOf, money: moneyText }), [rows, today, asked, orderOf]);
  const ask = (patch: typeof asked) => {
    const next = { ...asked, ...patch };
    setAsked(next);
    keep(`nv-common-${type}`, next);
    setOnly(ALL);
  };
  const monday = useMemo(() => weekStart(new Date()), [rows]);
  // Only where they are worked through: a thing that is just kept is never quiet.
  const quiet = useMemo(() => new Set(type !== 'project' && (c.over.size || c.stages.some((k) => /^(status|stage|state|phase)$/i.test(k))) ? rows.filter((r) => !c.over.has(r.path) && r.mtime < monday - 30 * 86_400_000).map((r) => r.path) : []), [c, rows, monday, type]);
  const fits = (r: ViewRow): boolean => {
    switch (only.by) {
      case 'all': return true;
      case 'week': return r.mtime >= monday;
      case 'quiet': return quiet.has(r.path);
      case 'stage': return standsAt(r, only.key, only.id);
      case 'step': return !!c.measure?.of.find((s) => s.id === only.id)?.paths.includes(r.path);
      default: return c[only.by].has(r.path);
    }
  };
  const runsOut = !!c.dates?.runsOut;
  const all: { id: Which; n: number; label: string; tone?: 'late' | 'soon' }[] = [
    { id: 'all', n: rows.length, label: rows.length === 1 ? one : many },
    { id: 'late', n: c.late.size, label: runsOut ? 'run out' : 'late', tone: 'late' },
    { id: 'soon', n: c.soon.size, label: runsOut ? 'run out in 30 days' : c.dates && DUE.test(c.dates.key) ? 'due in 30 days' : 'in the next 30 days', tone: 'soon' },
    { id: 'week', n: rows.filter((r) => r.mtime >= monday).length, label: 'changed this week' },
    { id: 'quiet', n: quiet.size, label: 'quiet for a month' },
    { id: 'over', n: c.over.size, label: 'finished' },
  ];
  const sums = all.filter((s) => s.n > 0 && (s.id === 'all' || s.n < rows.length));
  const wordFor = (of: InCommon['stage'] | InCommon['measure'], id: string) => of?.of.find((x) => x.id === id)?.label ?? id;
  const said = (): string => {
    if (only.by === 'stage') {
      const word = wordFor(c.stage?.key === only.key ? c.stage : c.also, only.id);
      return only.key === FIELD_TAGS ? `tagged ${word}` : only.id ? `${small(label(only.key))} ${small(word)}` : `with no ${small(label(only.key))}`;
    }
    return only.by === 'step' ? `${small(label(c.measure?.key ?? ''))} ${wordFor(c.measure, only.id)}` : all.find((s) => s.id === only.by)!.label;
  };
  const next = c.dates?.of.find((d) => !d.late);
  const says = [c.alike && `All ${small(c.alike)}.`, next && `The next ${c.dates!.runsOut ? 'runs out' : DUE.test(c.dates!.key) ? 'is due' : 'is'} ${next.iso === isoDay(today) ? 'today' : `on ${longDay(next.iso, isoDay(today))}`}.`].filter(Boolean).join(' ');
  const none = !c.stage && !c.measure && !c.far.length && (c.dates?.of.length ?? 0) < 2;
  return {
    none, says, sums, only, setOnly, fits, said: only.by === 'all' ? '' : said(),
    band: none ? null : <Band c={c} only={only} setOnly={setOnly} ask={ask} label={label} many={many} today={today} onMove={canEdit && c.dates ? (path, iso) => write(path, c.dates!.key, movedDate(valueOf(rows.find((r) => r.path === path)!, c.dates!.key), iso)) : undefined} />,
  };
}

function Band({ c, only, setOnly, ask, label, many, today, onMove }: { c: InCommon; only: Only; setOnly(next: Only): void; ask(patch: { stage?: string; measure?: string }): void; label(key: string): string; many: string; today: number; onMove?(path: string, iso: string): void }) {
  const [whole, setWhole] = useState(false);
  const press = (next: Only & { id: string }) => setOnly('id' in only && only.by === next.by && only.id === next.id && (only.by !== 'stage' || next.by !== 'stage' || only.key === next.key) ? ALL : next);
  const head = (name: string, words: string, of: readonly string[], now: string, choose: (key: string) => void) =>
    of.length > 1 ? <Pick name={name} menu={(): MenuItem[] => of.map((k) => ({ label: label(k), checked: k === now, run: () => choose(k) }))}>{words}</Pick> : words;
  const { stage, measure, far, dates } = c;
  // The second count has a place of its own, or stands under a first that is much shorter than what is beside it.
  const under = !!measure?.each && !far.length && !!stage && measure.of.length - stage.of.length > 2;
  const also = far.length || (measure && !under) ? null : c.also;
  const byWords = (key: string) => (key === FIELD_TAGS ? 'By tag' : `By ${small(label(key))}`);
  const lines = ({ key, of }: Stage, most = of.length) => (
    <Lines name={byWords(key)} value={only.by === 'stage' && only.key === key ? only.id : '\0'} onPick={(id) => press({ by: 'stage', key, id })} of={of.slice(0, most).map((s) => ({ id: s.id, name: s.label, n: s.n, say: String(s.n), tone: s.tone }))} />
  );
  // As tall as the lines it stands beside.
  const tall = Math.max(118, (stage?.of.length ?? 0) * 36 - 36);
  const money = (n: number) => (measure?.money ? moneyText(n).replace(/\.00$/, '') : n.toLocaleString('en-AU'));
  const most = under ? Math.max(2, measure!.of.length - stage!.of.length - 1) : Math.max(4, stage?.of.length ?? 0);
  const another = also && <><h2>{byWords(also.key)}{also.of.length > most && <button type="button" className="d-link" onClick={() => setWhole(!whole)}>{whole ? 'Fewer' : `All ${also.of.length}`}</button>}</h2>{lines(also, whole ? undefined : most)}</>;
  const top: ReactNode[] = [
    far.length > 0 && <Far key="far" of={far} />,
    stage && (
      <div key="stage">
        <h2>{head('Count them by', byWords(stage.key), c.stages, stage.key, (key) => ask({ stage: key }))}</h2>
        {lines(stage)}
        {under && another}
      </div>
    ),
    also && !under && <div key="also">{another}</div>,
    measure && (
      <div key="measure">
        <h2>{head('Measure them by', label(measure.key), c.measures, measure.key, (key) => ask({ measure: key }))}{measure.money && measure.each && <span>{money(measure.total)} in all</span>}</h2>
        {measure.each ? (
          <Lines name={label(measure.key)} onPick={(path) => A.openPath(path)} of={measure.of.map((b) => ({ id: b.id, name: saidTitle(b.label), n: Math.max(0, b.n), say: money(b.n) }))} />
        ) : (
          <Bars name={label(measure.key)} value={only.by === 'step' ? only.id : '\0'} onPick={(id) => press({ by: 'step', id })} say={(n) => `${n} ${n === 1 ? 'note' : 'notes'}`} of={measure.of} height={tall} />
        )}
      </div>
    ),
  ].filter(Boolean);
  const days = dates && dates.of.length > 1 && <Ahead key="days" dates={dates} today={today} onMove={onMove} />;
  return (
    <section className="rc-band" aria-label={`What these ${many} have in common`}>
      {top.length > 0 && <div className="rc-band-top">{top}{top.length === 1 && days}</div>}
      {top.length !== 1 && days}
    </section>
  );
}

const SAYS: [RegExp, string][] = [[/^(due|by|deadline|next_due|rego_due)$/i, 'When they are due'], [/^(renews|renewal)$/i, 'When they renew'], [/^(expires|valid_until|warranty|until)$/i, 'When they run out'], [/^follow_up$/i, 'To follow up'], [/./, 'What is coming']];

/** The days ahead that can be read on one line; the rest are said to be there. */
function Ahead({ dates, today, onMove }: { dates: NonNullable<InCommon['dates']>; today: number; onMove?(path: string, iso: string): void }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const all = dates.of.map((d) => ({ id: d.path, path: d.path, iso: d.iso, name: saidTitle(d.title), is: d.late ? ('late' as const) : ('next' as const) }));
  // What ran out long ago would press everything still to come into a corner: the number at the top has it.
  const near = all.filter((d) => readDay(d.iso)! >= today - 28);
  const shown = width ? fitOnLine(near, today, width) : [];
  const more = all.length - shown.length;
  if (near.length < 2) return null;
  const name = SAYS.find(([key]) => key.test(dates.key))![1];
  return (
    <div>
      <h2>{name}{more > 0 && shown.length > 0 && <span>{more} more, not on the line</span>}</h2>
      <div ref={box} className="rc-band-line">{shown.length > 0 && <Dates of={shown} today={isoDay(today)} name={name} onOpen={(path) => A.openPath(path)} onMove={onMove} />}</div>
    </div>
  );
}

/** What is furthest behind comes first; without a last day, the least done. */
const behind = (f: FarOne) => (f.due === null ? f.part - 1 : f.part - f.due);
const toneOf = (f: FarOne, today: string): Tone => (f.by && f.by < today && f.part < 1 ? 'bad' : f.due !== null && f.due - f.part > 0.1 ? 'warn' : 'ok');

function Far({ of }: { of: readonly FarOne[] }) {
  const [whole, setWhole] = useState(false);
  const today = isoDay(todayDay());
  const all = of.toSorted((a, b) => behind(a) - behind(b));
  return (
    <div>
      <h2>How far each has come</h2>
      <ul className="rc-far">
        {(whole ? all : all.slice(0, FEW)).map((f) => (
          <li key={f.path} onContextMenu={(e) => (e.preventDefault(), openMenu(e, fileMenu(f.path)))}>
            <button type="button" onClick={(e) => A.openPath(f.path, { where: A.whereOf(e) })}>{saidTitle(f.title)}</button>
            <Run part={f.part} due={f.due} tone={toneOf(f, today)} name={farWords(f.part, f.due)} />
            <span>{f.say}</span>
          </li>
        ))}
      </ul>
      {all.length > FEW && !whole && <Btn kind="quiet" onClick={() => setWhole(true)}>All {all.length}</Btn>}
    </div>
  );
}
