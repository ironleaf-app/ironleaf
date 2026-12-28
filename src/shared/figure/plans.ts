// SPDX-License-Identifier: AGPL-3.0-or-later
// The figures of a plan and a choice: a schedule, a timeline, a roadmap, a board, steps, a risk matrix with its register,
// who does what, a decision scored, options compared, a quadrant, a scorecard and the few numbers that matter. Pure.

import type { Draw } from './charts';
import { Sheet } from './ink';
import { filled, inkOn, mix, type Skin } from './skin';
import { DAY, dayAt, inTime, MOST, sayDay, sayMonth, type FigureItem, type FigureSpec } from './spec';

const stateInk = (s: Skin, state?: FigureItem['state']) => (state === 'good' || state === 'done' ? s.good : state === 'warn' ? s.warn : state === 'bad' ? s.bad : s.series[0]);
const groupsOf = (f: FigureSpec, items: { group?: string }[]) => [...new Set([...(f.groups ?? []), ...items.map((i) => i.group ?? '')])].filter((g) => items.some((i) => (i.group ?? '') === g));

export const numbers: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).slice(0, MOST.numbers);
  const c0 = new Sheet(w, 10, s);
  const across = Math.max(1, Math.min(items.length, Math.floor(w / (s.scale * 88)) || 1, items.length === 4 && w < s.scale * 360 ? 2 : 8));
  const gap = s.scale * 14;
  const cw = (w - gap * (across - 1)) / across;
  const down = Math.ceil(items.length / across);
  const size = Math.min(30, Math.max(15, Math.min(...items.map((i) => (24 * (cw - s.scale * 4)) / Math.max(1, c0.wide(i.value ?? '', 24, { face: 'head', bold: true }))))));
  const low = Math.max(...items.map((i) => c0.tall(i.label, cw, 8))) + Math.max(...items.map((i) => (i.note ? c0.tall(i.note, cw, 7.5) + s.scale * 2 : 0)));
  const one = s.scale * (size * 1.18 + 7) + low;
  const c = new Sheet(w, h ?? down * one + (down - 1) * gap, s);
  const top = h ? Math.max(0, (h - (down * one + (down - 1) * gap)) / 2) : 0;
  items.forEach((it, i) => {
    const [x, y] = [(i % across) * (cw + gap), top + Math.floor(i / across) * (one + gap)];
    c.line([[x, y], [x + cw, y]], { stroke: i === 0 || f.mark?.includes(it.label) ? s.series[0] : s.line, sw: s.sw * (i === 0 || f.mark?.includes(it.label) ? 2.4 : 1) });
    c.words(it.value ?? '', x, y + c.pt(5), cw, c.pt(size * 1.15), { size, min: size * 0.7, face: 'head', bold: true, lines: 1, lead: 1.1, fill: f.mark?.includes(it.label) ? s.series[0] : s.ink });
    const at = y + c.pt(5 + size * 1.18);
    const high = c.words(it.label, x, at, cw, c.pt(30), { size: 8, fill: s.muted });
    if (it.note) c.words(it.note, x, at + high + c.pt(1), cw, c.pt(24), { size: 7.5, bold: true, fill: it.state ? stateInk(s, it.state) : s.ink });
  });
  return c.done(`Key numbers. ${items.map((i) => `${i.value} ${i.label}${i.note ? `, ${i.note}` : ''}`).join('; ')}.`);
};

export const gantt: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).filter((i) => i.start !== undefined).slice(0, MOST.gantt);
  const groups = groupsOf(f, items);
  const named = groups.length > 1 || (groups[0] ?? '') !== '';
  const lines = items.length + (named ? groups.length : 0);
  const head = s.scale * 26;
  const row = h ? Math.min(s.scale * 22, Math.max(s.scale * 8.5, (h - head) / Math.max(1, lines))) : s.scale * 16;
  const ruler = new Sheet(w, 10, s);
  const nameW = Math.min(w * 0.33, Math.max(...items.map((i) => ruler.wide(i.label, 7.5)), 40) + ruler.pt(named ? 14 : 7));
  // A long name takes the lines it needs, and its row the height, before its letters are made smaller.
  const rowOf = (i: FigureItem): number => (h ? row : Math.max(row, ruler.tall(i.label, nameW - ruler.pt(named ? 14 : 5), 7.5) + ruler.pt(5)));
  const c = new Sheet(w, h ?? head + items.reduce((t, i) => t + rowOf(i), named ? groups.length * row : 0) + 1, s);
  const who = items.some((i) => i.who);
  const whoW = who ? Math.min(w * 0.14, Math.max(...items.map((i) => c.wide(i.who ?? '', 7))) + c.pt(8)) : 0;
  const left = nameW + whoW;
  const starts = Math.min(...items.map((i) => i.start!));
  const ends = Math.max(...items.map((i) => i.end ?? i.start!));
  const days = Math.max(1, ends - starts);
  const pad = Math.max(1, days * 0.02);
  // Whole weeks for something short, whole months for the rest.
  const rel = f.unit === 'week' ? 7 : f.unit === 'day' ? 1 : f.unit === 'month' ? 30 : 0;
  const weekly = !rel && days <= 75;
  const daily = !rel && days <= 13;
  let [from, to] = [starts - pad, ends + pad];
  const firsts: number[] = [];
  if (rel) {
    [from, to] = [Math.floor(starts / rel) * rel, Math.ceil((ends + 1) / rel) * rel];
    for (let d = from; d < to; d += rel) firsts.push(d);
  } else if (daily) {
    [from, to] = [starts, ends + 1];
    for (let d = from; d < to; d++) firsts.push(d);
  } else if (weekly) {
    from = starts - ((dayAt(starts).getUTCDay() + 6) % 7);
    to = ends + 7 - ((dayAt(ends).getUTCDay() + 6) % 7);
    for (let d = from; d < to; d += 7) firsts.push(d);
  } else {
    const a = dayAt(starts);
    const step = days > 1500 ? 12 : days > 900 ? 6 : days > 480 ? 3 : 1;
    from = Date.UTC(a.getUTCFullYear(), Math.floor(a.getUTCMonth() / step) * step, 1) / DAY;
    for (let m = 0; ; m += step) {
      const d = Date.UTC(dayAt(from).getUTCFullYear(), dayAt(from).getUTCMonth() + m, 1) / DAY;
      if (d > ends) {
        to = d;
        break;
      }
      firsts.push(d);
    }
  }
  const xOf = (d: number) => left + ((d - from) / (to - from)) * (w - left);
  // Two lines of dates: the year or the month over the month or the week.
  const over = new Map<string, number>();
  for (const d of firsts) {
    const k = rel ? (f.unit === 'week' ? 'Week' : f.unit === 'day' ? 'Day' : 'Month') : weekly || daily ? sayMonth(d, true) : String(dayAt(d).getUTCFullYear());
    if (!over.has(k)) over.set(k, d);
  }
  const overs = [...over];
  const nowX = f.today !== undefined && f.today >= from && f.today <= to ? xOf(f.today + 0.5) : -99;
  // A year or a month steps aside for "Today" when they would land on each other.
  const clear = (x: number, wide: number) => (Math.abs(x + wide / 2 - nowX) < wide / 2 + c.pt(13) ? nowX + c.pt(14) : x);
  // A name with no room of its own is said shorter, or not at all: the days under it still say when.
  overs.forEach(([k, d], i) => {
    const room = (i + 1 < overs.length ? xOf(overs[i + 1][1]) : w) - xOf(d) - c.pt(4);
    const fits = (t: string) => c.wide(t, 6.4, { bold: true }) <= room;
    const t = fits(k) ? k : fits(k.split(' ')[0]) && i ? k.split(' ')[0] : i ? '' : k;
    if (t) c.words(t, clear(xOf(d) + c.pt(3), c.wide(t, 7.5, { bold: true })), 0, i ? room : Math.max(room, c.wide(t, 7) + 1), c.pt(11), { size: 7.5, bold: true, lines: 1, min: 6 });
  });
  const cell = firsts.length > 1 ? xOf(firsts[1]) - xOf(firsts[0]) : w - left;
  const says = (d: number) => (rel ? String(Math.round(d / rel) + 1) : weekly || daily ? String(dayAt(d).getUTCDate()) : sayMonth(d));
  const every = Math.max(1, Math.ceil((c.wide('00 Mmm', 7) * (rel || weekly || daily ? 0.5 : 0.8)) / cell));
  firsts.forEach((d, i) => {
    c.line([[xOf(d), i % every ? head : c.pt(13)], [xOf(d), c.h]], { stroke: s.hair, sw: s.sw * 0.7 });
    if (i % every === 0) c.words(says(d), xOf(d) + c.pt(3), c.pt(13.5), cell * every - c.pt(3), c.pt(10), { size: 7, fill: s.muted, lines: 1 });
  });
  c.words('Work', 0, c.pt(13.5), nameW, c.pt(10), { size: 7, fill: s.muted });
  if (who) c.words('Who', nameW, c.pt(13.5), whoW, c.pt(10), { size: 7, fill: s.muted });
  c.line([[0, head - c.pt(1)], [w, head - c.pt(1)]], { stroke: s.line });
  let y = head;
  const colourOf = (i: FigureItem) => (i.state && i.state !== 'done' ? stateInk(s, i.state) : f.mark?.length ? (f.mark.includes(i.label) ? s.series[0] : mix(s.muted, s.paper, 0.4)) : s.series[0]);
  for (const g of groups) {
    const mine = items.filter((i) => (i.group ?? '') === g);
    if (named) {
      const [a, b] = [Math.min(...mine.map((i) => i.start!)), Math.max(...mine.map((i) => i.end ?? i.start!))];
      c.box(0, y, w, row, { fill: s.soft });
      c.words(g || 'Other', c.pt(2), y, left - c.pt(6), row, { size: 7.5, bold: true, at: 'middle', lines: 1 });
      c.line([[xOf(a), y + row / 2], [xOf(b + 1), y + row / 2]], { stroke: s.ink, sw: s.sw * 2 });
      c.line([[xOf(a), y + row * 0.32], [xOf(a), y + row * 0.68]], { stroke: s.ink, sw: s.sw * 1.6 });
      c.line([[xOf(b + 1), y + row * 0.32], [xOf(b + 1), y + row * 0.68]], { stroke: s.ink, sw: s.sw * 1.6 });
      y += row;
    }
    for (const i of mine) {
      const colour = colourOf(i);
      const high = rowOf(i);
      c.words(i.label, named ? c.pt(10) : 0, y, nameW - c.pt(named ? 14 : 5), high, { size: 7.5, at: 'middle', lines: h ? (row > c.pt(17) ? 2 : 1) : undefined, min: 6 });
      if (who) c.words(i.who ?? '', nameW, y, whoW - c.pt(4), high, { size: 7, at: 'middle', lines: 1, fill: s.muted, min: 6 });
      c.line([[0, y + high], [w, y + high]], { stroke: s.hair, sw: s.sw * 0.6 });
      const mid = y + high / 2;
      if (i.end === undefined || i.end === i.start) {
        const r = Math.min(row * 0.3, c.pt(4.6));
        const x = xOf(i.start! + 0.5);
        c.shape([[x, mid - r], [x + r, mid], [x, mid + r], [x - r, mid]], { fill: i.done === 1 || i.state === 'done' ? s.ink : colour });
        const words = rel ? (i.when ?? '') : sayDay(i.start!);
        const wide = c.wide(words, 7);
        const flip = x + r + wide + 4 > w;
        c.words(words, flip ? x - r - wide - 3 : x + r + 3, y, wide + 1, high, { size: 7, at: 'middle', fill: s.muted });
      } else {
        const thick = Math.min(row * 0.58, c.pt(9.5));
        const [a, b] = [xOf(i.start!), xOf(i.end + 1)];
        const p = filled(s, colour, i.done !== undefined && i.done < 1);
        c.box(a, mid - thick / 2, Math.max(1.5, b - a), thick, { fill: p.fill, stroke: p.stroke ?? (i.done !== undefined && i.done < 1 ? colour : undefined), sw: s.sw, hatch: i.done === undefined ? p.hatch : undefined, r: Math.min(s.r, 1.5) });
        if (i.done && i.done < 1) c.box(a, mid - thick / 2, (b - a) * i.done, thick, { fill: colour, r: Math.min(s.r, 1.5) });
      }
      y += high;
    }
  }
  if (f.today !== undefined && f.today >= from && f.today <= to) {
    const x = xOf(f.today + 0.5);
    c.line([[x, c.pt(9)], [x, y]], { stroke: s.bad, sw: s.sw * 1.4 });
    c.box(x - c.pt(12), c.pt(1), c.pt(24), c.pt(9), { fill: s.bad, r: 1 });
    c.words('Today', x - c.pt(12), c.pt(1), c.pt(24), c.pt(9), { size: 6.5, bold: true, align: 'center', at: 'middle', fill: inkOn(s.bad) });
  }
  return c.done(rel ? `Schedule. ${items.slice(0, 14).map((i) => `${i.label}, ${i.when ?? ''}`).join('; ')}.` : `Schedule from ${sayDay(starts, true)} to ${sayDay(ends, true)}. ${items.slice(0, 14).map((i) => `${i.label}, ${sayDay(i.start!)}${i.end !== undefined && i.end !== i.start ? ` to ${sayDay(i.end)}` : ''}`).join('; ')}.`);
};

const whenOf = (i: FigureItem) => i.when?.trim() || (i.start !== undefined ? sayDay(i.start, true) : '');

export const timeline: Draw = (f, s, w, h) => {
  const items = inTime(f.items ?? []).slice(0, MOST.timeline);
  const each = w / Math.max(1, items.length);
  const alt = `Timeline. ${items.map((i) => `${whenOf(i)}: ${i.label}`).join('; ')}.`;
  const c0 = new Sheet(w, 10, s);
  if (each >= s.scale * 66 && items.length <= 9) {
    const tall = items.map((i) => c0.tall(i.label, each - s.scale * 10, 8.5, { bold: true }) + (i.note ? c0.tall(i.note, each - s.scale * 10, 7.5) + s.scale * 2 : 0));
    const c = new Sheet(w, h ?? s.scale * 34 + Math.max(...tall), s);
    const y = c.pt(20);
    c.line([[0, y], [w, y]], { stroke: s.line, sw: s.sw * 1.4 });
    items.forEach((i, k) => {
      const x = k * each;
      const now = f.mark?.includes(i.label);
      const past = i.done === 1 || i.state === 'done';
      c.words(whenOf(i), x, 0, each - c.pt(8), c.pt(12), { size: 8, bold: true, lines: 1, fill: now ? s.series[0] : s.ink, min: 6 });
      c.oval(x + c.pt(3.4), y, c.pt(3.4), c.pt(3.4), now || past ? { fill: now ? s.series[0] : s.ink } : { fill: s.paper, stroke: s.series[0], sw: s.sw * 2 });
      const high = c.words(i.label, x, y + c.pt(10), each - c.pt(10), c.h - y - c.pt(10), { size: 8.5, bold: true });
      if (i.note) c.words(i.note, x, y + c.pt(12) + high, each - c.pt(10), c.h - y - c.pt(12) - high, { size: 7.5, fill: s.muted });
    });
    return c.done(alt);
  }
  const left = Math.min(w * 0.26, Math.max(...items.map((i) => c0.wide(whenOf(i), 8, { bold: true }))) + s.scale * 8);
  const room = w - left - s.scale * 18;
  const tall = items.map((i) => Math.max(c0.tall(i.label, room, 8.5, { bold: true }) + (i.note ? c0.tall(i.note, room, 8) + s.scale : 0), s.scale * 11) + s.scale * 7);
  const need = tall.reduce((a, b) => a + b, 0);
  const c = new Sheet(w, h ?? need, s);
  const more = h ? Math.max(0, Math.min(s.scale * 14, (h - need) / items.length)) : 0;
  let y = 0;
  items.forEach((i, k) => {
    const high = tall[k] + more;
    const x = left + c.pt(6);
    const now = f.mark?.includes(i.label);
    if (k < items.length - 1) c.line([[x, y + c.pt(5.5)], [x, y + high + c.pt(5.5)]], { stroke: s.line, sw: s.sw * 1.2 });
    c.words(whenOf(i), 0, y, left - c.pt(5), high, { size: 8, bold: true, align: 'right', lines: 2, fill: now ? s.series[0] : s.ink });
    c.oval(x, y + c.pt(5.5), c.pt(3), c.pt(3), i.done === 1 || i.state === 'done' ? { fill: s.ink } : { fill: now ? s.series[0] : s.paper, stroke: s.series[0], sw: s.sw * 2 });
    const t = c.words(i.label, x + c.pt(12), y, room, high, { size: 8.5, bold: true });
    if (i.note) c.words(i.note, x + c.pt(12), y + t + c.pt(1), room, high, { size: 8, fill: s.muted });
    y += high;
  });
  return c.done(alt);
};

/** Cards in columns: a board by state, a roadmap by when. */
function cards(f: FigureSpec, s: Skin, w: number, h: number | undefined, road: boolean) {
  const cols = (f.columns ?? []).slice(0, 6);
  const items = f.items ?? [];
  const rows = road ? groupsOf({ ...f, groups: undefined }, items.map((i) => ({ group: i.note && false ? '' : (i.group ?? '') }))) : [''];
  const named = road && (rows.length > 1 || rows[0] !== '');
  const c0 = new Sheet(w, 10, s);
  const left = named ? Math.min(w * 0.16, Math.max(...rows.map((r) => c0.wide(r, 7.5, { bold: true }))) + s.scale * 10) : 0;
  const gap = s.scale * 8;
  const cw = (w - left - gap * (cols.length - 1)) / Math.max(1, cols.length);
  const pad = s.scale * 5.5;
  const tall = (i: FigureItem) => c0.tall(i.label, cw - pad * 2, 8, { bold: true }) + (i.note || i.who ? c0.tall([i.who, i.note].filter(Boolean).join(', '), cw - pad * 2, 7.2) + s.scale * 1.5 : 0) + pad * 1.7;
  const inCell = (r: string, k: string) => items.filter((i) => (i.when ?? i.value ?? '') === k && (!named || (i.group ?? '') === r));
  const high = rows.map((r) => Math.max(s.scale * 20, ...cols.map((k) => inCell(r, k).reduce((a, i) => a + tall(i) + s.scale * 4, 0))) + (named ? s.scale * 6 : 0));
  const head = s.scale * 21;
  const need = head + high.reduce((a, b) => a + b, 0);
  const c = new Sheet(w, h ?? need, s);
  cols.forEach((k, i) => {
    const x = left + i * (cw + gap);
    const p = filled(s, i === 0 || s.fill !== 'solid' ? s.series[0] : mix(s.series[0], s.paper, Math.min(0.75, i * 0.28)));
    if (road) {
      // Each heading points at the next: now becomes next becomes later.
      const n = c.pt(6);
      c.shape([[x, 0], [x + cw - (i < cols.length - 1 ? 0 : n), 0], [x + cw + (i < cols.length - 1 ? n : 0), head * 0.38], [x + cw - (i < cols.length - 1 ? 0 : n), head * 0.76], [x, head * 0.76], ...(i ? [[x + n, head * 0.38] as const] : [])], { fill: p.fill, hatch: undefined, stroke: p.stroke, sw: p.sw });
      c.words(k, x + c.pt(i ? 11 : 6), 0, cw - c.pt(16), head * 0.76, { size: 8, bold: true, at: 'middle', lines: 1, fill: s.fill === 'hatch' ? s.ink : p.on });
    } else {
      const n = inCell('', k).length;
      c.words(k, x, 0, cw - c.pt(16), head * 0.72, { size: 8.5, bold: true, at: 'middle', lines: 1 });
      c.words(String(n), x + cw - c.pt(16), 0, c.pt(16), head * 0.72, { size: 8, align: 'right', at: 'middle', fill: s.muted });
      c.line([[x, head * 0.78], [x + cw, head * 0.78]], { stroke: i === cols.length - 1 ? s.good : s.series[0], sw: s.sw * 2 });
    }
  });
  let y = head;
  rows.forEach((r, j) => {
    if (named) {
      if (j) c.line([[0, y - c.pt(3)], [w, y - c.pt(3)]], { stroke: s.hair });
      c.words(r || 'Other', 0, y + c.pt(4), left - c.pt(8), high[j], { size: 7.5, bold: true, fill: s.muted });
    }
    cols.forEach((k, i) => {
      let at = y;
      const x = left + i * (cw + gap);
      for (const it of inCell(r, k)) {
        const t = tall(it);
        if (at + t > c.h + 2 && h) break;
        c.box(x, at, cw, t, { fill: s.soft, stroke: s.fill === 'solid' ? undefined : s.line, sw: s.sw, r: s.r });
        if (it.state || f.mark?.includes(it.label)) c.box(x, at, c.pt(2), t, { fill: f.mark?.includes(it.label) ? s.series[0] : stateInk(s, it.state) });
        const b = c.words(it.label, x + pad, at + pad * 0.8, cw - pad * 2, t, { size: 8, bold: true });
        const low = [it.who, it.note].filter(Boolean).join(', ');
        if (low) c.words(low, x + pad, at + pad * 0.8 + b + c.pt(1.5), cw - pad * 2, t, { size: 7.2, fill: s.muted });
        at += t + c.pt(4);
      }
    });
    y += high[j];
  });
  return c.done(`${road ? 'Roadmap' : 'Board'}. ${cols.map((k) => `${k}: ${items.filter((i) => (i.when ?? i.value) === k).map((i) => i.label).join(', ') || 'nothing'}`).join('; ')}.`);
}
export const board: Draw = (f, s, w, h) => cards(f, s, w, h, false);
export const roadmap: Draw = (f, s, w, h) => cards(f, s, w, h, true);

export const steps: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).slice(0, MOST.steps);
  const c0 = new Sheet(w, 10, s);
  const across = Math.max(1, Math.min(items.length, Math.floor(w / (s.scale * 104)), items.length > 5 ? Math.ceil(items.length / 2) : 5));
  const down = Math.ceil(items.length / across);
  const gap = s.scale * 17;
  const cw = (w - gap * (across - 1)) / across;
  const tall = (i: FigureItem) => c0.tall(i.label, cw, 9, { bold: true }) + (i.note ? c0.tall(i.note, cw, 8) + s.scale * 2 : 0) + s.scale * 28;
  const high = Array.from({ length: down }, (_, r) => Math.max(...items.slice(r * across, (r + 1) * across).map(tall)));
  const c = new Sheet(w, h ?? high.reduce((a, b) => a + b, 0) + (down - 1) * s.scale * 14, s);
  let y = 0;
  for (let r = 0; r < down; r++) {
    items.slice(r * across, (r + 1) * across).forEach((it, k) => {
      const n = r * across + k;
      const x = k * (cw + gap);
      const p = filled(s, f.mark?.length && !f.mark.includes(it.label) ? mix(s.muted, s.paper, 0.3) : s.series[0]);
      const d = c.pt(17);
      c.box(x, y, d, d, { fill: p.fill, stroke: p.stroke, sw: p.sw, r: s.r });
      c.words(String(n + 1), x, y, d, d, { size: 9, bold: true, face: 'head', align: 'center', at: 'middle', fill: s.fill === 'hatch' ? s.ink : p.on });
      if (n < items.length - 1) c.line([[x + d + c.pt(5), y + d / 2], [k === across - 1 ? x + cw : x + cw + gap - c.pt(5), y + d / 2]], { stroke: s.line, sw: s.sw * 1.3, head: 'end' });
      const t = c.words(it.label, x, y + c.pt(24), cw, high[r], { size: 9, bold: true });
      if (it.note) c.words(it.note, x, y + c.pt(26) + t, cw, high[r], { size: 8, fill: s.muted });
    });
    y += high[r] + c.pt(14);
  }
  return c.done(`Steps. ${items.map((i, n) => `${n + 1}, ${i.label}${i.note ? `: ${i.note}` : ''}`).join('; ')}.`);
};

const RANK = ['', 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain'];
const HURT = ['', 'Slight', 'Minor', 'Serious', 'Major', 'Severe'];
export const risks: Draw = (f, s, w, h) => {
  const n = f.scale === 3 ? 3 : f.scale === 4 ? 4 : 5;
  const items = (f.items ?? []).filter((i) => i.x && i.y).map((i) => ({ ...i, score: i.x! * i.y! })).sort((a, b) => b.score - a.score).slice(0, MOST.risks);
  const wide = w > s.scale * 420;
  const c0 = new Sheet(w, 10, s);
  const side = c0.wide('Almost certain', 7) + s.scale * 7;
  const grid = wide ? Math.min(w * 0.44, h ? h - s.scale * 24 + side : s.scale * 230) : Math.min(w, s.scale * 260);
  const rx0 = wide ? grid + s.scale * 20 : 0;
  const tallOf = (i: FigureItem) => Math.max(s.scale * 15, c0.tall(i.label, w - rx0 - s.scale * 62, 8) + (i.note ? c0.tall(i.note, w - rx0 - s.scale * 62, 7.2) : 0) + s.scale * 5);
  // With the list under it, the squares take what height the list leaves them.
  const forGrid = h ? h - s.scale * 24 - (wide ? 0 : items.reduce((a, i) => a + tallOf(i), 0) + s.scale * 27) : 0;
  const cell = Math.min((grid - side) / n, h ? Math.max(s.scale * 17, forGrid / n) : s.scale * (n === 3 ? 44 : 34));
  const rx = wide ? side + cell * n + s.scale * 20 : 0;
  const rw = w - rx;
  const rowH = (i: FigureItem) => Math.max(s.scale * 15, c0.tall(i.label, rw - s.scale * 62, 8) + (i.note ? c0.tall(i.note, rw - s.scale * 62, 7.2) : 0) + s.scale * 5);
  const list = items.reduce((a, i) => a + rowH(i), 0) + s.scale * 15;
  const gridH = cell * n + s.scale * 24;
  const c = new Sheet(w, h ?? (wide ? Math.max(gridH, list) : gridH + s.scale * 10 + list), s);
  const heat = (score: number) => {
    const t = score / (n * n);
    return t > 0.55 ? s.bad : t > 0.23 ? s.warn : s.good;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const score = (x + 1) * (n - y);
      const base = heat(score);
      c.box(side + x * cell, y * cell, cell - s.sw * 1.6, cell - s.sw * 1.6, s.fill === 'solid' ? { fill: mix(s.paper, base, s.dark ? 0.36 : 0.26 + (score / (n * n)) * 0.2) } : { fill: s.paper, stroke: base, sw: s.sw, hatch: score / (n * n) > 0.55 ? mix(base, s.paper, 0.35) : undefined });
    }
    const v = n - y;
    c.words(n === 5 ? RANK[v] : n === 3 ? ['', 'Low', 'Medium', 'High'][v] : String(v), 0, y * cell, side - c.pt(5), cell, { size: 7, align: 'right', at: 'middle', lines: 2, fill: s.muted });
  }
  // Names under the squares while they can be read there; numbers, and what they run from and to, when they can't.
  const across = Array.from({ length: n }, (_, x) => (n === 5 ? HURT[x + 1] : n === 3 ? ['Low', 'Medium', 'High'][x] : String(x + 1)));
  const named = across.every((t) => c.wide(t, 6.2) <= cell - 2);
  across.forEach((t, x) => c.words(named ? t : String(x + 1), side + x * cell, n * cell + c.pt(2), cell - 2, c.pt(10), { size: 7, align: 'center', lines: 1, fill: s.muted }));
  const span = wide ? side + n * cell : w;
  const foot = named ? 'Impact across, likelihood up' : `Impact across, from ${across[0].toLowerCase()} to ${across[n - 1].toLowerCase()}`;
  const fromSide = c.wide(foot, 7) <= span - side;
  c.words(foot, fromSide ? side : 0, n * cell + c.pt(12), fromSide ? span - side : span, c.pt(10), { size: 7, fill: s.muted, lines: 1 });
  const inside = new Map<string, number>();
  items.forEach((i, k) => {
    const key = `${i.x},${i.y}`;
    const at = inside.get(key) ?? 0;
    inside.set(key, at + 1);
    const total = items.filter((o) => `${o.x},${o.y}` === key).length;
    const cols = Math.ceil(Math.sqrt(total));
    const r = Math.min(c.pt(7), (cell / (cols + 0.4)) * 0.44);
    const [cx, cy] = [side + (Math.round(i.y!) - 1) * cell + (cell * ((at % cols) + 0.5)) / cols, (n - Math.round(i.x!)) * cell + (cell * (Math.floor(at / cols) + 0.5)) / Math.ceil(total / cols)];
    c.oval(cx, cy, r, r, { fill: s.ink });
    c.words(String(k + 1), cx - r, cy - r, r * 2, r * 2, { size: 7.5, min: 5, bold: true, align: 'center', at: 'middle', fill: s.paper });
  });
  // The register beside it, the worst first.
  let y = wide ? 0 : gridH + c.pt(8);
  c.words('Risk', rx + c.pt(18), y, rw * 0.6, c.pt(10), { size: 7, fill: s.muted });
  c.words('Score', w - c.pt(40), y, c.pt(40), c.pt(10), { size: 7, align: 'right', fill: s.muted });
  y += c.pt(12);
  const shrink = h ? Math.min(1.35, (c.h - y) / Math.max(1, list - s.scale * 15)) : 1;
  items.forEach((i, k) => {
    const t = rowH(i) * Math.max(0.8, shrink);
    c.line([[rx, y], [w, y]], { stroke: s.hair });
    c.words(String(k + 1), rx, y, c.pt(14), t, { size: 8, bold: true, at: 'middle' });
    const nh = i.note ? c.tall(i.note, rw - c.pt(62), 7.2) : 0;
    c.words(i.label, rx + c.pt(18), y, rw - c.pt(62), t - nh, { size: 8, at: nh ? 'bottom' : 'middle' });
    if (i.note) c.words(i.note, rx + c.pt(18), y + t - nh - c.pt(2), rw - c.pt(62), nh, { size: 7.2, fill: s.muted });
    const p = filled({ ...s, fill: 'solid' }, heat(i.score));
    c.box(w - c.pt(22), y + (t - c.pt(12)) / 2, c.pt(22), c.pt(12), { fill: p.fill, r: s.r });
    c.words(String(i.score), w - c.pt(22), y + (t - c.pt(12)) / 2, c.pt(22), c.pt(12), { size: 8, bold: true, align: 'center', at: 'middle', fill: p.on });
    y += t;
  });
  return c.done(`Risk matrix. ${items.map((i, k) => `${k + 1}, ${i.label}: likelihood ${i.x}, impact ${i.y}`).join('; ')}.`);
};

/** A ruled grid with a heading over each column; `cell` draws what is in it. */
function grid(f: FigureSpec, s: Skin, w: number, h: number | undefined, o: { first: string; size: (c: Sheet, words: string, wide: number) => number; cell: (c: Sheet, words: string, x: number, y: number, w: number, h: number, col: number, row: number) => void; left?: number; min?: number; foot?: number; strong?: number }) {
  const cols = f.columns ?? [];
  const rows = (f.cells ?? []).slice(0, MOST.raci);
  const c0 = new Sheet(w, 10, s);
  const left = o.left ?? Math.min(w * 0.36, Math.max(w * 0.2, Math.max(...rows.map((r) => c0.wide(r.label, 8))) + s.scale * 8));
  const cw = (w - left) / Math.max(1, cols.length);
  const head = Math.max(...cols.map((k) => c0.tall(k, cw - s.scale * 5, 7.5, { bold: true })), s.scale * 9) + s.scale * 9;
  const tall = rows.map((r) => Math.max(s.scale * (o.min ?? 17), c0.tall(r.label, left - s.scale * 8, 8) + s.scale * 7, ...r.cells.map((v) => o.size(c0, v, cw - s.scale * 8) + s.scale * 7)));
  const need = head + tall.reduce((a, b) => a + b, 0) + (o.foot ?? 0);
  const c = new Sheet(w, h ?? need, s);
  const grow = h ? Math.max(0.6, Math.min(1.5, (h - head - (o.foot ?? 0)) / (need - head - (o.foot ?? 0)))) : 1;
  if (o.strong !== undefined && o.strong >= 0) c.box(left + o.strong * cw, 0, cw, Math.min(c.h, head + tall.reduce((a, b) => a + b, 0) * grow + (o.foot ?? 0)), { fill: s.soft });
  c.words(o.first, 0, 0, left - c.pt(6), head - c.pt(5), { size: 7.5, at: 'bottom', fill: s.muted });
  cols.forEach((k, i) => c.words(k, left + i * cw + c.pt(2), 0, cw - c.pt(4), head - c.pt(5), { size: 7.5, bold: true, align: 'center', at: 'bottom' }));
  c.line([[0, head], [w, head]], { stroke: s.ink, sw: s.sw * 1.3 });
  let y = head;
  rows.forEach((r, j) => {
    const t = tall[j] * grow;
    c.words(r.label, 0, y, left - c.pt(8), t, { size: 8, at: 'middle' });
    cols.forEach((_, i) => o.cell(c, r.cells[i] ?? '', left + i * cw, y, cw, t, i, j));
    y += t;
    c.line([[0, y], [w, y]], { stroke: s.hair, sw: s.sw * 0.8 });
  });
  return { c, y, left, cw, head };
}

export const raci: Draw = (f, s, w, h) => {
  const key = s.scale * 17;
  const names: Record<string, string> = { R: 'Responsible', A: 'Accountable', C: 'Consulted', I: 'Informed' };
  const mark = (c: Sheet, letter: string, cx: number, cy: number) => {
    const d = c.pt(12.5);
    const p = filled(s, s.series[0], letter !== 'A');
    if (letter === 'A') c.box(cx - d / 2, cy - d / 2, d, d, { fill: s.series[0], r: s.r });
    else if (letter === 'R') c.box(cx - d / 2, cy - d / 2, d, d, { fill: p.fill, stroke: s.series[0], sw: s.sw * 1.4, r: s.r });
    else if (letter === 'C') c.box(cx - d / 2, cy - d / 2, d, d, { stroke: s.line, sw: s.sw, r: s.r });
    c.words(letter, cx - d / 2, cy - d / 2, d, d, { size: 8, bold: letter === 'A' || letter === 'R', align: 'center', at: 'middle', fill: letter === 'A' ? inkOn(s.series[0]) : letter === 'I' ? s.muted : s.ink });
  };
  const g = grid(f, s, w, h, {
    first: 'Work',
    foot: key,
    size: () => s.scale * 12,
    cell: (c, words, x, y, cw, t) => {
      // "A/R", "Responsible, informed" and "RA" all say who does what: whole words by their first letter, short ones by each.
      const said = words.split(/[^A-Za-z]+/).flatMap((w) => (/^[raci]{1,4}$/i.test(w) ? [...w] : [w.slice(0, 1)])).join('').toLowerCase();
      const letters = (['R', 'A', 'C', 'I'] as const).filter((l) => said.includes(l.toLowerCase()));
      letters.forEach((l, i) => mark(c, l, x + cw / 2 + (i - (letters.length - 1) / 2) * c.pt(15), y + t / 2));
    },
  });
  let x = 0;
  for (const l of ['R', 'A', 'C', 'I'] as const) {
    mark(g.c, l, x + g.c.pt(6.3), g.y + key * 0.62);
    g.c.words(names[l], x + g.c.pt(16), g.y + key * 0.24, g.c.pt(70), key * 0.8, { size: 7.5, at: 'middle', fill: s.muted, lines: 1 });
    x += g.c.wide(names[l], 7.5) + g.c.pt(30);
  }
  return g.c.done(`Who does what. ${(f.cells ?? []).map((r) => `${r.label}: ${r.cells.map((v, i) => (v ? `${f.columns?.[i]} ${v}` : '')).filter(Boolean).join(', ')}`).join('; ')}.`);
};

const numIn = (v: string) => {
  const m = /-?\d+(?:\.\d+)?/.exec(v.replace(/,/g, ''));
  return m ? Number(m[0]) : null;
};

/** Options scored against what matters: rows are what matters (with its weight), columns the options. */
export const decision: Draw = (f, s, w, h) => {
  const rows = f.cells ?? [];
  const cols = f.columns ?? [];
  const top = Math.max(5, ...rows.flatMap((r) => r.cells.map((v) => numIn(v) ?? 0)));
  const weighed = rows.some((r) => r.weight);
  const total = cols.map((_, i) => rows.reduce((a, r) => a + (numIn(r.cells[i] ?? '') ?? 0) * (r.weight ?? 1), 0) / (rows.reduce((a, r) => a + (r.weight ?? 1), 0) || 1));
  const best = total.indexOf(Math.max(...total));
  const foot = s.scale * 25;
  const g = grid({ ...f, cells: rows.map((r) => ({ ...r, label: weighed && r.weight ? `${r.label} (${r.weight <= 1 ? `${Math.round(r.weight * 100)}%` : `\u00d7${r.weight}`})` : r.label })) }, s, w, h, {
    first: weighed ? 'What matters, and how much' : 'What matters',
    foot,
    strong: best,
    size: (c, v, wide) => (numIn(v) !== null && v.trim().length < 4 ? s.scale * 11 : c.tall(v, wide, 7.5)),
    cell: (c, words, x, y, cw, t, i) => {
      const v = numIn(words);
      if (v === null || words.trim().length > 4) {
        c.words(words, x + c.pt(4), y, cw - c.pt(8), t, { size: 7.5, align: 'center', at: 'middle' });
        return;
      }
      // Five marks filled to the score: read at a glance, and still a number.
      const n = Math.min(5, top <= 5 ? 5 : 5);
      const on = (v / top) * n;
      const d = Math.min(c.pt(6), (cw - c.pt(30)) / (n * 1.4));
      const wide = n * d * 1.35;
      const x0 = x + (cw - wide - c.pt(14)) / 2;
      for (let k = 0; k < n; k++) {
        const full = Math.max(0, Math.min(1, on - k));
        c.box(x0 + k * d * 1.35, y + t / 2 - d / 2, d, d, { stroke: i === best ? s.series[0] : s.line, sw: s.sw });
        if (full > 0) c.box(x0 + k * d * 1.35, y + t / 2 - d / 2, d * full, d, { fill: i === best ? s.series[0] : mix(s.muted, s.paper, 0.3) });
      }
      c.words(words.trim(), x0 + wide + c.pt(3), y, c.pt(14), t, { size: 8, at: 'middle', bold: i === best });
    },
  });
  const { c, y, left, cw } = g;
  c.line([[0, y], [w, y]], { stroke: s.ink, sw: s.sw * 1.3 });
  c.words(weighed ? 'Weighted score' : 'Average score', 0, y, left - c.pt(8), foot, { size: 8, bold: true, at: 'middle' });
  total.forEach((t, i) => c.words(t.toFixed(1), left + i * cw, y, cw, foot, { size: i === best ? 13 : 10, bold: true, face: 'head', align: 'center', at: 'middle', fill: i === best ? s.series[0] : s.ink }));
  return c.done(`Decision matrix. ${cols.map((k, i) => `${k} ${total[i].toFixed(1)}`).join(', ')}. Best: ${cols[best] ?? ''}.`);
};

const YES = /^(?:yes|y|true|included|full|✓|✔|☑|✅|x)$/i;
const NO = /^(?:no|n|false|none|not included|✗|✘|☐|❌|-|–|)$/i;
const PART = /^(?:part|partial|partly|some|limited|~|add-?on)$/i;
export const compare: Draw = (f, s, w, h) => {
  const best = f.mark?.length ? (f.columns ?? []).findIndex((k) => f.mark!.includes(k)) : -1;
  const g = grid(f, s, w, h, {
    first: '',
    strong: best,
    size: (c, v, wide) => (YES.test(v.trim()) || NO.test(v.trim()) ? s.scale * 10 : c.tall(v, wide, 8)),
    cell: (c, words, x, y, cw, t, i) => {
      const v = words.trim();
      const [cx, cy, r] = [x + cw / 2, y + t / 2, c.pt(4.6)];
      if (YES.test(v)) {
        c.oval(cx, cy, r, r, { fill: i === best || best < 0 ? s.series[0] : s.ink });
        c.line([[cx - r * 0.45, cy + r * 0.05], [cx - r * 0.1, cy + r * 0.42], [cx + r * 0.5, cy - r * 0.38]], { stroke: i === best || best < 0 ? inkOn(s.series[0]) : s.paper, sw: s.sw * 1.5 });
      } else if (NO.test(v)) c.line([[cx - r * 0.7, cy], [cx + r * 0.7, cy]], { stroke: s.line, sw: s.sw * 1.6 });
      else if (PART.test(v)) c.oval(cx, cy, r, r, { fill: s.paper, stroke: s.muted, sw: s.sw * 1.6 });
      else c.words(v, x + c.pt(4), y, cw - c.pt(8), t, { size: 8, align: 'center', at: 'middle', bold: i === best });
    },
  });
  return g.c.done(`Comparison. ${(f.cells ?? []).map((r) => `${r.label}: ${r.cells.map((v, i) => `${f.columns?.[i]} ${v || 'no'}`).join(', ')}`).join('; ')}.`);
};

export const scorecard: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).slice(0, MOST.scorecard);
  const cols = f.columns ?? ['Now', 'Target'];
  const row = h ? Math.min(s.scale * 30, (h - s.scale * 18) / Math.max(1, items.length)) : s.scale * 21;
  const c = new Sheet(w, h ?? s.scale * 18 + row * items.length, s);
  const hasNote = items.some((i) => i.note);
  const nameW = w * (hasNote ? 0.34 : 0.46);
  const valW = w * 0.14;
  const stateW = w * (hasNote ? 0.13 : 0.24);
  const words = { good: 'On track', done: 'Done', warn: 'Watch', bad: 'Off track' } as const;
  c.words('Measure', 0, 0, nameW, c.pt(12), { size: 7.5, fill: s.muted });
  c.words(cols[0] ?? 'Now', nameW, 0, valW, c.pt(12), { size: 7.5, align: 'right', fill: s.muted, lines: 1 });
  c.words(cols[1] ?? 'Target', nameW + valW, 0, valW, c.pt(12), { size: 7.5, align: 'right', fill: s.muted, lines: 1 });
  c.line([[0, c.pt(15)], [w, c.pt(15)]], { stroke: s.ink, sw: s.sw * 1.3 });
  items.forEach((i, k) => {
    const y = c.pt(15) + k * row;
    c.words(i.label, 0, y, nameW - c.pt(8), row, { size: 8, at: 'middle', lines: 2 });
    c.words(i.value ?? '', nameW, y, valW, row, { size: 9, bold: true, align: 'right', at: 'middle', lines: 1 });
    c.words(i.when ?? '', nameW + valW, y, valW, row, { size: 8, align: 'right', at: 'middle', fill: s.muted, lines: 1 });
    if (i.state) {
      const x = nameW + valW * 2 + c.pt(16);
      const r = c.pt(3.6);
      // A shape as well as a colour: a circle holds, a triangle warns, a square is off.
      if (i.state === 'warn') c.shape([[x, y + row / 2 - r], [x + r * 1.05, y + row / 2 + r * 0.8], [x - r * 1.05, y + row / 2 + r * 0.8]], { fill: s.warn });
      else if (i.state === 'bad') c.box(x - r * 0.9, y + row / 2 - r * 0.9, r * 1.8, r * 1.8, { fill: s.bad });
      else c.oval(x, y + row / 2, r, r, { fill: s.good });
      c.words(words[i.state], x + c.pt(8), y, stateW, row, { size: 7.5, at: 'middle', lines: 1 });
    }
    if (hasNote) c.words(i.note ?? '', w - (w - nameW - valW * 2 - c.pt(24) - stateW), y, w - nameW - valW * 2 - c.pt(24) - stateW, row, { size: 7.5, at: 'middle', fill: s.muted, lines: 2 });
    c.line([[0, y + row], [w, y + row]], { stroke: s.hair });
  });
  return c.done(`Scorecard. ${items.map((i) => `${i.label}: ${i.value ?? ''}${i.when ? ` against ${i.when}` : ''}${i.state ? `, ${words[i.state].toLowerCase()}` : ''}`).join('; ')}.`);
};

export const quadrant: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).filter((i) => i.x !== undefined && i.y !== undefined).slice(0, MOST.quadrant);
  const c = new Sheet(w, h ?? Math.min(w * 0.72, s.scale * 270), s);
  const [l, r, b, t] = f.axes ?? ['Low', 'High', 'Low', 'High'];
  const left = c.pt(13);
  const under = c.pt(14);
  const [gw, gh] = [w - left, c.h - under - c.pt(13)];
  const top = c.pt(13);
  // The corner to look at: the one named for it, else high on both.
  const named = (f.groups ?? []).findIndex((g) => /first|quick win|star|\bdo\b|invest|now|best/i.test(g));
  const hot = named >= 0 ? named : 1;
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) c.box(left + (i * gw) / 2 + 1, top + (j * gh) / 2 + 1, gw / 2 - 2, gh / 2 - 2, { fill: i === hot % 2 && j === Math.floor(hot / 2) ? mix(s.paper, s.series[0], s.dark ? 0.22 : 0.1) : s.soft });
  (f.groups ?? []).slice(0, 4).forEach((g, k) => c.words(g, left + ((k % 2) * gw) / 2 + c.pt(6), top + (Math.floor(k / 2) * gh) / 2 + c.pt(4), gw / 2 - c.pt(12), c.pt(12), { size: 8, bold: true, fill: s.muted, lines: 1 }));
  c.words(t, left, 0, gw / 2, c.pt(11), { size: 7.5, fill: s.muted, lines: 1 });
  c.words(l, left, c.h - under + c.pt(2), gw / 2, c.pt(11), { size: 7.5, fill: s.muted, lines: 1 });
  c.words(r, left + gw / 2, c.h - under + c.pt(2), gw / 2, c.pt(11), { size: 7.5, align: 'right', fill: s.muted, lines: 1 });
  c.line([[left - c.pt(5), top + gh], [left - c.pt(5), top]], { stroke: s.line, head: 'end' });
  const taken: [number, number, number, number][] = [];
  const at = items.map((i) => [left + c.pt(8) + Math.min(1, Math.max(0, i.x!)) * (gw - c.pt(16)), top + gh - c.pt(8) - Math.min(1, Math.max(0, i.y!)) * (gh - c.pt(16))] as const);
  at.forEach(([x, y]) => taken.push([x - c.pt(4), y - c.pt(4), x + c.pt(4), y + c.pt(4)]));
  items.forEach((i, k) => {
    const [x, y] = at[k];
    const main = !f.mark?.length || f.mark.includes(i.label);
    c.oval(x, y, c.pt(4), c.pt(4), { fill: main ? s.series[0] : mix(s.muted, s.paper, 0.3) });
    const wide = c.wide(i.label, 7.5, { bold: main }) + 1;
    const spots = [[x + c.pt(6), y - c.pt(5)], [x - c.pt(6) - wide, y - c.pt(5)], [x - wide / 2, y - c.pt(15)], [x - wide / 2, y + c.pt(5)]] as const;
    const free = spots.find(([px, py]) => px >= left && px + wide <= w && !taken.some((o) => px < o[2] && px + wide > o[0] && py < o[3] && py + c.pt(10) > o[1])) ?? spots[x + wide + c.pt(6) > w ? 1 : 0];
    taken.push([free[0], free[1], free[0] + wide, free[1] + c.pt(10)]);
    c.words(i.label, free[0], free[1], wide, c.pt(10), { size: 7.5, bold: main && !!f.mark?.length, lines: 1, at: 'middle' });
  });
  return c.done(`Quadrant, ${l} to ${r} across and ${b} to ${t} up. ${items.map((i) => i.label).join(', ')}.`);
};
