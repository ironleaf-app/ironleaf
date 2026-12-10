// Projects › Timeline as a real planner (3.1, 9 Dec 2026). Every project is a bar from its start to its due date (a
// start not written leads in, faded, from its first key date), filled as far as it is done, with its key dates as
// diamonds spread so none sit on another and a label on hover. Zoom by week, month, quarter or year (Ctrl and the
// wheel too) and jump to today; the names and the dates stay put while the plan scrolls under them. Drag a bar to
// move it, or its ends to change its start or due date — written to the project's own file, with Undo — or drag
// across an empty row to give a project its dates. Grouped by area, status or owner, groups fold away, and the
// clashes lane (opened from the "clashes" chip) lights up the projects that clash. Pure parts: src/shared/timeline-plan.ts.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ProjectCard } from '../../../../shared/types';
import type { Project } from '../../../../shared/project-file';
import { findProblems, KIND_WORDS, longDay, projectTimeline, todayDay, type Mark, type TimelineProject } from '../../../../shared/timeline';
import {
  centreDay,
  clashPairs,
  clashStops,
  doneShare,
  dragBar,
  dragEdits,
  foldTwins,
  isoDay,
  planBar,
  planGroups,
  planRange,
  planTicks,
  PLAN_GROUP_WORDS,
  fitPpd,
  PLAN_ZOOM_WORDS,
  PLAN_ZOOMS,
  rangeWords,
  scrollFor,
  spreadDiamonds,
  DIAMOND_PACK,
  type DateEdit,
  type DragPart,
  type PlanBar,
  type PlanGroupBy,
  type PlanZoom,
} from '../../../../shared/timeline-plan';
import { Icon } from '../../components/Icon';
import { EmptyState, LoadingRows } from '../../components/EmptyState';
import { dueWords, effectiveHealth, healthTone } from '../../lib/projectLook';
import * as A from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';

const KEY = 'nv.projects.timeline.v2';
type Saved = { zoom: PlanZoom; group: PlanGroupBy; folded: string[] };
function readSaved(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return { zoom: PLAN_ZOOMS.includes(s.zoom as PlanZoom) ? (s.zoom as PlanZoom) : 'month', group: (['none', 'area', 'status', 'owner'] as const).includes(s.group as PlanGroupBy) ? (s.group as PlanGroupBy) : 'area', folded: Array.isArray(s.folded) ? s.folded : ['undated'] };
  } catch {
    return { zoom: 'month', group: 'area', folded: ['undated'] };
  }
}
function writeSaved(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* a private window: the choice lasts this visit */
  }
}

type Entry = { path: string; version: string; project: Project };
type Drag = { path: string; part: DragPart | 'new'; x0: number; bar: { d1: number; d2: number }; delta: number; moved: boolean };
type Tip = { x: number; y: number; title: string; lines: string[]; tone?: string };

// Bars stay neutral unless attention is needed (the 5 Nov 2026 rule): late and at risk in their tones, the rest plain;
// the name's rail still says on track.
const toneClass = (done: boolean, tone: string) => (done ? 'done' : tone === 'bad' ? 'late' : tone === 'warn' ? 'risk' : tone === 'ok' ? 'ok' : 'none');
const BAR_TONE = (tone: string) => (tone === 'late' || tone === 'risk' ? 'attention' : 'plain');
const textPx = (s: string) => s.length * 6.6 + 18;

export function TimelinePlanner({
  cards,
  onClash,
  clashOpen,
  onClashOpen,
  onMenu,
}: {
  cards: ProjectCard[];
  onClash(n: number): void;
  clashOpen: boolean;
  onClashOpen(open: boolean): void;
  onMenu(card: ProjectCard, e: React.MouseEvent): void;
}) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState<Entry[] | null>(null);
  // Bars just dragged hold their new place until the files are read again.
  const [pending, setPending] = useState<Map<string, { d1: number; d2: number }>>(new Map());
  const load = useCallback(() => {
    window.nv.projects.all().then((a) => {
      setAll(a);
      setPending(new Map());
    }, showError);
  }, []);
  // Read again when the notes change, like every list around it: a date moved on a project page shows here.
  useEffect(() => {
    load();
  }, [revision]);
  const today = todayDay();
  const saved = useMemo(readSaved, []);
  const [zoom, setZoom] = useState<PlanZoom>(saved.zoom);
  const [group, setGroup] = useState<PlanGroupBy>(saved.group);
  const [folded, setFolded] = useState<Set<string>>(() => new Set(saved.folded));
  useEffect(() => writeSaved({ zoom, group, folded: [...folded] }), [zoom, group, folded]);
  const [focus, setFocus] = useState<{ paths: Set<string>; day: number } | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  // ── The rows ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const byPath = useMemo(() => new Map((all ?? []).map((e) => [e.path, e])), [all]);
  const cardOf = useMemo(() => new Map(cards.map((c) => [c.path, c])), [cards]);
  const rows = useMemo(() => {
    const keep = (all ?? []).filter((e) => cardOf.has(e.path)).map((e) => projectTimeline(e.path, e.project, today));
    return foldTwins(keep);
  }, [all, cardOf, today]);
  const dated = useMemo(() => rows.filter((r) => r.start !== undefined || r.due !== undefined || r.marks.length > 0), [rows]);
  const undated = useMemo(() => rows.filter((r) => !dated.includes(r) && !r.done), [rows, dated]);
  const problems = useMemo(() => findProblems(dated, today), [dated, today]);
  useEffect(() => void onClash(problems.counts.clash), [problems.counts.clash, onClash]);
  const pairs = useMemo(() => clashPairs(problems), [problems]);
  const stops = useMemo(() => clashStops(pairs), [pairs]);
  const clashMarks = useMemo(() => new Set(pairs.flatMap((p) => p.marks)), [pairs]);
  const clashPaths = useMemo(() => new Set(pairs.flatMap((p) => [p.a, p.b])), [pairs]);
  const bars = useMemo(() => {
    const m = new Map<string, PlanBar>();
    for (const r of rows) {
      const b = planBar(r, today);
      const over = pending.get(r.path);
      if (b) m.set(r.path, over ? { ...b, ...over } : b);
      else if (over) m.set(r.path, { ...over, lead: false, open: false, overrun: 0 });
    }
    return m;
  }, [rows, today, pending]);
  const groups = useMemo(() => {
    const g = planGroups(dated, group, today);
    return undated.length ? [...g, { key: 'undated', label: 'No dates yet', rows: undated.toSorted((a, b) => a.name.localeCompare(b.name)) }] : g;
  }, [dated, undated, group, today]);

  // ── The scale ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const scrollRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ view: 1600, name: 300, height: 640 });
  const hasRows = rows.length > 0;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const read = () => {
      const name = cornerRef.current?.offsetWidth ?? 300;
      const top = el.getBoundingClientRect().top;
      const height = Math.max(420, Math.round(window.innerHeight - top - 24));
      setRoom((r) => (r.view === el.clientWidth - name && r.name === name && r.height === height ? r : { view: el.clientWidth - name, name, height }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', read);
    };
  }, [hasRows]);
  const { from, to } = useMemo(() => {
    const days: number[] = [];
    // What is drawn: bars, key dates and steps (decisions and updates are not, so they never stretch the scale).
    for (const r of rows) for (const m of r.marks) if (m.kind === 'date' || m.kind === 'next' || m.kind === 'start' || m.kind === 'due') days.push(m.day);
    for (const b of bars.values()) days.push(b.d1, b.d2);
    return planRange(days, today, zoom);
  }, [rows, bars, today, zoom]);
  const ppd = fitPpd(zoom, to - from + 1, room.view);
  const width = (to - from + 1) * ppd;
  const x = useCallback((d: number) => (d - from) * ppd, [from, ppd]);
  const scale = useMemo(() => planTicks(from, to, zoom), [from, to, zoom]);
  const weekends = useMemo(() => {
    if (zoom !== 'week') return [];
    const out: number[] = [];
    for (let d = from; d <= to; d++) if ([0, 6].includes(new Date(d * 86400000).getUTCDay())) out.push(d);
    return out;
  }, [zoom, from, to]);

  // Today sits a quarter of the way in when the plan first shows; a zoom keeps the day in the middle where it was.
  const placed = useRef(false);
  const keep = useRef<number | null>(null);
  const keepAt = useRef(0.5);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !hasRows) return;
    if (keep.current !== null) {
      el.scrollLeft = scrollFor(keep.current, keepAt.current, room.view, from, ppd);
      keep.current = null;
    } else if (!placed.current && el.clientWidth > 0 && room.view === el.clientWidth - room.name) {
      // Placed once the scroller is measured (10 Dec 2026): placing on the first guess of its width left today
      // short of its quarter, so the Today button had to move it there on the first look.
      el.scrollLeft = scrollFor(today, 0.25, room.view, from, ppd);
      placed.current = true;
    }
  }, [ppd, from, hasRows, room.view, room.name, today]);
  // Whether today already stands at its quarter: Today (the button and the pill on the scale) is off while it does,
  // never a press that does nothing (t152, 10 Dec 2026).
  const [atToday, setAtToday] = useState(false);
  const readAtToday = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const want = Math.min(Math.max(0, el.scrollWidth - el.clientWidth), scrollFor(today, 0.25, room.view, from, ppd));
    setAtToday(Math.abs(el.scrollLeft - want) < 2);
  }, [today, room.view, from, ppd]);
  useLayoutEffect(readAtToday, [readAtToday, width, hasRows]);
  const changeZoom = useCallback(
    (z: PlanZoom) => {
      const el = scrollRef.current;
      // Around today when it shows (it stays where it is on screen), else around the middle.
      if (el) {
        const at = ((today - from) * ppd - el.scrollLeft) / room.view;
        keep.current = at >= 0 && at <= 1 ? today : centreDay(el.scrollLeft, room.view, from, ppd);
        keepAt.current = at >= 0 && at <= 1 ? at : 0.5;
      }
      setZoom(z);
    },
    [room.view, from, ppd, today],
  );
  // An outside label whose start has scrolled in under the names hides, so no sliver of it peeks out beside them;
  // a bar's own words, held at the left edge as the bar scrolls away, hide while they slide over one of its key
  // dates (polish 2, 9 Dec 2026). Straight on the DOM: a scroll never redraws the plan.
  const hideUnder = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    for (const l of el.querySelectorAll<HTMLElement>('.tl2-label.is-out')) l.classList.toggle('is-under', Number(l.dataset.x) < el.scrollLeft);
    for (const l of el.querySelectorAll<HTMLElement>('.tl2-bar .tl2-label')) {
      const lr = l.getBoundingClientRect();
      const row = l.closest('.tl2-row');
      const sits = !!row && [...row.querySelectorAll('.tl2-diamond')].some((d) => {
        const r = d.getBoundingClientRect();
        return r.left < lr.right && r.right > lr.left && r.top < lr.bottom && r.bottom > lr.top;
      });
      l.classList.toggle('is-under', sits);
    }
  }, []);
  useLayoutEffect(hideUnder);
  const jumpTo = (day: number, at = 0.25) => scrollRef.current?.scrollTo({ left: scrollFor(day, at, room.view, from, ppd), behavior: 'smooth' });
  // Ctrl and the wheel (a pinch on a touchpad) zoom in and out.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const i = PLAN_ZOOMS.indexOf(zoom) + (e.deltaY > 0 ? 1 : -1);
      if (i >= 0 && i < PLAN_ZOOMS.length) changeZoom(PLAN_ZOOMS[i]);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoom, changeZoom, hasRows]);

  // ── Writing dates back ────────────────────────────────────────────────────────────────────────────────────────────
  const undo = async (path: string, n: number, name: string) => {
    try {
      let p = path;
      for (let i = 0; i < n; i++) p = (await window.nv.projects.undo(p)).view.path;
      toast(`Put ${name} back.`);
    } catch (err) {
      showError(err);
    }
    load();
  };
  const write = async (row: TimelineProject, edits: DateEdit[], next: { d1: number; d2: number }, words: string) => {
    const entry = byPath.get(row.path);
    if (!entry || !edits.length || !canEdit) return;
    setPending((m) => new Map(m).set(row.path, next));
    let path = entry.path, version = entry.version, n = 0;
    try {
      for (const e of edits) {
        const r = await window.nv.projects.edit(path, e, version);
        path = r.view.path;
        version = r.view.version;
        n++;
      }
      toast(words, { label: 'Undo', run: () => void undo(path, n, row.name) });
    } catch (err) {
      showError(err);
      if (n) void undo(path, n, row.name);
      else load();
    }
  };
  const commit = (row: TimelineProject, part: DragPart | 'new', start: { d1: number; d2: number }, delta: number) => {
    const bar = bars.get(row.path);
    if (part === 'new') {
      const a = start.d1, b = start.d1 + delta;
      const next = { d1: Math.min(a, b), d2: Math.max(a, b) };
      void write(row, [{ kind: 'set', field: 'started', value: isoDay(next.d1) }, { kind: 'set', field: 'due', value: isoDay(next.d2) }], next, `Planned ${row.name}: ${rangeWords(next.d1, next.d2, today)}.`);
      return;
    }
    if (!bar) return;
    const next = dragBar(bar, part, delta);
    const edits = dragEdits(row, bar, next, part);
    const what = part === 'start' ? `${row.name} now starts ${longDay(next.d1)}.` : part === 'end' ? `${row.name} is now due ${longDay(next.d2)}.` : `Moved ${row.name} to ${rangeWords(next.d1, next.d2, today)}.`;
    void write(row, edits, next, what);
  };

  // ── Dragging ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const begin = (e: React.PointerEvent, row: TimelineProject, part: DragPart | 'new') => {
    if (e.button !== 0 || !canEdit) return;
    e.stopPropagation();
    const bar = bars.get(row.path);
    const track = (e.currentTarget as HTMLElement).closest('.tl2-track') as HTMLElement | null;
    const dayAt = track ? from + Math.floor((e.clientX - track.getBoundingClientRect().left) / ppd) : today;
    const d: Drag = { path: row.path, part, x0: e.clientX, bar: part === 'new' || !bar ? { d1: dayAt, d2: dayAt } : { d1: bar.d1, d2: bar.d2 }, delta: 0, moved: false };
    dragRef.current = d;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* a pointer the window no longer tracks: the drag still follows its own moves */
    }
    setTip(null);
  };
  const moveTo = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const px = e.clientX - d.x0;
    const moved = d.moved || Math.abs(px) > 4;
    const delta = Math.round(px / ppd);
    if (moved !== d.moved || delta !== d.delta) {
      dragRef.current = { ...d, moved, delta };
      setDrag(dragRef.current);
    }
  };
  const end = (e: React.PointerEvent, row: TimelineProject, open?: () => void) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already let go */
    }
    if (!d.moved) {
      if (d.part === 'move') open?.();
      return;
    }
    if (d.delta !== 0 || d.part === 'new') commit(row, d.part, d.bar, d.delta);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragRef.current) {
        dragRef.current = null;
        setDrag(null);
      }
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const shownBar = (r: TimelineProject): { d1: number; d2: number } | undefined => {
    const b = bars.get(r.path);
    if (drag && drag.path === r.path && drag.moved) {
      if (drag.part === 'new') return { d1: Math.min(drag.bar.d1, drag.bar.d1 + drag.delta), d2: Math.max(drag.bar.d1, drag.bar.d1 + drag.delta) };
      if (b) return dragBar(drag.bar, drag.part, drag.delta);
    }
    return b;
  };

  // ── Hover labels ──────────────────────────────────────────────────────────────────────────────────────────────────
  const tipAt = (el: Element, t: Omit<Tip, 'x' | 'y'>) => {
    if (dragRef.current) return;
    const r = el.getBoundingClientRect();
    setTip({ ...t, x: r.left + r.width / 2, y: r.top });
  };
  const markLines = (m: Mark) => {
    const lines = [longDay(m.day)];
    if (m.status) lines.push(m.status);
    if (m.who) lines.push(m.who);
    for (const p of problems.marks.get(m.id) ?? []) lines.push(p.words);
    return lines;
  };

  if (!all) return <LoadingRows rows={6} className="is-page" label="Reading every project’s dates" />;
  if (!rows.length)
    return (
      <EmptyState
        size="panel"
        icon="timeline"
        title="No projects to line up yet"
        line="Give your projects start and due dates or key dates, and they line up here, so clashes and slips show early."
      />
    );

  const todayX = x(today) + ppd / 2;
  // Stops a few days apart would sit on each other: each keeps clear of the one before, in date order.
  const stopXs: { s: (typeof stops)[number]; at: number }[] = [];
  for (const s of stops) {
    const want = x(s.day) + ppd / 2;
    const prev = stopXs[stopXs.length - 1];
    stopXs.push({ s, at: prev ? Math.max(want, prev.at + 28) : want });
  }
  const dimmed = (path: string) => !!focus && clashOpen && !focus.paths.has(path);
  const toggleFold = (key: string) => setFolded((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  });
  const pickStop = (paths: string[], day: number) => {
    setFocus((f) => (f && f.day === day ? null : { paths: new Set(paths), day }));
    // One scroll for both axes (two smooth scrolls on one box cancel each other): the day to the middle, the first
    // project in the clash into view below the scale and the lane.
    const el = scrollRef.current;
    if (!el) return;
    const rowsHit = paths.map((p) => el.querySelector<HTMLElement>(`[data-row="${CSS.escape(p)}"]`)).filter((r): r is HTMLElement => !!r);
    const head = (el.querySelector<HTMLElement>('.tl2-head')?.offsetHeight ?? 0) + (el.querySelector<HTMLElement>('.tl2-clashlane')?.offsetHeight ?? 0);
    const firstTop = rowsHit.length ? Math.min(...rowsHit.map((r) => r.offsetTop)) : el.scrollTop + head;
    const visible = firstTop - head >= el.scrollTop && firstTop + 56 <= el.scrollTop + el.clientHeight;
    el.scrollTo({ left: scrollFor(day, 0.5, room.view, from, ppd), top: visible ? el.scrollTop : Math.max(0, firstTop - head - 8), behavior: 'smooth' });
  };

  const rowView = (r: TimelineProject) => {
    const card = cardOf.get(r.path);
    const entry = byPath.get(r.path);
    const tone = toneClass(r.done, healthTone(card ? effectiveHealth(card) : r.health));
    const share = entry ? doneShare(entry.project.progress, entry.project.next, r.done) : undefined;
    const base = bars.get(r.path);
    const b = shownBar(r);
    const due = card ? dueWords(card.due, card.status) : null;
    const open = (ev?: { ctrlKey: boolean; metaKey: boolean; shiftKey?: boolean }) => A.openPath(r.path, ev ? { where: A.whereOf(ev as React.MouseEvent) } : {});
    // Key dates are the milestones; open next steps show only on a project with no key dates (else they crowd it).
    const keyDates = r.marks.filter((m) => m.kind === 'date');
    const packedDiamonds = spreadDiamonds(keyDates.length ? keyDates : r.marks, (d) => x(d) + ppd / 2, DIAMOND_PACK[zoom].gap, DIAMOND_PACK[zoom].lanes);
    // A key date on the middle of a short bar (a few days at Quarter or Year) covered the whole bar, so the bar could
    // not be pressed or dragged: that one steps up off the line (10 Dec 2026).
    const barMid = b ? x(b.d1) + Math.max(10, (b.d2 - b.d1 + 1) * ppd) / 2 : null;
    const diamonds = packedDiamonds.map((d) => (barMid !== null && d.lane === 0 && Math.abs(d.x - barMid) < 9 ? { ...d, lane: -1 as const } : d));
    const dragging = drag?.path === r.path && drag.moved;
    const rowClashes = clashOpen ? r.marks.filter((m) => clashMarks.has(m.id)) : [];
    const barW = b ? (b.d2 - b.d1 + 1) * ppd : 0;
    const words = b ? rangeWords(b.d1, b.d2, today) : '';
    const inside = `${share && !r.done ? `${share}% · ` : ''}${words}`;
    // Inside the bar only where it fits and no key date on the bar's line sits on the words.
    const lx1 = b ? (base?.lead && !base.open ? x(b.d2 + 1) - textPx(inside) : base?.lead && base.open ? x(b.d1) + (barW - textPx(inside)) / 2 : x(b.d1)) : 0;
    const labelIn = !!b && barW >= textPx(inside) && !diamonds.some((d) => d.x > lx1 - 8 && d.x < lx1 + textPx(inside) + 8);
    const nearEnd = b ? x(b.d2 + 1) + textPx(inside) + 24 > width : false;
    // Beside the bar (past any overrun), stepping past key dates on its line so words never sit on a diamond.
    let outLeft = 0;
    if (b && !labelIn) {
      const w = textPx(inside);
      // A diamond's reach takes in its "+n", and every lane counts: one above or below the line still reaches the
      // words (polish 2, 9 Dec 2026: at Year zoom the count ran into them; a label set left of its bar sat on dates).
      const reach = (d: (typeof diamonds)[number]) => 9 + (d.more.length ? 6 + 7 * String(d.more.length).length : 0);
      if (nearEnd) {
        outLeft = x(b.d1) - w - 6;
        for (let i = 0; i < 12; i++) {
          const hit = diamonds.find((d) => d.x + reach(d) > outLeft && d.x - 9 < outLeft + w);
          if (!hit) break;
          outLeft = hit.x - 9 - w - 3;
        }
        // 3.2: a pushed label stops at the plan's own left edge instead of running off it.
        outLeft = Math.max(0, outLeft);
      } else {
        outLeft = x(b.d2 + 1) + (base && base.overrun > 0 && !dragging ? base.overrun * ppd : 0) + 8;
        for (let i = 0; i < 12; i++) {
          const hit = diamonds.find((d) => d.x + reach(d) > outLeft && d.x - 9 < outLeft + w);
          if (!hit) break;
          outLeft = hit.x + reach(hit) + 3;
        }
        // 3.2: a pushed label stops at the plan's own right edge (narrow rooms cut it mid-word).
        outLeft = Math.min(outLeft, Math.max(0, width - w - 4));
      }
    }
    const keyMove = (e: React.KeyboardEvent) => {
      if (!e.altKey || !base || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const step = e.key === 'ArrowLeft' ? -1 : 1;
      commit(r, e.shiftKey ? 'end' : 'move', base, step * (zoom === 'week' ? 1 : 7));
    };
    return (
      <div
        key={r.path}
        data-row={r.path}
        className={`tl2-row tl2-${tone} is-${BAR_TONE(tone)}${dimmed(r.path) ? ' is-dim' : ''}${clashOpen && focus?.paths.has(r.path) ? ' is-hit' : ''}${clashOpen && clashPaths.has(r.path) ? ' has-clash' : ''}`}
      >
        <div className="tl2-name">
          <button type="button" className="tl2-nm" title={`Open ${r.name}`} onClick={(e) => open(e)} onContextMenu={(e) => card && onMenu(card, e)}>
            {r.name}
          </button>
          <span className="tl2-sub">
            {due && <span className={due.tone === 'bad' && !r.done ? 'is-late' : undefined}>{r.done ? 'Done' : due.words}</span>}
            {!due && <span>{r.done ? 'Done' : base ? 'No due date' : 'No dates yet'}</span>}
            {share !== undefined && !r.done && <span className="tl2-share">{share}%</span>}
            {r.owner && <span className="tl2-owner">{r.owner.replace(/\(.*?\)/g, '').trim().split(/\s+/)[0]}</span>}
          </span>
        </div>
        <div className={`tl2-track${!base && canEdit ? ' is-plannable' : ''}`} style={{ width }} onPointerDown={!base ? (e) => begin(e, r, 'new') : undefined} onPointerMove={!base ? moveTo : undefined} onPointerUp={!base ? (e) => end(e, r) : undefined}>
          {b && base && base.overrun > 0 && !dragging && <span className="tl2-overrun" style={{ left: x(b.d2 + 1), width: base.overrun * ppd }} aria-hidden="true" />}
          {b && (
            <button
              type="button"
              className={`tl2-bar${base?.lead ? ' is-lead' : ''}${base?.open ? ' is-open' : ''}${dragging ? ' is-dragging' : ''}`}
              style={{ left: x(b.d1), width: Math.max(10, barW), ['--share' as string]: `${share ?? 0}%` }}
              aria-label={`${r.name}: ${words}${share !== undefined ? `, ${share}% done` : ''}. Drag to move it, or Alt and the arrow keys.`}
              onPointerDown={(e) => begin(e, r, 'move')}
              onPointerMove={moveTo}
              onPointerUp={(e) => end(e, r, () => open(e))}
              onKeyDown={keyMove}
              onClick={(e) => e.detail === 0 && open(e)}
              onContextMenu={(e) => card && onMenu(card, e)}
              onPointerEnter={(e) =>
                tipAt(e.currentTarget, {
                  title: r.name,
                  tone,
                  lines: [
                    words,
                    ...(share !== undefined ? [`${share}% done`] : []),
                    ...(base?.lead && r.start === undefined ? ['No start written: it leads in from its first date. Drag the left end to set one.'] : []),
                    ...(base?.open && r.due === undefined ? ['No due date written: drag the right end to set one.'] : []),
                    ...(base && base.overrun > 0 ? [`${base.overrun} day${base.overrun === 1 ? '' : 's'} past due`] : []),
                  ],
                })
              }
              onPointerLeave={() => setTip(null)}
            >
              {share !== undefined && share > 0 && <span className="tl2-fill" aria-hidden="true" />}
              {labelIn && <span className="tl2-label" title={inside}>{inside}</span>}
            </button>
          )}
          {b && canEdit && (
            <>
              {/* A grip straddles its end of the bar; on a short bar (a few days at Quarter or Year) both grips sit
                  just outside it, or they covered the bar and a drag to move it resized it instead (10 Dec 2026). */}
              <span aria-hidden="true" title="Drag to change the start" className={`tl2-grip is-start${dragging ? ' is-on' : ''}`} style={{ left: x(b.d1) - (Math.max(10, barW) >= 30 ? 5 : 10) }} onPointerDown={(e) => begin(e, r, 'start')} onPointerMove={moveTo} onPointerUp={(e) => end(e, r)} />
              <span aria-hidden="true" title="Drag to change the due date" className={`tl2-grip is-end${dragging ? ' is-on' : ''}`} style={{ left: x(b.d1) + Math.max(10, barW) - (Math.max(10, barW) >= 30 ? 5 : 0) }} onPointerDown={(e) => begin(e, r, 'end')} onPointerMove={moveTo} onPointerUp={(e) => end(e, r)} />
            </>
          )}
          {b && !labelIn && <span className={`tl2-label is-out${nearEnd ? ' is-left' : ''}`} data-x={Math.round(outLeft)} style={{ left: outLeft }} title={inside}>{inside}</span>}
          {dragging && b && <span className="tl2-dragword" style={{ left: x(b.d1) + Math.max(10, barW) / 2 }}>{rangeWords(b.d1, b.d2, today)}</span>}
          {diamonds.map((d) => (
            <button
              key={d.mark.id}
              type="button"
              className={`tl2-diamond is-${d.mark.kind}${d.lane ? (d.lane < 0 ? ' is-up' : ' is-down') : ''}${clashOpen && clashMarks.has(d.mark.id) ? ' is-clash' : ''}${/done|complete|met|achieved|delivered/i.test(d.mark.status ?? '') || d.mark.done ? ' is-met' : ''}${!r.done && !d.mark.done && d.mark.day < today && !/done|complete|met|achieved|delivered/i.test(d.mark.status ?? '') ? ' is-past' : ''}`}
              style={{ left: d.x }}
              aria-label={`${KIND_WORDS[d.mark.kind]}: ${d.mark.words}, ${longDay(d.mark.day)}${d.more.length ? `, and ${d.more.length} more` : ''}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => open(e)}
              onPointerEnter={(e) => tipAt(e.currentTarget, { title: d.mark.words || KIND_WORDS[d.mark.kind], lines: [...markLines(d.mark), ...d.more.map((m) => `Also: ${m.words} (${longDay(m.day)})`)] })}
              onPointerLeave={() => setTip(null)}
              onFocus={(e) => tipAt(e.currentTarget, { title: d.mark.words || KIND_WORDS[d.mark.kind], lines: markLines(d.mark) })}
              onBlur={() => setTip(null)}
            >
              {d.more.length > 0 && <span className="tl2-more">+{d.more.length}</span>}
            </button>
          ))}
          {rowClashes.map((m) => (
            <span key={`c-${m.id}`} className="tl2-clashring" style={{ left: x(m.day) + ppd / 2 }} aria-hidden="true" />
          ))}
          {!base && !dragging && canEdit && !r.done && <span className="tl2-hint" style={{ left: Math.max(8, todayX + 14) }}>Drag across to plan it</span>}
        </div>
      </div>
    );
  };

  const groupSpan = (list: TimelineProject[]) => {
    const bs = list.map((r) => bars.get(r.path)).filter(Boolean) as PlanBar[];
    return bs.length ? { d1: Math.min(...bs.map((b) => b.d1)), d2: Math.max(...bs.map((b) => b.d2)) } : null;
  };
  const late = (list: TimelineProject[]) => list.filter((r) => (bars.get(r.path)?.overrun ?? 0) > 0).length;

  return (
    <>
      <div className="card n3-gantt tl2" style={{ marginTop: 12 }}>
        <div className="tl2-tools">
          <span className="seg" role="group" aria-label="Zoom">
            {PLAN_ZOOMS.map((z) => (
              <button key={z} type="button" className={zoom === z ? 'on' : ''} aria-pressed={zoom === z} onClick={() => changeZoom(z)} title={`Show the plan by ${PLAN_ZOOM_WORDS[z].toLowerCase()} (Ctrl and the wheel zoom too)`}>
                {PLAN_ZOOM_WORDS[z]}
              </button>
            ))}
          </span>
          <button type="button" className="btn small tl2-todaybtn" disabled={atToday} title={atToday ? 'Today is in view' : 'Bring today into view'} onClick={() => jumpTo(today)}>
            <Icon name="calendar" size={13} /> Today
          </button>
          <span className="tl2-sep" aria-hidden="true" />
          <span className="tl2-toollabel">Group</span>
          <span className="seg" role="group" aria-label="Group the projects by">
            {(['area', 'status', 'owner', 'none'] as PlanGroupBy[]).map((g) => (
              <button key={g} type="button" className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => setGroup(g)}>
                {g === 'none' ? 'None' : PLAN_GROUP_WORDS[g]}
              </button>
            ))}
          </span>
          {pairs.length > 0 && (
            <button type="button" className={`tl2-clashbtn${clashOpen ? ' on' : ''}`} aria-pressed={clashOpen} onClick={() => onClashOpen(!clashOpen)}>
              <Icon name="warning" size={13} /> {clashOpen ? 'Hide clashes' : `Show ${pairs.length} clash${pairs.length === 1 ? '' : 'es'}`}
            </button>
          )}
          <span className="tl2-legend" aria-label="Key">
            <span><i className="tl2-key is-ok" />On track</span>
            <span><i className="tl2-key is-risk" />At risk</span>
            <span><i className="tl2-key is-late" />Late</span>
            <span><i className="tl2-key is-lead" />No start written</span>
            <span><i className="tl2-key is-diamond" />Key date</span>
          </span>
        </div>
        <div className="tl2-scroll" ref={scrollRef} style={{ maxHeight: room.height, ['--tl2-w' as string]: `${width}px` }} onScroll={() => (hideUnder(), readAtToday(), tip && setTip(null))}>
          <div className="tl2-head">
            <div className="tl2-corner" ref={cornerRef}>
              <span>{rows.length - undated.length} on the plan</span>
              {undated.length > 0 && <span className="tl2-corner-sub">{undated.length} without dates</span>}
            </div>
            <div className="tl2-scale" style={{ width }}>
              <div className="tl2-major">
                {scale.major.map((t, i) => (
                  <span key={`M${t.day}`} className="tl2-tick" style={{ left: x(t.day), width: x(scale.major[i + 1]?.day ?? to + 1) - x(t.day) }}>
                    <b>{t.label}</b>
                  </span>
                ))}
                {from <= today && today <= to && (
                  <button type="button" className="tl2-todaypill" style={{ left: todayX }} disabled={atToday} onClick={() => jumpTo(today)} title={longDay(today)}>
                    Today
                  </button>
                )}
              </div>
              <div className="tl2-minor">
                {scale.minor.map((t, i) => (
                  <span key={`m${t.day}`} className={`tl2-tick${t.day <= today && today < (scale.minor[i + 1]?.day ?? to + 1) ? ' is-now' : ''}`} style={{ left: x(t.day), width: x(scale.minor[i + 1]?.day ?? to + 1) - x(t.day) }}>
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="tl2-body">
            <div className="tl2-lines" style={{ width }} aria-hidden="true">
              {weekends.map((d) => (
                <span key={`w${d}`} className="tl2-weekend" style={{ left: x(d), width: ppd }} />
              ))}
              {scale.minor.map((t) => (
                <span key={`g${t.day}`} className="tl2-gridline" style={{ left: x(t.day) }} />
              ))}
              {scale.major.map((t) => (
                <span key={`G${t.day}`} className="tl2-gridline is-major" style={{ left: x(t.day) }} />
              ))}
              {from <= today && today <= to && <span className="tl2-today" style={{ left: todayX }} />}
              {clashOpen && focus && <span className="tl2-focusday" style={{ left: x(focus.day), width: Math.max(ppd, 2) }} />}
            </div>
            {clashOpen && stops.length > 0 && (
              <div className="tl2-row tl2-clashlane">
                <div className="tl2-name">
                  <span className="tl2-nm is-static"><Icon name="warning" size={13} /> Clashes</span>
                  <span className="tl2-sub">Same day, same people. Pick one to light it up.</span>
                </div>
                <div className="tl2-track" style={{ width }}>
                  {stopXs.map(({ s, at }) => (
                    <button
                      key={s.day}
                      type="button"
                      className={`tl2-stop${focus?.day === s.day ? ' on' : ''}`}
                      style={{ left: at }}
                      aria-label={`${s.count} clash${s.count === 1 ? '' : 'es'} on ${longDay(s.day)}`}
                      onClick={() => pickStop(s.paths, s.day)}
                      onPointerEnter={(e) => tipAt(e.currentTarget, { title: longDay(s.day), lines: pairs.filter((p) => p.day === s.day).map((p) => p.words), tone: 'late' })}
                      onPointerLeave={() => setTip(null)}
                    >
                      {s.count}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {groups.map((g) => {
              const isFolded = folded.has(g.key);
              const sp = groupSpan(g.rows);
              const showHead = group !== 'none' || g.key === 'undated';
              const lateN = late(g.rows);
              return (
                <section key={g.key} className={`tl2-group${isFolded ? ' is-folded' : ''}`} aria-label={g.label}>
                  {showHead && (
                    <div className="tl2-row tl2-grouphead">
                      <div className="tl2-name">
                        <button type="button" className="tl2-fold" aria-expanded={!isFolded} onClick={() => toggleFold(g.key)}>
                          <Icon name="chevron" size={12} />
                          <span className="tl2-gname">{g.label}</span>
                          <span className="tl2-gcount">{g.rows.length}</span>
                          {lateN > 0 && <span className="tl2-glate">{lateN} late</span>}
                        </button>
                      </div>
                      <div className="tl2-track" style={{ width }}>
                        {sp && <span className="tl2-gspan" style={{ left: x(sp.d1), width: (sp.d2 - sp.d1 + 1) * ppd }} />}
                        {isFolded &&
                          g.rows.map((r) => {
                            const b = bars.get(r.path);
                            return b ? <span key={r.path} className="tl2-gdue" style={{ left: x(b.d2) + ppd / 2 }} title={`${r.name}: due ${longDay(b.d2)}`} /> : null;
                          })}
                      </div>
                    </div>
                  )}
                  {!isFolded && g.rows.map(rowView)}
                </section>
              );
            })}
          </div>
        </div>
      </div>
      {clashOpen && pairs.length > 0 && (
        <div className="tl2-clashlist" role="list" aria-label="Clashes">
          {pairs.map((p, i) => {
            const on = focus?.day === p.day && focus.paths.has(p.a) && focus.paths.has(p.b);
            return (
              <button key={i} type="button" role="listitem" className={`tl2-clashitem${on ? ' on' : ''}`} onClick={() => (on ? setFocus(null) : pickStop([p.a, p.b], p.day))}>
                <span className="tl2-clashday">{longDay(p.day)}</span>
                <span className="tl2-clashwords">{p.words}</span>
              </button>
            );
          })}
        </div>
      )}
      {tip &&
        createPortal(
          <div className={`tl2-tip${tip.tone ? ` tl2-${tip.tone}` : ''}`} role="tooltip" style={{ left: tip.x, top: tip.y }}>
            <b>{tip.title}</b>
            {tip.lines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
