// Where every note stands on the map. Notes that belong together make a region; inside it each stands clear of the
// others with its whole name, and the regions are set apart like countries. The same notes always land in the same
// places, and a new one joins without moving the rest.

import { forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';

export interface MapNote {
  id: string;
  /** Its name's room beside its mark, in map units. */
  w: number;
  h: number;
  /** The project it belongs to: they stay together whatever else they link to. */
  owner?: string;
}
export interface MapLink {
  a: string;
  b: string;
  strength: number;
}
export interface Place {
  x: number;
  y: number;
}
export interface Region {
  /** The note most of it hangs on: the region goes by its name. Null for the notes on their own. */
  hub: string | null;
  ids: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface MapLayout {
  at: Map<string, Place>;
  regions: Region[];
  /** Which region each note is in. */
  in: Map<string, number>;
}

export interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
}
const meet = (a: Patch, b: Patch): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/**
 * How far off a region's middle its name stands so as to hide the fewest marks, and never another name. Staying near the
 * middle is worth a mark or so, and it doesn't leave its land for one.
 */
export function clearSpot(r: Region, wide: number, tall: number, marks: readonly (Patch & { much?: number })[], held: readonly Patch[]): Place {
  const across = Math.max(0, r.w / 2 + 60 - wide / 2);
  const down = Math.max(0, r.h / 2 + 40);
  const reach = { x: r.x - across - wide / 2, y: r.y - down - tall / 2, w: 2 * across + wide, h: 2 * down + tall };
  const about = marks.filter((p) => meet(p, reach));
  let best = { x: 0, y: 0 };
  let least = Infinity;
  for (let i = -5; i <= 5; i++)
    for (let j = -8; j <= 8; j++) {
      const off = { x: (i / 5) * across, y: (j / 8) * down };
      const box = { x: r.x + off.x - wide / 2, y: r.y + off.y - tall / 2, w: wide, h: tall };
      if (held.some((b) => meet(b, box))) continue;
      let cost = 0.9 * (Math.abs(i / 5) + Math.abs(j / 8));
      for (const p of about) if (meet(p, box)) cost += p.much ?? 1;
      if (cost < least - 1e-9) (least = cost), (best = off);
    }
  return best;
}

/** A name stands to the right of its mark: the box it needs, from the mark's middle. */
const PAD_X = 16;
const PAD_Y = 11;
const MARK = 9;

/** Groups that link more among themselves than out (Louvain), starting from `seed`. Same input, same groups. */
export function groups(n: number, links: readonly (readonly [number, number, number])[], seed: readonly number[], fine = 1.15): number[] {
  let of = squash(seed);
  for (let round = 0; round < 12; round++) {
    const size = Math.max(-1, ...of) + 1;
    const near: Map<number, number>[] = Array.from({ length: size }, () => new Map());
    const degree = new Float64Array(size);
    let total = 0;
    for (const [a, b, w] of links) {
      const x = of[a];
      const y = of[b];
      degree[x] += w;
      degree[y] += w;
      total += 2 * w;
      if (x === y) continue;
      near[x].set(y, (near[x].get(y) ?? 0) + w);
      near[y].set(x, (near[y].get(x) ?? 0) + w);
    }
    if (!total) break;
    const home = Array.from({ length: size }, (_, i) => i);
    const weight = Float64Array.from(degree);
    let moved = false;
    for (let pass = 0, again = true; again && pass < 20; pass++) {
      again = false;
      for (let i = 0; i < size; i++) {
        const to = new Map<number, number>();
        for (const [j, w] of near[i]) to.set(home[j], (to.get(home[j]) ?? 0) + w);
        const was = home[i];
        weight[was] -= degree[i];
        let best = was;
        let gain = (to.get(was) ?? 0) - (fine * weight[was] * degree[i]) / total;
        for (const [c, w] of to) {
          const g = w - (fine * weight[c] * degree[i]) / total;
          if (g > gain + 1e-9) {
            gain = g;
            best = c;
          }
        }
        weight[best] += degree[i];
        if (best !== was) {
          home[i] = best;
          again = moved = true;
        }
      }
    }
    if (!moved) break;
    of = squash(of.map((c) => home[c]));
  }
  return of.length === n ? of : [];
}

function squash(ids: readonly number[]): number[] {
  const seen = new Map<number, number>();
  return ids.map((c) => {
    if (!seen.has(c)) seen.set(c, seen.size);
    return seen.get(c)!;
  });
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** How readily it gives way: 1, or next to nothing for what has stood there before. */
  give?: number;
}

/** Pushes boxes apart until none touch, each the shorter way. They keep their shape and nearly their order. `wide`:
 *  how much sooner they give way sideways than up and down, for a map that is wider than tall. */
export function apart(boxes: Box[], passes = 160, wide = 1): void {
  for (let pass = 0; pass < passes; pass++) {
    let touched = false;
    // Swept from the left, so only near ones are looked at.
    const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].x - boxes[a].w / 2 - (boxes[b].x - boxes[b].w / 2) || a - b);
    for (let i = 0; i < order.length; i++) {
      const a = boxes[order[i]];
      for (let j = i + 1; j < order.length; j++) {
        const b = boxes[order[j]];
        if (b.x - b.w / 2 >= a.x + a.w / 2) break;
        const over = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
        if (over <= 0) continue;
        const across = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
        if (across <= 0) continue;
        touched = true;
        const share = (b.give ?? 1) / ((a.give ?? 1) + (b.give ?? 1));
        if (over * wide <= across) {
          const way = a.y < b.y || (a.y === b.y && order[i] < order[j]) ? 1 : -1;
          a.y -= way * over * (1 - share) * 1.02;
          b.y += way * over * share * 1.02;
        } else {
          const way = a.x < b.x || (a.x === b.x && order[i] < order[j]) ? 1 : -1;
          a.x -= way * across * (1 - share) * 1.02;
          b.x += way * across * share * 1.02;
        }
      }
    }
    if (!touched) return;
  }
}

type Sim = SimulationNodeDatum & { i: number };

const median = (of: number[]): number => of.toSorted((a, b) => a - b)[of.length >> 1] ?? 0;

/** One region's notes. Where most of them stood somewhere last time they stand there still, and a new one finds room
 *  beside what it links to; otherwise they are laid out afresh, about nought. */
function inside(notes: readonly MapNote[], links: readonly (readonly [number, number, number])[], was?: ReadonlyMap<string, Place>): { at: Place[]; known: boolean } {
  const before = notes.map((n) => was?.get(n.id));
  const seen = before.filter((p) => p !== undefined);
  if (seen.length * 2 > notes.length) {
    const mx = median(seen.map((p) => p.x));
    const my = median(seen.map((p) => p.y));
    // One that has come over from another region starts as a new one here.
    const reach = Math.max(320, 4 * median(seen.map((p) => Math.hypot(p.x - mx, p.y - my))));
    const stood = before.map((p) => (p && Math.hypot(p.x - mx, p.y - my) <= reach ? p : null));
    const boxes = notes.map((n, i): Box => {
      const own = stood[i];
      if (own) return { ...boxOf(n, own), give: 0.06 };
      let x = 0;
      let y = 0;
      let k = 0;
      for (const [a, b, w] of links) {
        const p = a === i ? stood[b] : b === i ? stood[a] : null;
        if (!p) continue;
        x += p.x * w;
        y += p.y * w;
        k += w;
      }
      return boxOf(n, { x: (k ? x / k : mx) + Math.cos(i * 2.4) * 46, y: (k ? y / k : my) + Math.sin(i * 2.4) * 34 });
    });
    apart(boxes, 500);
    return { at: boxes.map((b, i) => markOf(notes[i], b)), known: true };
  }
  if (notes.length < 2) return { at: notes.map(() => ({ x: 0, y: 0 })), known: false };
  const nodes: Sim[] = notes.map((_, i) => ({ i }));
  const lines: (SimulationLinkDatum<Sim> & { s: number })[] = links.map(([a, b, s]) => ({ source: a, target: b, s }));
  const wide = Math.sqrt(notes.length);
  forceSimulation(nodes)
    .force('link', forceLink<Sim, SimulationLinkDatum<Sim> & { s: number }>(lines).distance(58).strength((l) => Math.min(0.9, 0.2 + l.s * 0.3)))
    .force('charge', forceManyBody().strength(-130 - wide * 8))
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.1))
    .stop()
    .tick(220);
  const boxes = nodes.map((p, i) => boxOf(notes[i], { x: p.x ?? 0, y: p.y ?? 0 }));
  apart(boxes);
  return { at: boxes.map((b, i) => markOf(notes[i], b)), known: false };
}

const boxOf = (n: MapNote, p: Place): Box => ({ x: p.x + (n.w + MARK) / 2, y: p.y, w: n.w + MARK * 2 + PAD_X, h: n.h + PAD_Y });
const markOf = (n: MapNote, b: Box): Place => ({ x: b.x - (n.w + MARK) / 2, y: b.y });

/** Notes that link to nothing, in short columns like a list: there is nothing to say about how they stand. */
function columns(notes: readonly MapNote[]): Place[] {
  const down = Math.max(4, Math.ceil(Math.sqrt(notes.length * 3.2)));
  const out: Place[] = [];
  let x = 0;
  for (let i = 0; i < notes.length; i += down) {
    const col = notes.slice(i, i + down);
    let y = 0;
    for (const n of col) {
      out.push({ x, y: y + n.h / 2 });
      y += n.h + PAD_Y;
    }
    x += Math.max(...col.map((n) => n.w)) + MARK * 2 + PAD_X * 2;
  }
  return out;
}

/** The whole map. `was`: where things stood last time, so the map a person knows stays the map. `pins`: the notes they
 *  moved themselves, which stay exactly there. */
export function layMap(notes: readonly MapNote[], links: readonly MapLink[], was?: ReadonlyMap<string, Place>, pins?: ReadonlySet<string>, shape = 1.75): MapLayout {
  const pinned = (n: MapNote): boolean => !!pins?.has(n.id) && !!was?.has(n.id);
  const index = new Map(notes.map((n, i) => [n.id, i]));
  const pairs: [number, number, number][] = [];
  const degree = new Float64Array(notes.length);
  for (const l of links) {
    const a = index.get(l.a);
    const b = index.get(l.b);
    if (a === undefined || b === undefined || a === b) continue;
    pairs.push([a, b, l.strength]);
    degree[a] += l.strength;
    degree[b] += l.strength;
  }
  const of = groups(notes.length, pairs, notes.map((n, i) => (n.owner !== undefined ? (index.get(n.owner) ?? i) : i)));
  // A pair or a single joins what it leans on most; what leans on nothing stands on its own.
  const count = new Map<number, number>();
  for (const c of of) count.set(c, (count.get(c) ?? 0) + 1);
  for (const small of [...count].filter(([, n]) => n < 4).sort((a, b) => a[1] - b[1]).map(([c]) => c)) {
    const pull = new Map<number, number>();
    for (const [a, b, w] of pairs) {
      if (of[a] === small && of[b] !== small) pull.set(of[b], (pull.get(of[b]) ?? 0) + w);
      if (of[b] === small && of[a] !== small) pull.set(of[a], (pull.get(of[a]) ?? 0) + w);
    }
    const to = [...pull].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (to !== undefined) of.forEach((c, i) => c === small && (of[i] = to));
  }
  const members = new Map<number, number[]>();
  const alone: number[] = [];
  of.forEach((c, i) => (degree[i] === 0 ? alone.push(i) : members.set(c, [...(members.get(c) ?? []), i])));

  const made: { ids: number[]; free: MapNote[]; hub: number; local: Place[]; known: boolean }[] = [...members.values()]
    .map((ids) => {
      const inner = new Map(ids.map((i, at) => [i, at]));
      const own = pairs.filter(([a, b]) => inner.has(a) && inner.has(b));
      const pull = new Float64Array(ids.length);
      for (const [a, b, w] of own) {
        pull[inner.get(a)!] += w;
        pull[inner.get(b)!] += w;
      }
      const hub = ids[pull.indexOf(Math.max(...pull))];
      const loose = ids.filter((i) => !pinned(notes[i]));
      const seat = new Map(loose.map((i, at) => [i, at]));
      const free = loose.map((i) => notes[i]);
      const laid = inside(free, own.filter(([a, b]) => seat.has(a) && seat.has(b)).map(([a, b, w]) => [seat.get(a)!, seat.get(b)!, w] as const), was);
      return { ids, free, hub, local: laid.at, known: laid.known };
    })
    .sort((a, b) => b.ids.length - a.ids.length || a.ids[0] - b.ids[0]);

  const lone = alone.map((i) => notes[i]);
  const loneAt = columns(lone);
  const loneBox = boundsOf(lone, loneAt);

  // Each region as one box; linked regions drawn together, then set apart with room for the sea between.
  const SEA = 70;
  const bounds = made.map((m) => (m.free.length ? boundsOf(m.free, m.local) : boundsOf(m.ids.map((i) => notes[i]), m.ids.map((i) => was!.get(notes[i].id)!))));
  const region = new Map<number, number>();
  made.forEach((m, r) => m.ids.forEach((i) => region.set(i, r)));
  const roads = new Map<string, [number, number, number]>();
  for (const [a, b, w] of pairs) {
    const x = region.get(a)!;
    const y = region.get(b)!;
    if (x === y) continue;
    const key = x < y ? `${x} ${y}` : `${y} ${x}`;
    const road = roads.get(key) ?? [Math.min(x, y), Math.max(x, y), 0];
    road[2] += w;
    roads.set(key, road);
  }
  const mid = (r: number): Place => ({ x: bounds[r].x + bounds[r].w / 2, y: bounds[r].y + bounds[r].h / 2 });
  const stands = made.map((m) => m.known || !m.free.length);
  const known = stands.filter(Boolean).length > made.length / 2;
  const sim: Sim[] = made.map((_, i) => ({ i }));
  const span = Math.max(1, ...bounds.map((b) => Math.hypot(b.w / shape, b.h)));
  if (!known)
    forceSimulation(sim)
      .force('link', forceLink<Sim, SimulationLinkDatum<Sim> & { s: number }>([...roads.values()].map(([a, b, s]) => ({ source: a, target: b, s }))).distance(span * 0.6).strength((l) => Math.min(0.7, 0.08 + Math.log1p(l.s) * 0.12)))
      .force('charge', forceManyBody().strength(-span * 1.6))
      .force('x', forceX(0).strength(0.14))
      .force('y', forceY(0).strength(0.14))
      .stop()
      .tick(260);
  const start = made.map((_, i): Box => {
    const size = { w: bounds[i].w + SEA, h: bounds[i].h + SEA };
    if (!known) return { x: (sim[i].x ?? 0) * shape, y: sim[i].y ?? 0, ...size };
    if (stands[i]) return { ...mid(i), ...size, give: 0.06 };
    // A new region among ones that stand: by what it links to, and it finds its own room.
    const by = [...roads.values()].filter(([a, b]) => (a === i && stands[b]) || (b === i && stands[a])).map(([a, b]) => mid(a === i ? b : a));
    return { x: by.length ? by.reduce((sum, p) => sum + p.x, 0) / by.length + 1 : i, y: by.length ? by.reduce((sum, p) => sum + p.y, 0) / by.length + 1 : i, ...size };
  });
  let boxes = start;
  if (known) {
    // Regions that already stood closer than the sea between them have done so since a note was added: they may.
    const near = start.map((b, i) => (stands[i] ? { ...b, w: bounds[i].w, h: bounds[i].h } : b));
    apart(near, 600);
    boxes = near;
  } else {
    gather(start, shape);
    // Set apart with more or less give sideways: the one that fits a sheet at the largest size is kept.
    let least = Infinity;
    for (const wide of [2.6, 1.9, 1.4, 1, 0.7]) {
      const tried = start.map((b) => ({ ...b }));
      apart(tried, 600, wide);
      const across = Math.max(...tried.map((b) => b.x + b.w / 2)) - Math.min(...tried.map((b) => b.x - b.w / 2)) + (lone.length ? loneBox.w + SEA : 0);
      const down = Math.max(...tried.map((b) => b.y + b.h / 2)) - Math.min(...tried.map((b) => b.y - b.h / 2));
      const size = Math.max(across / shape, down);
      if (size < least) {
        least = size;
        boxes = tried;
      }
    }
  }

  const at = new Map<string, Place>();
  const inOf = new Map<string, number>();
  const regions: Region[] = made.map((m, r) => {
    const dx = boxes[r].x - (bounds[r].x + bounds[r].w / 2);
    const dy = boxes[r].y - (bounds[r].y + bounds[r].h / 2);
    m.free.forEach((n, j) => at.set(n.id, { x: Math.round(m.local[j].x + dx), y: Math.round(m.local[j].y + dy) }));
    for (const i of m.ids) {
      if (pinned(notes[i])) at.set(notes[i].id, { ...was!.get(notes[i].id)! });
      inOf.set(notes[i].id, r);
    }
    return { hub: notes[m.hub].id, ids: m.ids.map((i) => notes[i].id), x: boxes[r].x, y: boxes[r].y, w: bounds[r].w, h: bounds[r].h };
  });
  if (alone.length) {
    // Off the right-hand coast, level with the middle.
    const coast = regions.length ? Math.max(...regions.map((r) => r.x + r.w / 2)) + SEA * 1.6 : 0;
    const middle = regions.length ? (Math.min(...regions.map((r) => r.y - r.h / 2)) + Math.max(...regions.map((r) => r.y + r.h / 2))) / 2 : 0;
    lone.forEach((n, j) => {
      at.set(n.id, pinned(n) ? { ...was!.get(n.id)! } : { x: Math.round(loneAt[j].x - loneBox.x + coast), y: Math.round(loneAt[j].y - loneBox.y - loneBox.h / 2 + middle) });
      inOf.set(n.id, regions.length);
    });
    regions.push({ hub: null, ids: lone.map((n) => n.id), x: coast + loneBox.w / 2, y: middle, w: loneBox.w, h: loneBox.h });
  }
  return { at, regions, in: inOf };
}

/** Draws the regions in towards the middle before they are set apart, so no country is left out at sea. */
function gather(boxes: Box[], shape: number): void {
  const need = Math.sqrt(boxes.reduce((sum, b) => sum + b.w * b.h, 0) * 1.25);
  const far = Math.max(1, ...boxes.map((b) => Math.max(Math.abs(b.x) / shape, Math.abs(b.y))));
  const by = Math.min(1, need / 2 / far);
  for (const b of boxes) {
    b.x *= by;
    b.y *= by;
  }
}

function boundsOf(notes: readonly MapNote[], local: readonly Place[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  notes.forEach((n, i) => {
    x0 = Math.min(x0, local[i].x - MARK);
    y0 = Math.min(y0, local[i].y - n.h / 2);
    x1 = Math.max(x1, local[i].x + MARK + n.w);
    y1 = Math.max(y1, local[i].y + n.h / 2);
  });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The fewest steps from one note to another, by the strongest links. Null when nothing joins them. */
export function route(links: readonly MapLink[], from: string, to: string): string[] | null {
  const near = new Map<string, [string, number][]>();
  for (const l of links) {
    if (!near.has(l.a)) near.set(l.a, []);
    if (!near.has(l.b)) near.set(l.b, []);
    near.get(l.a)!.push([l.b, l.strength]);
    near.get(l.b)!.push([l.a, l.strength]);
  }
  const came = new Map<string, string | null>([[from, null]]);
  let edge = [from];
  while (edge.length && !came.has(to)) {
    const next: [string, string, number][] = [];
    for (const id of edge) for (const [n, w] of near.get(id) ?? []) if (!came.has(n)) next.push([n, id, w]);
    next.sort((a, b) => b[2] - a[2]);
    edge = [];
    for (const [n, by] of next)
      if (!came.has(n)) {
        came.set(n, by);
        edge.push(n);
      }
  }
  if (!came.has(to)) return null;
  const path = [to];
  while (came.get(path[0])) path.unshift(came.get(path[0])!);
  return path;
}
