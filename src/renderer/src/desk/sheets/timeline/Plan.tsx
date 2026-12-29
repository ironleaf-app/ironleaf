// A plan over time, drawn with ruled lines: a row for each project, or for each dated thing of one. A date is a button:
// drag it to another day, or hold Alt and press the arrow keys.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { longDay } from '../../../../../shared/hub';
import { isoDay, PX_PER_DAY, span, ticks, ZOOMS, type TimelineProject, type Zoom } from '../../../../../shared/timeline';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { useOwnBar } from '../../kit/bar';
import { Run } from '../../kit/figures';
import { briefly } from '../../kit/words';
import { away } from '../projects/say';

export interface PlanMark {
  id: string;
  day: number;
  /** What it is, said at the foot with its day when it is under the pointer or the keys. */
  name: string;
  /** Written under it; none for a small one. */
  words?: string;
  /** The rest of what is said: whose it is, what is wrong with it. */
  more?: string;
  tone?: 'late' | 'soon';
  done?: boolean;
  due?: boolean;
  movable?: boolean;
}
export interface PlanRow { key: string; name: string; say?: ReactNode; tone?: 'late' | 'soon'; done?: boolean; from?: number; to?: number; /** How much of it is done, 0 to 1; null when nothing says. */ part?: number | null; marks: PlanMark[] }
export interface PlanPart { key: string; name?: string; /** Beside its name: how far along it is, 0 to 1, and whatever else is known of it. */ part?: number | null; say?: ReactNode; rows: PlanRow[] }

const LANE = 19;
/** Where a date's words begin, from the left of its mark, which is 25 wide. */
const wordsFrom = 10;
const wide = (words: string) => words.length * 6.9 + 20;

/** Where a row's words go: each under its mark, on the first line with room; what has no room is said at the foot. */
function lanes(marks: PlanMark[], x: (day: number) => number): Map<string, number> {
  const ends: number[] = [];
  const at = new Map<string, number>();
  for (const m of marks) {
    if (!m.words) continue;
    let lane = ends.findIndex((end) => end <= x(m.day));
    if (lane < 0) lane = ends.length;
    if (lane > 3) continue;
    ends[lane] = x(m.day) + wide(m.words);
    at.set(m.id, lane);
  }
  return at;
}

/** What is drawn in a run: how much is done, what should be by today and isn't, and how far past its last day it is. */
function fills(r: PlanRow, lo: number, hi: number, today: number): { is: 'done' | 'gap' | 'over'; at: number; long: number }[] {
  const part = r.done ? 1 : (r.part ?? 0);
  const gone = Math.max(0, Math.min(1, (today - lo) / (hi - lo)));
  return [
    ...(part > 0 ? [{ is: 'done' as const, at: 0, long: part }] : []),
    ...(!r.done && r.part != null && gone > part ? [{ is: 'gap' as const, at: part, long: gone - part }] : []),
    ...(!r.done && today > hi ? [{ is: 'over' as const, at: 1, long: (today - hi) / (hi - lo) }] : []),
  ];
}

export function Plan({ parts, today, zoom, onZoom, onOpen, onMove, onShift, menu, name, hint, fill }: {
  parts: PlanPart[];
  today: number;
  zoom: Zoom;
  onZoom(z: Zoom): void;
  onOpen(row: string, mark: string | undefined, e: MouseEvent): void;
  /** A date put on another day; its words stay where they were dropped until this settles. */
  onMove?(row: string, mark: string, day: number): Promise<unknown>;
  /** The whole run moved, start and end together. */
  onShift?(row: string, days: number): Promise<unknown>;
  menu?(row: string): MenuItem[];
  name: string;
  hint?: ReactNode;
  /** Takes the height it is given and scrolls inside it, dates staying at the top. */
  fill?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useOwnBar(box, !!fill);
  const [drag, setDrag] = useState<{ row: string; mark?: string; by: number; keys?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [near, setNear] = useState('');
  const press = useRef<{ x: number; moved: boolean } | null>(null);
  /** The press that ends a drag is not a press on the date. */
  const dragged = useRef(false);
  const middle = useRef<number | null>(null);
  const { from, to } = useMemo(() => span(parts.flatMap((p) => p.rows.map((r) => ({ marks: r.marks }) as unknown as TimelineProject)), today, zoom), [parts, today, zoom]);
  const [room, setRoom] = useState(0);
  // A plan shorter than the sheet is drawn wider, so its dates have the room there is.
  const ppd = Math.max(PX_PER_DAY[zoom], room / (to - from + 1));
  const scale = useMemo(() => ticks(from, to, zoom), [from, to, zoom]);
  const width = (to - from + 1) * ppd;
  const x = (day: number) => (day - from + 0.5) * ppd;
  /** The day a mark stands on now, while it or its whole run is being moved. */
  const dayOf = (row: string, m: PlanMark) => m.day + (drag?.row === row && (drag.mark ? drag.mark === m.id : m.movable && /#(start|due)/.test(m.id)) ? drag.by : 0);

  const names = () => box.current?.querySelector<HTMLElement>('.pj-plan-corner')?.offsetWidth ?? 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setRoom(Math.max(0, el.clientWidth - names()));
    const seen = new ResizeObserver(read);
    seen.observe(el);
    read();
    return () => seen.disconnect();
  }, []);
  const goTo = (day: number, share: number) => {
    const el = box.current;
    if (el) el.scrollLeft = Math.max(0, x(day) - (el.clientWidth - names()) * share);
  };
  // Today a quarter of the way in at first; after that the day in the middle stays there when the scale changes.
  useLayoutEffect(() => {
    goTo(middle.current ?? today, middle.current === null ? 0.25 : 0.5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, from, ppd]);
  // A date that has gone under the names takes its words with it: half a label says nothing.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver((all) => all.forEach((e) => e.target.toggleAttribute('data-gone', (e.rootBounds?.left ?? 0) > e.boundingClientRect.left + wordsFrom)), { root: el, rootMargin: `0px 0px 0px -${names()}px`, threshold: [0, 1 - wordsFrom / 25, 1] });
    el.querySelectorAll('.pj-plan-mark').forEach((m) => seen.observe(m));
    return () => seen.disconnect();
  }, [parts, zoom, from]);
  const scale_ = (z: Zoom | undefined) => {
    const el = box.current;
    if (!z || z === zoom || !el) return;
    middle.current = from + (el.scrollLeft + (el.clientWidth - names()) / 2) / ppd;
    onZoom(z);
  };
  const step = (by: number) => scale_(ZOOMS[ZOOMS.indexOf(zoom) + by]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) > 20) step(e.deltaY > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const moving = !!drag;
  useEffect(() => {
    if (!moving) return;
    const leave = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      press.current = null;
      setDrag(null);
    };
    window.addEventListener('keydown', leave, true);
    return () => window.removeEventListener('keydown', leave, true);
  }, [moving]);
  const drop = async () => {
    const d = drag;
    press.current = null;
    if (!d || saving) return;
    const mark = parts.flatMap((p) => p.rows).find((r) => r.key === d.row)?.marks.find((m) => m.id === d.mark);
    if (!d.by || (d.mark && !mark)) return setDrag(null);
    setSaving(true);
    await (mark ? onMove?.(d.row, mark.id, mark.day + d.by) : onShift?.(d.row, d.by))?.catch(() => undefined);
    setSaving(false);
    setDrag(null);
  };
  const pull = (row: string, mark?: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || saving) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      press.current = { x: e.clientX, moved: false };
      dragged.current = false;
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const by = e.clientX - p.x;
      if (!p.moved && Math.abs(by) < 5) return;
      p.moved = dragged.current = true;
      setDrag({ row, mark, by: Math.round(by / ppd) });
    },
    onPointerUp: () => {
      if (press.current?.moved) void drop();
      else press.current = null;
    },
    onPointerCancel: () => ((press.current = null), setDrag(null)),
  });

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    const line = el.closest<HTMLElement>('.pj-plan-row');
    const cells = (r: Element) => [...r.querySelectorAll<HTMLElement>('button')];
    const aside = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (e.altKey && aside && el.dataset.movable && line && onMove) {
      e.preventDefault();
      e.stopPropagation();
      const mark = el.dataset.mark!;
      setDrag((d) => ({ row: line.dataset.row!, mark, by: (d?.mark === mark ? d.by : 0) + aside * (e.shiftKey ? 7 : 1), keys: true }));
    } else if (e.ctrlKey || e.metaKey || e.altKey) return;
    else if (aside && line) {
      e.preventDefault();
      const all = cells(line);
      all[Math.max(0, Math.min(all.length - 1, all.indexOf(el) + aside))]?.focus();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && line) {
      e.preventDefault();
      const rows = [...box.current!.querySelectorAll<HTMLElement>('.pj-plan-row')];
      const to = rows[rows.indexOf(line) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (to) cells(to)[Math.min(cells(line).indexOf(el), cells(to).length - 1)]?.focus();
    } else if (e.key === '+' || e.key === '=') step(-1);
    else if (e.key === '-') step(1);
    else if (/^[123]$/.test(e.key)) scale_(ZOOMS[Number(e.key) - 1]);
    else if (e.key.toLowerCase() === 't') goTo(today, 0.25);
  };

  const all = parts.flatMap((p) => p.rows);
  const moved = drag && all.find((r) => r.key === drag.row);
  const mark = moved?.marks.find((m) => m.id === drag?.mark);
  const on = (day: number) => `${longDay(isoDay(day), isoDay(today))}, ${away(day, today)}.`;
  const says = (m: PlanMark) => `${m.name}, ${on(m.day)}${m.more ? ` ${m.more}` : ''}`;
  const said = moved && drag ? (mark ? `${mark.name}, to ${on(mark.day + drag.by)}` : `${moved.name}, ${Math.abs(drag.by)} ${Math.abs(drag.by) === 1 ? 'day' : 'days'} ${drag.by < 0 ? 'earlier' : 'later'}, start and end together.`) : near;

  const row = (r: PlanRow) => {
    const at = lanes(r.marks, x);
    const deep = Math.max(0, ...[...at.values()].map((l) => l + 1));
    const beside = r.marks.length === 1 && r.from === undefined;
    const end = (kind: 'start' | 'due', day: number | undefined) => { const m = r.marks.find((x) => x.id.includes(`#${kind}`)); return m ? dayOf(r.key, m) : day; };
    const a = end('start', r.from), b = end('due', r.to);
    const lo = a ?? b, hi = b ?? a;
    return (
      <li key={r.key} className="pj-plan-row" data-row={r.key} data-tone={r.tone} data-done={r.done || undefined} onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu(r.key))))}>
        <button type="button" className="pj-plan-name" onClick={(e) => onOpen(r.key, undefined, e)} onMouseEnter={() => setNear('')}>
          <b>{r.name}</b>
          {r.say && <span>{r.say}</span>}
        </button>
        <div className="pj-plan-line" data-beside={beside || undefined} style={{ width, minHeight: beside ? undefined : 34 + deep * LANE }}>
          {lo !== undefined && hi !== undefined && hi > lo && (
            <span className="pj-plan-run" data-pull={!!onShift && r.from !== undefined && r.to !== undefined} style={{ left: x(lo), width: Math.max(2, (hi - lo) * ppd) }} {...(onShift && r.from !== undefined && r.to !== undefined ? pull(r.key) : {})}>
              {fills(r, lo, hi, today).map((f) => <i key={f.is} data-is={f.is} style={{ left: `${f.at * 100}%`, width: `${f.long * 100}%` }} />)}
            </span>
          )}
          {r.marks.map((m) => {
            const lane = at.get(m.id);
            return (
              <button
                key={m.id}
                type="button"
                className="pj-plan-mark"
                style={{ left: x(dayOf(r.key, m)) }}
                data-mark={m.id}
                data-tone={m.tone}
                data-done={m.done || undefined}
                data-due={m.due || undefined}
                data-small={!m.words || undefined}
                data-movable={(m.movable && !!onMove) || undefined}
                aria-label={`${says(m)}${m.movable && onMove ? ' Alt and the arrow keys move it.' : ''}`}
                onMouseEnter={() => setNear(says(m))}
                onMouseLeave={() => setNear('')}
                onFocus={() => setNear(says(m))}
                onBlur={() => (setNear(''), drag?.keys && void drop())}
                onClick={(e) => (dragged.current ? (dragged.current = false) : onOpen(r.key, m.id, e))}
                {...(m.movable && onMove ? pull(r.key, m.id) : {})}
              >
                {lane !== undefined && lane > 0 && !beside && <s style={{ height: lane * LANE + 6 }} />}
                <i />
                {lane !== undefined && <span style={beside ? undefined : { top: 24 + lane * LANE }}>{m.words && briefly(m.words)}</span>}
              </button>
            );
          })}
        </div>
      </li>
    );
  };

  /** How far a month's name moves along to stand clear of the word on today. */
  const under = (t: { day: number }): number => ((past) => (past > 0 && past < 62 ? past : 0))(x(today) + 28 - (t.day - from) * ppd);
  return (
    <div className="pj-plan-box" data-fill={fill || undefined}>
      <div ref={box} className="pj-plan" data-sideways="" role="group" aria-label={name} onKeyDown={keys} onKeyUp={(e) => e.key === 'Alt' && drag?.keys && void drop()} data-dragging={!!drag || undefined}>
        <div className="pj-plan-in" style={{ '--track': `${width}px` } as React.CSSProperties}>
          <div className="pj-plan-top" aria-hidden="true">
            <div className="pj-plan-corner" />
            <div className="pj-plan-scale">
              {scale.major.map((t, i) => <span key={t.day} className="pj-plan-major" style={{ left: (t.day - from) * ppd, width: ((scale.major[i + 1]?.day ?? to + 1) - t.day) * ppd }}><b style={under(t) ? { marginInlineStart: under(t) } : undefined}>{t.label}</b></span>)}
              {scale.minor.map((t) => <span key={t.day} className="pj-plan-minor" style={{ left: (t.day - from) * ppd }}>{t.label}</span>)}
              <span className="pj-plan-today" style={{ left: x(today) }}>Today</span>
            </div>
          </div>
          <div className="pj-plan-rules" aria-hidden="true">
            {scale.minor.map((t) => <i key={t.day} style={{ left: (t.day - from) * ppd }} />)}
            <i data-today style={{ left: x(today) }} />
          </div>
          {parts.filter((p) => p.rows.length || p.part != null).map((p) => (
            <section key={p.key} aria-label={p.name}>
              {p.name && <h3 className="pj-plan-part"><span>{p.name}{p.part != null && <Run part={p.part} tone="ok" name={`How far ${p.name} is`} />}{p.say && <small>{p.say}</small>}</span></h3>}
              <ul>{p.rows.map(row)}</ul>
            </section>
          ))}
        </div>
      </div>
      <p className="pj-plan-says" role="status">{said || hint || (onMove ? 'Drag a date to move it, or hold Alt and press the arrow keys.' : ' ')}</p>
    </div>
  );
}
