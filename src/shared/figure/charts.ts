// SPDX-License-Identifier: AGPL-3.0-or-later
// The charts, each drawn from its numbers alone: bars start at nothing, words sit beside what they name in place of a key
// wherever they fit, one colour carries the point and the rest stay quiet. Every drawer is given a width and, when the
// page has a place for it, a height; without one it takes the height it needs. Pure.

import { type Drawing, Sheet } from './ink';
import { filled, mix, type Skin } from './skin';
import { plural } from '../words';
import { LOW_BEST } from './words';
import { MOST, tell, ticksOf, type FigureRow, type FigureSpec } from './spec';

export type Draw = (f: FigureSpec, s: Skin, w: number, h?: number) => Drawing;

const nums = (rows: FigureRow[]) => rows.flatMap((r) => r.values).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
const said = (r: FigureRow, i: number, unit: string): string => {
  const own = r.said?.[i]?.trim();
  const v = r.values[i];
  if (v === null || v === undefined) return '';
  // As it was written, unless it left out the unit the rest is in.
  return own && own.length <= 9 && (!unit || /[^\d.,\s+\u2212-]/.test(own)) ? own : tell(v, unit);
};
const listed = (rows: FigureRow[], unit: string, series: string[] = []) => rows.slice(0, 12).map((r) => `${r.label}: ${r.values.map((v, i) => `${series.length > 1 ? `${series[i] ?? ''} ` : ''}${v === null ? 'none' : said(r, i, unit)}`).join(', ')}`).join('; ');
/** The colour of one row: the point in the accent, the rest quiet, or all alike when nothing is singled out. */
const tone = (f: FigureSpec, s: Skin, label: string): string => (!f.mark?.length || f.mark.includes(label) ? s.series[0] : mix(s.muted, s.paper, 0.45));

/** The names of the series with their colours, in one line above the chart. Says how high it was. */
export function keyOf(c: Sheet, names: string[], colours: string[], x: number, y: number, w: number, dots = false): number {
  const { skin: s } = c;
  const size = c.pt(7.5);
  let [at, row] = [x, 0];
  const high = size * 1.6;
  names.forEach((name, i) => {
    const need = size * 1.25 + c.wide(name, 7.5) + size * 1.3;
    if (at > x && at + need > x + w) {
      at = x;
      row++;
    }
    const top = y + row * high;
    if (dots) c.oval(at + size * 0.42, top + size * 0.62, size * 0.34, size * 0.34, { fill: colours[i] });
    else {
      const f = filled(s, colours[i]);
      c.box(at, top + size * 0.22, size * 0.85, size * 0.85, { fill: f.fill, hatch: f.hatch, stroke: f.stroke, sw: f.sw });
    }
    c.words(name, at + size * 1.25, top, c.wide(name, 7.5) + 2, high, { size: 7.5, fill: s.muted });
    at += need;
  });
  return (row + 1) * high + size * 0.7;
}

/** The widest of some labels, held to a share of the width. */
const labelRoom = (c: Sheet, labels: string[], w: number, size = 8, most = 0.36) => Math.min(w * most, Math.max(...labels.map((l) => c.wide(l, size)), 10)) + c.pt(6);

export const bars: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.keep ? [...(f.rows ?? [])] : [...(f.rows ?? [])].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0))).slice(0, MOST.bars);
  const row = Math.min(s.scale * 26, Math.max(s.scale * 12, h ? h / Math.max(1, rows.length) : s.scale * 19));
  const c = new Sheet(w, h ?? row * rows.length, s);
  const all = nums(rows);
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all) || 1];
  const left = labelRoom(c, rows.map((r) => r.label), w);
  const right = Math.max(...rows.map((r) => c.wide(said(r, 0, unit), 8, { bold: true }))) + c.pt(7);
  const room = Math.max(10, w - left - right - (low < 0 ? right : 0));
  const x0 = left + (low < 0 ? right : 0) + (room * -low) / (high - low);
  const top = h ? Math.max(0, (h - row * rows.length) / 2) : 0;
  rows.forEach((r, i) => {
    const y = top + i * row;
    const v = r.values[0] ?? 0;
    const len = (room * Math.abs(v)) / (high - low);
    const thick = Math.min(row * 0.62, s.scale * 13);
    const paint = filled(s, tone(f, s, r.label));
    const strong = !f.mark?.length || f.mark.includes(r.label);
    c.words(r.label, 0, y, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2, fill: strong ? s.ink : s.muted });
    c.box(v < 0 ? x0 - len : x0, y + (row - thick) / 2, Math.max(0.8, len), thick, { fill: paint.fill, hatch: paint.hatch, stroke: paint.stroke, sw: paint.sw, r: Math.min(s.r, 2) });
    c.words(said(r, 0, unit), v < 0 ? x0 - len - right : x0 + len + c.pt(4), y, right - c.pt(4), row, { size: 8, bold: strong, at: 'middle', align: v < 0 ? 'right' : 'left', fill: strong ? s.ink : s.muted });
  });
  c.line([[x0, top], [x0, top + row * rows.length]], { stroke: s.line, sw: s.sw });
  return c.done(`Bars. ${listed(rows, unit)}.`);
};

/** The frame of a chart that stands on a base line: its scale on the left and its faint lines. */
function stand(c: Sheet, box: { x: number; y: number; w: number; h: number }, low: number, high: number, unit: string, most = 4) {
  const { skin: s } = c;
  const t = ticksOf(low, high, Math.max(2, Math.min(most, Math.floor(box.h / c.pt(20)))));
  const [a, b] = [t[0], t.at(-1)!];
  const wide = Math.max(...t.map((v) => c.wide(tell(v, unit), 7))) + c.pt(5);
  const x = box.x + wide;
  const yOf = (v: number) => box.y + box.h - ((v - a) / (b - a)) * box.h;
  for (const v of t) {
    c.line([[x, yOf(v)], [box.x + box.w, yOf(v)]], { stroke: v === 0 ? s.line : s.hair, sw: v === 0 ? s.sw : s.sw * 0.7 });
    c.words(tell(v, unit), box.x, yOf(v) - c.pt(5), wide - c.pt(5), c.pt(10), { size: 7, align: 'right', at: 'middle', fill: s.muted });
  }
  return { x, w: box.x + box.w - x, yOf, low: a, high: b };
}

export const columns: Draw = (f, s, w, h) => stacks(f, s, w, h, 'side');
export const stacked: Draw = (f, s, w, h) => stacks(f, s, w, h, 'on');
function stacks(f: FigureSpec, s: Skin, w: number, h: number | undefined, way: 'side' | 'on'): Drawing {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).slice(0, MOST.columns);
  const names = f.series?.length ? f.series : [''];
  const many = Math.max(1, ...rows.map((r) => r.values.length));
  const c = new Sheet(w, h ?? Math.min(s.scale * 230, Math.max(s.scale * 150, w * 0.42)), s);
  const colours = names.map((n, i) => (f.mark?.length && many > 1 && !f.mark.includes(n) ? mix(s.series[i % 6], s.paper, 0.55) : s.series[i % s.series.length]));
  const top = many > 1 ? keyOf(c, names.slice(0, many), colours, 0, 0, w) + c.pt(6) : c.pt(9);
  const totals = rows.map((r) => (way === 'on' ? r.values.reduce<number>((a, v) => a + Math.max(0, v ?? 0), 0) : Math.max(...r.values.map((v) => v ?? 0))));
  const low = Math.min(0, ...nums(rows));
  const each0 = (w - c.pt(26)) / Math.max(1, rows.length);
  const under = Math.min(c.pt(28), Math.max(...rows.map((r) => c.tall(r.label, each0 - c.pt(3), 7.5)))) + c.pt(5);
  const plain = rows.length * (way === 'on' ? 1 : many) <= 14;
  const g = stand(c, { x: 0, y: top + c.pt(plain ? 6 : 0), w, h: c.h - top - under - c.pt(plain ? 6 : 0) }, low, Math.max(...totals, 0.0001), unit);
  const each = g.w / Math.max(1, rows.length);
  rows.forEach((r, i) => {
    const x = g.x + i * each;
    const group = Math.min(each * 0.72, s.scale * (way === 'on' ? 44 : 26 * many));
    const strong = many > 1 || !f.mark?.length || f.mark.includes(r.label);
    if (way === 'on') {
      let base = 0;
      r.values.forEach((v, k) => {
        if (!v || v < 0) return;
        const p = filled(s, colours[k]);
        const [y1, y2] = [g.yOf(base + v), g.yOf(base)];
        c.box(x + (each - group) / 2, y1, group, y2 - y1, { fill: p.fill, hatch: p.hatch, stroke: p.stroke ?? s.paper, sw: p.stroke ? p.sw : s.sw });
        if (y2 - y1 > c.pt(10) && group > c.wide(said(r, k, unit), 7) + 3 && s.fill !== 'hatch') c.words(said(r, k, unit), x + (each - group) / 2, y1, group, y2 - y1, { size: 7, align: 'center', at: 'middle', fill: p.on });
        base += v;
      });
      c.words(tell(totals[i], unit), x, g.yOf(base) - c.pt(12), each, c.pt(10), { size: 7.5, bold: true, align: 'center', at: 'bottom' });
    } else {
      const one = group / many;
      r.values.forEach((v, k) => {
        if (v === null || v === undefined) return;
        const p = filled(s, many > 1 ? colours[k] : tone(f, s, r.label));
        const [y1, y2] = v >= 0 ? [g.yOf(v), g.yOf(0)] : [g.yOf(0), g.yOf(v)];
        c.box(x + (each - group) / 2 + k * one + one * 0.05, y1, one * 0.9, Math.max(0.8, y2 - y1), { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
        if (plain && c.wide(said(r, k, unit), 7) < each * (many > 1 ? 1 / many : 1.1) + 4) c.words(said(r, k, unit), x + (each - group) / 2 + k * one - one * 0.5, v >= 0 ? y1 - c.pt(11) : y2 + 1, one * 2, c.pt(10), { size: 7, bold: strong && many === 1, align: 'center', at: v >= 0 ? 'bottom' : 'top', fill: strong ? s.ink : s.muted });
      });
    }
    const every = Math.ceil((c.wide(r.label, 7.5) > each * 2.4 ? c.pt(30) : c.pt(12)) / each);
    if (i % every === 0) c.words(r.label, x + c.pt(1.5), c.h - under + c.pt(4), each * every - c.pt(3), under - c.pt(4), { size: 7.5, align: 'center', lines: 3, fill: strong ? s.ink : s.muted });
  });
  return c.done(`${way === 'on' ? 'Stacked columns' : 'Columns'}. ${listed(rows, unit, names)}.`);
}

export const share: Draw = (f, s, w, h) => {
  // One row is a whole in parts; several rows are wholes to compare.
  const rows = (f.rows ?? []).slice(0, MOST.share);
  const one = (f.series?.length ?? 0) < 2;
  const parts = one ? rows.map((r) => r.label) : f.series!.slice(0, 6);
  const wholes = one ? [{ label: '', values: rows.map((r) => r.values[0] ?? 0) }] : rows.map((r) => ({ label: r.label, values: r.values.map((v) => v ?? 0) }));
  if (one && parts.length > 6) return bars({ ...f, kind: 'bars' }, s, w, h);
  const c = new Sheet(w, h ?? (one ? s.scale * 62 : s.scale * 24 + wholes.length * s.scale * 24), s);
  const colours = parts.map((p, i) => (f.mark?.length && !f.mark.includes(p) ? mix(s.series[i % 6], s.paper, 0.6) : s.series[i % s.series.length]));
  const wholeOf = wholes[0]?.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const keyed = !one || s.fill === 'hatch' || parts.some((p, i) => Math.max(...p.split(/\s+/).map((t) => c.wide(t, 7.5))) + c.pt(5) > (w * wholes[0].values[i]) / wholeOf);
  const top = keyed ? keyOf(c, one && s.fill === 'hatch' ? parts.map((p, i) => `${p} ${Math.round((wholes[0].values[i] / wholeOf) * 100)}%`) : parts, colours, 0, 0, w) + c.pt(4) : 0;
  const left = one ? 0 : labelRoom(c, wholes.map((r) => r.label), w);
  const row = Math.min(c.pt(one ? 30 : 30), (c.h - top - (one && !keyed ? c.pt(32) : 0)) / wholes.length);
  wholes.forEach((r, i) => {
    const sum = r.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const y = top + i * row;
    const thick = one ? row : row * 0.7;
    if (!one) c.words(r.label, 0, y, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2 });
    let x = left;
    r.values.forEach((v, k) => {
      const wide = ((w - left) * Math.max(0, v)) / sum;
      const p = filled(s, colours[k]);
      const pc = `${Math.round((v / sum) * 100)}%`;
      c.box(x, y + (row - thick) / 2, wide, thick, { fill: p.fill, hatch: p.hatch, stroke: p.stroke ?? s.paper, sw: p.stroke ? p.sw : s.sw * 1.4 });
      if (wide > c.wide(pc, 8, { bold: true }) + 3 && s.fill !== 'hatch') c.words(pc, x, y + (row - thick) / 2, wide, thick, { size: 8, bold: true, align: 'center', at: 'middle', fill: p.on });
      if (one && !keyed) {
        const room = wide - c.pt(3);
        c.line([[x + 0.4, y + row + c.pt(3)], [x + 0.4, y + row + c.pt(8)]], { stroke: colours[k], sw: s.sw * 1.4 });
        c.words(parts[k], x + c.pt(3), y + row + c.pt(3), Math.max(10, room - c.pt(3)), c.pt(30), { size: 7.5, lines: 3, fill: s.ink });
      }
      x += wide;
    });
  });
  return c.done(`Shares. ${listed(rows, f.unit ?? '', f.series)}.`);
};

export const line: Draw = (f, s, w, h) => lines(f, s, w, h, false);
export const area: Draw = (f, s, w, h) => lines(f, s, w, h, true);
function lines(f: FigureSpec, s: Skin, w: number, h: number | undefined, fill: boolean): Drawing {
  const unit = f.unit ?? '';
  const rows = f.rows ?? [];
  const names = f.series?.length ? f.series : [''];
  const many = Math.min(6, Math.max(1, ...rows.map((r) => r.values.length)));
  const c = new Sheet(w, h ?? Math.min(s.scale * 220, Math.max(s.scale * 140, w * 0.4)), s);
  const all = nums(rows);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  // A line may start above nothing when what moves is a small part of it; a filled area never does.
  const low = fill || min < 0 || min < max * 0.6 ? Math.min(0, min) : min - (max - min) * 0.35;
  const colours = names.map((n, i) => (f.mark?.length && !f.mark.includes(n) ? mix(s.muted, s.paper, 0.35) : s.series[i % s.series.length]));
  const right = many > 1 || names[0] ? Math.min(w * 0.24, Math.max(...names.slice(0, many).map((n) => c.wide(n, 8, { bold: true })), c.pt(24)) + c.pt(9)) : c.pt(30);
  const under = c.pt(15);
  const g = stand(c, { x: 0, y: c.pt(8), w: w - right, h: c.h - under - c.pt(8) }, low, max, unit);
  const step = g.w / Math.max(1, rows.length - 1);
  const xOf = (i: number) => g.x + (rows.length > 1 ? i * step : g.w / 2);
  const every = Math.max(1, Math.ceil((Math.max(...rows.map((r) => c.wide(r.label, 7.5))) + c.pt(6)) / step));
  rows.forEach((r, i) => {
    if (i % every && i !== rows.length - 1) return;
    if (i === rows.length - 1 && i % every && step * (i % every) < c.wide(r.label, 7.5) + c.pt(5)) return;
    const wide = c.wide(r.label, 7.5) + 4;
    const x = Math.min(w - wide, Math.max(0, xOf(i) - wide / 2));
    c.line([[xOf(i), g.yOf(g.low)], [xOf(i), g.yOf(g.low) + c.pt(3)]], { stroke: s.line });
    c.words(r.label, x, c.h - under + c.pt(4), wide, c.pt(11), { size: 7.5, align: 'center', fill: s.muted });
  });
  const ends: { y: number; k: number; v: number; i: number }[] = [];
  for (let k = many - 1; k >= 0; k--) {
    const pts = rows.map((r, i) => [xOf(i), r.values[k] === null || r.values[k] === undefined ? NaN : g.yOf(r.values[k]!)] as const).filter((p) => !Number.isNaN(p[1]));
    if (!pts.length) continue;
    if (fill && k === 0) {
      const p = filled(s, colours[k], true);
      c.shape([...pts, [pts.at(-1)![0], g.yOf(g.low)], [pts[0][0], g.yOf(g.low)]], { fill: s.fill === 'hatch' ? s.paper : p.fill, hatch: s.fill === 'hatch' ? mix(colours[k], s.paper, 0.4) : undefined });
    }
    const main = !f.mark?.length ? true : f.mark.includes(names[k]);
    c.line(pts.map((p) => [p[0], p[1]] as const), { stroke: colours[k], sw: s.sw * (main ? 2.6 : 1.7), dash: s.fill !== 'solid' && k > 0 });
    if (rows.length <= 12 && many === 1) for (const p of pts) c.oval(p[0], p[1], c.pt(1.7), c.pt(1.7), { fill: s.paper, stroke: colours[k], sw: s.sw * 1.6 });
    const end = pts.at(-1)!;
    c.oval(end[0], end[1], c.pt(2.4), c.pt(2.4), { fill: colours[k] });
    const last = rows.map((r) => r.values[k]).filter((v) => v !== null && v !== undefined).at(-1)!;
    ends.push({ y: end[1], k, v: last, i: rows.findLastIndex((r) => r.values[k] !== null && r.values[k] !== undefined) });
  }
  // The names at the ends of their lines, moved apart just enough to be read.
  const need = c.pt(names[0] ? 19 : 11);
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + need);
  const over = ends.length ? ends.at(-1)!.y + need / 2 - (c.h - c.pt(4)) : 0;
  if (over > 0) for (let i = ends.length - 1, room = c.h - c.pt(4) - need / 2; i >= 0; i--, room -= need) ends[i].y = Math.min(ends[i].y, room);
  for (const e of ends) {
    const x = w - right + c.pt(6);
    if (names[0]) {
      c.words(names[e.k], x, e.y - c.pt(10), right - c.pt(6), c.pt(10), { size: 8, bold: true, at: 'bottom', fill: colours[e.k], lines: 1, min: 6 });
      c.words(said(rows[e.i], e.k, unit), x, e.y, right - c.pt(6), c.pt(10), { size: 7.5, fill: s.muted });
    } else c.words(said(rows[e.i], e.k, unit), x, e.y - c.pt(6), right - c.pt(6), c.pt(12), { size: 8.5, bold: true, at: 'middle' });
  }
  return c.done(`${fill ? 'Area' : 'Line'}. ${listed(rows, unit, names)}.`);
}

export const slope: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).filter((r) => r.values[0] !== null && r.values[1] !== null && r.values.length > 1).slice(0, MOST.slope);
  const c = new Sheet(w, h ?? Math.max(s.scale * 150, rows.length * s.scale * 24), s);
  const all = rows.flatMap((r) => [r.values[0]!, r.values[1]!]);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const num = Math.max(...rows.flatMap((r) => [c.wide(said(r, 0, unit), 8, { bold: true }), c.wide(said(r, 1, unit), 8, { bold: true })])) + c.pt(7);
  const side = Math.min(w * 0.36, Math.max(...rows.map((r) => c.wide(r.label, 8, { bold: true }))) + num + c.pt(9));
  const [x1, x2] = [side, w - side];
  const [top, foot] = [c.pt(22), c.h - c.pt(8)];
  const yOf = (v: number) => foot - ((v - low) / (high - low || 1)) * (foot - top - c.pt(8));
  c.words(f.series?.[0] ?? 'Before', 0, 0, x1 - c.pt(2), c.pt(12), { size: 7.5, align: 'right', fill: s.muted });
  c.words(f.series?.[1] ?? 'After', x2 + c.pt(2), 0, w - x2, c.pt(12), { size: 7.5, fill: s.muted });
  c.line([[x1, top - c.pt(4)], [x1, foot]], { stroke: s.line });
  c.line([[x2, top - c.pt(4)], [x2, foot]], { stroke: s.line });
  const spread = (k: 0 | 1) => {
    const at = rows.map((r, i) => ({ i, y: yOf(r.values[k]!) })).sort((a, b) => a.y - b.y);
    const need = c.pt(11.5);
    for (let j = 1; j < at.length; j++) at[j].y = Math.max(at[j].y, at[j - 1].y + need);
    for (let j = at.length - 1, room = foot; j >= 0; j--, room -= need) at[j].y = Math.min(at[j].y, room);
    return new Map(at.map((a) => [a.i, a.y]));
  };
  const [ly, ry] = [spread(0), spread(1)];
  rows.forEach((r, i) => {
    const up = r.values[1]! > r.values[0]!;
    const main = f.mark?.length ? f.mark.includes(r.label) : true;
    const colour = main ? (f.mark?.length ? s.series[0] : up ? s.series[0] : s.series[1]) : mix(s.muted, s.paper, 0.45);
    c.line([[x1, yOf(r.values[0]!)], [x2, yOf(r.values[1]!)]], { stroke: colour, sw: s.sw * (main ? 2.4 : 1.5) });
    c.oval(x1, yOf(r.values[0]!), c.pt(2.4), c.pt(2.4), { fill: colour });
    c.oval(x2, yOf(r.values[1]!), c.pt(2.4), c.pt(2.4), { fill: colour });
    const [a, b] = [ly.get(i)! - c.pt(6), ry.get(i)! - c.pt(6)];
    c.words(r.label, 0, a, x1 - c.pt(7) - num, c.pt(12), { size: 8, align: 'right', at: 'middle', lines: 1, fill: s.muted });
    c.words(said(r, 0, unit), x1 - c.pt(7) - num, a, num, c.pt(12), { size: 8, align: 'right', at: 'middle', lines: 1, fill: main ? s.ink : s.muted });
    c.words(said(r, 1, unit), x2 + c.pt(7), b, num, c.pt(12), { size: 8, bold: true, at: 'middle', lines: 1, fill: main ? colour : s.muted });
    c.words(r.label, x2 + c.pt(7) + num, b, side - num - c.pt(7), c.pt(12), { size: 8, at: 'middle', lines: 1, fill: main ? s.ink : s.muted });
  });
  return c.done(`Before and after. ${listed(rows, unit, f.series)}.`);
};

export const gap: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).filter((r) => r.values[0] !== null && r.values[1] !== null && r.values.length > 1).slice(0, MOST.gap);
  const row = h ? Math.min(s.scale * 28, (h - s.scale * 18) / Math.max(1, rows.length)) : s.scale * 21;
  const c = new Sheet(w, h ?? row * rows.length + s.scale * 18, s);
  const colours = [s.series[1], s.series[0]];
  const top = keyOf(c, (f.series ?? ['First', 'Second']).slice(0, 2), colours, 0, 0, w, true);
  const left = labelRoom(c, rows.map((r) => r.label), w);
  const pad = Math.max(...rows.flatMap((r) => [c.wide(said(r, 0, unit), 7.5), c.wide(said(r, 1, unit), 7.5)])) + c.pt(8);
  const all = rows.flatMap((r) => [r.values[0]!, r.values[1]!]);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const xOf = (v: number) => left + pad + ((v - low) / (high - low || 1)) * (w - left - pad * 2);
  rows.forEach((r, i) => {
    const y = top + i * row + row / 2;
    const [a, b] = [r.values[0]!, r.values[1]!];
    if (i) c.line([[left, y - row / 2], [w, y - row / 2]], { stroke: s.hair, sw: s.sw * 0.7 });
    c.words(r.label, 0, y - row / 2, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2 });
    c.line([[xOf(a), y], [xOf(b), y]], { stroke: mix(s.muted, s.paper, 0.35), sw: s.sw * 3.4 });
    c.oval(xOf(a), y, c.pt(3.4), c.pt(3.4), { fill: colours[0] });
    c.oval(xOf(b), y, c.pt(3.4), c.pt(3.4), { fill: colours[1] });
    const flip = a > b;
    c.words(said(r, 0, unit), flip ? xOf(a) + c.pt(6) : xOf(a) - pad - c.pt(0), y - c.pt(6), pad - c.pt(6), c.pt(12), { size: 7.5, align: flip ? 'left' : 'right', at: 'middle', fill: s.muted });
    c.words(said(r, 1, unit), flip ? xOf(b) - pad : xOf(b) + c.pt(6), y - c.pt(6), pad - c.pt(6), c.pt(12), { size: 7.5, bold: true, align: flip ? 'right' : 'left', at: 'middle' });
  });
  return c.done(`Gaps. ${listed(rows, unit, f.series)}.`);
};

/** Actual against plan: the bar is what happened, the outline what was planned, and the difference has its own column. */
export const variance: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).filter((r) => r.values.length > 1 && r.values[0] !== null && r.values[1] !== null).slice(0, MOST.variance);
  const row = h ? Math.min(s.scale * 28, (h - s.scale * 18) / Math.max(1, rows.length)) : s.scale * 22;
  const c = new Sheet(w, h ?? row * rows.length + s.scale * 18, s);
  const [aName, bName] = [f.series?.[0] ?? 'Actual', f.series?.[1] ?? 'Plan'];
  const left = labelRoom(c, rows.map((r) => r.label), w, 8, 0.28);
  const valueW = Math.max(...rows.flatMap((r) => [c.wide(said(r, 0, unit), 8, { bold: true })])) + c.pt(6);
  // In a narrow place the difference is said beside each bar, and the bars keep the room.
  const narrow = w < s.scale * 330;
  const split = narrow ? w - c.pt(34) : w - Math.max(c.pt(92), w * 0.27);
  const room = split - left - valueW - c.pt(narrow ? 6 : 14);
  const high = Math.max(...rows.flatMap((r) => [r.values[0]!, r.values[1]!]), 0.0001);
  const worst = Math.max(...rows.map((r) => Math.abs(r.values[1]! ? (r.values[0]! - r.values[1]!) / Math.abs(r.values[1]!) : 0)), 0.0001);
  c.words(`${aName} (filled) and ${bName} (outline)`, left, 0, split - left, c.pt(12), { size: 7.5, fill: s.muted, lines: 1 });
  if (!narrow) c.words('Difference', split, 0, w - split, c.pt(12), { size: 7.5, fill: s.muted, align: 'center' });
  const about = `${f.columns?.[0] ?? ''} ${f.title ?? ''} ${f.sub ?? ''} ${aName} ${bName}`;
  const spend = /cost|spen[dt]|expens|budget|hours|defect|delay|incident|overrun|ran over/i.test(about);
  const earn = !spend && /sales|revenue|income|profit|earn|orders|visits|members|output|sold|raised|growth/i.test(about);
  const top = c.pt(17);
  const mid = split + (w - split) / 2;
  const pin = (w - split) / 2 - c.pt(30);
  rows.forEach((r, i) => {
    const y = top + i * row;
    const [a, b] = [r.values[0]!, r.values[1]!];
    const thick = Math.min(row * 0.5, c.pt(11));
    const p = filled(s, tone(f, s, r.label));
    c.words(r.label, 0, y, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2 });
    c.box(left, y + (row - thick) / 2, Math.max(0.8, (room * a) / high), thick, { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
    c.box(left, y + (row - thick) / 2 - c.pt(2), Math.max(0.8, (room * b) / high), thick + c.pt(4), { stroke: s.ink, sw: s.sw });
    c.words(said(r, 0, unit), left + (room * Math.max(a, b)) / high + c.pt(4), y, valueW, row, { size: 8, bold: true, at: 'middle' });
    const d = b ? (a - b) / Math.abs(b) : 0;
    // Over is good for what is earned and bad for what is spent; when nothing says which, it is neither.
    const colour = Math.abs(d) < 0.005 || (!spend && !earn) ? s.muted : d > 0 === earn ? s.good : s.bad;
    if (narrow) {
      c.words(b ? `${d >= 0 ? '+' : '\u2212'}${Math.abs(d * 100) < 9.95 ? Math.abs(d * 100).toFixed(1).replace(/\.0$/, '') : Math.round(Math.abs(d * 100))}%` : '', split, y, w - split, row, { size: 7.5, at: 'middle', align: 'right', fill: colour, bold: true });
      return;
    }
    const x = mid + (pin * d) / worst;
    c.line([[mid, y + row / 2], [x, y + row / 2]], { stroke: colour, sw: s.sw * 2 });
    c.box(x - c.pt(2), y + row / 2 - c.pt(2), c.pt(4), c.pt(4), { fill: colour });
    c.words(`${d > 0 ? '+' : d < 0 ? '\u2212' : ''}${Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`, d < 0 ? x - c.pt(31) : x + c.pt(4), y, c.pt(28), row, { size: 7.5, at: 'middle', align: d < 0 ? 'right' : 'left', fill: s.ink });
  });
  if (!narrow) c.line([[mid, top], [mid, top + row * rows.length]], { stroke: s.line });
  c.line([[left, top], [left, top + row * rows.length]], { stroke: s.line });
  return c.done(`${aName} against ${bName}. ${listed(rows, unit, f.series)}.`);
};

export const waterfall: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).slice(0, MOST.waterfall);
  const c = new Sheet(w, h ?? Math.min(s.scale * 220, Math.max(s.scale * 160, w * 0.42)), s);
  const isTotal = (r: FigureRow, i: number) => i === 0 || /^(total|net|end|closing|final|result|subtotal|after)\b/i.test(r.label) || r.note === 'total';
  let run = 0;
  const steps = rows.map((r, i) => {
    const v = r.values[0] ?? 0;
    const whole = isTotal(r, i);
    const [from, to] = whole ? [0, v] : [run, run + v];
    run = to;
    return { r, v, from, to, whole };
  });
  const high = Math.max(...steps.map((t) => Math.max(t.from, t.to)), 0.0001);
  let low = Math.min(0, ...steps.map((t) => Math.min(t.from, t.to)));
  // Small steps on tall totals: the scale starts higher up, and the totals are cut to say so.
  const least = Math.min(...steps.map((t) => (t.whole ? t.to : Math.min(t.from, t.to))));
  const cut = low === 0 && least > 0 && high - least < high * 0.42 && steps.some((t) => !t.whole);
  if (cut) low = Math.max(0, least - (high - least) * 1.1);
  const each = w / Math.max(1, rows.length);
  const under = Math.min(c.pt(30), Math.max(...rows.map((r) => c.tall(r.label, each - c.pt(4), 7.5)))) + c.pt(6);
  const [top, foot] = [c.pt(14), c.h - under];
  const yOf = (v: number) => foot - ((Math.max(v, low) - low) / (high - low)) * (foot - top);
  steps.forEach((t, i) => {
    const wide = Math.min(each * 0.66, c.pt(52));
    const x = i * each + (each - wide) / 2;
    const p = filled(s, t.whole ? s.series[0] : t.v >= 0 ? mix(s.series[0], s.paper, 0.42) : s.series[1]);
    const [y1, y2] = [yOf(Math.max(t.from, t.to)), yOf(Math.min(t.from, t.to))];
    c.box(x, y1, wide, Math.max(0.8, y2 - y1), { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
    if (t.whole && cut) {
      const y = foot - c.pt(13);
      c.shape([[x - 2, y + c.pt(4)], [x + wide + 2, y - c.pt(1)], [x + wide + 2, y + c.pt(2)], [x - 2, y + c.pt(7)]], { fill: s.paper });
    }
    if (i < steps.length - 1) c.line([[x + wide, yOf(t.to)], [x + each, yOf(t.to)]], { stroke: s.line, sw: s.sw * 0.8 });
    c.words(t.whole ? said(t.r, 0, unit) : tell(t.v, unit, { plus: true }), i * each, y1 - c.pt(12), each, c.pt(10), { size: 7.5, bold: true, align: 'center', at: 'bottom', lines: 1 });
    c.words(t.r.label, i * each + c.pt(2), foot + c.pt(5), each - c.pt(4), under - c.pt(5), { size: 7.5, align: 'center', lines: 3, fill: t.whole ? s.ink : s.muted });
  });
  c.line([[0, foot], [w, foot]], { stroke: s.line });
  return c.done(`Waterfall. ${listed(rows, unit)}.`);
};

export const pareto: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = [...(f.rows ?? [])].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0)).slice(0, MOST.pareto);
  const sum = rows.reduce((a, r) => a + (r.values[0] ?? 0), 0) || 1;
  const row = h ? Math.min(s.scale * 27, (h - s.scale * 14) / Math.max(1, rows.length)) : s.scale * 20;
  const c = new Sheet(w, h ?? row * rows.length + s.scale * 14, s);
  const left = labelRoom(c, rows.map((r) => r.label), w);
  const valueW = Math.max(...rows.map((r) => c.wide(said(r, 0, unit), 8, { bold: true }))) + c.pt(6);
  const cumW = c.pt(74);
  const room = w - left - valueW - cumW - c.pt(8);
  const high = Math.max(...rows.map((r) => r.values[0] ?? 0), 0.0001);
  const top = c.pt(14);
  c.words('Running share', w - cumW, 0, cumW, c.pt(12), { size: 7.5, fill: s.muted, align: 'right' });
  let run = 0;
  let crossed = false;
  rows.forEach((r, i) => {
    const y = top + i * row;
    const v = r.values[0] ?? 0;
    const few = run / sum < 0.8;
    run += v;
    const p = filled(s, few ? s.series[0] : mix(s.muted, s.paper, 0.45));
    const thick = Math.min(row * 0.62, c.pt(13));
    c.words(r.label, 0, y, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2, fill: few ? s.ink : s.muted });
    c.box(left, y + (row - thick) / 2, Math.max(0.8, (room * v) / high), thick, { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
    c.words(said(r, 0, unit), left + (room * v) / high + c.pt(4), y, valueW, row, { size: 8, bold: few, at: 'middle', fill: few ? s.ink : s.muted });
    const x = w - cumW + (cumW - c.pt(28)) * (run / sum);
    c.line([[w - cumW, y + row / 2], [w - c.pt(28), y + row / 2]], { stroke: s.hair });
    c.oval(x, y + row / 2, c.pt(2.4), c.pt(2.4), { fill: few ? s.series[0] : mix(s.muted, s.paper, 0.3) });
    c.words(`${Math.round((run / sum) * 100)}%`, w - c.pt(28), y, c.pt(28), row, { size: 7.5, at: 'middle', align: 'right', fill: few ? s.ink : s.muted });
    if (!crossed && run / sum >= 0.8 && i < rows.length - 1) {
      crossed = true;
      c.line([[0, y + row], [w, y + row]], { stroke: s.line, dash: true });
    }
  });
  c.line([[left, top], [left, top + row * rows.length]], { stroke: s.line });
  return c.done(`Pareto. ${listed(rows, unit)}.`);
};

export const spread: Draw = (f, s, w, h) => {
  const values = nums(f.rows ?? []).sort((a, b) => a - b);
  const ready = (f.rows ?? []).length <= 14 && (f.rows ?? []).every((r) => /\d\s*(?:-|to|\u2013)\s*\d|under|over|[<>+]/i.test(r.label));
  if (ready || values.length < 8) return columns({ ...f, kind: 'columns', keep: true }, s, w, h);
  const t = ticksOf(values[0], values.at(-1)!, Math.min(12, Math.max(5, Math.ceil(Math.sqrt(values.length)))));
  const bins = t.slice(0, -1).map((a, i) => ({ label: tell(a, f.unit ?? ''), values: [values.filter((v) => v >= a && (v < t[i + 1] || (i === t.length - 2 && v <= t[i + 1]))).length] }));
  const c = new Sheet(w, h ?? s.scale * 160, s);
  const under = c.pt(15);
  const g = stand(c, { x: 0, y: c.pt(6), w, h: c.h - under - c.pt(6) }, 0, Math.max(...bins.map((b) => b.values[0])), '', 4);
  const each = g.w / bins.length;
  const p = filled(s, s.series[0]);
  bins.forEach((b, i) => {
    c.box(g.x + i * each, g.yOf(b.values[0]), each, g.yOf(0) - g.yOf(b.values[0]), { fill: p.fill, hatch: p.hatch, stroke: p.stroke ?? s.paper, sw: s.sw });
    c.words(b.label, g.x + i * each - each / 2, c.h - under + c.pt(4), each, c.pt(11), { size: 7, align: 'center', lines: 1, fill: s.muted });
  });
  const mid = values[Math.floor(values.length / 2)];
  const x = g.x + ((mid - t[0]) / (t.at(-1)! - t[0])) * g.w;
  c.line([[x, c.pt(2)], [x, g.yOf(0)]], { stroke: s.ink, dash: true });
  c.words(`Middle value ${tell(mid, f.unit ?? '')}`, x + c.pt(4), 0, c.pt(110), c.pt(10), { size: 7.5, bold: true, lines: 1 });
  return c.done(`Spread of ${plural(values.length, 'value')} from ${tell(values[0])} to ${tell(values.at(-1)!)}, the middle one ${tell(mid)}.`);
};

export const scatter: Draw = (f, s, w, h) => {
  const rows = (f.rows ?? []).filter((r) => r.values[0] !== null && r.values[1] !== null && r.values.length > 1).slice(0, MOST.scatter);
  const c = new Sheet(w, h ?? Math.min(s.scale * 260, Math.max(s.scale * 170, w * 0.5)), s);
  const xs = rows.map((r) => r.values[0]!);
  const ys = rows.map((r) => r.values[1]!);
  const under = c.pt(28);
  const lowOf = (v: number[]) => (Math.min(...v) >= 0 && Math.min(...v) < Math.max(...v) * 0.5 ? 0 : Math.min(...v) - (Math.max(...v) - Math.min(...v)) * 0.08);
  c.words(f.series?.[1] ?? '', 0, 0, w * 0.6, c.pt(11), { size: 7.5, fill: s.muted, lines: 1 });
  const g = stand(c, { x: 0, y: c.pt(16), w: w - c.pt(6), h: c.h - under - c.pt(16) }, lowOf(ys), Math.max(...ys), f.unit ?? '');
  const t = ticksOf(lowOf(xs), Math.max(...xs), 6);
  const xOf = (v: number) => g.x + ((v - t[0]) / (t.at(-1)! - t[0])) * g.w;
  for (const v of t) {
    c.line([[xOf(v), g.yOf(g.low)], [xOf(v), g.yOf(g.low) + c.pt(3)]], { stroke: s.line });
    c.words(tell(v), xOf(v) - c.pt(18), c.h - under + c.pt(4), c.pt(36), c.pt(10), { size: 7, align: 'center', fill: s.muted });
  }
  c.words(f.series?.[0] ?? '', g.x, c.h - c.pt(12), g.w, c.pt(11), { size: 7.5, align: 'right', fill: s.muted, lines: 1 });
  const big = Math.max(...rows.map((r) => Math.abs(r.values[2] ?? 0)));
  const taken: [number, number, number, number][] = rows.map((r) => [xOf(r.values[0]!) - c.pt(3), g.yOf(r.values[1]!) - c.pt(3), xOf(r.values[0]!) + c.pt(3), g.yOf(r.values[1]!) + c.pt(3)]);
  rows.forEach((r) => {
    const rad = big ? c.pt(3 + 11 * Math.sqrt(Math.abs(r.values[2] ?? 0) / big)) : c.pt(3.2);
    const p = filled(s, tone(f, s, r.label), !!big);
    c.oval(xOf(r.values[0]!), g.yOf(r.values[1]!), rad, rad, { fill: p.fill, stroke: big ? tone(f, s, r.label) : p.stroke, sw: s.sw });
  });
  rows.forEach((r) => {
    if (rows.length > 26 && !f.mark?.includes(r.label)) return;
    const rad = big ? c.pt(3 + 11 * Math.sqrt(Math.abs(r.values[2] ?? 0) / big)) : c.pt(3.2);
    const wide = c.wide(r.label, 7);
    const [px, py] = [xOf(r.values[0]!), g.yOf(r.values[1]!)];
    for (const [x, y] of [[px + rad + 2, py - c.pt(4.5)], [px - rad - 2 - wide, py - c.pt(4.5)], [px - wide / 2, py - rad - c.pt(9.5)], [px - wide / 2, py + rad + 1]] as const) {
      const b: [number, number, number, number] = [x, y, x + wide, y + c.pt(9)];
      if (x < g.x || x + wide > w || y < 0 || y + c.pt(9) > g.yOf(g.low) + 1 || taken.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
      taken.push(b);
      c.words(r.label, x, y, wide + 1, c.pt(9), { size: 7, lines: 1, fill: f.mark?.includes(r.label) ? s.ink : s.muted });
      return;
    }
  });
  return c.done(`Scatter of ${f.series?.[0] ?? 'one measure'} against ${f.series?.[1] ?? 'another'}, ${plural(rows.length, 'point')}. ${listed(rows, '', f.series)}.`);
};

export const heat: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).slice(0, MOST.heat);
  const cols = f.series ?? [];
  const row = h ? Math.min(s.scale * 26, (h - s.scale * 20) / Math.max(1, rows.length)) : s.scale * 19;
  const left = Math.min(w * 0.3, Math.max(...rows.map((r) => new Sheet(w, 1, s).wide(r.label, 8))) + s.scale * 7);
  const each = (w - left) / Math.max(1, cols.length);
  const c0 = new Sheet(w, 10, s);
  const head = Math.max(...cols.map((k) => c0.tall(k, each - 3, 7.5))) + s.scale * 5;
  const c = new Sheet(w, h ?? row * rows.length + head, s);
  const all = nums(rows);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  // On a dark drawing the strong cells are the light ones: a colour laid over another only turns to mud.
  const deep = s.dark && s.fill === 'line' ? mix(s.ink, s.paper, 0.08) : s.series[0];
  cols.forEach((k, i) => c.words(k, left + i * each + 1, 0, each - 2, head - c.pt(4), { size: 7.5, align: 'center', at: 'bottom', fill: s.muted }));
  rows.forEach((r, i) => {
    c.words(r.label, 0, head + i * row, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2 });
    cols.forEach((_, k) => {
      const v = r.values[k];
      const t = v === null || v === undefined ? 0 : (v - low) / (high - low || 1);
      const fill = v === null || v === undefined ? s.paper : mix(mix(s.paper, deep, 0.06), deep, t ** 0.9);
      c.box(left + k * each, head + i * row, each - s.sw * 1.6, row - s.sw * 1.6, { fill, ...(v === null || v === undefined ? { stroke: s.hair, sw: s.sw } : {}) });
      const words = v === null || v === undefined ? '' : said(r, k, unit);
      if (words && c.wide(words, 7) < each - 2) c.words(words, left + k * each, head + i * row, each - s.sw * 1.6, row - s.sw * 1.6, { size: 7, align: 'center', at: 'middle', fill: filled({ ...s, fill: 'solid' }, fill).on === '#ffffff' && !s.dark ? '#ffffff' : filled({ ...s, fill: 'solid' }, fill).on });
    });
  });
  return c.done(`Heat map. ${listed(rows, unit, cols)}.`);
};

/** Each measure on its own scale: the bar is where it is, the mark its target. */
export const target: Draw = (f, s, w, h) => {
  const rows = (f.rows ?? []).filter((r) => r.values[0] !== null && r.values.length > 1).slice(0, MOST.target);
  const row = h ? Math.min(s.scale * 34, h / Math.max(1, rows.length)) : s.scale * 26;
  const c = new Sheet(w, h ?? row * rows.length, s);
  const left = labelRoom(c, rows.map((r) => r.label), w, 8, 0.32);
  const right = c.pt(86);
  const room = w - left - right;
  rows.forEach((r, i) => {
    const y = i * row;
    const [a, b] = [r.values[0]!, r.values[1] ?? 0];
    const top = Math.max(a, b, 0.0001) * 1.12;
    const lowBest = LOW_BEST.test(r.label);
    const met = lowBest ? a <= b : a >= b;
    const thick = Math.min(row * 0.62, c.pt(16));
    c.words(r.label, 0, y, left - c.pt(6), row, { size: 8, at: 'middle', align: 'right', lines: 2 });
    c.box(left, y + (row - thick) / 2, room, thick, { fill: s.soft });
    const p = filled(s, met ? s.series[0] : s.bad);
    c.box(left, y + (row - thick * 0.46) / 2, (room * a) / top, thick * 0.46, { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
    c.box(left + (room * b) / top - c.pt(0.9), y + (row - thick) / 2, c.pt(1.8), thick, { fill: s.ink });
    c.words(said(r, 0, f.unit ?? ''), w - right + c.pt(7), y, c.pt(36), row, { size: 8.5, bold: true, at: 'middle', lines: 1 });
    c.words(`${lowBest ? 'at most' : 'target'} ${said(r, 1, f.unit ?? '')}`, w - c.pt(48), y, c.pt(48), row, { size: 7, at: 'middle', align: 'right', fill: s.muted, lines: 2 });
  });
  return c.done(`Against target. ${listed(rows, f.unit ?? '', f.series)}.`);
};

export const tiles: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = [...(f.rows ?? [])].filter((r) => (r.values[0] ?? 0) > 0).sort((a, b) => b.values[0]! - a.values[0]!).slice(0, MOST.tiles);
  const c = new Sheet(w, h ?? Math.min(s.scale * 210, w * 0.44), s);
  const sum = rows.reduce((a, r) => a + r.values[0]!, 0) || 1;
  const place = (list: FigureRow[], x: number, y: number, ww: number, hh: number, whole: number): void => {
    if (!list.length) return;
    const along = Math.min(ww, hh);
    let row: FigureRow[] = [];
    const worst = (set: FigureRow[]) => {
      const total = (set.reduce((a, r) => a + r.values[0]!, 0) / whole) * ww * hh;
      return Math.max(...set.map((r) => ((r.values[0]! / whole) * ww * hh)).map((a) => Math.max((along * along * a) / (total * total), (total * total) / (along * along * a))));
    };
    for (const r of list) {
      if (row.length && worst([...row, r]) > worst(row)) break;
      row = [...row, r];
    }
    const part = row.reduce((a, r) => a + r.values[0]!, 0);
    const thick = ((part / whole) * ww * hh) / along;
    let at = 0;
    for (const r of row) {
      const len = (r.values[0]! / part) * along;
      const [bx, by, bw, bh] = ww >= hh ? [x, y + at, thick, len] : [x + at, y, len, thick];
      const i = rows.indexOf(r);
      const base = f.mark?.length ? tone(f, s, r.label) : mix(s.series[0], s.paper, Math.min(0.72, i * 0.09));
      const p = filled(s, base);
      c.box(bx, by, bw, bh, { fill: p.fill, stroke: p.stroke ?? s.paper, sw: p.stroke ? p.sw : s.sw * 2 });
      if (bw > c.pt(26) && bh > c.pt(14)) {
        const high = c.words(r.label, bx + c.pt(5), by + c.pt(4), bw - c.pt(9), bh - c.pt(bh > c.pt(30) ? 16 : 6), { size: 8, bold: true, fill: p.on, min: 6 });
        if (bh > high + c.pt(17)) c.words(`${said(r, 0, unit)}, ${Math.round((r.values[0]! / sum) * 100)}%`, bx + c.pt(5), by + c.pt(4) + high, bw - c.pt(9), c.pt(11), { size: 7.5, fill: p.on, lines: 1 });
      }
      at += len;
    }
    const rest = list.slice(row.length);
    if (ww >= hh) place(rest, x + thick, y, ww - thick, hh, whole - part);
    else place(rest, x, y + thick, ww, hh - thick, whole - part);
  };
  place(rows, 0, 0, w, c.h, sum);
  return c.done(`Tiles. ${listed(rows, unit)}.`);
};

export const funnel: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const rows = (f.rows ?? []).filter((r) => (r.values[0] ?? 0) >= 0).slice(0, MOST.funnel);
  const row = h ? Math.min(s.scale * 44, h / Math.max(1, rows.length)) : s.scale * 30;
  const c = new Sheet(w, h ?? row * rows.length, s);
  const high = Math.max(...rows.map((r) => r.values[0] ?? 0), 0.0001);
  const left = labelRoom(c, rows.map((r) => r.label), w, 8.5, 0.3);
  const right = c.pt(66);
  const room = w - left - right;
  rows.forEach((r, i) => {
    const y = i * row;
    const v = r.values[0] ?? 0;
    const wide = Math.max(1, (room * v) / high);
    const p = filled(s, i === rows.length - 1 || f.mark?.includes(r.label) ? s.series[0] : mix(s.series[0], s.paper, 0.45));
    const x = left + (room - wide) / 2;
    const thick = row * 0.74;
    c.words(r.label, 0, y, left - c.pt(8), row, { size: 8.5, at: 'middle', align: 'right', lines: 2 });
    c.box(x, y + (row - thick) / 2, wide, thick, { fill: p.fill, hatch: p.hatch, stroke: p.stroke, sw: p.sw });
    const next = rows[i + 1]?.values[0];
    if (next !== undefined && next !== null) {
      const nw = (room * next) / high;
      const nx = left + (room - nw) / 2;
      c.shape([[x, y + (row + thick) / 2], [x + wide, y + (row + thick) / 2], [nx + nw, y + row + (row - thick) / 2], [nx, y + row + (row - thick) / 2]], { fill: s.soft });
    }
    const inside = wide > c.wide(said(r, 0, unit), 9, { bold: true }) + 6 && s.fill !== 'hatch';
    c.words(said(r, 0, unit), inside ? x : x + wide + 3, y, inside ? wide : c.pt(50), row, { size: 9, bold: true, at: 'middle', align: inside ? 'center' : 'left', fill: inside ? p.on : s.ink });
    if (i) {
      const before = rows[i - 1].values[0] || 1;
      c.words(`${Math.round((v / before) * 100)}% go on`, w - right, y - row / 2, right, row, { size: 7.5, at: 'middle', align: 'right', fill: s.muted });
    }
  });
  return c.done(`Funnel. ${listed(rows, unit)}.`);
};

/** The same small line for each series, on one scale. */
export const small: Draw = (f, s, w, h) => {
  const unit = f.unit ?? '';
  const names = (f.series ?? []).slice(0, MOST.small);
  const rows = f.rows ?? [];
  const most = Math.min(names.length, w > s.scale * 430 ? 4 : w > s.scale * 260 ? 3 : 2);
  // Whole rows where they can be had: four as two and two, never three and one.
  const across = [most, most - 1].find((k) => k > 1 && names.length % k === 0) ?? most;
  const down = Math.ceil(names.length / Math.max(1, across));
  const c = new Sheet(w, h ?? down * s.scale * 86, s);
  const gap = c.pt(14);
  const [cw, ch] = [(w - gap * (across - 1)) / across, (c.h - gap * 0.6 * (down - 1)) / down];
  const all = nums(rows);
  const [low, high] = [Math.min(0, ...all), Math.max(...all)];
  names.forEach((n, k) => {
    const [x, y] = [(k % across) * (cw + gap), Math.floor(k / across) * (ch + gap * 0.6)];
    const [top, foot] = [y + c.pt(24), y + ch - c.pt(11)];
    const yOf = (v: number) => foot - ((v - low) / (high - low || 1)) * (foot - top);
    const pts = rows.map((r, i) => [x + (i * cw) / Math.max(1, rows.length - 1), r.values[k]] as const).filter((p) => typeof p[1] === 'number').map((p) => [p[0], yOf(p[1]!)] as const);
    const main = !f.mark?.length || f.mark.includes(n);
    const colour = main ? s.series[0] : mix(s.muted, s.paper, 0.35);
    const last = rows.at(-1)?.values[k];
    c.words(n, x, y, cw * 0.66, c.pt(12), { size: 8, bold: true, lines: 1, min: 6 });
    c.words(typeof last === 'number' ? said(rows.at(-1)!, k, unit) : '', x + cw * 0.66, y, cw * 0.34, c.pt(12), { size: 8, align: 'right' });
    c.line([[x, foot], [x + cw, foot]], { stroke: s.line });
    if (pts.length > 1) {
      if (s.fill === 'solid') c.shape([...pts, [pts.at(-1)![0], foot], [pts[0][0], foot]], { fill: filled(s, colour, true).fill });
      c.line(pts, { stroke: colour, sw: s.sw * 2 });
      c.oval(pts.at(-1)![0], pts.at(-1)![1], c.pt(2), c.pt(2), { fill: colour });
    }
    c.words(rows[0]?.label ?? '', x, foot + c.pt(2), cw / 2, c.pt(9), { size: 6.5, fill: s.muted, lines: 1 });
    c.words(rows.at(-1)?.label ?? '', x + cw / 2, foot + c.pt(2), cw / 2, c.pt(9), { size: 6.5, align: 'right', fill: s.muted, lines: 1 });
  });
  return c.done(`Small multiples. ${listed(rows, unit, names)}.`);
};
