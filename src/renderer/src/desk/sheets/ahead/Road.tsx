// The road ahead: six weeks of days, near ones wide enough to read what is in them, far ones narrower the further off
// they are. A day is as tall as the time it has. What is laid in it stands up from the bottom, each as tall as it is long;
// what meetings take is hatched off the top. A project's days hang over it as flags. Drag a piece to another day, or walk
// the days with the arrows and move one along with Alt.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react';
import { howLong, namesUnder } from '../../../../../shared/day-hours';
import type { LaidDay } from '../../../../../shared/ahead';
import { dateOf, longDay } from '../../../../../shared/hub';
import { plural } from '../../../../../shared/words';
import { useWidth, wideAs } from '../../kit/figures';
import { briefly } from '../../kit/words';

export type Tone = 'ok' | 'soon' | 'miss' | 'was';
export interface Flag {
  id: string;
  iso: string;
  name: string;
  say: string;
  /** How sure the day is, where somebody's record speaks for it. */
  sure?: 'sure' | 'likely' | 'doubtful';
}
export interface OnDay {
  name: string;
  min: number;
}
const vars = (v: Record<string, string | number>) => v as CSSProperties;
/** The days that are wide enough to read. */
const NEAR = 7;
const TALL = 300;
const LINE = 14;
const FLAG = 26;
const FLAG_FONT = '400 12.5px "iA Quattro"';
const FOOT_FONT = '400 12px "iA Quattro"';

/** The fullest way of saying it that the foot of a day has room for. All of it is said when the day is pointed at. */
const footOf = (wide: number, ...ways: string[]): string => ways.find((w) => wide - 4 >= wideAs(w, FOOT_FONT)) ?? '';

/** How many lines words take, laid as the page lays them. */
function linesOf(words: string, wide: number): number {
  let lines = 1;
  let x = 0;
  const gap = wideAs(' ', FLAG_FONT);
  for (const w of words.split(/\s+/)) {
    const long = wideAs(w, FLAG_FONT);
    if (long > wide) return Infinity;
    if (x && x + gap + long > wide) (lines++, (x = 0));
    x += (x ? gap : 0) + long;
  }
  return lines;
}
/** What of its words a piece has room for: all of them, the first of them, or none. */
function wordsIn(words: string, wide: number, tall: number): string {
  // Past five lines it is a paragraph, not a name: the list under the road has all of it.
  const lines = Math.min(5, Math.floor(tall / LINE));
  const line = wide - 23;
  if (lines < 1 || line < 60) return '';
  if (linesOf(words, line) <= lines) return words;
  for (let most = Math.min(words.length - 1, Math.ceil((lines * line) / 6)); most >= 12; most -= 3) {
    const cut = briefly(words, most);
    // "Ring" by itself says nothing: better bare, with the whole of it a point away.
    if (!cut.includes(' ') && words.includes(' ')) return '';
    if (linesOf(cut, line) <= lines) return cut;
  }
  return '';
}

/** A day off further on with nothing in it: there to be seen, not pressed. */
const idle = (d: LaidDay, i: number): boolean => i >= NEAR && !!d.off && !d.of.length;

export function Road({ of, booked, flags, today, value, wordsOf, toneOf, onPick, onOpenFlag, onLift, onDrop, onStep, takes }: { of: readonly LaidDay[]; booked: ReadonlyMap<string, readonly OnDay[]>; flags: readonly Flag[]; today: string; value?: string; wordsOf(key: string): string; toneOf(key: string, iso: string): Tone; onPick(iso: string): void; onOpenFlag(id: string): void; onLift?(key: string, e: DragEvent): void; onDrop?(iso: string, e: DragEvent): void; onStep?(key: string, by: 1 | -1): void; takes?(e: DragEvent): boolean }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState('');
  const [picked, setPicked] = useState(-1);
  const [over, setOver] = useState('');
  const [tip, setTip] = useState('');
  const follow = useRef('');
  const days = useMemo(() => of.slice(0, width < 560 ? 10 : width < 900 ? 14 : width < 1200 ? 28 : of.length), [of, width]);
  const cols = useMemo(() => {
    const near = width < 560 ? 1 : 6;
    const weigh = days.map((d, i) => (d.off && !d.of.length ? (i < NEAR ? Math.min(1.6, near * 0.45) : 0.42) : i < NEAR ? near : i < 14 && near > 1 ? 1.7 : 1));
    const all = weigh.reduce((a, b) => a + b, 0) || 1;
    let x = 0;
    return weigh.map((w) => {
      const wide = (w / all) * width;
      const col = { left: x, wide };
      x += wide;
      return col;
    });
  }, [days, width]);

  const top = Math.max(60, ...days.map((d) => Math.max(d.used, d.min + (d.off ? 0 : d.booked ? 30 : 0))));
  const near = days.slice(0, NEAR).flatMap((d) => d.of.map((b) => b.min));
  // Tall enough that the shortest piece near by can say what it is, if that leaves the page room for the rest.
  const each = Math.min(360 / top, Math.max(TALL / top, near.length ? 21 / Math.min(...near) : 0));
  const tall = Math.ceil(top * each);

  const shown = useMemo(() => flags.filter((f) => days.some((d) => d.iso === f.iso)).map((f) => ({ ...f, name: briefly(f.name, 34) })), [flags, days]);
  const hung = useMemo(() => {
    const places = shown.map((f) => {
      const i = days.findIndex((d) => d.iso === f.iso);
      return { at: (cols[i]?.left ?? 0) + (cols[i]?.wide ?? 0) / 2, wide: wideAs(f.name, FLAG_FONT) + 14 };
    });
    const put = width ? namesUnder(places, width, 12) : [];
    return shown.map((f, i) => ({ ...f, at: places[i].at, left: put[i]?.left ?? 0, row: put[i]?.row ?? 0 })).filter((f) => f.row < 4);
  }, [shown, days, cols, width]);
  const rows = hung.length ? Math.max(...hung.map((f) => f.row)) + 1 : 0;

  const btn = (iso: string) => box.current?.querySelector<HTMLElement>(`[data-day="${iso}"]`);
  const stop = days.some((d) => d.iso === at) ? at : days.some((d) => d.iso === value) ? value : today;
  useEffect(() => {
    const day = follow.current && box.current?.contains(document.activeElement) ? days.find((d) => d.of.some((b) => b.key === follow.current)) : null;
    if (!day) return;
    setPicked(day.of.findIndex((b) => b.key === follow.current));
    if (day.iso !== at) btn(day.iso)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);
  const onKeyDown = (e: KeyboardEvent) => {
    const here = days.findIndex((d) => d.iso === (e.target as HTMLElement).dataset.day);
    if (here < 0 || e.ctrlKey || e.metaKey) return;
    const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const along = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    const bits = days[here].of;
    if (e.altKey) {
      const one = bits[Math.max(0, picked)];
      if (!side || !one || !onStep) return;
      follow.current = one.key;
      onStep(one.key, side as 1 | -1);
    } else if (side || e.key === 'Home' || e.key === 'End') {
      follow.current = '';
      setPicked(-1);
      const live = days.filter((d, i) => !idle(d, i));
      const to = side ? live[live.indexOf(days[here]) + side] : e.key === 'Home' ? live[0] : live.at(-1);
      if (to) btn(to.iso)?.focus();
    } else if (along && bits.length) {
      follow.current = '';
      setPicked((n) => Math.max(0, Math.min(bits.length - 1, n + along)));
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // The month is said once, under the first day with a number that has no weekday under it.
  const months = new Set<number>();
  days.forEach((d, i) => {
    const wide = cols[i]?.wide ?? 0;
    const said = !(i < NEAR && wide > 24) && !(d.off && !d.of.length) && (wide > 19 || dateOf(d.iso).getDay() === 1);
    if (said && days[0].iso.slice(0, 7) !== d.iso.slice(0, 7) && ![...months].some((m) => days[m].iso.slice(0, 7) === d.iso.slice(0, 7))) months.add(i);
  });
  const seen = days.findIndex((d) => d.iso === tip);
  const day = days[seen];
  return (
    <div ref={box} className="ah-road" role="group" aria-label={`The next ${plural(Math.ceil(days.length / 7), 'week')}`} style={vars({ '--tall': `${tall}px`, '--flags': `${rows * FLAG + (rows ? 6 : 0)}px` })} onKeyDown={onKeyDown}>
      {hung.map((f) => <i key={`l${f.id}`} className="ah-pole" aria-hidden="true" style={vars({ left: `${f.at}px`, top: `${(rows - f.row) * FLAG}px` })} />)}
      {hung.map((f) => (
        <button key={f.id} type="button" className="ah-flag" data-sure={f.sure} style={vars({ left: `${f.left}px`, top: `${(rows - 1 - f.row) * FLAG}px` })} title={f.say} onClick={() => onOpenFlag(f.id)}>
          {f.name}
        </button>
      ))}
      {width > 0 && days.map((d, i) => {
        const { left, wide } = cols[i];
        const on = dateOf(d.iso);
        if (idle(d, i)) return <span key={d.iso} className="ah-day" data-off="" title={`${longDay(d.iso, today)}: ${d.off}`} style={vars({ left: `${left}px`, width: `${wide}px` })}><span className="ah-lane">{d.off !== 'Day off' && wide > 18 && <span className="ah-why">{d.off}</span>}</span><b /><span /></span>;
        const wideEnough = i < NEAR && wide > 60;
        const meets = booked.get(d.iso) ?? [];
        const usual = d.off ? 0 : Math.max(0, Math.min(top, d.min + d.booked) - d.min);
        let up = 0;
        const say = `${longDay(d.iso, today)}: ${d.off ? d.off : `${howLong(d.used)} of ${howLong(d.min)}`}${d.of.length ? `, ${plural(d.of.length, 'task')}` : ''}${meets.length ? `, ${plural(meets.length, 'meeting')}` : ''}`;
        return (
          <button
            key={d.iso}
            type="button"
            className="ah-day"
            data-day={d.iso}
            data-movable={onStep ? '' : undefined}
            data-off={d.off ? '' : undefined}
            data-today={d.iso === today || undefined}
            data-over={over === d.iso || undefined}
            data-monday={(on.getDay() === 1 && i > 0) || undefined}
            aria-pressed={value === d.iso}
            aria-label={say}
            tabIndex={d.iso === stop ? 0 : -1}
            style={vars({ left: `${left}px`, width: `${wide}px` })}
            onClick={() => onPick(d.iso)}
            onFocus={(e) => (setAt(d.iso), (e.target as HTMLElement).matches(':focus-visible') && setTip(d.iso))}
            onBlur={() => setTip('')}
            onPointerEnter={() => setTip(d.iso)}
            onPointerLeave={() => setTip('')}
            onDragOver={onDrop && ((e) => { if (takes && !takes(e)) return; e.preventDefault(); setOver(d.iso); })}
            onDragLeave={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null) && setOver((x) => (x === d.iso ? '' : x))}
            onDrop={onDrop && ((e) => (e.preventDefault(), setOver(''), onDrop(d.iso, e)))}
          >
            <span className="ah-lane" aria-hidden="true">
              {d.off && d.off !== 'Day off' && wide > 18 && !d.of.length && <span className="ah-why">{d.off}</span>}
              {!d.off && <span className="ah-room" style={{ height: d.min * each }} />}
              {usual > 0 && d.booked > 0 && (
                <span className="ah-booked" style={{ bottom: d.min * each, height: Math.min(tall - d.min * each, usual * each) }}>
                  {wideEnough && usual * each > 18 && <em>{meets.length === 1 && usual * each > 30 ? briefly(meets[0].name, Math.floor((usual * each - 6) / LINE) * Math.floor((wide - 16) / 6.4)) : plural(meets.length, 'meeting')}</em>}
                </span>
              )}
              {d.of.map((b, n) => {
                const h = Math.max(3, b.min * each - 2);
                const from = up;
                up += b.min * each;
                const words = wideEnough ? wordsIn(wordsOf(b.key), wide, h) : '';
                return (
                  <i
                    key={`${b.key}${b.part?.[0] ?? ''}`}
                    className="ah-bit"
                    data-tone={toneOf(b.key, d.iso)}
                    data-near={wideEnough || undefined}
                    data-low={h < 36 || undefined}
                    data-on={(at === d.iso && picked === n) || undefined}
                    draggable={!!onLift || undefined}
                    onDragStart={onLift && ((e) => (e.stopPropagation(), onLift(b.key, e)))}
                    style={{ bottom: from, height: h }}
                  >
                    {words}
                  </i>
                );
              })}
            </span>
            <b>{d.iso === today ? 'Today' : wideEnough ? on.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric' }) : i < NEAR && wide > 24 ? on.getDate() : d.off && !d.of.length ? '' : wide > 19 ? on.getDate() : on.getDay() === 1 ? on.getDate() : ''}</b>
            <span>{wideEnough ? (d.off ? footOf(wide, d.off) : d.min ? footOf(wide, `${howLong(d.used)} of ${howLong(d.min)}`, howLong(d.used)) : footOf(wide, 'No time left', 'Full')) : i < NEAR && wide > 24 ? on.toLocaleDateString('en-AU', { weekday: 'short' }) : months.has(i) ? on.toLocaleDateString('en-AU', { month: 'short' }) : ''}</span>
          </button>
        );
      })}
      {day && (day.of.length > 0 || (booked.get(day.iso)?.length ?? 0) > 0 || day.off) && (
        <div className="g-tip ah-tip" data-end={cols[seen].left > width / 2 || undefined} style={{ left: cols[seen].left > width / 2 ? cols[seen].left + cols[seen].wide : cols[seen].left }}>
          <b>{longDay(day.iso, today)}</b>
          {day.off && !day.of.length && <span>{day.off}</span>}
          {day.of.slice(0, 7).map((b, n) => <span key={b.key} data-on={(at === day.iso && picked === n) || undefined}>{briefly(wordsOf(b.key), 72)} <small>{howLong(b.min)}{b.part ? `, part ${b.part[0]} of ${b.part[1]}` : ''}</small></span>)}
          {day.of.length > 7 && <small>{day.of.length - 7} more</small>}
          {(booked.get(day.iso) ?? []).slice(0, 4).map((m, n) => <span key={`m${n}`}>{m.name} <small>{m.min ? howLong(m.min) : 'All day'}</small></span>)}
        </div>
      )}
      <span className="g-said" role="status">{picked >= 0 ? ((d) => (d?.of[picked] ? `${wordsOf(d.of[picked].key)}, ${longDay(d.iso, today)}` : ''))(days.find((d) => d.iso === at)) : ''}</span>
    </div>
  );
}
