// SPDX-License-Identifier: AGPL-3.0-or-later
// What every page has around its words: the paper and its squares, a drawing's frame with its lettered zones and title
// block, the running head and foot. Pure.

import { Sheet } from '../figure/ink';
import { mix } from '../figure/skin';
import type { MakeExtra, Recipe } from './made';
import type { DocKind } from './kinds';
import { groundOf, type Style } from './styles';

export interface Room { l: number; r: number; t: number; b: number }
export interface Around {
  title: string;
  label: string;
  foot: string;
  style: Style;
  kind: DocKind;
  recipe: Recipe;
  extra: MakeExtra;
}

const MM = 2.83465;
/** The clear space on each side of a page's words. */
export function roomOf(style: Style, kind: DocKind): Room {
  if (kind.family === 'slides') return style.frame ? { l: 52, r: 52, t: 44, b: 54 } : { l: 52, r: 52, t: 42, b: 44 };
  const big = kind.w > 700 && kind.h > 700;
  if (style.frame === 'zones') return kind.family === 'sheet' && big ? { l: 20 * MM + 22, r: 10 * MM + 22, t: 10 * MM + 20, b: 10 * MM + 20 } : { l: 50, r: 46, t: 48, b: 88 };
  if (style.frame === 'line') return { l: 48, r: 48, t: 58, b: 62 };
  if (big) return { l: 54, r: 54, t: 50, b: 50 };
  return { l: 60, r: 60, t: 68, b: 60 };
}

/** The paper, its squares, and the frame. */
export function under(s: Sheet, a: Around): void {
  const { skin, w, h } = s;
  const { style, kind, recipe } = a;
  s.box(0, 0, w, h, { fill: skin.paper });
  const g = groundOf(style, skin, w, h, recipe.day);
  if (g) s.ink.push(g);
  if (style.frame === 'line') s.box(24, 24, w - 48, h - 48, { stroke: skin.ink, sw: skin.sw });
  if (style.frame !== 'zones') return;
  const full = kind.family === 'sheet' && w > 700 && h > 700;
  const [l, r, t, b] = full ? [20 * MM, 10 * MM, 10 * MM, 10 * MM] : [30, 26, 26, 26];
  s.box(l, t, w - l - r, h - t - b, { stroke: skin.ink, sw: skin.sw * (full ? 2 : 1.5) });
  // Zones: from the middle outward, 50 mm each on a drawing sheet, lettered down (no I or O) and numbered across.
  const step = full ? 50 * MM : w > h ? w / 8 : 25 * MM * 2;
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const marks = (from: number, to: number) => {
    const mid = (from + to) / 2;
    const n = Math.max(1, Math.floor((to - from) / 2 / step + 0.5));
    return Array.from({ length: n * 2 + 1 }, (_, i) => mid + (i - n) * step).filter((x) => x > from + 12 && x < to - 12);
  };
  const size = full ? 7.5 : 6;
  for (const [along, from, to] of [['x', l, w - r], ['y', t, h - b]] as const) {
    const at = marks(from, to);
    const ends = [from, ...at, to];
    for (let i = 0; i + 1 < ends.length; i++) {
      const mid = (ends[i] + ends[i + 1]) / 2;
      const name = along === 'x' ? String(i + 1) : letters[i];
      const half = 7;
      if (along === 'x') {
        s.words(name, mid - half, t - 11, half * 2, 10, { size: size / skin.scale, face: 'mono', align: 'center', at: 'middle', fill: skin.muted });
        s.words(name, mid - half, h - b + 1.5, half * 2, 10, { size: size / skin.scale, face: 'mono', align: 'center', at: 'middle', fill: skin.muted });
      } else {
        s.words(name, l - 13, mid - 5, half * 1.7, 10, { size: size / skin.scale, face: 'mono', align: 'center', at: 'middle', fill: skin.muted });
        s.words(name, w - r + 1.5, mid - 5, half * 1.7, 10, { size: size / skin.scale, face: 'mono', align: 'center', at: 'middle', fill: skin.muted });
      }
    }
    for (const p of at) {
      const tick = (q: [number, number][]) => s.line(q, { stroke: skin.ink, sw: skin.sw * 0.8 });
      if (along === 'x') {
        tick([[p, t - 7], [p, t]]);
        tick([[p, h - b], [p, h - b + 7]]);
      } else {
        tick([[l - 7, p], [l, p]]);
        tick([[w - r, p], [w - r + 7, p]]);
      }
    }
  }
}

/** A row of labelled cells: a drawing's title block, a sheet's strip. */
export function cells(s: Sheet, x: number, y: number, w: number, h: number, all: { label: string; value: string; share: number; big?: boolean }[]): void {
  const { skin } = s;
  const sum = all.reduce((a, c) => a + c.share, 0);
  s.box(x, y, w, h, { fill: skin.paper, stroke: skin.ink, sw: skin.sw });
  let at = x;
  all.forEach((c, i) => {
    const cw = (w * c.share) / sum;
    if (i) s.line([[at, y], [at, y + h]], { stroke: skin.ink, sw: skin.sw * 0.7 });
    const top = 6.4 * 1.25;
    s.words(c.label, at + 5, y + 3, cw - 9, top, { size: 6 / skin.scale, min: 5 / skin.scale, fill: skin.muted, lines: 1 });
    s.words(c.value, at + 5, y + 3 + top, cw - 9, h - top - 6, { size: (c.big ? 9.5 : 8) / skin.scale, min: 5.6 / skin.scale, bold: c.big, face: c.big ? 'head' : 'label', at: 'middle', lines: h > 34 ? 2 : 1 });
    at += cw;
  });
}

/** The running head and foot, once the count of pages is known. */
export function around(s: Sheet, a: Around, no: number, of: number, bare = false): void {
  const { skin, w, h } = s;
  const { style, kind, recipe, extra } = a;
  const room = roomOf(style, kind);
  const small = 7.6 / skin.scale;
  const day = recipe.day0 ?? extra.today ?? '';
  if (style.frame === 'zones' && kind.family === 'flow') {
    const x = 30;
    const cw = w - 56;
    cells(s, x, h - 26 - 34, cw, 34, [
      { label: 'Title', value: a.title, share: 4.2, big: true },
      { label: 'Document', value: recipe.number ? `${a.label} ${recipe.number}` : a.label, share: 2 },
      ...(recipe.by || extra.brandName ? [{ label: 'By', value: recipe.by || extra.brandName!, share: 1.7 }] : []),
      ...(day ? [{ label: 'Date', value: day, share: 1.4 }] : []),
      { label: 'Sheet', value: `${no} of ${of}`, share: 1 },
    ]);
    if (a.foot) s.words(a.foot, x, h - 14, cw, 10, { size: 6 / skin.scale, fill: skin.muted, align: 'right', lines: 1 });
    return;
  }
  if (bare) return;
  if (kind.family === 'slides') {
    const y = h - (style.frame ? 44 : 30);
    s.words(a.title, room.l, y, w * 0.6, 12, { size: small * 1.1, fill: skin.muted, lines: 1, at: 'middle' });
    s.words(String(no), w - room.r - 60, y, 60, 12, { size: small * 1.1, fill: skin.muted, align: 'right', at: 'middle' });
    return;
  }
  const y = style.frame === 'line' ? 36 : 38;
  if (kind.family === 'flow' && no > 1) {
    s.words(a.title, room.l, y, (w - room.l - room.r) * 0.72, 11, { size: small, fill: skin.muted, lines: 1 });
    s.words(a.label, w - room.r - 170, y, 170, 11, { size: small, fill: skin.muted, align: 'right', lines: 1 });
    if (style.start !== 'plain') s.line([[room.l, y + 14], [w - room.r, y + 14]], { stroke: mix(skin.line, skin.paper, 0.3), sw: skin.sw * 0.7 });
  }
  const fy = style.frame === 'line' ? h - 44 : h - 40;
  s.words([a.foot, a.foot && day && !a.foot.includes(day) ? '' : ''].join(''), room.l, fy, (w - room.l - room.r) * 0.75, 11, { size: small, fill: skin.muted, lines: 1 });
  if (kind.family === 'flow') s.words(of > 1 ? `${no} of ${of}` : '', w - room.r - 80, fy, 80, 11, { size: small, fill: skin.muted, align: 'right' });
}

/** Their logo. One with no version for dark ground is set on a white plate there, so it is never lost in it. */
export function putLogo(s: Sheet, extra: MakeExtra, at: { x: number; y: number; high: number; most: number; right?: boolean; dark: boolean }): number {
  const l = extra.logo;
  if (!l) return 0;
  const plate = at.dark && !l.dark ? at.high * 0.3 : 0;
  const w = Math.min(at.most, at.high * l.ratio);
  const h = w / l.ratio;
  const x = at.right ? at.x - w - plate : at.x + plate;
  if (plate) s.box(x - plate, at.y - plate * 0.7, w + plate * 2, h + plate * 1.4, { fill: '#ffffff', r: 3 });
  s.ink.push({ k: 'picture', x, y: at.y, w, h, src: at.dark && l.dark ? l.dark : l.src, alt: extra.brandName || 'Logo' });
  return w + plate * 2;
}
