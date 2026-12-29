// Figures drawn in ink: each says how something is going with a shape, so a page can be read at a glance, and most of
// them can be pressed. What the ink means is in docs/DESIGN.md, part 7: solid is done, a hatch is what should be done by
// now and isn't, an outline is still to come. Styles in css/figures.css, the sums in src/shared/pace.ts.

import { apart } from './apart';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { briefly } from './words';
import { memberTone, personInitials } from '../../../../shared/biz-team-helpers';
import { freeTimes, howLong, namesUnder, sideBySide } from '../../../../shared/day-hours';
import { addDays, dateOf, daysApart, dueDayWords, isoOf, longDay, weekOf } from '../../../../shared/hub';
import { farOff } from '../../../../shared/pack-dates';
import type { Finished, WeekSum } from '../../../../shared/pace';
import { Icon, type IconName } from '../../components/Icon';
import { openMenu, type MenuItem } from '../../components/Menu';

export type Tone = 'ok' | 'warn' | 'bad' | 'none';
const vars = (v: Record<`--${string}`, string | number>) => v as CSSProperties;
/** "25 Dec" */
export const dayShort = (iso: string) => dateOf(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
/** The same, with its year once it is far enough off to be taken for this one. */
const dayYear = (iso: string, today: string) => `${dayShort(iso)}${iso.slice(0, 4) !== today.slice(0, 4) && Math.abs(daysApart(today, iso)) > 200 ? ` ${iso.slice(0, 4)}` : ''}`;
/** "9:30 am", "1 pm", from minutes past midnight. */
export const clockOf = (min: number) => `${Math.floor(min / 60) % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} ${min < 720 ? 'am' : 'pm'}`;

let pen: CanvasRenderingContext2D | null = null;
/** How wide words are in a font ("550 14px Besley"), without drawing them. */
export function wideAs(words: string, font: string): number {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return words.length * 8;
  pen.font = font;
  return Math.ceil(pen.measureText(words).width);
}

/** How wide something is, as it changes: in its own pixels, so a page drawn small measures as one drawn full size. */
export function useWidth<T extends Element>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth((el as Element & { offsetWidth?: number }).offsetWidth ?? el.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

// ── The numbers a page is about ──

export interface Sum<T extends string> {
  id: T;
  n: ReactNode;
  label: ReactNode;
  tone?: 'late' | 'soon';
  /** A small figure at its right. */
  draw?: ReactNode;
  title?: string;
}
/** Ruled like the foot of a ledger. Each is a way in: pressed, the page shows just those (`value`), or goes there. A row
 *  of noughts says nothing, so it waits until there is something to count. */
export function Tally<T extends string>({ of, value, onChange, name }: { of: readonly Sum<T>[]; value?: T; onChange(id: T): void; name: string }) {
  if (!value && !of.some((x) => x.n)) return null;
  return (
    <div className="g-tally" role="group" aria-label={name}>
      {of.map((x) => (
        <button key={x.id} type="button" className="g-sum" data-tone={x.n ? x.tone : undefined} data-nought={!x.n || x.n === '0' || undefined} aria-pressed={value === undefined ? undefined : value === x.id} title={x.title} onClick={() => onChange(x.id)}>
          <b>{x.n}</b>
          <span>{x.label}</span>
          {x.draw}
        </button>
      ))}
    </div>
  );
}

/** The ways one page can be seen: in the same place on every page that has more than one. */
export function Ways<T extends string>({ of, value, onChange, name = 'Shown as' }: { of: readonly { id: T; label: string; icon: IconName }[]; value: T; onChange(id: T): void; name?: string }) {
  const at = Math.max(0, of.findIndex((o) => o.id === value));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    (e.preventDefault(), e.stopPropagation());
    const to = (at + step + of.length) % of.length;
    onChange(of[to].id);
    (e.currentTarget.children[to] as HTMLElement).focus();
  };
  return (
    <div className="g-ways" role="radiogroup" aria-label={name} onKeyDown={onKeyDown}>
      {of.map((o, i) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} tabIndex={i === at ? 0 : -1} onClick={() => onChange(o.id)}>
          <Icon name={o.icon} size={14} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── How something stands ──

export type Stands = Tone | 'hold' | 'done';
const SHAPES: Record<Stands, ReactNode> = {
  ok: <circle cx="6" cy="6" r="4.6" />,
  warn: <path d="M6 1 11.4 10.6H.6Z" />,
  bad: <path d="M1.4 1.4h9.2v9.2H1.4Z" />,
  hold: <path d="M2 1.4h2.8v9.2H2ZM7.2 1.4H10v9.2H7.2Z" />,
  done: <path d="M1.2 6.4 4.6 10 10.8 1.6" fill="none" stroke="currentColor" strokeWidth="2.2" />,
  none: <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="1.5" />,
};
/** A state's own shape: round is well, a triangle at risk, a square off track, two bars on hold, a tick finished. */
export const Shape = ({ of }: { of: Stands }) => <svg className="g-shape" data-tone={of} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">{SHAPES[of]}</svg>;

/** How something stands, by shape and word; with a `menu` it is pressed to change it. */
export function State({ of, children, menu, name }: { of: Stands; children: ReactNode; menu?: () => MenuItem[]; name?: string }) {
  const long = typeof children === 'string' && children.length > 48;
  const words = <><Shape of={of} /><span title={long ? children : undefined}>{long ? briefly(children, 48) : children}</span></>;
  return menu ? <button type="button" className="g-state" data-tone={of} title={name} aria-haspopup="menu" onClick={(e) => { e.stopPropagation(); openMenu(e.currentTarget, menu()); }}>{words}</button> : <span className="g-state" data-tone={of}>{words}</span>;
}

/** A day as a leaf off a calendar. */
export const Leaf = ({ iso, today }: { iso: string; today: string }) => (
  <span className="g-leaf" data-is={iso === today ? 'now' : iso < today ? 'past' : undefined} aria-hidden="true">
    <b>{dateOf(iso).getDate()}</b>
    <small>{dateOf(iso).toLocaleDateString('en-AU', { month: 'short' })}</small>
  </span>
);

// ── How far along ──

/** What a ring or a bar says in words: "70% done, where 82% of its time has gone". */
export const farWords = (part: number | null, due?: number | null): string => (part === null ? 'Nothing to count yet' : `${Math.round(part * 100)}% done${due == null || part >= 1 ? '' : `, with ${Math.round(due * 100)}% of its time gone`}`);

const arc = (r: number, from: number, to: number): string => {
  const at = (p: number) => `${(24 + r * Math.sin(p * 2 * Math.PI)).toFixed(2)} ${(24 - r * Math.cos(p * 2 * Math.PI)).toFixed(2)}`;
  // A whole circle has no arc of its own: it is drawn as two halves.
  return to - from >= 0.999 ? `M${at(from)}A${r} ${r} 0 1 1 ${at(from + 0.5)}A${r} ${r} 0 1 1 ${at(from)}` : `M${at(from)}A${r} ${r} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to)}`;
};
/** How far along, round: solid for what is done, a hatch up to where it should be by now. A big one marks that day too. */
export function Ring({ part, due, tone = 'none', size = 46, name }: { part: number | null; due?: number | null; tone?: Tone; size?: number; name?: string }) {
  const p = part === null ? null : Math.max(0, Math.min(1, part));
  const r = 20;
  const mark = due != null && p !== null && p < 1 && due > 0 && due < 1 ? due * 2 * Math.PI : null;
  const say = name ?? farWords(p, due);
  return (
    <svg className="g-ring" data-tone={tone} data-big={size > 70 || undefined} width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={say}>
      <title>{say}</title>
      <circle className="g-ring-way" data-empty={p === null || undefined} cx="24" cy="24" r={r} />
      {p !== null && due != null && p < 1 && due - p > 0.015 && <path className="g-ring-gap" d={arc(r, p, Math.min(1, due))} />}
      {p !== null && p > 0 && <path className="g-ring-done" d={arc(r, 0, p)} />}
      {mark !== null && size > 70 && <path className="g-ring-mark" d={`M${24 + 15.6 * Math.sin(mark)} ${24 - 15.6 * Math.cos(mark)}L${24 + 23.6 * Math.sin(mark)} ${24 - 23.6 * Math.cos(mark)}`} />}
      {p === null ? null : p >= 1 ? <path className="g-ring-tick" d="M16.6 24.8 22 30.4 31.8 17.6" /> : <text x="24" y="24" dy=".36em">{Math.round(p * 100)}</text>}
    </svg>
  );
}

/** How far along, as a line. With `onSet` it is dragged, or moved with the arrow keys. `was`: where it stood before a
 *  change that is still in pencil, so what is between the two is drawn in pencil. */
export function Run({ part, due, tone = 'none', name, onSet, was: before }: { part: number | null; due?: number | null; tone?: Tone; name: string; onSet?(next: number): void; was?: number | null }) {
  const [held, setHeld] = useState<number | null>(null);
  const was = Math.round((part ?? 0) * 100);
  const shown = held === null ? (part ?? 0) : held / 100;
  const end = () => {
    if (held !== null && held !== was) onSet!(held);
    setHeld(null);
  };
  return (
    <span className="g-run" data-tone={tone} data-set={!!onSet || undefined} style={vars({ '--part': shown, '--due': due ?? 0 })} title={farWords(held === null ? part : shown, due)}>
      {due != null && shown < 1 && due > shown && <i className="g-run-gap" />}
      <i className="g-run-done" />
      {before != null && before !== shown && <i className="g-run-was" data-less={before > shown || undefined} style={vars({ '--from': Math.min(before, shown), '--to': Math.max(before, shown) })} />}
      {due != null && shown < 1 && due > 0 && due < 1 && <i className="g-run-mark" />}
      {onSet && <input type="range" min={0} max={100} step={5} value={held ?? was} aria-label={name} onClick={(e) => e.stopPropagation()} onChange={(e) => setHeld(Number(e.target.value))} onPointerUp={end} onKeyUp={end} onBlur={end} />}
      {onSet && held !== null && <b>{held}%</b>}
    </span>
  );
}

export interface Leg<T extends string> {
  id: T;
  name: string;
  is: 'done' | 'now' | 'next';
  /** How much of what it asks is done, 0 to 1, and that in words. */
  part?: number;
  say?: string;
}
/** What something goes through from start to end: behind it, where it is, still to come. Each is pressed to see what it asks. */
export function Legs<T extends string>({ of, value, onPick, name }: { of: readonly Leg<T>[]; value?: T; onPick(id: T): void; name: string }) {
  return (
    <ol className="g-legs" aria-label={name}>
      {of.map((x) => (
        <li key={x.id} data-is={x.is} aria-current={x.is === 'now' ? 'step' : undefined}>
          <button type="button" aria-expanded={value === x.id} onClick={() => onPick(x.id)}>
            <i style={vars({ '--part': x.is === 'done' ? 1 : (x.part ?? 0) })} aria-hidden="true" />
            <b>{x.name}</b>
            {x.say && <small>{x.say}</small>}
          </button>
        </li>
      ))}
    </ol>
  );
}

// ── How often, how much ──

/** A few small bars in a row, the one for now in the leaf's green: how much, each week or each day. */
function Small({ of, top, now = of.length - 1, height = 26, say }: { of: readonly number[]; top?: number; now?: number; height?: number; say: string }) {
  const most = Math.max(1, top ?? 0, ...of);
  return (
    <svg className="g-weeks" width={of.length * 10 - 3} height={height} role="img" aria-label={say}>
      <title>{say}</title>
      {of.map((n, i) => {
        const h = n > 0 ? Math.max(3, (n / most) * height) : 1.5;
        return <rect key={i} data-now={i === now || undefined} data-nought={n <= 0 || undefined} x={i * 10} y={height - h} width={7} height={h} />;
      })}
    </svg>
  );
}
/** How much was finished each week, this one last. `top` draws several to the same height. */
export function Weeks({ of, name = 'Finished', ...how }: { of: readonly WeekSum[]; top?: number; height?: number; name?: string }) {
  const each = of.map((w) => w.n);
  return each.length ? <Small of={each} {...how} say={`${name} each week, the last ${each.length}: ${each.join(', ')}`} /> : null;
}
/** The same day by day, today last, or first where the days are still to come. */
export function EachDay({ of, name, ahead, say = String, height }: { of: readonly { n: number }[]; name: string; ahead?: boolean; say?(n: number): string; height?: number }) {
  return of.length > 1 ? <Small of={of.map((d) => d.n)} now={ahead ? 0 : undefined} height={height} say={`${name}, day by day${ahead ? ' from today' : ''}: ${of.map((d) => say(d.n)).join(', ')}`} /> : null;
}

/** How often, a mark for each week, this one last: a stroke where something happened, taller for more than once, and a dot
 *  where nothing did. */
export function Beat({ of, name }: { of: readonly number[]; name: string }) {
  return (
    <svg className="g-beat" width={of.length * 5 - 2} height={22} role="img" aria-label={name}>
      <title>{name}</title>
      {of.map((n, i) => ((h) => <rect key={i} data-nought={!n || undefined} x={i * 5} y={22 - h} width={n ? 3 : 2} height={h} />)(n ? Math.min(22, 9 + n * 5) : 2))}
    </svg>
  );
}

/** A person's initials, on a colour that only says whose they are. */
export function Who({ name, size }: { name: string; size?: 'big' | 'small' }) {
  // "Mia Tran, builder" is Mia Tran, in the colour that name has everywhere else.
  const who = name.replace(/(?:,\s+|\s+[(–—-]\s*)\p{Ll}.*$/u, '');
  return <span className="g-who" data-tone={memberTone(who)} data-size={size} title={name} aria-hidden="true">{personInitials(who)}</span>;
}
/** A few people as their initials, and how many more. */
export function Whos({ of, most = 3 }: { of: readonly string[]; most?: number }) {
  const shown = of.length > most + 1 ? of.slice(0, most) : of;
  return (
    <span className="g-whos" role="img" aria-label={of.join(', ')} title={of.join(', ')}>
      {shown.map((n) => <Who key={n} name={n} size="small" />)}
      {of.length > shown.length && <small>+{of.length - shown.length}</small>}
    </span>
  );
}

/** One brick for each, late first, then the rest; past `most` they are said as a number. */
export function Bricks({ late = 0, open, done = 0, most = 24 }: { late?: number; open: number; done?: number; most?: number }) {
  const all = late + open + done;
  const fit = (n: number) => (all > most ? Math.max(n ? 1 : 0, Math.round((n / all) * most)) : n);
  const row = (n: number, tone: string) => Array.from({ length: fit(n) }, (_, i) => <i key={tone + i} data-tone={tone} />);
  return <span className="g-bricks" data-few={all < 11 || undefined} aria-hidden="true">{row(done, 'ok')}{row(late, 'bad')}{row(open, 'none')}</span>;
}

export interface Loaded {
  id: string;
  name: string;
  late: number;
  open: number;
  done?: number;
  say?: ReactNode;
}
/** Who has how much: a line for each, a brick for each task. `Shares` splits it by when and lets a task change hands. */
export function Load({ of, name, value, onPick, people = true }: { of: readonly Loaded[]; name: string; value?: string; onPick?(id: string): void; people?: boolean }) {
  return (
    <div className="g-load" role="group" aria-label={name}>
      {of.map((x) => {
        const say = x.say ?? (x.late ? `${x.open + x.late} to do, ${x.late} late` : x.open ? `${x.open} to do` : 'Nothing to do');
        const line = <>{people && <Who name={x.name} />}<b title={x.name.length > 24 ? x.name : undefined}>{x.name}</b><Bricks late={x.late} open={x.open} done={x.done} /><span data-late={x.late || undefined}>{say}</span></>;
        return onPick ? <button key={x.id} type="button" aria-pressed={value === undefined ? undefined : value === x.id} onClick={() => onPick(x.id)}>{line}</button> : <div key={x.id}>{line}</div>;
      })}
    </div>
  );
}

/** Somewhere a thing can be let go: which one is under it now, and what each takes. */
function useDrops(onDrop?: (id: string, e: DragEvent) => void, takes?: (id: string, e: DragEvent) => boolean, after?: (id: string) => void) {
  const [over, setOver] = useState('');
  const on = (id: string) =>
    onDrop && {
      onDragOver: (e: DragEvent) => {
        if (takes && !takes(id, e)) return;
        e.preventDefault();
        setOver(id);
      },
      onDragLeave: (e: DragEvent) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null) && setOver((x) => (x === id ? '' : x)),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setOver('');
        onDrop(id, e);
        after?.(id);
      },
    };
  return [over, on] as const;
}

// ── Days ──

/** One thing on a day. With these a day names what is on it, and each can be picked out and moved. */
export interface DayThing {
  id: string;
  name: string;
  /** It can't be started yet: drawn as an outline. */
  waits?: boolean;
}
export interface DayLoad {
  iso: string;
  open: number;
  /** Finished that day: only today has any. */
  done?: number;
  meets?: number;
  things?: readonly DayThing[];
}
export interface Heap {
  id: string;
  label: string;
  n: number;
  late?: boolean;
  things?: readonly DayThing[];
}
/** A pile's name keeps to one line. */
const HEAP = 'minmax(max-content, 1fr)';
const DAY_BRICKS = 7;
/** The days ahead, a brick for each task; what is late stands in a heap before them, what has no day after. Press one and
 *  the list shows just that; drop a task on a day to move it there. The arrows walk the days and, up and down, what is on
 *  one; with Alt they move it along (`onStep`). A brick can be taken hold of when `onLift` says what is being carried. */
export function Days({ of, before = [], after = [], today, value, onPick, onDrop, takes, onLift, onStep, low, name }: { of: readonly DayLoad[]; before?: readonly Heap[]; after?: readonly Heap[]; today: string; value?: string; onPick(id: string): void; onDrop?(id: string, e: DragEvent): void; takes?(id: string, e: DragEvent): boolean; onLift?(id: string, e: DragEvent): void; onStep?(id: string, by: 1 | -1): void; /** Half as tall, over a board. */ low?: boolean; name: string }) {
  const [held, setHeld] = useState(false);
  // The column that has the keys or the pointer, and which of its things is picked out.
  const [at, setAt] = useState('');
  const [picked, setPicked] = useState(-1);
  const [tip, setTip] = useState<{ id: string; left: number; end: boolean } | null>(null);
  const follow = useRef('');
  const wait = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const cols = useMemo(() => [...before.map((h) => ({ ...h, day: false, name: h.label })), ...of.map((d) => ({ ...d, id: d.iso, n: d.open, day: true, name: longDay(d.iso, today) })), ...after.map((h) => ({ ...h, day: false, name: h.label }))], [of, before, after, today]);
  const stop = cols.some((c) => c.id === at) ? at : cols.some((c) => c.id === value) ? value : today;
  const btn = (id: string) => box.current?.querySelector<HTMLElement>(`[data-col="${id}"]`);
  const show = (id: string, soon = 0) => {
    clearTimeout(wait.current);
    wait.current = window.setTimeout(() => {
      const el = id ? btn(id) : null;
      const end = !!el && el.offsetLeft > box.current!.clientWidth / 2;
      setTip(el ? { id, end, left: end ? el.offsetLeft + el.offsetWidth : el.offsetLeft } : null);
    }, soon);
  };
  useEffect(() => () => clearTimeout(wait.current), []);
  // One that is moved along keeps the keys with it.
  useEffect(() => {
    const col = follow.current && box.current?.contains(document.activeElement) ? cols.find((c) => c.things?.some((t) => t.id === follow.current)) : null;
    if (!col) return;
    setPicked(col.things!.findIndex((t) => t.id === follow.current));
    if (col.id === at) return;
    btn(col.id)?.focus();
    show(col.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols]);
  const [over, drop] = useDrops(onDrop, takes, (id) => btn(id)?.focus({ preventScroll: true }));
  const onKeyDown = (e: KeyboardEvent) => {
    const here = cols.findIndex((c) => c.id === (e.target as HTMLElement).dataset.col);
    if (here < 0 || e.ctrlKey || e.metaKey) return;
    const things = cols[here].things ?? [];
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const along = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (e.altKey) {
      const one = things[Math.max(0, picked)];
      if (!side || !one || !onStep) return;
      follow.current = one.id;
      onStep(one.id, side as 1 | -1);
    } else if (side || e.key === 'Home' || e.key === 'End') {
      const all = cols.filter((c) => btn(c.id)?.offsetParent);
      const to = side ? all[all.indexOf(cols[here]) + side] : all.at(e.key === 'Home' ? 0 : -1);
      follow.current = '';
      setPicked(-1);
      if (to) btn(to.id)?.focus();
    } else if (along && things.length) {
      follow.current = '';
      setPicked((n) => Math.max(0, Math.min(things.length - 1, n + along)));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const bricks = (c: (typeof cols)[number], done = 0, late = false) => {
    // What is done keeps a place of its own, and the number over a pile too tall to draw is what is still to do.
    const n = Math.min(DAY_BRICKS - (done ? 1 : 0), c.n);
    // One picked out past those there is room for takes the last place.
    const from = at === c.id && picked >= n ? picked - n + 1 : 0;
    return (
      <span className="g-day-bricks" aria-hidden="true">
        {c.n > n && <small>{c.n}</small>}
        {Array.from({ length: n }, (_, i) => {
          const t = c.things?.[from + i];
          return <i key={t?.id ?? i} data-tone={late ? 'bad' : undefined} data-waits={t?.waits || undefined} data-on={(at === c.id && picked === from + i) || undefined} draggable={!!(t && onLift) || undefined} onDragStart={t && onLift && ((e) => (e.stopPropagation(), setHeld(true), show(''), addEventListener('dragend', () => setHeld(false), { once: true }), onLift(t.id, e)))} />;
        })}
        {Array.from({ length: Math.max(0, Math.min(DAY_BRICKS - n, done)) }, (_, i) => <i key={`d${i}`} data-tone="ok" />)}
      </span>
    );
  };
  const same = (id: string) => ({
    type: 'button' as const,
    className: 'g-day',
    'data-col': id,
    'data-movable': onStep ? '' : undefined,
    'data-over': over === id || undefined,
    tabIndex: id === stop ? 0 : -1,
    'aria-pressed': value === id,
    onClick: () => onPick(id),
    onFocus: (e: FocusEvent) => (setAt(id), (e.target as HTMLElement).matches(':focus-visible') && show(id)),
    onPointerEnter: () => !held && show(id, 260),
    onPointerLeave: () => show(''),
    ...drop(id),
  });
  const heap = (h: Heap) => (
    <button key={h.id} {...same(h.id)} data-heap aria-label={`${h.label}, ${h.n}`}>
      {bricks({ ...h, day: false, name: h.label }, 0, h.late)}
      <b data-late={(h.late && h.n > 0) || undefined}>{h.n}</b>
      <span>{h.label}</span>
    </button>
  );
  const seen = tip && cols.find((c) => c.id === tip.id && c.things?.length);
  const first = seen && at === seen.id && picked > 4 ? Math.min(picked - 4, seen.things!.length - 6) : 0;
  return (
    <div ref={box} className="g-days" role="group" aria-label={name} data-low={low || undefined} style={vars({ '--cols': [...before.map(() => HEAP), `repeat(${of.length}, minmax(0, 1fr))`, ...after.map(() => HEAP)].join(' ') })} onKeyDown={onKeyDown} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (setPicked(-1), show(''), (follow.current = ''))}>
      {before.map(heap)}
      {of.map((d) => {
        const on = dateOf(d.iso);
        const waits = d.things?.filter((t) => t.waits).length;
        const say = `${longDay(d.iso, today)}: ${d.open ? `${d.open} to do` : 'nothing to do'}${waits ? `, ${waits} waiting on something else` : ''}${d.done ? `, ${d.done} done` : ''}${d.meets ? `, ${d.meets} ${d.meets === 1 ? 'meeting' : 'meetings'}` : ''}`;
        return (
          <button key={d.iso} {...same(d.iso)} data-today={d.iso === today || undefined} data-rest={on.getDay() % 6 === 0 || undefined} aria-label={say} title={d.things ? undefined : say}>
            {bricks({ ...d, id: d.iso, n: d.open, day: true, name: '' }, d.done)}
            <b>{on.getDate()}</b>
            <span>{d.iso === today ? 'Today' : on.toLocaleDateString('en-AU', { weekday: 'short' })}</span>
            {!!d.meets && <em aria-hidden="true">{Array.from({ length: Math.min(4, d.meets) }, (_, i) => <i key={i} />)}</em>}
          </button>
        );
      })}
      {after.map(heap)}
      {seen && !held && (
        <div className="g-tip g-days-tip" data-end={tip.end || undefined} style={{ left: tip.left }}>
          <b>{seen.name}</b>
          {seen.things!.slice(Math.max(0, first), Math.max(0, first) + 6).map((t, i) => <span key={t.id} data-on={(at === seen.id && picked === Math.max(0, first) + i) || undefined}>{briefly(t.name, 72)}</span>)}
          {seen.things!.length > 6 && <small>{seen.things!.length - 6} more</small>}
        </div>
      )}
      <span className="g-said" role="status">{picked >= 0 ? ((c) => (c?.things?.[picked] ? `${c.things[picked].name}, ${c.name}` : ''))(cols.find((c) => c.id === at)) : ''}</span>
    </div>
  );
}

export interface Slot {
  id: string;
  /** Minutes past midnight. */
  from: number;
  to: number;
  name: string;
  /** After its time, under its name. */
  say?: string;
  /** A task that has a time. Anything else is a meeting. */
  task?: boolean;
  /** Over or ticked; a task whose time has gone by; or on now. */
  is?: 'done' | 'late' | 'now';
}
const QUARTER = 15;
const NAME_MOST = 210;
const NAME_GAP = 14;
/** One day as a ruler: what is on, as long as it lasts, its name hung under it; what is free between; and where now is.
 *  Press a free stretch to start something in it. Drop a task on the time it is to be done; one that has a time is dragged
 *  to another, or moved with Alt and the arrows. `held`: a task is being carried, so what is free says it takes one. */
export function Hours({ of, now, from = 7 * 60, to = 19 * 60, held, onOpen, menu, onFree, onDrop, takes, onLift, onMove, name }: { of: readonly Slot[]; now?: number; from?: number; to?: number; held?: boolean; onOpen(id: string, e: MouseEvent): void; menu?(id: string): MenuItem[]; onFree?(from: number, to: number, at: HTMLElement): void; onDrop?(at: number, e: DragEvent): void; takes?(e: DragEvent): boolean; onLift?(id: string, e: DragEvent): void; onMove?(id: string, at: number): void; name: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [over, setOver] = useState<number | null>(null);
  const start = Math.floor(Math.min(from, now ?? from, ...of.map((s) => s.from)) / 60) * 60;
  const stop = Math.min(24 * 60, Math.ceil(Math.max(to, now ?? to, ...of.map((s) => s.to)) / 60) * 60);
  const x = (min: number) => ((Math.max(start, Math.min(stop, min)) - start) / (stop - start)) * width;
  const hour = x(start + 60);
  const soonest = now === undefined ? start : Math.ceil(now / QUARTER) * QUARTER;
  const slots = useMemo(() => sideBySide(of), [of]);
  // Kept to the hours anyone would call the day, unless something is on outside them.
  const fills = !!onFree;
  const free = useMemo(() => (fills ? freeTimes(of, Math.max(8 * 60, soonest), Math.max(18 * 60, ...of.map((s) => s.from))) : []), [of, soonest, fills]);
  const fonts = useMemo(() => {
    if (!width) return ['', ''];
    const at = getComputedStyle(box.current!);
    return [`550 14px ${at.getPropertyValue('--head')}`, `400 12px ${at.getPropertyValue('--fact')}`];
  }, [width, box]);
  const names = slots.map((s, i) => {
    const label = briefly(s.name);
    const words = label.split(' ');
    const long = wideAs(label, fonts[0]) + 12;
    const least = Math.max(wideAs(`${clockOf(s.from)}   ${s.say ?? ''}`, fonts[1]) + 12, 60);
    // On two lines, the best place to turn it: taken when that keeps it clear of the next one, or on the page.
    const two = words.slice(1).reduce((best, _, n) => Math.min(best, Math.max(wideAs(words.slice(0, n + 1).join(' '), fonts[0]), wideAs(words.slice(n + 1).join(' '), fonts[0])) + 12), long);
    const room = (slots[i + 1] ? x(slots[i + 1].from) - NAME_GAP : width) - x(s.from);
    // Never narrower than its two lines need: the end of a name isn't lost under the second.
    const wide = Math.max(least, Math.min(long, Math.max(two, Math.min(NAME_MOST, long > room && two <= room ? room : long))));
    return { ...s, label, at: x(s.from), wide, lines: long > wide ? 2 : 1 };
  });
  const put = namesUnder(names, width, NAME_GAP);
  // A row with a name on two lines in it is that much deeper.
  const deep = put.reduce<number[]>((rows, p, i) => ((rows[p.row] = Math.max(rows[p.row] ?? 0, names[i].lines > 1 ? 62 : 43)), rows), []);
  const top = (row: number) => deep.slice(0, row).reduce((a, b) => a + b, 0);
  const timeAt = (e: DragEvent) => {
    const b = box.current!.getBoundingClientRect();
    return Math.max(soonest, Math.min(stop - QUARTER, Math.round((start + ((e.clientX - b.left) / b.width) * (stop - start)) / QUARTER) * QUARTER));
  };
  const drop = onDrop && {
    onDragOver: (e: DragEvent) => {
      if (takes && !takes(e)) return;
      e.preventDefault();
      setOver(timeAt(e));
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null),
    onDrop: (e: DragEvent) => {
      if (over === null) return;
      e.preventDefault();
      setOver(null);
      onDrop(timeAt(e), e);
    },
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const here = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    if (!e.altKey) return all[all.indexOf(e.target as HTMLElement) + step]?.focus();
    const s = of.find((o) => o.id === here?.dataset.slot);
    if (s?.task && onMove) onMove(s.id, Math.max(0, Math.min(24 * 60 - QUARTER, s.from + step * QUARTER)));
  };
  const flag = (min: number, is: 'now' | 'over') => <i key={is} className="g-hours-now" data-is={is} data-end={x(min) > width - 60 || undefined} style={{ left: x(min) }}><b>{clockOf(min)}</b></i>;
  const marks = [
    ...free.map((f) => {
      const long = howLong(f.to - f.from);
      const words = [`${long} free`, long].find((w) => wideAs(w, fonts[1]) + 20 < x(f.to) - x(f.from));
      const place = { left: x(f.from), width: x(f.to) - x(f.from) };
      const say = `Free from ${clockOf(f.from)} to ${clockOf(f.to)}`;
      return { at: f.from, draw: <button key={`f${f.from}`} type="button" className="g-hours-free" style={place} aria-haspopup="menu" aria-label={`${say}, ${long}`} title={`${say}. Press to put something here.`} onClick={(e) => onFree?.(f.from, f.to, e.currentTarget)}>{words && <span>{words}</span>}</button> };
    }),
    ...names.map((s, i) => ({
      at: s.from,
      draw: (
        <button
          key={s.id}
          type="button"
          className="g-slot"
          data-slot={s.id}
          data-task={s.task || undefined}
          data-movable={(s.task && !!onMove) || undefined}
          data-is={s.is}
          data-end={put[i].left < s.at - 1 || undefined}
          style={vars({ '--left': `${put[i].left}px`, '--wide': `${s.wide}px`, '--x': `${s.at - put[i].left}px`, '--long': `${Math.max(5, x(s.to) - s.at - 1)}px`, '--down': `${top(put[i].row)}px`, '--row': s.row, '--deep': s.deep })}
          title={`${s.name}, ${clockOf(s.from)}${s.to > s.from ? ` to ${clockOf(s.to)}` : ''}${s.task && onLift ? '. Drag it to another time.' : ''}`}
          draggable={(s.task && !!onLift) || undefined}
          onDragStart={(e) => onLift?.(s.id, e)}
          onClick={(e) => onOpen(s.id, e)}
          onAuxClick={(e) => e.button === 1 && onOpen(s.id, e)}
          onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu(s.id))))}
        >
          <i />
          <b>{s.label}</b>
          <span><time>{clockOf(s.from)}</time>{s.say}</span>
        </button>
      ),
    })),
  ].sort((a, b) => a.at - b.at);
  // An hour gives way to a flag that would lie over it: the flag reads to the right of its line, or to the left of it at the end of the day.
  const near = (h: number) => [now, over].some((m) => m != null && (x(m) > width - 44 ? x(h) - x(m) > -112 && x(h) - x(m) < 6 : x(h) - x(m) > -46 && x(h) - x(m) < 72));
  return (
    <div ref={box} className="g-hours" role="group" aria-label={name} data-held={held || undefined} style={vars({ '--names': `${top(deep.length)}px` })} onKeyDown={onKeyDown} {...drop}>
      {width > 0 && (
        <>
          <div className="g-hours-rule" aria-hidden="true">
            {Array.from({ length: (stop - start) / 60 }, (_, i) => start + i * 60).map((h, i) => <span key={h} style={{ left: x(h) }}>{(hour > 58 || i % 2 === 0) && !near(h) && clockOf(h)}</span>)}
          </div>
          <div className="g-hours-day">
            {now !== undefined && now > start && <i className="g-hours-gone" style={{ width: x(now) }} />}
            {Array.from({ length: (stop - start) / 60 - 1 }, (_, i) => <i key={i} className="g-hours-line" style={{ left: x(start + (i + 1) * 60) }} />)}
            {over !== null && <i className="g-hours-put" style={{ left: x(over), width: x(over + 30) - x(over) }} />}
          </div>
          {marks.map((m) => m.draw)}
          {now !== undefined && now > start && now < stop && flag(now, 'now')}
          {over !== null && flag(over, 'over')}
        </>
      )}
    </div>
  );
}

export interface OnLine {
  id: string;
  iso: string;
  name: string;
  /** Done, late, still to come, or the last day of all. */
  is: 'done' | 'late' | 'next' | 'end';
  /** How sure the day is, and what says so: solid, hatched or dotted, and the word beside the day. */
  sure?: 'sure' | 'likely' | 'doubtful';
  why?: string;
}
/** A row for each name, left to right: the first of four with room for it, or -1 for a name that goes without one. Where
 *  they crowd, those with the lowest `last` are named first. */
export function inRows(of: readonly { left: number; wide: number; last: number }[]): number[] {
  const rows = (named: ReadonlySet<number>) => {
    const ends = [-Infinity, -Infinity, -Infinity, -Infinity];
    return of.map((d, i) => {
      const row = named.has(i) ? ends.findIndex((end) => d.left > end + 10) : -1;
      if (row >= 0) ends[row] = d.left + d.wide;
      return row;
    });
  };
  const every = rows(new Set(of.keys()));
  if (!every.includes(-1)) return every;
  const named = new Set<number>();
  for (const i of [...of.keys()].sort((a, b) => of[a].last - of[b].last)) {
    const now = rows(named.add(i));
    if ([...named].some((n) => now[n] < 0)) named.delete(i);
  }
  return rows(named);
}

/** How wide a name has to be to say all its words on two lines, `least` or more. */
function onTwoLines(label: string, font: string, least: number): number {
  const words = label.split(' ');
  const turns = words.slice(1).map((_, n) => Math.max(wideAs(words.slice(0, n + 1).join(' '), font), wideAs(words.slice(n + 1).join(' '), font)) + 10);
  return Math.max(least, Math.ceil(Math.min(...turns, wideAs(label, font) + 10)));
}

/** The days that matter on one line, from its first to its last, with today where it falls. Names keep clear of each
 *  other in rows above and below; where days crowd, the ones furthest from today are marks alone and say their name
 *  when pointed at. A day is dragged along the line to move it. */
export function Dates({ of, today, start, onOpen, onMove, name }: { of: readonly OnLine[]; today: string; start?: string | null; onOpen(id: string, at: HTMLElement): void; onMove?(id: string, iso: string): void; name: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [held, setHeld] = useState<{ id: string; iso: string } | null>(null);
  const all = of.toSorted((a, b) => a.iso.localeCompare(b.iso));
  const days = [...all.map((x) => x.iso), today, ...(start ? [start] : [])].sort();
  const [first, last] = [days[0], days.at(-1)!];
  const span = Math.max(14, daysApart(first, last));
  const lo = addDays(first, -Math.ceil(span * 0.02));
  const long = span * 1.06;
  const x = (iso: string) => (daysApart(lo, iso) / long) * width;
  // On a line of many months, days next to each other would lie on one another: each mark keeps clear of the one before.
  const clear = apart(all.map((d) => x(held?.id === d.id ? held.iso : d.iso)), 16, width);
  // Each name in the first row that has room for it: above the line, below it, then a row further out.
  const font = useMemo(() => (width ? `550 14px ${getComputedStyle(box.current!).getPropertyValue('--head')}` : ''), [width, box]);
  const spots = all.map((d, i) => {
    const iso = held?.id === d.id ? held.iso : d.iso;
    const at = held ? x(iso) : clear[i];
    const label = briefly(d.name, 80);
    const long = wideAs(label, font) + 8;
    const wide = Math.min(width, long <= 250 ? Math.max(d.sure ? 128 : 56, long) : onTwoLines(label, font, 250));
    return { ...d, label, iso, at, wide, turns: long > 250, left: Math.max(0, Math.min(width - wide, at - 8)) };
  });
  const rows = inRows(spots.map((d) => ({ ...d, last: d.is === 'end' || held?.id === d.id ? -1 : Math.abs(daysApart(today, d.iso)) + (d.is === 'done' ? 1e6 : 0) })));
  const placed = spots.map((d, i) => ({ ...d, row: rows[i] }));
  const deep = Math.max(...placed.map((p) => p.row), 1);
  // A name too long for one line takes two, and the rows past it stand further out.
  const tall = placed.some((p) => p.turns && p.row >= 0);
  const dayAt = (clientX: number) => addDays(lo, Math.round(((clientX - box.current!.getBoundingClientRect().left) / width) * long));
  return (
    <div ref={box} className="g-dates" role="group" aria-label={name} data-deep={deep > 1 || undefined} data-tall={tall || undefined}>
      {width > 0 && (
        <>
          <i className="g-dates-line" />
          {start && <i className="g-dates-gone" style={{ left: x(start), width: Math.max(0, x(today < last ? today : last) - x(start)) }} />}
          {monthsAlong(lo, long, width, today).map((m) => <span key={m.at} className="g-dates-month" style={{ left: m.at * width }}>{m.words}</span>)}
          <i className="g-dates-today" style={{ left: x(today) }}><b>Today</b></i>
          {placed.map((d) => (
            <button
              key={d.id}
              type="button"
              className="g-date"
              data-is={d.is}
              data-sure={d.sure}
              data-row={d.row}
              data-held={held?.id === d.id || undefined}
              style={vars(d.row < 0 ? { '--at': '10px', '--left': `${d.at - 10}px`, '--wide': '21px' } : { '--at': `${d.at - d.left}px`, '--left': `${d.left}px`, '--wide': `${d.wide}px` })}
              title={`${d.name}, ${longDay(d.iso, today)}${d.sure ? `, ${d.sure}. ${d.why}` : ''}${onMove && d.is !== 'done' ? `${d.sure ? '' : '.'} Drag to move it.` : ''}`}
              onClick={(e) => !held && onOpen(d.id, e.currentTarget)}
              onKeyDown={(e) => {
                const step = onMove && d.is !== 'done' && e.altKey ? { ArrowLeft: -1, ArrowRight: 1 }[e.key] : undefined;
                if (step) (e.preventDefault(), onMove!(d.id, addDays(d.iso, step)));
              }}
              onPointerDown={(e) => {
                if (!onMove || d.is === 'done' || e.button) return;
                const el = e.currentTarget;
                const from = e.clientX;
                let iso = d.iso;
                const move = (m: PointerEvent) => {
                  if (Math.abs(m.clientX - from) < 5 && iso === d.iso) return;
                  iso = dayAt(m.clientX);
                  setHeld({ id: d.id, iso });
                };
                const up = () => {
                  removeEventListener('pointermove', move);
                  removeEventListener('pointerup', up);
                  if (iso !== d.iso) {
                    // The press that ends a drag opens nothing.
                    el.addEventListener('click', (c) => (c.stopPropagation(), c.preventDefault()), { once: true, capture: true });
                    onMove(d.id, iso);
                  }
                  setTimeout(() => setHeld(null), 400);
                };
                addEventListener('pointermove', move);
                addEventListener('pointerup', up);
              }}
            >
              <i />
              <b>{d.label}</b>
              <span>{dayYear(d.iso, today)}{d.sure && `, ${d.sure}`}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
const isoFrom = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ── Over time ──

const CLIMB_H = 168;
/** What is done over time against all there is to do: the day it is due, today, and where this pace leads. */
export function Climb({ line, of, today, due, leads, finished, name }: { line: readonly { iso: string; n: number }[]; of: number; today: string; due?: string | null; leads?: string | null; finished: readonly Finished[]; name: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const hatch = useId();
  const [near, setNear] = useState<string | null>(null);
  const first = line[0].iso;
  const last = [today, due ?? '', leads ?? ''].sort().at(-1)!;
  const long = Math.max(7, daysApart(first, last)) * 1.04;
  const [top, base, left, right] = [22, CLIMB_H - 24, 26, width - 8];
  const x = (iso: string) => left + (daysApart(first, iso) / long) * (right - left);
  const y = (n: number) => base - (of ? n / of : 0) * (base - top);
  const now = line.at(-1)!;
  // Work is finished in steps, but it is made in between: straight lines from one day to the next.
  const path = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.iso).toFixed(1)} ${y(p.n).toFixed(1)}`).join('');
  const byDay = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const f of finished) out.set(f.iso, [...(out.get(f.iso) ?? []), f.words]);
    return out;
  }, [finished]);
  const months = width ? monthsAlong(first, long, right - left).map((m) => ({ ...m, x: left + m.at * (right - left) })) : [];
  const over = near && byDay.get(near);
  return (
    <div
      ref={box}
      className="g-climb"
      role="img"
      aria-label={name}
      onPointerMove={(e) => {
        const at = e.clientX - box.current!.getBoundingClientRect().left;
        const days = line.map((p) => p.iso).filter((d) => byDay.has(d));
        const close = days.toSorted((a, b) => Math.abs(x(a) - at) - Math.abs(x(b) - at))[0];
        setNear(close && Math.abs(x(close) - at) < 26 ? close : null);
      }}
      onPointerLeave={() => setNear(null)}
    >
      {width > 0 && (
        <svg width={width} height={CLIMB_H} aria-hidden="true">
          <defs>
            <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" className="g-climb-hatch" /></pattern>
          </defs>
          <path className="g-climb-base" d={`M${left} ${base}H${right}`} />
          <path className="g-climb-all" d={`M${left} ${top}H${right}`} />
          <text className="g-climb-n" x={left - 6} y={top} dy=".35em" textAnchor="end">{of}</text>
          <text className="g-climb-n" x={left - 6} y={base} dy=".1em" textAnchor="end">0</text>
          {months.map((m) => <text key={m.at} className="g-climb-month" x={m.x} y={CLIMB_H - 6}>{m.words}</text>)}
          {months.map((m) => <path key={`l${m.at}`} className="g-climb-tick" d={`M${m.x} ${base}v5`} />)}
          <path d={`${path}L${x(now.iso)} ${base}L${x(first)} ${base}Z`} fill={`url(#${hatch})`} />
          <path className="g-climb-line" d={path} />
          {leads && <path className="g-climb-leads" d={`M${x(now.iso)} ${y(now.n)}L${x(leads)} ${y(of)}`} />}
          {due && <path className="g-climb-due" data-late={due < today && now.n < of ? true : undefined} d={`M${x(due)} ${top - 8}V${base}`} />}
          <path className="g-climb-today" d={`M${x(today)} ${top - 4}V${base}`} />
          {line.slice(1).map((p) => byDay.has(p.iso) && <circle key={p.iso} className="g-climb-dot" data-near={near === p.iso || undefined} cx={x(p.iso)} cy={y(p.n)} r={near === p.iso ? 5 : 3} />)}
          {leads && <circle className="g-climb-end" cx={x(leads)} cy={y(of)} r="4" />}
        </svg>
      )}
      {width > 0 && due && <span className="g-climb-word" data-late={(due < today && now.n < of) || undefined} data-end={x(due) > width - 90 || undefined} style={{ left: x(due) }}>Due {dayYear(due, today)}</span>}
      {over && <span className="g-tip" role="status" data-end={x(near) > width * 0.6 || undefined} style={{ left: x(near), top: y(line.find((p) => p.iso === near)!.n) }}><b>{longDay(near, today)}</b>{over.slice(0, 4).map((w, i) => <span key={i}>{w}</span>)}{over.length > 4 && <span>and {over.length - 4} more</span>}</span>}
    </div>
  );
}

// ── Money, measures, and the biggest to the smallest ──

const FACT = "400 12px 'iA Quattro'";
/** One stop for the Tab key, and the arrow keys from there: for a figure of many small buttons. */
export function walk(e: KeyboardEvent<HTMLElement>, across = 1, down = 1): void {
  const step = { ArrowRight: across, ArrowLeft: -across, ArrowDown: down, ArrowUp: -down, Home: -Infinity, End: Infinity }[e.key];
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (!step || at < 0) return;
  e.preventDefault();
  all[Math.max(0, Math.min(all.length - 1, at + step))].focus();
}

export interface Bar {
  id: string;
  label: string;
  /** Below nothing, it hangs under the line. */
  n: number;
  /** What stands under the line: money out against money in. */
  down?: number;
  /** Now, and not all in yet: this month. */
  part?: boolean;
  /** Still to come: only its outline is drawn. */
  yet?: boolean;
  tone?: Tone;
  /** What sets it apart, said at the bar: "Tightest". */
  note?: string;
}
/** An amount for each month (or week, or anything in order): up from the line, and down from it for what is below
 *  nothing, or when there are two. `short` is how an amount is written at its bar: at every one where there is room,
 *  else at the highest, the lowest and the one pointed at. `aim` is a rule across. */
export function Bars({ of, say, short = say, name, value, onPick, aim, aimName = 'Aim', height = 132 }: { of: readonly Bar[]; say(n: number): string; short?(n: number): string; name: string; value?: string; onPick?(id: string): void; aim?: number; aimName?: string; height?: number }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const most = Math.max(0, aim ?? 0, ...of.map((b) => b.n));
  const least = Math.max(0, ...of.map((b) => b.down ?? -b.n));
  if (!of.some((b) => b.n || b.down)) return null;
  const all = most + least;
  const room = aim === undefined ? 0 : wideAs(`${aimName} ${short(aim)}`, FACT) + 16;
  const each = (width - room) / of.length;
  const every = each >= 8 + Math.max(...of.flatMap((b) => [b.n, b.down ?? b.n]).map((n) => wideAs(short(n), FACT)));
  const skip = Math.max(1, Math.ceil((12 + Math.max(...of.map((b) => wideAs(b.label, FACT)))) / Math.max(1, each)));
  const high = of.reduce((a, b) => (b.n > a.n ? b : a));
  const low = of.reduce((a, b) => (b.n < a.n ? b : a));
  const stop = value !== undefined && of.some((b) => b.id === value) ? value : of.at(-1)!.id;
  return (
    <div ref={box} className="g-bars" role="group" aria-label={name} data-aim={aim !== undefined || undefined} data-noted={of.some((b) => b.note && b.n >= 0) || undefined} data-under={least ? (of.some((b) => b.note && b.n < 0) ? 'noted' : 'yes') : undefined} style={vars({ '--up': most / all, '--tall': `${height}px`, '--aim': (aim ?? 0) / all, '--aim-room': `${room}px` })} onKeyDown={(e) => walk(e)}>
      <i className="g-bars-base" aria-hidden="true" />
      {aim !== undefined && <i className="g-bars-aim" aria-hidden="true"><span>{aimName} {short(aim)}</span></i>}
      {of.map((b, i) => {
        const words = `${b.label}: ${say(b.n)}${b.down === undefined ? '' : ` in, ${say(b.down)} out`}${b.note ? `, ${b.note.toLocaleLowerCase('en-AU')}` : ''}`;
        const shown = every || !!b.note || (b === high && !of.some((x) => x.note && Math.abs(of.indexOf(x) - i) < 3)) || (b === low && b.n < 0);
        const inside = (
          <>
            <span className="g-bar" aria-hidden="true" data-tone={b.n < 0 ? 'bad' : (b.tone ?? (b.down === undefined ? undefined : 'ok'))} data-part={b.part || undefined} data-yet={b.yet || undefined} data-noted={!!b.note || undefined}>
              <i data-under={b.n < 0 || undefined} style={vars({ '--h': Math.abs(b.n) / all })} />
              {b.down !== undefined && <i data-under data-tone="none" style={vars({ '--h': b.down / all })} />}
              <small data-shown={shown || undefined} data-under={b.n < 0 || undefined} style={vars({ '--h': Math.abs(b.n) / all })}>{b.note && <b>{b.note}</b>}{short(b.n)}</small>
              {b.down !== undefined && <small data-shown={every || undefined} data-under style={vars({ '--h': b.down / all })}>{short(b.down)}</small>}
            </span>
            <span className="g-bar-name">{(of.length - 1 - i) % skip === 0 ? b.label : ''}</span>
          </>
        );
        return onPick ? <button key={b.id} type="button" tabIndex={b.id === stop ? 0 : -1} aria-pressed={value === undefined ? undefined : value === b.id} aria-label={words} title={words} onClick={() => onPick(b.id)}>{inside}</button> : <div key={b.id} role="img" aria-label={words} title={words}>{inside}</div>;
      })}
    </div>
  );
}

export interface Line {
  id: string;
  name: ReactNode;
  n: number;
  say: ReactNode;
  tone?: Tone;
  /** Where something else came to on the same measure: last month, a budget. */
  mark?: number;
  title?: string;
}
/** The biggest to the smallest, each a line as long as it is much, all on one measure. `marks` says what the marks are. */
export function Lines({ of, name, value, onPick, marks }: { of: readonly Line[]; name: string; value?: string; onPick?(id: string): void; marks?: string }) {
  const most = Math.max(...of.map((x) => Math.max(x.n, x.mark ?? 0)), 0) || 1;
  return (
    <div className="g-lines" role="group" aria-label={name}>
      {of.map((x) => {
        const line = <><b>{typeof x.name === 'string' ? briefly(x.name, 48) : x.name}</b><i data-tone={x.tone} data-nought={!x.n || undefined} style={vars({ '--part': Math.max(0, x.n) / most, '--mark': (x.mark ?? 0) / most })} data-mark={x.mark !== undefined || undefined} aria-hidden="true" /><span>{x.say}</span></>;
        const title = x.title ?? (typeof x.name === 'string' && x.name.length > 48 ? x.name : undefined);
        return onPick ? <button key={x.id} type="button" title={title} aria-pressed={value === undefined ? undefined : value === x.id} onClick={() => onPick(x.id)}>{line}</button> : <div key={x.id} title={title}>{line}</div>;
      })}
      {marks && of.some((x) => x.mark !== undefined) && <p className="g-means"><i aria-hidden="true" />{marks}</p>}
    </div>
  );
}

/** Round amounts to rule across, up to four of them between the lowest and the highest, no closer than `words` can tell apart. */
function rulesFor(lo: number, hi: number, words: (n: number) => string): number[] {
  const rough = (hi - lo) / 3;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const at = (i: number, step: number) => Math.round((Math.ceil(lo / step) + i) * step * 1e6) / 1e6 || 0;
  const step = [1, 2, 5, 10, 20, 50, 100].map((m) => m * ten).find((x) => x >= rough && new Set([0, 1, 2, 3].map((i) => words(at(i, x)))).size === 4) ?? 10 * ten;
  return Array.from({ length: 5 }, (_, i) => at(i, step)).filter((n) => n <= hi + step / 1e6);
}
/** Days worth writing under a line of time: each month's first, or the Mondays, or every day, as many as fit. */
function daysUnder(from: string, to: string, room: number): { iso: string; words: string }[] {
  const long = daysApart(from, to);
  const all: { iso: string; words: string }[] = [];
  if (long > 75) {
    const d = dateOf(from);
    for (let m = new Date(d.getFullYear(), d.getMonth() + (d.getDate() === 1 ? 0 : 1), 1); isoFrom(m) <= to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) all.push({ iso: isoFrom(m), words: m.toLocaleDateString('en-AU', { month: 'short', ...(m.getMonth() || long < 200 ? {} : { year: 'numeric' }) }) });
  } else for (let d = long > 16 ? weekOf(addDays(from, 6))[0] : from; d <= to; d = addDays(d, long > 16 ? 7 : 1)) all.push({ iso: d, words: dayShort(d) });
  const skip = Math.max(1, Math.ceil((all.length * 58) / Math.max(1, room)));
  return all.filter((_, i) => i % skip === 0);
}

const plainNumber = (n: number) => n.toLocaleString('en-AU', { maximumFractionDigits: 2 });
/** A measure over time: a weight, a price, an odometer. The pointer or the arrow keys read out one day; at rest it says
 *  the last. `aim` is where it is meant to get to; `from` and `to` the days it covers, when they aren't the first and
 *  the last; `axis` how an amount is written at the side. */
export function Curve({ of, say, axis = plainNumber, today, aim, name, height = 170, from, to }: { of: readonly { iso: string; n: number }[]; say(n: number): string; axis?(n: number): string; today: string; aim?: number | null; name: string; height?: number; from?: string; to?: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [near, setNear] = useState<number | null>(null);
  const points = useMemo(() => of.toSorted((a, b) => a.iso.localeCompare(b.iso)), [of]);
  if (points.length < 2) return null;
  const all = [...points.map((p) => p.n), ...(aim == null ? [] : [aim])];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const pad = (high - low || Math.abs(high) || 1) * 0.16;
  const [lo, hi] = [low - pad, high + pad];
  const [first, last] = [from ?? points[0].iso, to ?? points.at(-1)!.iso];
  const rules = rulesFor(lo, hi, axis);
  const left = 12 + Math.max(0, ...rules.map((n) => wideAs(axis(n), FACT)));
  const end = points.at(-1)!;
  const right = width - 14 - Math.max(wideAs(say(end.n), FACT) * 1.12, aim == null ? 0 : wideAs(`Aim ${say(aim)}`, FACT));
  const [top, base] = [12, height - 26];
  const x = (iso: string) => left + (daysApart(first, iso) / Math.max(1, daysApart(first, last))) * (right - left);
  const y = (n: number) => base - ((n - lo) / (hi - lo)) * (base - top);
  const at = Math.min(near ?? points.length - 1, points.length - 1);
  const p = points[at];
  // The aim's words step away from the last amount where the two would touch.
  const close = aim != null && x(end.iso) > right - 60 && Math.abs(y(aim) - y(end.n)) < 18;
  const keys = (e: KeyboardEvent) => {
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setNear(Math.max(0, Math.min(points.length - 1, next)));
  };
  return (
    <div
      ref={box}
      className="g-curve"
      role="group"
      tabIndex={0}
      aria-label={`${name}: ${points.map((q) => `${say(q.n)} on ${dayShort(q.iso)}`).slice(-6).join(', ')}`}
      onKeyDown={keys}
      onBlur={() => setNear(null)}
      onPointerMove={(e) => {
        const to = e.clientX - box.current!.getBoundingClientRect().left;
        setNear(points.reduce((b, q, i) => (Math.abs(x(q.iso) - to) < Math.abs(x(points[b].iso) - to) ? i : b), 0));
      }}
      onPointerLeave={() => setNear(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden="true">
          {rules.map((n) => <path key={n} className="g-curve-rule" d={`M${left} ${Math.round(y(n)) + 0.5}H${right}`} />)}
          {rules.map((n) => <text key={`t${n}`} x={left - 10} y={y(n)} dy=".35em" textAnchor="end">{axis(n)}</text>)}
          <path className="g-climb-base" d={`M${left} ${base}H${right}`} />
          {daysUnder(first, last, right - left).map((d) => <text key={d.iso} x={x(d.iso)} y={height - 7}>{d.words}</text>)}
          {daysUnder(first, last, right - left).map((d) => <path key={`l${d.iso}`} className="g-climb-tick" d={`M${x(d.iso)} ${base}v5`} />)}
          {aim != null && <path className="g-curve-aim" d={`M${left} ${y(aim)}H${right}`} />}
          {aim != null && <text data-aim x={right + 10} y={y(aim) + (close ? (y(aim) < y(end.n) ? -10 : 10) : 0)} dy=".35em">Aim {say(aim)}</text>}
          {near !== null && <path className="g-curve-at" d={`M${x(p.iso)} ${top - 6}V${base}`} />}
          <path className="g-curve-line" d={points.map((q, i) => `${i ? 'L' : 'M'}${x(q.iso).toFixed(1)} ${y(q.n).toFixed(1)}`).join('')} />
          {points.length < 60 && points.map((q) => <circle key={q.iso} className="g-curve-dot" cx={x(q.iso)} cy={y(q.n)} r="2.6" />)}
          <circle className="g-curve-dot" data-near cx={x(p.iso)} cy={y(p.n)} r="5" />
          {near === null && <text data-now x={x(end.iso) + 10} y={y(end.n) + (close ? (y(aim!) < y(end.n) ? 8 : -8) : 0)} dy=".35em">{say(end.n)}</text>}
        </svg>
      )}
      {width > 0 && near !== null && <span className="g-tip" data-end={x(p.iso) > width * 0.6 || undefined} style={{ left: x(p.iso), top: y(p.n) }}><b>{say(p.n)}</b><span>{dueDayWords(p.iso, today)}</span></span>}
      <span className="d-vh" aria-live="polite">{near !== null && `${say(p.n)}, ${longDay(p.iso, today)}`}</span>
    </div>
  );
}

/** The Mondays of the last so many weeks, oldest first. */
export const lastWeeks = (today: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(weekOf(today)[0], -7 * (n - 1 - i)));

export interface Square {
  iso: string;
  is: 'yes' | 'no' | 'none' | 'before' | 'warn' | 'bad';
  /** Its own words, instead of "kept" or "missed": what a check of that day found. */
  say?: string;
}
const SQUARE = { yes: ', done', no: ', not done', none: '', before: '', warn: '', bad: '' };
/** A run of days, a square for each: week by week with Monday at the top, or all in one `row`. */
export function Squares({ of, today, name, onPick, row, size = 14 }: { of: readonly Square[]; today: string; name: string; onPick?(iso: string): void; row?: boolean; size?: number }) {
  if (!of.length) return null;
  // Monday at the top of each column: the first week starts on its own day.
  const lead = row ? 0 : (dateOf(of[0].iso).getDay() + 6) % 7;
  const column = (i: number) => Math.floor((i + lead) / 7);
  // Each month's name over the week its first day is in, once there are enough weeks to need it.
  const months = row || column(of.length - 1) < 5 ? [] : of.flatMap((d, i) => (d.iso.endsWith('-01') || i === 0 ? [{ at: column(i), words: dateOf(d.iso).toLocaleDateString('en-AU', { month: 'short' }) }] : [])).filter((m, i, l) => !l[i + 1] || l[i + 1].at - m.at > 2);
  const stop = of.findLast((d) => d.iso === today)?.iso ?? of.at(-1)!.iso;
  return (
    <div className="g-squares" role="group" aria-label={name} data-row={row || undefined} style={vars({ '--size': `${size}px` })} onKeyDown={(e) => walk(e, row ? 1 : 7)}>
      {months.length > 0 && <p aria-hidden="true">{months.map((m) => <span key={m.at} style={vars({ '--at': m.at })}>{m.words}</span>)}</p>}
      <div>
        {Array.from({ length: lead }, (_, i) => <i key={i} data-is="before" />)}
        {of.map((d, i) => {
          const say = d.say ?? `${longDay(d.iso, today)}${SQUARE[d.is]}`;
          return onPick ? <button key={i} type="button" tabIndex={d.iso === stop ? 0 : -1} data-is={d.is} data-today={d.iso === today || undefined} aria-label={say} title={say} onClick={() => onPick(d.iso)} /> : <i key={i} data-is={d.is} data-today={d.iso === today || undefined} title={say} />;
        })}
      </div>
    </div>
  );
}

// ── Group day: Today, Meetings, a meeting, the Inbox, the weekly review, notices ──

export interface Share {
  id: string;
  name: string;
  /** Of the whole, 0 to 1. */
  part: number;
  title?: string;
}
/** One whole split between a few: the biggest first and the darkest, each name under its own piece. */
export function Split({ of, name, value, onPick }: { of: readonly Share[]; name: string; value?: string; onPick?(id: string): void }) {
  return (
    <div className="g-split" role="group" aria-label={name}>
      <span className="g-split-bar" aria-hidden="true">{of.map((s) => <i key={s.id} data-off={(!!value && value !== s.id) || undefined} style={{ flexGrow: s.part }} />)}</span>
      <span className="g-split-names">
        {of.map((s) => {
          const inside = <><i aria-hidden="true" /><b>{s.name}</b><small>{Math.max(1, Math.round(s.part * 100))}%</small></>;
          const look = { style: { flexGrow: s.part }, title: s.title };
          return onPick ? <button key={s.id} type="button" {...look} aria-pressed={value === s.id} onClick={() => onPick(s.id)}>{inside}</button> : <span key={s.id} {...look}>{inside}</span>;
        })}
      </span>
    </div>
  );
}

export interface Turn {
  id: string;
  /** What came of it: how tall it stands. */
  n: number;
  title: string;
  /** The one looked at, or one still to come. */
  is?: 'here' | 'ahead';
}
/** The turns of something that comes round, one after another. A press goes to one; the keys have the links beside it. */
export function Turns({ of, name, onOpen }: { of: readonly Turn[]; name: string; onOpen(id: string, e: MouseEvent): void }) {
  return (
    <span className="g-turns" role="group" aria-label={name}>
      {of.map((t) => <button key={t.id} type="button" tabIndex={-1} data-is={t.is} title={t.title} aria-label={t.title} style={vars({ '--tall': Math.min(6, t.n) })} onClick={(e) => t.is !== 'here' && onOpen(t.id, e)} />)}
    </span>
  );
}

export interface Pair {
  id: string;
  label: string;
  /** What was done, and what came in. Null: nobody counted, so nothing is drawn for it. */
  done: number;
  came: number | null;
}
/** Week by week, what was done beside what came in: done stands solid, what came in is only drawn round. */
export function Against({ of, done, came, name, height = 112 }: { of: readonly Pair[]; done: string; came: string; name: string; height?: number }) {
  const most = Math.max(1, ...of.flatMap((p) => [p.done, p.came ?? 0]));
  const bar = (n: number, is?: 'came') => <i data-is={is} data-nought={!n || undefined} style={vars({ '--h': n / most })}><small>{n}</small></i>;
  return (
    <div className="g-against" role="group" aria-label={name} style={vars({ '--tall': `${height}px` })}>
      <p aria-hidden="true"><span><i />{done}</span><span><i data-is="came" />{came}</span></p>
      <div>
        {of.map((p, i) => {
          const say = `${p.label}: ${p.done} ${done.toLowerCase()}${p.came === null ? '' : `, ${p.came} ${came.toLowerCase()}`}`;
          return (
            <span key={p.id} role="img" aria-label={say} title={say} data-now={i === of.length - 1 || undefined}>
              <span>{bar(p.done)}{p.came !== null && bar(p.came, 'came')}</span>
              <span>{p.label}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export interface Stage<T extends string> {
  id: T;
  name: string;
  /** What it holds. */
  say?: ReactNode;
  /** Gone through already. */
  gone?: boolean;
}
/** The steps of something done in order, and where you are in it. Any of them is pressed to go to it. */
export function Through<T extends string>({ of, value, onChange, name }: { of: readonly Stage<T>[]; value: T; onChange(id: T): void; name: string }) {
  return (
    <ol className="g-through" aria-label={name}>
      {of.map((s, i) => (
        <li key={s.id}>
          <button type="button" data-is={s.id === value ? 'now' : s.gone ? 'gone' : undefined} aria-current={s.id === value ? 'step' : undefined} onClick={() => onChange(s.id)}>
            <i>{s.gone && s.id !== value ? <Shape of="done" /> : i + 1}</i>
            <span><b>{s.name}</b>{s.say && <small>{s.say}</small>}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// ── Group "folk" ──

export interface Time {
  id: string;
  iso: string;
  name: string;
}
const sooner = (a: string, b: string) => (a < b ? a : b);
const later = (a: string, b: string) => (a > b ? a : b);
/** How far back it goes, in days. */
export const HALF_YEAR = 182;
/** Each time on its day, so how often is seen at a glance. From the last one the usual gap is drawn, still to come as an
 *  outline, and what it has gone over by as a hatch. The line under it says what that comes to, or names the time under
 *  the pointer or the keys: left and right go along them, Enter opens one. */
export function Rhythm({ of, today, usual, next, say, name, onOpen }: { of: readonly Time[]; today: string; usual?: number | null; next?: Time; say: ReactNode; name: string; onOpen?(id: string, e: MouseEvent | KeyboardEvent): void }) {
  const [on, setOn] = useState<Time | null>(null);
  const [box, width] = useWidth<HTMLDivElement>();
  const met = useMemo(() => of.filter((t) => t.iso >= addDays(today, -HALF_YEAR)).toSorted((a, b) => a.iso.localeCompare(b.iso)), [of, today]);
  const last = met.at(-1);
  if (!last) return null;
  const due = usual ? addDays(last.iso, usual) : null;
  // Half a year back, or as far as it goes when that is less; ahead far enough for the next one.
  const start = later(addDays(today, -HALF_YEAR), sooner(addDays(today, -42), addDays(met[0].iso, -7)));
  const end = sooner(addDays(today, 75), [addDays(today, 12), next ? addDays(next.iso, 5) : '', due ? addDays(due, 5) : ''].reduce(later));
  const at = (iso: string) => (daysApart(start, iso < end ? iso : end) / daysApart(start, end)) * 100;
  const left = (iso: string) => ({ insetInlineStart: `${at(iso)}%` });
  const from = dateOf(start);
  const months = Array.from({ length: 9 }, (_, i) => isoOf(new Date(from.getFullYear(), from.getMonth() + 1 + i, 1))).filter((m) => m < end);
  // A month's name gives way to "Today", and to the end of the line.
  const room = (m: string) => ((off) => (off > 0 ? off > 22 && ((100 - at(m)) / 100) * width > 34 : off < -54))(((at(m) - at(today)) / 100) * width);
  const all = [...met, ...(next && next.iso <= end ? [next] : [])];
  const near = (e: MouseEvent<HTMLElement>): Time => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    return all.toSorted((a, b) => Math.abs(at(a.iso) - x) - Math.abs(at(b.iso) - x))[0];
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (step && !e.altKey) (e.preventDefault(), e.stopPropagation(), setOn(all[Math.max(0, Math.min(all.length - 1, (on ? all.indexOf(on) : all.indexOf(last)) + step))]));
    else if (on && onOpen && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), onOpen(on.id, e));
  };
  return (
    <div className="g-rhythm">
      <div ref={box} className="g-rhythm-line" role="slider" aria-label={name} aria-valuemin={1} aria-valuemax={all.length} aria-valuenow={all.indexOf(on ?? last) + 1} aria-valuetext={((t) => `${dayShort(t.iso)}, ${t.name}`)(on ?? last)} tabIndex={0} data-open={!!onOpen || undefined} onKeyDown={keys} onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOn((was) => was ?? last)} onBlur={() => setOn(null)} onPointerMove={(e) => setOn(near(e))} onPointerLeave={() => setOn(null)} onClick={(e) => onOpen?.(near(e).id, e)}>
        {months.map((m) => <small key={m} style={left(m)}>{room(m) && dateOf(m).toLocaleDateString('en-AU', { month: 'short' })}</small>)}
        <small className="g-rhythm-today" style={left(today)}>Today</small>
        {due && <i className="g-rhythm-usual" style={{ ...left(last.iso), width: `${at(due) - at(last.iso)}%` }} />}
        {due && due < today && <i className="g-rhythm-over" style={{ ...left(due), width: `${at(today) - at(due)}%` }} />}
        {all.map((t) => <b key={t.id + t.iso} data-on={t === on || undefined} data-coming={t === next || undefined} style={left(t.iso)} />)}
      </div>
      <p>{on ? <><b>{on.name}</b> <time dateTime={on.iso}>{dayShort(on.iso)}</time></> : say}</p>
    </div>
  );
}

export interface SharePart {
  id: string;
  name: string;
  /** Late, in the next seven days, or after that. */
  part: 'late' | 'week' | 'later';
  /** When it is due, beside its name. */
  when?: string;
}
export interface Sharer {
  id: string;
  name: string;
  /** Drawn before the name, and what is said under it. */
  face: ReactNode;
  under?: ReactNode;
  /** Late first, then as they fall due. */
  things: readonly SharePart[];
}
const SHARES = [['late', 'late'], ['week', 'this week'], ['later', 'later']] as const;
/** `Load` with every task by itself: red is late, ink is due this week, an outline comes after that. All to one measure, so
 *  a longer line is more to do. Press somebody for just theirs; drop a task on them, or a brick from another line, to give
 *  it to them. Up and down walk the lines, left and right what is on one, and Alt with up or down hands that on. */
export function Shares({ of, name, value, onPick, onMenu, onDrop, takes, onLift, onStep, none = 'Nothing on' }: { of: readonly Sharer[]; name: string; value?: string; onPick(id: string): void; onMenu?(id: string, e: MouseEvent): void; onDrop?(id: string, e: DragEvent): void; takes?(id: string, e: DragEvent): boolean; onLift?(id: string, e: DragEvent): void; onStep?(id: string, by: 1 | -1): void; none?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const follow = useRef('');
  const [at, setAt] = useState('');
  // One brick picked out: by the keys, or under the pointer.
  const [picked, setPicked] = useState('');
  const [near, setNear] = useState('');
  const [held, setHeld] = useState(false);
  const row = (id: string) => box.current?.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"]`);
  const [over, drop] = useDrops(onDrop, takes, (id) => row(id)?.focus({ preventScroll: true }));
  const stop = of.some((x) => x.id === at) ? at : of.some((x) => x.id === value) ? value : of[0]?.id;
  const most = Math.max(1, ...of.map((x) => x.things.length));
  // One handed on keeps the keys with it.
  useEffect(() => {
    const to = follow.current && box.current?.contains(document.activeElement) ? of.find((x) => x.things.some((t) => t.id === follow.current)) : null;
    if (to && to.id !== at) row(to.id)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of]);
  const onKeyDown = (e: KeyboardEvent) => {
    const here = of.findIndex((x) => x.id === (e.target as HTMLElement).dataset.line);
    if (here < 0 || e.ctrlKey || e.metaKey) return;
    const { things } = of[here];
    const one = things.findIndex((t) => t.id === picked);
    const up = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.altKey) {
      if (!up || one < 0 || !onStep) return;
      follow.current = picked;
      onStep(picked, up as 1 | -1);
    } else if (up || e.key === 'Home' || e.key === 'End') {
      const to = up ? of[here + up] : of.at(e.key === 'Home' ? 0 : -1);
      follow.current = '';
      setPicked('');
      if (to) row(to.id)?.focus();
    } else if (side && things.length) setPicked(things[Math.max(0, Math.min(things.length - 1, one + side))].id);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const shown = held ? '' : near || picked;
  const seen = of.flatMap((x) => x.things).find((t) => t.id === shown);
  const brick = seen && box.current?.querySelector<HTMLElement>(`[data-brick="${CSS.escape(shown)}"]`);
  const line = brick && (brick.offsetParent as HTMLElement);
  const spot = brick && line && { left: line.offsetLeft + brick.offsetLeft, top: line.offsetTop + brick.offsetTop + brick.offsetHeight };
  const end = !!spot && spot.left > box.current!.clientWidth * 0.55;
  return (
    <div ref={box} className="g-shares" role="group" aria-label={name} style={vars({ '--most': most })} onKeyDown={onKeyDown} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && (setPicked(''), (follow.current = ''))}>
      {of.map((x) => (
        <button
          key={x.id}
          type="button"
          data-line={x.id}
          data-movable={onStep ? '' : undefined}
          data-over={over === x.id || undefined}
          tabIndex={x.id === stop ? 0 : -1}
          aria-pressed={value === x.id}
          onClick={() => onPick(x.id)}
          onFocus={() => setAt(x.id)}
          onContextMenu={onMenu && ((e) => (e.preventDefault(), onMenu(x.id, e)))}
          {...drop(x.id)}
        >
          {x.face}
          <span className="g-share-who"><b>{x.name}</b>{x.under && <small>{x.under}</small>}</span>
          <span className="g-share-run" aria-hidden="true">
            {x.things.map((t) => (
              <i
                key={t.id}
                data-brick={t.id}
                data-part={t.part}
                data-on={shown === t.id || undefined}
                draggable={!!onLift || undefined}
                onPointerEnter={() => setNear(t.id)}
                onPointerLeave={() => setNear('')}
                onDragStart={onLift && ((e) => (e.stopPropagation(), setHeld(true), addEventListener('dragend', () => (setHeld(false), setNear('')), { once: true }), onLift(t.id, e)))}
              />
            ))}
          </span>
          <span className="g-share-say">
            {SHARES.map(([part, words]) => [part, words, x.things.filter((t) => t.part === part).length] as const).filter(([, , n]) => n).map(([part, words, n], i) => <span key={part} data-late={part === 'late' || undefined}>{i > 0 && ', '}{n} {words}</span>)}
            {!x.things.length && none}
          </span>
        </button>
      ))}
      {seen && spot && <div className="g-tip g-shares-tip" data-end={end || undefined} style={spot}><b>{seen.name}</b>{seen.when && <span>{seen.when}</span>}</div>}
      <span className="g-said" role="status">{((t) => (t ? `${t.name}${t.when ? `, ${t.when}` : ''}` : ''))(of.find((x) => x.id === at)?.things.find((t) => t.id === picked))}</span>
    </div>
  );
}

// ── folk: what is due along the months ──

export interface DueDay {
  id: string;
  iso: string;
  name: string;
  /** 1 comes each month, 2 each quarter, 3 once a year: the more seldom, the taller it stands. */
  seldom: 1 | 2 | 3;
  /** Not given, it is still to come. */
  is?: 'done' | 'late' | 'soon';
  /** What else is said when it is pointed at: "in 11 days", "Done 18 Dec". */
  say?: string;
}
/** From the first day of one month to the first of another. */
export interface Months {
  from: string;
  to: string;
}
const alongMonths = (iso: string, over: Months) => vars({ '--at': daysApart(over.from, iso) / daysApart(over.from, over.to) });
const monthsOf = (over: Months): string[] => {
  const from = dateOf(over.from);
  return Array.from({ length: Math.round(daysApart(over.from, over.to) / 30.4) }, (_, i) => isoOf(new Date(from.getFullYear(), from.getMonth() + i, 1)));
};
const WORST = ['late', 'soon', undefined, 'done'] as const;
/** What is due along the months, a stroke for each day: an outline is still to come (amber when it is close), solid is done
 *  or, in red, late. The one under the pointer or the keys says its name; pressed, `onPick` has it. Lines under each other
 *  are drawn over the same months, which `MonthNames` puts above them. */
export function Due({ of, over, today, name, onPick }: { of: readonly DueDay[]; over: Months; today: string; name: string; onPick?(these: readonly DueDay[], at: HTMLElement): void }) {
  const [on, setOn] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const days = useMemo(() => {
    const by = new Map<string, DueDay[]>();
    for (const d of of) if (d.iso >= over.from && d.iso < over.to) by.set(d.iso, [...(by.get(d.iso) ?? []), d]);
    return [...by].sort(([a], [b]) => a.localeCompare(b));
  }, [of, over]);
  if (!days.length) return null;
  const next = days.find(([iso]) => iso >= today) ?? days.at(-1)!;
  const seen = days.find(([iso]) => iso === on);
  const says = ([iso, these]: (typeof days)[number]) => `${longDay(iso, today)}: ${these.map((d) => `${d.name}${d.say ? `, ${d.say}` : ''}`).join('; ')}`;
  const pick = ([iso, these]: (typeof days)[number]) => onPick?.(these, box.current!.querySelector<HTMLElement>(`[data-day="${iso}"]`)!);
  const near = (e: MouseEvent<HTMLElement>): (typeof days)[number] => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const iso = addDays(over.from, Math.round(((e.clientX - left) / width) * daysApart(over.from, over.to)));
    return days.reduce((a, b) => (Math.abs(daysApart(iso, b[0])) < Math.abs(daysApart(iso, a[0])) ? b : a));
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (step && !e.altKey) (e.preventDefault(), e.stopPropagation(), setOn(days[Math.max(0, Math.min(days.length - 1, days.indexOf(seen ?? next) + (seen ? step : 0)))][0]));
    else if (seen && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), e.stopPropagation(), pick(seen));
  };
  return (
    <div ref={box} className="g-due" role="slider" aria-label={name} aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={days.indexOf(seen ?? next) + 1} aria-valuetext={says(seen ?? next)} tabIndex={0} data-open={!!onPick || undefined} onKeyDown={keys} onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOn(next[0])} onBlur={() => setOn('')} onPointerMove={(e) => setOn(near(e)[0])} onPointerLeave={() => setOn('')} onClick={(e) => pick(near(e))}>
      {monthsOf(over).map((m) => <i key={m} style={alongMonths(m, over)} />)}
      <i className="g-due-today" style={alongMonths(today, over)} />
      {days.map(([iso, these]) => <b key={iso} data-day={iso} data-seldom={Math.max(...these.map((d) => d.seldom))} data-is={WORST.find((is) => these.some((d) => d.is === is))} data-on={iso === on || undefined} style={alongMonths(iso, over)} />)}
      {seen && <span className="g-tip" data-end={daysApart(over.from, on) > daysApart(over.from, over.to) * 0.6 || undefined} style={alongMonths(on, over)}><b>{longDay(on, today)}</b>{seen[1].map((d) => <span key={d.id}>{d.name}{d.say && <small>{d.say}</small>}</span>)}</span>}
    </div>
  );
}
/** The names of the months over them: every one where there is room, else every second or third. */
export function MonthNames({ over }: { over: Months }) {
  const [box, width] = useWidth<HTMLSpanElement>();
  const months = monthsOf(over);
  const skip = [1, 2, 3, 4, 6].find((n) => (width / months.length) * n >= 34) ?? 6;
  return (
    <span ref={box} className="g-month-names" aria-hidden="true">
      {width > 0 && months.filter((_, i) => i % skip === 0).map((m) => <span key={m} style={alongMonths(m, over)}>{dateOf(m).toLocaleDateString('en-AU', { month: 'short' })}</span>)}
    </span>
  );
}

// ── papers: what a list is made of ──

export interface OnShelf {
  id: string;
  name: ReactNode;
  n: number;
  /** For one that is a colour, that colour. */
  mark?: string;
  /** Drawn as the figure it is the key to draws it, where that isn't a square. */
  shape?: 'dot' | 'ring' | 'bar' | 'dash';
  /** What is wrong with it, or what it stands for, in a few words under its name. */
  say?: string;
  title?: string;
  menu?(): MenuItem[];
}
/** The biggest first, each with a line as long as its share. Pressed, the list beside it shows just that; more than one
 *  can be on, and pressed again it is off. Eight stand in sight, and the rest when they are asked for. `top` is what a
 *  whole line stands for, so the lines keep their scale as the numbers change. */
export function Shelf({ name, of, value, onChange, top: whole, most = 8 }: { name: string; of: readonly OnShelf[]; value: readonly string[]; onChange(next: string[]): void; top?: number; most?: number }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  const top = Math.max(1, whole ?? 0, ...of.map((x) => x.n));
  const long = of.length > most + 1;
  // What is chosen stays in sight, however small it is.
  const shown = long && !all ? of.filter((x, i) => i < most || value.includes(x.id)) : of;
  return (
    <section className="g-shelf" role="group" aria-label={name}>
      <h3>{name}{value.length > 0 && <button type="button" onClick={() => onChange([])}>Any</button>}</h3>
      {shown.map((x) => {
        const on = value.includes(x.id);
        return (
          <button key={x.id} type="button" aria-pressed={on} data-nought={!x.n || undefined} title={x.title} style={vars({ '--part': x.n / top })} onClick={() => onChange(on ? value.filter((v) => v !== x.id) : [...value, x.id])} onContextMenu={x.menu && ((e) => (e.preventDefault(), openMenu(e, x.menu!())))}>
            <b>{x.mark && <i data-shape={x.shape} style={{ color: x.mark }} />}{x.name}{x.say && <small>{x.say}</small>}</b>
            <span>{x.n.toLocaleString('en-AU')}</span>
          </button>
        );
      })}
      {long && <button type="button" className="g-shelf-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `The biggest ${most}` : `All ${of.length}`}</button>}
    </section>
  );
}

// ── Packs ──

/** The days a list of lives is drawn over: far enough back to see them start, far enough on to see them end, and never
 *  so far that the near ones are a dot. */
export function lifeOver(of: readonly { from?: string | null; to?: string | null }[], today: string, back = 400, on = 1100): { lo: string; hi: string } {
  const from = of.map((x) => x.from).filter((x): x is string => !!x).toSorted()[0];
  const to = of.map((x) => x.to).filter((x): x is string => !!x).toSorted().at(-1);
  const lo = [addDays(today, -back), from && from < today ? from : addDays(today, -30)].toSorted().at(-1)!;
  const hi = [addDays(today, on), addDays(to && to > today ? to : addDays(today, 60), 20)].toSorted()[0];
  return { lo, hi };
}
const partOf = (iso: string, o: { lo: string; hi: string }) => Math.max(0, Math.min(1, daysApart(o.lo, iso) / Math.max(1, daysApart(o.lo, o.hi))));

/** What runs for a time, from its first day to its last: solid to today, an outline from there, a hatch from its last
 *  day when it is late, and a mark on the day that matters before the end (the last day to give notice). `over` is the same for every line of one list. */
export function Life({ from, to, mark, today, over, tone = 'none', name }: { from?: string | null; to?: string | null; mark?: string | null; today: string; over: { lo: string; hi: string }; tone?: Tone; name: string }) {
  const a = partOf(from ?? over.lo, over);
  const b = partOf(to ?? over.hi, over);
  const now = partOf(today, over);
  return (
    <span className="g-life" data-tone={tone} role="img" aria-label={name} title={name} style={vars({ '--from': a, '--to': b, '--now': now })}>
      <i className="g-life-gone" data-open={(!!from && from < over.lo) || !from || undefined} />
      {b > now && <i className="g-life-left" data-open={!to || to > over.hi || undefined} />}
      {b < now && tone === 'bad' && <i className="g-life-over" />}
      {mark && mark >= over.lo && mark <= over.hi && <i className="g-life-mark" style={vars({ '--at': partOf(mark, over) })} />}
      <i className="g-life-now" />
    </span>
  );
}
/** The months to name along a line of that many days, a January by its year: as many as there is room to say, none past
 *  the end or, where the line has a tag for today, under it. `at` is how far along, 0 to 1. */
export function monthsAlong(lo: string, long: number, width: number, today?: string, least = 1): { at: number; words: string }[] {
  const by = [1, 3, 6, 12, 24, 60, 120].find((m) => m >= least && ((m * 30) / long) * width >= 40) ?? 240;
  const from = dateOf(lo);
  const now = today ? daysApart(lo, today) / long : null;
  const all: { at: number; words: string }[] = [];
  for (let m = new Date(from.getFullYear(), Math.floor(from.getMonth() / by) * by + by, 1); daysApart(lo, isoFrom(m)) <= long; m = new Date(m.getFullYear(), m.getMonth() + by, 1)) all.push({ at: daysApart(lo, isoFrom(m)) / long, words: m.getMonth() ? m.toLocaleDateString('en-AU', { month: 'short' }) : String(m.getFullYear()) });
  // A name runs to the right of its day, so one before today needs its own length clear of the tag as well.
  const clear = (off: number) => off > 28 || off < -62;
  return all.filter((d) => (now === null || clear((d.at - now) * width)) && (1 - d.at) * width > 36);
}

/** The years (or months) those lines are drawn over, for the heading of their column. */
export function LifeDays({ today, over }: { today: string; over: { lo: string; hi: string } }) {
  const [box, width] = useWidth<HTMLSpanElement>();
  const long = daysApart(over.lo, over.hi);
  const now = partOf(today, over);
  return (
    <span ref={box} className="g-life-days" aria-hidden="true">
      {monthsAlong(over.lo, long, width || 600, today, long > 1300 ? 12 : long > 640 ? 6 : long > 250 ? 3 : 1).map((d) => <span key={d.at} style={vars({ '--at': d.at })}>{d.words}</span>)}
      <b style={vars({ '--at': now })}>Today</b>
    </span>
  );
}

/** One life across its page: its bar over the years, and under it each day that matters and how far off it is, which is
 *  pressed to change it. The first and last stand at their own ends of it, one between as near its mark as they let it. */
export function WholeLife({ of, today, tone = 'none', name, onPick }: { of: readonly { id: string; name: string; iso: string }[]; today: string; tone?: Tone; name: string; onPick?(id: string): void }) {
  const days = of.toSorted((a, b) => a.iso.localeCompare(b.iso));
  if (days.length < 2) return null;
  const [first, last] = [days[0].iso, days.at(-1)!.iso];
  const over = { lo: first, hi: last > today ? last : addDays(today, 1) };
  // Between two names, room for as long as there is between their days: one stands as near its own as the others let it.
  const apart = days.slice(1).map((d, i) => `minmax(18px, ${Math.max(0.01, partOf(d.iso, over) - partOf(days[i].iso, over))}fr) auto`);
  return (
    <div className="g-whole" role="group" aria-label={name}>
      <LifeDays today={today} over={over} />
      <Life from={first} to={last} mark={days.length > 2 ? days.at(-2)!.iso : null} today={today} over={over} tone={tone} name={name} />
      <div className="g-whole-days" style={{ gridTemplateColumns: `auto ${apart.join(' ')} minmax(0, ${1 - partOf(last, over)}fr)` }}>
        {days.map((d, i) => {
          const words = <><b>{d.name}</b><span>{longDay(d.iso, today)}</span><small>{farOff(daysApart(today, d.iso))}</small></>;
          const at = { gridColumn: 2 * i + 1 };
          return onPick ? <button key={d.id} type="button" style={at} title={`Change ${d.name.charAt(0).toLowerCase()}${d.name.slice(1)}`} onClick={() => onPick(d.id)}>{words}</button> : <span key={d.id} style={at}>{words}</span>;
        })}
      </div>
    </div>
  );
}

/** How far through a few set steps: those passed, the one it is at, those to come. With `onPick` a step is pressed to
 *  move it there. `out`: it stopped at this one. `wide`: over the page, each step's name under it. `marks`: every one up to
 *  it counts, as in 4 out of 5. */
export function Steps({ of, at, out, name, onPick, wide, marks }: { of: readonly string[]; at: number; out?: boolean; name: string; onPick?(at: number): void; wide?: boolean; marks?: boolean }) {
  return (
    <span className="g-steps" role="group" aria-label={name} data-out={out || undefined} data-wide={wide || undefined} data-marks={marks || undefined} onKeyDown={(e) => walk(e)}>
      {of.map((s, i) => {
        const is = i < at ? 'gone' : i === at ? 'now' : 'yet';
        const words = wide ? s : undefined;
        return onPick ? <button key={s} type="button" data-is={is} tabIndex={i === Math.max(0, at) ? 0 : -1} aria-pressed={i === at} aria-label={s} title={wide ? undefined : s} onClick={() => onPick(i)}>{words}</button> : <i key={s} data-is={is} title={wide ? undefined : s}>{words}</i>;
      })}
    </span>
  );
}

/** How something stood each time it was asked, oldest first, this time last. A time it wasn't there is a small dot.
 *  `wide` spreads it over the page with each time's `under` words below it, every second one where there are many. */
export function Stood({ of, name, onPick, wide }: { of: readonly { id: string; is: Stands | null; say: string; under?: string }[]; name: string; onPick?(id: string): void; wide?: boolean }) {
  const inside = (x: { is: Stands | null; under?: string }) => <>{x.is ? <Shape of={x.is} /> : <i />}{wide && x.under && <small aria-hidden="true">{x.under}</small>}</>;
  return (
    <span className="g-stood" data-wide={wide || undefined} data-many={of.length > 14 || undefined} role="group" aria-label={name} onKeyDown={(e) => walk(e)}>
      {of.map((x, i) => (onPick ? <button key={x.id} type="button" tabIndex={i === of.length - 1 ? 0 : -1} aria-label={x.say} title={x.say} onClick={() => onPick(x.id)}>{inside(x)}</button> : <span key={x.id} role="img" aria-label={x.say} title={x.say}>{inside(x)}</span>))}
    </span>
  );
}

/** A measure's last days or weeks as a small line beside its name, the last one marked. What isn't known is passed over. */
export function Trail({ of, name, width = 132, height = 28 }: { of: readonly (number | null)[]; name: string; width?: number; height?: number }) {
  const known = of.flatMap((n, i) => (n === null ? [] : [{ n, i }]));
  if (known.length < 2) return null;
  const low = Math.min(...known.map((p) => p.n));
  const span = Math.max(...known.map((p) => p.n)) - low;
  const at = known.map((p) => [5 + (p.i / (of.length - 1)) * (width - 10), span ? height - 5 - ((p.n - low) / span) * (height - 10) : height / 2] as const);
  const [x, y] = at.at(-1)!;
  return (
    <svg className="g-trail" width={width} height={height} role="img" aria-label={name}>
      <title>{name}</title>
      <path d={at.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('')} />
      <circle cx={x} cy={y} r="3" />
    </svg>
  );
}
