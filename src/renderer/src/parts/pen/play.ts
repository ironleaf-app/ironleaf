// Play: the ink draws itself again, stroke after stroke in the order it was drawn, three times as fast, with the long
// rests cut short.

import { strokePath } from '../../../../shared/ink-outline';
import type { Dot, InkGroup, Stroke } from '../../../../shared/note-ink';
import { outlineOf, type Board } from './board';
import { still } from './hand';

const FASTER = 3;
const REST = 260;

export interface Playing {
  stop(): void;
}

/** The first part of a stroke, up to a share of its way. */
export function upTo(dots: readonly Dot[], share: number): Dot[] {
  if (share >= 1 || dots.length < 2) return [...dots];
  const along = [0];
  for (let i = 1; i < dots.length; i++) along.push(along[i - 1] + Math.hypot(dots[i][0] - dots[i - 1][0], dots[i][1] - dots[i - 1][1]));
  const to = along[along.length - 1] * share;
  const n = along.findIndex((a) => a >= to);
  if (n < 1) return [dots[0]];
  const t = (to - along[n - 1]) / (along[n] - along[n - 1] || 1);
  const [a, b] = [dots[n - 1], dots[n]];
  return [...dots.slice(0, n), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2]]];
}

const frame = () => new Promise<number>((go) => requestAnimationFrame(go));
const rest = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));

/** Plays what is on the page. `show` brings a drawing into view first; `over` is told when it is finished or stopped. */
export function play(board: Board, show: (g: InkGroup) => Promise<void>, over: () => void): Playing {
  let on = true;
  const groups = board.ink.groups.filter((g) => !board.ink.found.get(g.id)?.lost).toSorted((a, b) => a.at - b.at);
  const waiting = new Set(groups.map((g) => g.id));
  board.hidden = waiting;
  board.now();

  const stroke = async (path: SVGPathElement, s: Stroke, took: number) => {
    path.style.visibility = '';
    if (still()) return rest(120);
    const from = performance.now();
    for (let now = from; on && now < from + took; now = await frame()) path.setAttribute('d', strokePath(upTo(s.dots, Math.max(0.02, (now - from) / took)), s.wide, s.tool === 'highlighter' || s.mark !== undefined));
    path.setAttribute('d', outlineOf(s));
  };
  const go = async () => {
    await rest(180);
    for (const g of groups) {
      if (!on) break;
      await show(g);
      waiting.delete(g.id);
      board.now();
      const pieces = board.drawn.get(g.id)?.pieces ?? [];
      const all = board.svgs(g.id).flatMap((svg, i) => [...svg.children].map((path, n) => ({ path: path as SVGPathElement, stroke: pieces[i].strokes[n] })));
      for (const { path } of all) path.style.visibility = 'hidden';
      let was = 0;
      for (const { path, stroke: s } of all.toSorted((a, b) => a.stroke.at - b.stroke.at)) {
        if (!on) break;
        await rest(Math.min(REST, Math.max(0, s.at - was) / FASTER));
        await stroke(path, s, Math.max(90, Math.min(4000, (s.took * pieces.length ** -1) / FASTER)));
        was = s.at + s.took;
      }
      if (on) await rest(REST / 2);
    }
    if (on) stop();
  };
  const stop = () => {
    if (!on) return;
    on = false;
    board.hidden = new Set();
    for (const g of groups) for (const svg of board.svgs(g.id)) for (const p of svg.children) (p as SVGPathElement).style.visibility = '';
    board.now();
    over();
  };
  void go();
  return { stop };
}
