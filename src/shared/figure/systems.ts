// SPDX-License-Identifier: AGPL-3.0-or-later
// The figures of a system: flow charts, swimlanes, architecture in zones, sequences, layers, trees, cycles, flows by size
// and racks. Each is placed by its own rules (ranks, order within a rank, channels for the lines between) so nothing has
// to be positioned by hand, by a person or by an AI. Pure.

import type { Draw } from './charts';
import { type Drawing, type Pt, Sheet } from './ink';
import { filled, mix, type Skin } from './skin';
import { MOST, tell, type FigureLink, type FigureNode, type FigureSpec } from './spec';

// ── Ranks, order and place ───────────────────────────────────────────────────────────────────────────────────────────

interface Box {
  node: FigureNode | null;
  id: string;
  rank: number;
  /** Its size along the ranks and across them. */
  u: number;
  v: number;
  /** Its middle, along and across. */
  cu: number;
  cv: number;
}
interface Route {
  link: FigureLink;
  /** The boxes it passes, its own two and the empty ones between. */
  via: string[];
  back: boolean;
}

function graph(nodes: FigureNode[], links: FigureLink[], fixed?: Map<string, number>) {
  const ids = new Set(nodes.map((n) => n.id));
  const real = links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to);
  const out = new Map(nodes.map((n) => [n.id, real.filter((l) => l.from === n.id)]));
  const back = new Set<FigureLink>();
  if (fixed) for (const l of real) if (fixed.get(l.from)! > fixed.get(l.to)!) back.add(l);
  if (!fixed) {
    const seen = new Map<string, 1 | 2>();
    const walk = (id: string) => {
      seen.set(id, 1);
      for (const l of out.get(id)!) {
        if (seen.get(l.to) === 1) back.add(l);
        else if (!seen.has(l.to)) walk(l.to);
      }
      seen.set(id, 2);
    };
    const into = new Set(real.map((l) => l.to));
    for (const n of [...nodes.filter((x) => !into.has(x.id)), ...nodes]) if (!seen.has(n.id)) walk(n.id);
  }
  const rank = new Map<string, number>();
  const fwd = real.filter((l) => !back.has(l));
  if (fixed) for (const n of nodes) rank.set(n.id, fixed.get(n.id) ?? 0);
  else {
    const at = (id: string): number => {
      if (rank.has(id)) return rank.get(id)!;
      const r = Math.max(-1, ...fwd.filter((l) => l.to === id).map((l) => at(l.from))) + 1;
      rank.set(id, r);
      return r;
    };
    for (const n of nodes) at(n.id);
    // What only leads somewhere stands right before where it leads.
    for (const n of nodes) {
      const next = fwd.filter((l) => l.from === n.id).map((l) => rank.get(l.to)!);
      if (next.length && !fwd.some((l) => l.to === n.id)) rank.set(n.id, Math.min(...next) - 1);
    }
  }
  return { real, back, rank };
}

/** Where each wants to be, moved the least it takes to keep them in order and apart. */
function apart(want: number[], size: number[], gap: number): number[] {
  const off: number[] = [0];
  for (let i = 1; i < want.length; i++) off.push(off[i - 1] + size[i - 1] / 2 + gap + size[i] / 2);
  const blocks: { sum: number; n: number }[] = [];
  for (let i = 0; i < want.length; i++) {
    blocks.push({ sum: want[i] - off[i], n: 1 });
    while (blocks.length > 1 && blocks.at(-2)!.sum / blocks.at(-2)!.n > blocks.at(-1)!.sum / blocks.at(-1)!.n) {
      const b = blocks.pop()!;
      blocks.at(-1)!.sum += b.sum;
      blocks.at(-1)!.n += b.n;
    }
  }
  const out: number[] = [];
  for (const b of blocks) for (let i = 0; i < b.n; i++) out.push(b.sum / b.n + off[out.length]);
  return out;
}

interface Laid {
  boxes: Map<string, Box>;
  ranks: Box[][];
  routes: Route[];
}

function layout(nodes: FigureNode[], links: FigureLink[], sizeOf: (n: FigureNode) => [number, number], gapV: number, o: { fixed?: Map<string, number>; keepOrder?: boolean } = {}): Laid {
  const { real, back, rank } = graph(nodes, links, o.fixed);
  const boxes = new Map<string, Box>();
  for (const n of nodes) {
    const [u, v] = sizeOf(n);
    boxes.set(n.id, { node: n, id: n.id, rank: rank.get(n.id)!, u, v, cu: 0, cv: 0 });
  }
  const routes: Route[] = real.map((link, i) => {
    const isBack = back.has(link);
    const [a, b] = [rank.get(link.from)!, rank.get(link.to)!];
    const via = [link.from];
    if (!isBack && b - a > 1) {
      for (let r = a + 1; r < b; r++) {
        const id = `~${i}.${r}`;
        boxes.set(id, { node: null, id, rank: r, u: 0, v: 3, cu: 0, cv: 0 });
        via.push(id);
      }
    }
    via.push(link.to);
    return { link, via, back: isBack };
  });
  const most = Math.max(0, ...[...boxes.values()].map((b) => b.rank));
  const ranks: Box[][] = Array.from({ length: most + 1 }, (_, r) => [...boxes.values()].filter((b) => b.rank === r));
  const near = new Map<string, { prev: string[]; next: string[] }>([...boxes.keys()].map((k) => [k, { prev: [], next: [] }]));
  for (const r of routes) {
    if (r.back) continue;
    for (let i = 1; i < r.via.length; i++) {
      if (boxes.get(r.via[i - 1])!.rank === boxes.get(r.via[i])!.rank) continue;
      near.get(r.via[i - 1])!.next.push(r.via[i]);
      near.get(r.via[i])!.prev.push(r.via[i - 1]);
    }
  }
  const crossings = () => {
    let x = 0;
    for (let r = 1; r < ranks.length; r++) {
      const at = new Map(ranks[r].map((b, i) => [b.id, i]));
      const pairs = ranks[r - 1].flatMap((b, i) => near.get(b.id)!.next.map((k) => [i, at.get(k)!] as const));
      for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) if ((pairs[i][0] - pairs[j][0]) * (pairs[i][1] - pairs[j][1]) < 0) x++;
    }
    return x;
  };
  let best = ranks.map((r) => [...r]);
  let least = crossings();
  for (let pass = 0; pass < 16 && least > 0; pass++) {
    const down = pass % 2 === 0;
    const order = down ? ranks.map((_, i) => i).slice(1) : ranks.map((_, i) => i).slice(0, -1).reverse();
    for (const r of order) {
      const at = new Map(ranks[down ? r - 1 : r + 1].map((b, i) => [b.id, i]));
      const place = new Map(ranks[r].map((b, i) => {
        const k = near.get(b.id)![down ? 'prev' : 'next'].map((id) => at.get(id)!).filter((v) => v !== undefined).sort((a, c) => a - c);
        return [b.id, k.length ? (k[Math.floor((k.length - 1) / 2)] + k[Math.ceil((k.length - 1) / 2)]) / 2 : i] as const;
      }));
      ranks[r].sort((a, b) => place.get(a.id)! - place.get(b.id)!);
    }
    const now = crossings();
    if (now < least) {
      least = now;
      best = ranks.map((r) => [...r]);
    }
  }
  best.forEach((r, i) => (ranks[i] = r));
  for (const l of real) {
    const [a, b] = [boxes.get(l.from)!, boxes.get(l.to)!];
    if (a.rank !== b.rank) continue;
    const r = ranks[a.rank];
    const [p, q] = [r.indexOf(a), r.indexOf(b)];
    // The one with fewer lines of its own moves beside the other.
    if (Math.abs(p - q) > 1) {
      const free = (x: Box) => near.get(x.id)!.prev.length + near.get(x.id)!.next.length;
      const [move, stay] = free(b) <= free(a) ? [b, a] : [a, b];
      r.splice(r.indexOf(move), 1);
      r.splice(r.indexOf(stay) + (move === b ? 1 : 0), 0, move);
    }
  }
  // Across: each beside what it is joined to, the long lines straightest of all.
  for (const r of ranks) {
    const c = apart(r.map(() => 0), r.map((b) => b.v), gapV);
    r.forEach((b, i) => (b.cv = c[i]));
  }
  for (let pass = 0; pass < 24; pass++) {
    const order = pass % 2 ? ranks.map((_, i) => i).reverse() : ranks.map((_, i) => i);
    for (const r of order) {
      const own: (number | null)[] = ranks[r].map((b) => {
        const n = near.get(b.id)!;
        const side = pass < 20 ? (pass % 2 ? n.next : n.prev) : [...n.prev, ...n.next];
        const k = (side.length ? side : [...n.prev, ...n.next]).map((id) => boxes.get(id)!.cv);
        return k.length ? k.reduce((a, c) => a + c, 0) / k.length : null;
      });
      const want = own.map((v, i) => {
        if (v !== null) return v;
        for (let d = 1; d < own.length; d++) for (const j of [i - d, i + d]) if (own[j] !== null && own[j] !== undefined) return own[j]! + (i - j) * 0.01;
        return ranks[r][i].cv;
      });
      const c = apart(want, ranks[r].map((b) => b.v), gapV);
      ranks[r].forEach((b, i) => (b.cv = c[i]));
    }
  }
  // One line in, one line out and nearly level: made level, when there is room for it.
  for (let pass = 0; pass < 3; pass++) {
    for (const r of ranks) {
      r.forEach((b, i) => {
        const n = near.get(b.id)!;
        const to = n.prev.length === 1 ? boxes.get(n.prev[0])!.cv : n.next.length === 1 ? boxes.get(n.next[0])!.cv : null;
        if (to === null || Math.abs(to - b.cv) > Math.max(16, b.v * 0.45)) return;
        const [up, low] = [r[i - 1], r[i + 1]];
        if ((up && to - b.v / 2 < up.cv + up.v / 2 + gapV) || (low && to + b.v / 2 > low.cv - low.v / 2 - gapV)) return;
        b.cv = to;
      });
    }
  }
  return { boxes, ranks, routes };
}

// ── Drawing them ─────────────────────────────────────────────────────────────────────────────────────────────────────

const PAD = 6;
/** How big a node is for its words: as wide as they need, up to a measure, then in lines. */
function nodeSize(c: Sheet, n: FigureNode, most: number, least = 44): [number, number] {
  const bold = !n.shape || n.shape === 'box' || n.shape === 'store';
  const choice = n.shape === 'choice';
  const words = Math.max(c.wide(n.label, 8, { bold }), n.sub ? c.wide(n.sub, 7) : 0);
  const longest = Math.max(...n.label.split(/\s+/).map((t) => c.wide(t, 8, { bold })));
  const w = Math.max(c.pt(least), Math.min(c.pt(most), Math.max(longest, words) + c.pt(PAD * 2 + (choice ? 18 : 2))));
  const inner = w - c.pt(PAD * 2 + (choice ? 14 : 0));
  const h = c.tall(n.label, inner, 8, { bold }) + (n.sub ? c.tall(n.sub, inner, 7) + c.pt(1) : 0) + c.pt(choice ? 18 : 11) + (n.shape === 'store' ? c.pt(4) : 0);
  return [w, Math.max(c.pt(choice ? 34 : 21), h)];
}

function drawNode(c: Sheet, n: FigureNode, x: number, y: number, w: number, h: number, f: FigureSpec, tint?: string): void {
  const s = c.skin;
  const main = f.mark?.includes(n.label) || f.mark?.includes(n.id);
  const bold = !n.shape || n.shape === 'box' || n.shape === 'store';
  const base = main ? s.series[0] : (tint ?? s.series[0]);
  const p = filled(s, base, !main);
  const edge = p.stroke ?? (main ? undefined : mix(base, s.paper, 0.35));
  let pad = c.pt(PAD);
  let on = main && s.fill === 'solid' ? p.on : s.ink;
  if (n.shape === 'choice') {
    const k = Math.min(c.pt(11), h / 2);
    c.shape([[x, y + h / 2], [x + k, y], [x + w - k, y], [x + w, y + h / 2], [x + w - k, y + h], [x + k, y + h]], { fill: main ? p.fill : s.paper, stroke: base, sw: s.sw * 1.6 });
    pad = c.pt(PAD) + c.pt(7);
  } else if (n.shape === 'round') {
    c.box(x, y, w, h, { fill: s.fill === 'solid' ? (main ? p.fill : s.ink) : s.paper, stroke: s.fill === 'solid' ? undefined : s.ink, sw: s.sw * 1.6, r: h / 2 });
    on = s.fill === 'solid' ? (main ? p.on : s.paper) : s.ink;
  } else if (n.shape === 'outside') c.box(x, y, w, h, { fill: s.paper, stroke: s.muted, sw: s.sw * 1.2, dash: true, r: s.r });
  else {
    c.box(x, y, w, h, { fill: p.fill, hatch: main ? p.hatch : undefined, stroke: edge, sw: s.sw * (main ? 1.6 : 1), r: s.r });
    if (n.shape === 'store') {
      c.line([[x, y + c.pt(4.4)], [x + w, y + c.pt(4.4)]], { stroke: edge ?? on, sw: s.sw });
      c.line([[x, y + c.pt(6.4)], [x + w, y + c.pt(6.4)]], { stroke: edge ?? on, sw: s.sw });
    }
  }
  const low = n.shape === 'store' ? c.pt(5) : 0;
  const sub = n.sub ? c.tall(n.sub, w - pad * 2, 7) : 0;
  const lab = c.tall(n.label, w - pad * 2, 8, { bold });
  const top = y + low + (h - low - lab - (sub ? sub + c.pt(1) : 0)) / 2;
  c.words(n.label, x + pad, top - c.pt(1), w - pad * 2, lab + c.pt(2), { size: 8, bold, align: 'center', at: 'middle', fill: on });
  if (n.sub) c.words(n.sub, x + pad, top + lab + c.pt(1), w - pad * 2, sub + c.pt(1), { size: 7, align: 'center', fill: main && s.fill === 'solid' ? on : s.muted });
}

interface Placed {
  laid: Laid;
  /** The whole, along and across. */
  U: number;
  V: number;
  lines: { link: FigureLink; pts: Pt[]; at?: Pt }[];
}

/** The ranks set along, the lines routed square through the channels between them. In along-and-across units. */
function route(c: Sheet, laid: Laid, o: { channel: number; labelAlong: boolean; maxU?: number }): Placed {
  const { ranks, routes, boxes } = laid;
  const depth = ranks.map((r) => Math.max(0, ...r.map((b) => b.u)));
  // Each side of a box shares its lines out, in the order of where they go.
  const ports = new Map<string, number>();
  const side = (id: string, out: boolean) => {
    const all = routes.map((r, i) => ({ r, i })).filter(({ r }) => !r.back && boxes.get(r.via[0])!.rank !== boxes.get(r.via.at(-1)!)!.rank && (out ? r.via[0] === id : r.via.at(-1) === id));
    all.sort((a, b) => boxes.get(out ? a.r.via[1] : a.r.via.at(-2)!)!.cv - boxes.get(out ? b.r.via[1] : b.r.via.at(-2)!)!.cv);
    const box = boxes.get(id)!;
    const room = box.v * 0.62;
    all.forEach(({ i }, k) => ports.set(`${i}${out ? 'o' : 'i'}`, box.cv + (all.length > 1 ? Math.min(room / (all.length - 1), c.pt(11)) * (k - (all.length - 1) / 2) : 0)));
  };
  for (const b of boxes.values()) if (b.node) {
    side(b.id, true);
    side(b.id, false);
  }
  // The turns in each channel: lines whose turns would lie over each other get their own track.
  interface Turn { i: number; seg: number; a: number; b: number; track: number }
  const turns: Turn[][] = ranks.map(() => []);
  routes.forEach((r, i) => {
    if (r.back) return;
    const at = r.via.map((id, k) => (k === 0 ? ports.get(`${i}o`) : k === r.via.length - 1 ? ports.get(`${i}i`) : boxes.get(id)!.cv) ?? boxes.get(id)!.cv);
    for (let k = 1; k < r.via.length; k++) {
      const from = boxes.get(r.via[k - 1])!;
      if (from.rank === boxes.get(r.via[k])!.rank) continue;
      // Nearly level is level.
      if (Math.abs(at[k] - at[k - 1]) < c.pt(3.4) && k === r.via.length - 1 && r.via.length === 2) at[k] = at[k - 1];
      turns[from.rank].push({ i, seg: k, a: at[k - 1], b: at[k], track: 0 });
    }
    (r as Route & { at?: number[] }).at = at;
  });
  const tracks = turns.map((list) => {
    const bent = list.filter((t) => Math.abs(t.a - t.b) > 0.5);
    // Going down first turn latest, going up first turn soonest: fewer lines cross in the channel.
    bent.sort((p, q) => (p.b > p.a ? -p.a : p.a) - (q.b > q.a ? -q.a : q.a));
    const lanes: Turn[][] = [];
    for (const t of bent) {
      let k = lanes.findIndex((l) => l.every((x) => Math.max(t.a, t.b) + c.pt(3) < Math.min(x.a, x.b) || Math.min(t.a, t.b) - c.pt(3) > Math.max(x.a, x.b)));
      if (k < 0) k = lanes.push([]) - 1;
      lanes[k].push(t);
      t.track = k;
    }
    return lanes.length;
  });
  const labelU = ranks.map((_, r) => (o.labelAlong ? Math.max(0, ...routes.filter((x) => !x.back && x.link.label && boxes.get(x.via[0])!.rank === r).map((x) => Math.min(c.pt(64), c.wide(x.link.label!, 7) + c.pt(6)))) : routes.some((x) => !x.back && x.link.label && boxes.get(x.via[0])!.rank === r) ? c.pt(12) : 0));
  const gapT = c.pt(6);
  const channel = ranks.map((_, r) => (r === ranks.length - 1 ? 0 : Math.max(o.channel, labelU[r] + c.pt(8) + tracks[r] * gapT + c.pt(9))));
  // Spare room goes into the channels, never into the boxes.
  const used = depth.reduce((a, b) => a + b, 0) + channel.reduce((a, b) => a + b, 0);
  if (o.maxU && used < o.maxU && ranks.length > 1) {
    const more = Math.min(c.pt(46), (o.maxU - used) / (ranks.length - 1));
    for (let r = 0; r < ranks.length - 1; r++) channel[r] += more;
  }
  let u = 0;
  const start: number[] = [];
  ranks.forEach((r, k) => {
    start.push(u);
    for (const b of r) b.cu = u + depth[k] / 2;
    u += depth[k] + channel[k];
  });
  const lowV = Math.min(...[...boxes.values()].map((b) => b.cv - b.v / 2));
  for (const b of boxes.values()) b.cv -= lowV;
  let highV = Math.max(...[...boxes.values()].map((b) => b.cv + b.v / 2));
  const lines: Placed['lines'] = [];
  routes.forEach((r, i) => {
    if (r.back) return;
    const at = (r as Route & { at?: number[] }).at!.map((v) => v - lowV);
    const [a, b] = [boxes.get(r.via[0])!, boxes.get(r.via.at(-1)!)!];
    if (a.rank === b.rank) {
      // Two in one rank: straight between them, or round the side when something stands between.
      const row = ranks[a.rank];
      const [p, q] = [row.indexOf(a), row.indexOf(b)];
      const down = b.cv > a.cv;
      if (Math.abs(p - q) === 1) lines.push({ link: r.link, pts: [[a.cu, a.cv + (down ? a.v / 2 : -a.v / 2)], [b.cu, b.cv + (down ? -b.v / 2 : b.v / 2)]], at: [a.cu, (a.cv + b.cv + (down ? a.v / 2 - b.v / 2 : b.v / 2 - a.v / 2)) / 2] });
      else {
        const x = start[a.rank] + depth[a.rank] + c.pt(8);
        lines.push({ link: r.link, pts: [[a.cu + a.u / 2, a.cv], [x, a.cv], [x, b.cv], [b.cu + b.u / 2, b.cv]], at: [x, (a.cv + b.cv) / 2] });
      }
      return;
    }
    const pts: Pt[] = [[a.cu + a.u / 2, at[0]]];
    for (let k = 1; k < r.via.length; k++) {
      const from = boxes.get(r.via[k - 1])!;
      const t = turns[from.rank].find((x) => x.i === i && x.seg === k)!;
      if (Math.abs(at[k] - at[k - 1]) > 0.5) {
        const x = start[from.rank] + depth[from.rank] + labelU[from.rank] + c.pt(8) + (t.track + 0.5) * gapT + Math.max(0, (channel[from.rank] - labelU[from.rank] - c.pt(17) - tracks[from.rank] * gapT) * 0.5);
        pts.push([x, at[k - 1]], [x, at[k]]);
      }
    }
    pts.push([b.cu - b.u / 2, at.at(-1)!]);
    const u0 = start[a.rank] + depth[a.rank];
    lines.push({ link: r.link, pts, at: r.link.label ? [o.labelAlong ? Math.max(u0, pts[0][0]) + c.pt(3) : u0 + c.pt(6), at[0]] : undefined });
  });
  // A step back goes round the outside, on the side with the least in its way, each on its own track.
  const outside: [number, number] = [0, 0];
  for (const r of routes.filter((x) => x.back)) {
    const [a, b] = [boxes.get(r.via[0])!, boxes.get(r.via.at(-1)!)!];
    const past = (x: Box, low: boolean) => ranks[x.rank].filter((o) => o !== x && (low ? o.cv < x.cv : o.cv > x.cv)).length;
    const low = past(a, true) + past(b, true) < past(a, false) + past(b, false);
    const n = ++outside[low ? 0 : 1];
    const y = low ? -c.pt(4) - n * c.pt(9) : highV + c.pt(4) + n * c.pt(9);
    const dir = low ? -1 : 1;
    const shift = Math.min(c.pt(7), a.u * 0.2);
    // Something between it and the outside: out through the channel instead of behind it.
    const [ua, ub] = [a.cu + a.u / 2 + c.pt(5), b.cu - b.u / 2 - c.pt(7)];
    const out: Pt[] = past(a, low) ? [[a.cu + a.u / 2, a.cv + dir * a.v * 0.3], [ua, a.cv + dir * a.v * 0.3], [ua, y]] : [[a.cu + shift, a.cv + (dir * a.v) / 2], [a.cu + shift, y]];
    const back: Pt[] = past(b, low) ? [[ub, y], [ub, b.cv + dir * b.v * 0.3], [b.cu - b.u / 2, b.cv + dir * b.v * 0.3]] : [[b.cu - shift, y], [b.cu - shift, b.cv + (dir * b.v) / 2]];
    lines.push({ link: r.link, pts: [...out, ...back], at: r.link.label ? [(a.cu + b.cu) / 2, y] : undefined });
  }
  if (outside[1]) highV += c.pt(10) + outside[1] * c.pt(9);
  if (outside[0]) {
    const more = c.pt(10) + outside[0] * c.pt(9);
    for (const x of boxes.values()) x.cv += more;
    for (const l of lines) {
      l.pts = l.pts.map(([p, q]) => [p, q + more]);
      if (l.at) l.at = [l.at[0], l.at[1] + more];
    }
    highV += more;
  }
  return { laid, U: u, V: highV, lines };
}

/** Lines crossing something that isn't theirs: how bad a way of laying it out is. */
const fits = (U: number, V: number, W: number, H: number) => Math.min(1, W / U, H / V);

function graphFigure(f: FigureSpec, s0: Skin, w: number, h: number | undefined, o: { zones?: boolean; name: string }): Drawing {
  const nodes = (f.nodes ?? []).slice(0, MOST.network);
  const links = (f.links ?? []).slice(0, 80);
  const zones = o.zones ? (f.groups?.length ? f.groups : [...new Set(nodes.map((n) => n.group ?? ''))]).filter((g) => nodes.some((n) => (n.group ?? '') === g)) : [];
  const zoned = zones.length > 1;
  const loose = zoned ? nodes.filter((n) => !zones.includes(n.group ?? '')) : [];
  const names = [...zones, ...(loose.length ? [''] : [])];
  const fixed = zoned ? new Map(nodes.map((n) => [n.id, Math.max(0, names.indexOf(zones.includes(n.group ?? '') ? n.group! : ''))])) : undefined;
  interface Try { c: Sheet; p: Placed; across: boolean; k: number; most: number; zh: number; pad: number }
  const tries: Try[] = [];
  const H = h ?? Math.max(s0.scale * 520, w * 0.9);
  for (const across of [true, false]) {
    for (const most of zoned && across ? [Math.max(52, Math.min(118, (w / s0.scale - zones.length * 22) / Math.max(1, names.length) - 14)), 84, 66] : [112, 88, 68]) {
      const c = new Sheet(w, H, s0);
      const pad = zoned ? c.pt(9) : 0;
      const zh = zoned ? c.pt(15) : 0;
      const laid = layout(nodes, links, (n) => {
        const [bw, bh] = nodeSize(c, n, most);
        return across ? [bw, bh] : [bh, bw];
      }, c.pt(across ? 13 : 16), { fixed });
      const p = route(c, laid, { channel: c.pt(across ? 24 : 21) + pad * 1.6, labelAlong: across, maxU: across ? w - pad * 2 : h ? h - zh - pad * 2 : undefined });
      const [W2, H2] = across ? [p.U + pad * 2, p.V + zh + pad * 2] : [p.V + pad * 2 + (zoned ? c.pt(56) : 0), p.U + pad * 2];
      tries.push({ c, p, across, k: fits(W2, H2, w, H), most, zh, pad });
      if (fits(W2, H2, w, H) >= 1 && across) break;
    }
  }
  // The way across reads first; down only when across would be set noticeably smaller.
  const over = tries.filter((t) => t.across).sort((a, b) => b.k - a.k)[0];
  const down = tries.filter((t) => !t.across).sort((a, b) => b.k - a.k)[0];
  const pick = over.k >= 0.86 || over.k >= down.k * 0.92 ? over : down;
  if (pick.k < 0.995) {
    // Set smaller: the same drawing at the size that fits, so its words are measured again and stay inside their boxes.
    const s = { ...s0, scale: s0.scale * Math.max(0.5, pick.k * 0.985), sw: s0.sw * Math.max(0.75, pick.k) };
    if (s0.scale * 0.52 < s.scale && s0.scale - s.scale > 0.004) {
      const d = graphFigure(f, s, w, h, o);
      return { ...d, least: d.least * (s.scale / s0.scale) };
    }
  }
  const { p, across, zh, pad } = pick;
  const [W2, H2] = across ? [p.U + pad * 2, p.V + zh + pad * 2] : [p.V + pad * 2 + (zoned ? pick.c.pt(56) : 0), p.U + pad * 2];
  const c = new Sheet(w, h ?? H2 + 2, s0);
  const s = c.skin;
  const [ox, oy] = [Math.max(0, (w - W2) / 2) + pad + (!across && zoned ? c.pt(56) : 0), (h ? Math.max(0, (h - H2) / 2) : 1) + pad + (across ? zh : 0)];
  const at = (u: number, v: number): Pt => (across ? [ox + u, oy + v] : [ox + v, oy + u]);
  const tints = new Map(names.map((z, i) => [z, s.series[[0, 3, 1, 2, 4, 5][i % 6]]]));
  if (zoned) {
    p.laid.ranks.forEach((r, i) => {
      const z = names[i];
      if (z === undefined || !z) return;
      const real = r.filter((b) => b.node);
      if (!real.length) return;
      const d = Math.max(...real.map((b) => b.u));
      const [u1, u2] = [real[0].cu - d / 2 - pad, real[0].cu + d / 2 + pad];
      const [x1, y1] = at(u1, -pad - (across ? zh : 0));
      const [x2, y2] = at(u2, p.V + pad);
      const [bx, by, bw, bh] = across ? [x1, y1, x2 - x1, y2 - y1] : [x1 - c.pt(56), y1, x2 - x1 + c.pt(56), y2 - y1];
      c.box(bx, by, bw, bh, { fill: s.fill === 'solid' ? s.soft : undefined, stroke: s.fill === 'solid' ? undefined : s.line, sw: s.sw, dash: s.fill !== 'solid', r: s.r * 1.5 });
      if (across) c.words(z, bx + c.pt(6), by + c.pt(3), bw - c.pt(10), zh, { size: 7.5, bold: true, lines: 1, fill: s.muted, min: 6 });
      else c.words(z, bx + c.pt(6), by, c.pt(54), bh, { size: 7.5, bold: true, at: 'middle', fill: s.muted });
    });
  }
  const labels: (() => void)[] = [];
  for (const l of p.lines) {
    const pts = l.pts.map(([u, v]) => at(u, v));
    const main = f.mark?.includes(l.link.label ?? '\u0000');
    c.line(pts, { stroke: main ? s.series[0] : s.muted, sw: s.sw * (main ? 1.9 : 1.25), dash: l.link.dash, head: 'end', round: s.r > 0 ? c.pt(4) : 0 });
    if (l.link.label && l.at) {
      const label = l.link.label;
      const [x, y] = at(l.at[0], l.at[1]);
      const wide = Math.min(c.pt(62), c.wide(label, 7)) + c.pt(2);
      const high = c.tall(label, wide, 7);
      const flat = across && l.pts[0][1] === l.at[1];
      const from = p.laid.boxes.get(l.link.from)!;
      const beside = !across && Math.abs(l.at[1] - l.pts[0][1]) < 0.01;
      const leftward = beside && l.at[1] < from.cv - 0.5;
      const level = p.laid.boxes.get(l.link.from)!.rank === p.laid.boxes.get(l.link.to)!.rank && !across;
      const [bx, by] = flat ? [x, y - high - c.pt(1)] : level ? [x - wide / 2, y - high - c.pt(2)] : beside ? [leftward ? x - wide - c.pt(3) : x + c.pt(3), y - c.pt(3)] : [x - wide / 2, y - high / 2];
      labels.push(() => {
        if (!flat && !beside && !level) c.box(bx - 1, by, wide + 2, high, { fill: zoned && s.fill === 'solid' ? s.soft : s.paper });
        c.words(label, bx, by, wide, high, { size: 7, align: flat ? 'left' : beside ? (leftward ? 'right' : 'left') : 'center', fill: s.muted });
      });
    }
  }
  for (const go of labels) go();
  for (const b of p.laid.boxes.values()) {
    if (!b.node) continue;
    const [bw, bh] = across ? [b.u, b.v] : [b.v, b.u];
    const [x, y] = at(b.cu, b.cv);
    drawNode(c, b.node, x - bw / 2, y - bh / 2, bw, bh, f, zoned ? tints.get(b.node.group ?? '') : undefined);
  }
  const label = new Map(nodes.map((n) => [n.id, n.label]));
  return c.done(`${o.name}. ${zoned ? `${zones.map((z) => `${z}: ${nodes.filter((n) => n.group === z).map((n) => n.label).join(', ')}`).join('; ')}. ` : ''}${links.slice(0, 20).map((l) => `${label.get(l.from) ?? l.from} to ${label.get(l.to) ?? l.to}${l.label ? ` (${l.label})` : ''}`).join('; ')}.`);
}

export const flow: Draw = (f, s, w, h) => graphFigure(f, s, w, h, { name: 'Flow chart' });
export const network: Draw = (f, s, w, h) => graphFigure(f, s, w, h, { zones: true, name: 'Architecture' });

export const lanes: Draw = (f, s0, w, h) => {
  const nodes = (f.nodes ?? []).slice(0, MOST.lanes);
  const names = (f.groups?.length ? f.groups : [...new Set(nodes.map((n) => n.group ?? ''))]).filter((g) => nodes.some((n) => (n.group ?? '') === g));
  const { rank, back } = graph(nodes, f.links ?? []);
  // One step to a column, unless two lanes really work at the same time.
  const order = [...nodes].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const cols = Math.max(0, ...rank.values()) + 1;
  const c0 = new Sheet(w, 10, s0);
  const left = Math.min(w * 0.16, Math.max(...names.map((g) => c0.wide(g, 8, { bold: true }))) + c0.pt(12));
  const cw = (w - left) / cols;
  const s: Skin = cw < s0.scale * 62 ? { ...s0, scale: Math.max(s0.scale * 0.72, (s0.scale * cw) / (s0.scale * 62)) } : s0;
  const c1 = new Sheet(w, 10, s);
  const boxW = Math.min(c1.pt(104), cw - c1.pt(20));
  const size = new Map(nodes.map((n) => [n.id, Math.max(c1.pt(24), c1.tall(n.label, n.shape === 'choice' ? cw - c1.pt(41) : boxW - c1.pt(12), 8, { bold: !n.shape || n.shape === 'box' }) + c1.pt(13))]));
  const cellOf = (g: string, r: number) => order.filter((n) => (n.group ?? '') === g && rank.get(n.id) === r);
  const need = names.map((g) => Math.max(c1.pt(44), ...Array.from({ length: cols }, (_, r) => cellOf(g, r).reduce((a, n) => a + size.get(n.id)! + c1.pt(12), c1.pt(12)))));
  const total = need.reduce((a, b) => a + b, 0);
  const grow = h ? Math.max(1, h / total) : 1;
  const c = new Sheet(w, h ?? total, s);
  const at = new Map<string, { x: number; y: number; w: number; h: number; lane: number; col: number }>();
  let y = 0;
  names.forEach((g, i) => {
    const high = need[i] * grow;
    c.box(0, y, w, high, { fill: i % 2 ? s.paper : s.soft });
    c.box(0, y, left - c.pt(6), high, { fill: s.fill === 'solid' ? mix(s.paper, s.series[0], s.dark ? 0.3 : 0.14) : undefined });
    c.words(g || 'Anyone', c.pt(5), y, left - c.pt(14), high, { size: 8, bold: true, at: 'middle' });
    c.line([[0, y], [w, y]], { stroke: s.line });
    for (let r = 0; r < cols; r++) {
      const mine = cellOf(g, r);
      const tall = mine.reduce((a, n) => a + size.get(n.id)! + c.pt(12), -c.pt(12));
      let top = y + (high - tall) / 2;
      for (const n of mine) {
        const own = n.shape === 'choice' ? cw - c.pt(13) : boxW;
        at.set(n.id, { x: left + r * cw + (cw - own) / 2, y: top, w: own, h: size.get(n.id)!, lane: i, col: r });
        top += size.get(n.id)! + c.pt(12);
      }
    }
    y += high;
  });
  c.line([[0, y], [w, y]], { stroke: s.line });
  const used = new Map<string, number>();
  const slot = (key: string) => {
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    return n;
  };
  const words: (() => void)[] = [];
  const left1 = new Set<string>();
  // The nearest first: it goes straight on, and the others leave from below or above.
  const inTurn = [...(f.links ?? [])].sort((p, q) => Math.abs((at.get(p.to)?.col ?? 0) - (at.get(p.from)?.col ?? 0)) - Math.abs((at.get(q.to)?.col ?? 0) - (at.get(q.from)?.col ?? 0)));
  for (const l of inTurn) {
    const [a, b] = [at.get(l.from), at.get(l.to)];
    if (!a || !b || l.from === l.to) continue;
    const [ay, by] = [a.y + a.h / 2, b.y + b.h / 2];
    let pts: Pt[];
    if (back.has(l) || b.col < a.col) {
      const low = Math.max(a.y + a.h, b.y + b.h) + c.pt(5) + slot(`low${Math.max(a.lane, b.lane)}`) * c.pt(3);
      pts = [[a.x + a.w / 2, a.y + a.h], [a.x + a.w / 2, low], [b.x + b.w / 2, low], [b.x + b.w / 2, b.y + b.h]];
    } else if (b.col === a.col) {
      const down = by > ay;
      pts = [[a.x + a.w / 2, down ? a.y + a.h : a.y], [b.x + b.w / 2, down ? b.y : b.y + b.h]];
    } else if (Math.abs(ay - by) < 1 && b.col - a.col === 1) {
      left1.add(l.from);
      pts = [[a.x + a.w, ay], [b.x, by]];
    }
    else {
      const x = b.x - c.pt(8) - (slot(`c${b.col}`) % 3) * c.pt(3.4);
      const busy = b.col - a.col > 1 && [...at.values()].some((o) => o.lane === a.lane && o.col > a.col && o.col < b.col && Math.abs(o.y + o.h / 2 - ay) < o.h);
      const second = left1.has(l.from);
      left1.add(l.from);
      if (second) {
        const mid = a.x + a.w / 2;
        const down = by >= ay - 1;
        const edge = down ? a.y + a.h : a.y;
        const lvl = b.lane === a.lane ? edge + (down ? 1 : -1) * c.pt(9) : by;
        pts = b.lane === a.lane || busy ? [[mid, edge], [mid, edge + (down ? 1 : -1) * c.pt(9)], [x, edge + (down ? 1 : -1) * c.pt(9)], [x, by], [b.x, by]] : [[mid, edge], [mid, lvl], [b.x, lvl]];
      } else if (busy) {
        const x1 = a.x + a.w + c.pt(7);
        const lowest = a.y + a.h + c.pt(7);
        pts = [[a.x + a.w, ay], [x1, ay], [x1, lowest], [x, lowest], [x, by], [b.x, by]];
      } else pts = Math.abs(ay - by) < 1 ? [[a.x + a.w, ay], [b.x, by]] : [[a.x + a.w, ay], [x, ay], [x, by], [b.x, by]];
    }
    c.line(pts, { stroke: s.muted, sw: s.sw * 1.25, head: 'end', dash: l.dash, round: s.r > 0 ? c.pt(4) : 0 });
    if (l.label) {
      const wide = c.wide(l.label, 7) + 2;
      const [p, q] = [pts[0], pts[1]];
      const flat = Math.abs(p[1] - q[1]) < 0.5;
      words.push(() => c.words(l.label!, flat ? p[0] + c.pt(3) : p[0] + c.pt(4), flat ? p[1] - c.pt(10) : p[1] + (q[1] > p[1] ? c.pt(2) : -c.pt(11)), Math.max(wide, 8), c.pt(9), { size: 7, fill: s.muted, lines: 1 }));
    }
  }
  for (const go of words) go();
  for (const n of nodes) {
    const p = at.get(n.id);
    if (p) drawNode(c, { ...n, sub: undefined }, p.x, p.y, p.w, p.h, f);
  }
  return c.done(`Swimlanes. ${names.map((g) => `${g}: ${order.filter((n) => n.group === g).map((n) => n.label).join(', ')}`).join('; ')}.`);
};

export const sequence: Draw = (f, s, w, h) => {
  const people = (f.nodes ?? []).slice(0, MOST.sequence);
  const said = (f.links ?? []).slice(0, 30);
  const c0 = new Sheet(w, 10, s);
  const each = w / Math.max(1, people.length);
  const headH = Math.max(...people.map((p) => c0.tall(p.label, each - s.scale * 20, 8, { bold: true }) + (p.sub ? c0.tall(p.sub, each - s.scale * 20, 7) : 0))) + s.scale * 12;
  const xOf = new Map(people.map((p, i) => [p.id, each * (i + 0.5)]));
  const room = (l: FigureLink) => (l.from === l.to ? each * 0.8 : Math.max(each * 0.8, Math.abs(xOf.get(l.from)! - xOf.get(l.to)!) - s.scale * 14));
  const good = said.filter((l) => xOf.has(l.from) && xOf.has(l.to));
  const tall = good.map((l) => (l.label ? c0.tall(l.label, room(l), 7.5) : 0) + s.scale * (l.from === l.to ? 17 : 10));
  const need = headH + s.scale * 8 + tall.reduce((a, b) => a + b, 0) + s.scale * 10;
  const c = new Sheet(w, h ?? need, s);
  const grow = h ? Math.max(0.7, Math.min(1.7, (h - headH - c.pt(18)) / (need - headH - c.pt(18)))) : 1;
  people.forEach((p) => c.line([[xOf.get(p.id)!, headH], [xOf.get(p.id)!, c.h]], { stroke: s.line, dash: true }));
  // Someone is busy from the first thing they are asked to the last thing they answer.
  let y = headH + c.pt(8);
  const at = good.map((l, i) => {
    y += tall[i] * grow;
    return y - (l.from === l.to ? c.pt(4) : 0);
  });
  people.forEach((p) => {
    const mine = good.map((l, i) => (l.from === p.id || l.to === p.id ? at[i] : -1)).filter((v) => v >= 0);
    if (mine.length > 1) c.box(xOf.get(p.id)! - c.pt(2.4), Math.min(...mine) - c.pt(3), c.pt(4.8), Math.max(...mine) - Math.min(...mine) + c.pt(6), { fill: mix(s.paper, s.series[0], s.dark ? 0.5 : 0.3), stroke: s.fill === 'solid' ? undefined : s.series[0], sw: s.sw * 0.8 });
  });
  good.forEach((l, i) => {
    const [a, b] = [xOf.get(l.from)!, xOf.get(l.to)!];
    const main = f.mark?.includes(l.label ?? '');
    const ink = main ? s.series[0] : l.dash ? s.muted : s.ink;
    if (a === b) {
      const x = a + c.pt(16);
      c.line([[a + c.pt(2.4), at[i] - c.pt(7)], [x, at[i] - c.pt(7)], [x, at[i]], [a + c.pt(3), at[i]]], { stroke: ink, sw: s.sw * 1.3, head: 'end' });
      if (l.label) c.words(l.label, x + c.pt(4), at[i] - c.pt(9), each * 0.8 - c.pt(16), c.pt(18), { size: 7.5 });
      return;
    }
    const dir = b > a ? 1 : -1;
    c.line([[a + dir * c.pt(2.6), at[i]], [b - dir * c.pt(2.8), at[i]]], { stroke: ink, sw: s.sw * (main ? 1.9 : 1.3), head: 'end', dash: l.dash });
    if (l.label) {
      const wide = room(l);
      const high = c.tall(l.label, wide, 7.5);
      const mid = (a + b) / 2;
      const words = Math.min(wide, c.wide(l.label, 7.5));
      for (const p of people) {
        // A lifeline is not drawn through the words.
        const px = xOf.get(p.id)!;
        if (px > mid - words / 2 - 1 && px < mid + words / 2 + 1) c.box(px - c.pt(3), at[i] - high - c.pt(1.5), c.pt(6), high, { fill: s.paper });
      }
      c.words(l.label, mid - wide / 2, at[i] - high - c.pt(1.5), wide, high, { size: 7.5, align: 'center', bold: main });
    }
  });
  people.forEach((p) => {
    const x = xOf.get(p.id)! - each / 2 + c.pt(4);
    drawNode(c, { ...p, shape: p.shape === 'choice' || p.shape === 'round' ? 'box' : p.shape }, x, 0, each - c.pt(8), headH, f);
  });
  const label = new Map(people.map((p) => [p.id, p.label]));
  return c.done(`Sequence. ${good.map((l) => `${label.get(l.from)} to ${label.get(l.to)}: ${l.label ?? ''}`).join('; ')}.`);
};

export const layers: Draw = (f, s, w, h) => {
  const nodes = f.nodes ?? [];
  const names = (f.groups?.length ? f.groups : [...new Set(nodes.map((n) => n.group ?? n.label))]).slice(0, MOST.layers);
  const c0 = new Sheet(w, 10, s);
  const left = Math.min(w * 0.24, Math.max(...names.map((g) => c0.wide(g, 8.5, { bold: true }))) + s.scale * 16);
  const mineOf = (g: string) => nodes.filter((n) => (n.group ?? '') === g);
  const gap = s.scale * 6;
  // In each layer as many to a row as their words allow.
  const plan = names.map((g) => {
    const mine = mineOf(g);
    const room = w - left - s.scale * 8;
    const widest = Math.max(s.scale * 40, ...mine.map((n) => Math.min(s.scale * 120, c0.wide(n.label, 8, { bold: true }) + s.scale * 14)));
    const across = Math.max(1, Math.min(mine.length, Math.floor((room + gap) / (widest + gap))));
    const cw = (room - gap * (across - 1)) / across;
    const high = Math.max(s.scale * 22, ...mine.map((n) => c0.tall(n.label, cw - s.scale * 10, 8, { bold: true }) + (n.sub ? c0.tall(n.sub, cw - s.scale * 10, 7) : 0) + s.scale * 10));
    const down = Math.max(1, Math.ceil(mine.length / across));
    return { g, mine, across, cw, high, down, tall: down * high + (down - 1) * gap + s.scale * 14 };
  });
  const need = plan.reduce((a, p) => a + p.tall, 0) + (names.length - 1) * s.scale * 5;
  const c = new Sheet(w, h ?? need, s);
  const more = h ? Math.max(0, (h - need) / names.length) : 0;
  let y = 0;
  plan.forEach((p, i) => {
    const high = p.tall + more;
    const main = f.mark?.includes(p.g);
    const base = s.series[0];
    c.box(0, y, w, high, { fill: s.fill === 'solid' ? mix(s.paper, base, (s.dark ? 0.12 : 0.05) + i * 0.035) : s.paper, stroke: s.fill === 'solid' ? undefined : s.line, sw: s.sw, r: s.r });
    c.words(p.g, c.pt(8), y, left - c.pt(12), high, { size: 8.5, bold: true, at: 'middle', fill: main ? s.series[0] : s.ink });
    const cellH = p.high + more / p.down * 0.7;
    const top = y + (high - (p.down * cellH + (p.down - 1) * gap)) / 2;
    p.mine.forEach((n, k) => {
      const [x, yy] = [left + (k % p.across) * (p.cw + gap), top + Math.floor(k / p.across) * (cellH + gap)];
      const m = f.mark?.includes(n.label);
      const t = filled(s, base, !m);
      c.box(x, yy, p.cw, cellH, { fill: m ? t.fill : s.paper, stroke: m ? t.stroke : s.line, sw: s.sw, r: s.r });
      const sub = n.sub ? c.tall(n.sub, p.cw - c.pt(10), 7) : 0;
      c.words(n.label, x + c.pt(5), yy, p.cw - c.pt(10), cellH - sub, { size: 8, bold: true, align: 'center', at: 'middle', fill: m ? t.on : s.ink });
      if (n.sub) c.words(n.sub, x + c.pt(5), yy + cellH - sub - c.pt(5), p.cw - c.pt(10), sub, { size: 7, align: 'center', fill: m ? t.on : s.muted });
    });
    y += high + c.pt(5);
  });
  return c.done(`Layers, top to bottom. ${plan.map((p) => `${p.g}: ${p.mine.map((n) => n.label).join(', ')}`).join('; ')}.`);
};

export const tree: Draw = (f, s0, w, h) => {
  const nodes = (f.nodes ?? []).slice(0, MOST.tree);
  const links = f.links ?? [];
  const kids = new Map(nodes.map((n) => [n.id, links.filter((l) => l.from === n.id).map((l) => l.to)]));
  const under = new Set(links.map((l) => l.to));
  const roots = nodes.filter((n) => !under.has(n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  interface T { n: FigureNode; kids: T[]; deep: number }
  const grow = (id: string, deep: number): T | null => {
    if (seen.has(id) || !byId.has(id)) return null;
    seen.add(id);
    return { n: byId.get(id)!, deep, kids: kids.get(id)!.map((k) => grow(k, deep + 1)).filter((t): t is T => !!t) };
  };
  const tops = roots.map((r) => grow(r.id, 0)).filter((t): t is T => !!t);
  const leaves = (t: T): number => (t.kids.length ? t.kids.reduce((a, k) => a + leaves(k), 0) : 1);
  const wide = tops.reduce((a, t) => a + leaves(t), 0);
  const depth = (t: T): number => 1 + Math.max(0, ...t.kids.map(depth));
  const deep = Math.max(...tops.map(depth), 1);
  const alt = `Tree. ${nodes.filter((n) => kids.get(n.id)!.length).map((n) => `${n.label}: ${kids.get(n.id)!.map((k) => byId.get(k)?.label).join(', ')}`).join('; ')}.`;
  const slot = w / Math.max(1, wide);
  if (slot >= s0.scale * 54) {
    // Few enough to stand side by side: the top at the top.
    const c0 = new Sheet(w, 10, s0);
    const wOf = (t: T) => Math.min(s0.scale * 118, leaves(t) * slot - s0.scale * 8);
    const all = (t: T): T[] => [t, ...t.kids.flatMap(all)];
    const bh = Math.max(...tops.flatMap(all).map((t) => c0.tall(t.n.label, wOf(t) - s0.scale * 12, 8, { bold: true }) + (t.n.sub ? c0.tall(t.n.sub, wOf(t) - s0.scale * 12, 7) : 0))) + s0.scale * 12;
    const gap = h ? Math.max(s0.scale * 14, Math.min(s0.scale * 44, (h - bh * deep) / Math.max(1, deep - 1))) : s0.scale * 24;
    const c = new Sheet(w, h ?? bh * deep + gap * (deep - 1), s0);
    const place = (t: T, x: number): number => {
      const y = t.deep * (bh + gap);
      let at = x;
      const mids = t.kids.map((k) => {
        const m = place(k, at);
        at += leaves(k) * slot;
        return m;
      });
      const mid = mids.length ? (mids[0] + mids.at(-1)!) / 2 : x + slot / 2;
      for (const m of mids) c.line([[mid, y + bh], [mid, y + bh + gap / 2], [m, y + bh + gap / 2], [m, y + bh + gap]], { stroke: s0.line, sw: s0.sw * 1.2 });
      const bw = wOf(t);
      drawNode(c, t.n, mid - bw / 2, y, bw, bh, t.deep === 0 && !f.mark?.length ? { ...f, mark: [t.n.label] } : f);
      return mid;
    };
    let x = 0;
    for (const t of tops) {
      place(t, x);
      x += leaves(t) * slot;
    }
    return c.done(alt);
  }
  // Many: a list that steps in, with the lines that join it.
  const cols = w > s0.scale * 420 && nodes.length > 14 ? (nodes.length > 30 ? 3 : 2) : 1;
  const row = h ? Math.min(s0.scale * 20, Math.max(s0.scale * 9, (h * cols) / nodes.length)) : s0.scale * 15;
  const flat: { t: T; last: boolean }[] = [];
  const walk = (t: T, last: boolean) => {
    flat.push({ t, last });
    t.kids.forEach((k, i) => walk(k, i === t.kids.length - 1));
  };
  tops.forEach((t, i) => walk(t, i === tops.length - 1));
  // A column starts on a branch, never in the middle of one.
  const per = Math.ceil(flat.length / cols);
  const parts: (typeof flat)[] = [];
  let from = 0;
  for (let k = 0; k < cols && from < flat.length; k++) {
    let to = k === cols - 1 ? flat.length : Math.min(flat.length, from + per);
    while (to < flat.length && to > from + 2 && flat[to].t.deep > 1) to--;
    parts.push(flat.slice(from, to));
    from = to;
  }
  if (from < flat.length) parts.at(-1)!.push(...flat.slice(from));
  const c = new Sheet(w, h ?? Math.max(...parts.map((p) => p.length)) * row, s0);
  const cw = w / parts.length;
  const step = c.pt(13);
  parts.forEach((list, k) => {
    const x0 = k * cw;
    list.forEach(({ t }, i) => {
      const y = i * row;
      const x = x0 + t.deep * step;
      if (t.deep) {
        let p = i - 1;
        while (p >= 0 && list[p].t.deep >= t.deep) p--;
        const top = p >= 0 ? p * row + row * 0.8 : 0;
        c.line([[x - step + c.pt(4), top], [x - step + c.pt(4), y + row / 2], [x - c.pt(1), y + row / 2]], { stroke: s0.line });
      }
      const main = f.mark?.includes(t.n.label);
      const bold = t.kids.length > 0;
      const wd = Math.min(cw - t.deep * step - c.pt(8), c.wide(t.n.label, 8, { bold }) + 2);
      c.words(t.n.label, x + c.pt(2), y, wd, row, { size: 8, bold, at: 'middle', lines: 1, fill: main ? s0.series[0] : s0.ink });
      if (t.n.sub) c.words(t.n.sub, x + wd + c.pt(8), y, cw - t.deep * step - wd - c.pt(14), row, { size: 7, at: 'middle', lines: 1, fill: s0.muted, min: 6 });
    });
  });
  return c.done(alt);
};

export const cycle: Draw = (f, s, w, h) => {
  const items = (f.items?.length ? f.items.map((i) => ({ label: i.label, note: i.note })) : (f.nodes ?? []).map((n) => ({ label: n.label, note: n.sub }))).slice(0, MOST.cycle);
  const c = new Sheet(w, h ?? Math.min(s.scale * 250, w * 0.62), s);
  const bw = Math.min(c.pt(116), w * 0.3);
  const tall = Math.max(...items.map((i) => c.tall(i.label, bw - c.pt(12), 8, { bold: true }) + (i.note ? c.tall(i.note, bw - c.pt(12), 7) : 0))) + c.pt(12);
  const [cx, cy] = [w / 2, c.h / 2];
  const [rx, ry] = [Math.min(c.h * 0.95, (w - bw) / 2), (c.h - tall) / 2];
  const at = items.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / items.length);
  const spot = (a: number): Pt => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  items.forEach((_, i) => {
    const [a, b] = [at[i], at[i] + (2 * Math.PI) / items.length];
    const [p, q] = [spot(a), spot(b)];
    const inside = (pt: Pt, o: Pt) => Math.abs(pt[0] - o[0]) < bw / 2 + c.pt(3) && Math.abs(pt[1] - o[1]) < tall / 2 + c.pt(3);
    const pts: Pt[] = [];
    for (let k = 0; k <= 40; k++) {
      const pt = spot(a + ((b - a) * k) / 40);
      if (!inside(pt, p) && !inside(pt, q)) pts.push(pt);
    }
    if (pts.length > 1) c.line(pts, { stroke: s.muted, sw: s.sw * 1.8, head: 'end' });
  });
  items.forEach((it, i) => {
    const [x, y] = spot(at[i]);
    drawNode(c, { id: it.label, label: it.label, sub: it.note }, x - bw / 2, y - tall / 2, bw, tall, i === 0 && !f.mark?.length ? { ...f, mark: [it.label] } : f);
  });
  if (f.sub && rx - bw / 2 > c.pt(40)) c.words(f.sub, cx - (rx - bw / 2) * 0.8, cy - c.pt(20), (rx - bw / 2) * 1.6, c.pt(40), { size: 9, align: 'center', at: 'middle', fill: s.muted });
  return c.done(`Cycle. ${items.map((i) => i.label).join(', then ')}, and round again.`);
};

export const sankey: Draw = (f, s, w, h) => {
  const links = (f.links ?? []).filter((l) => (l.value ?? 0) > 0);
  const ids = [...new Set(links.flatMap((l) => [l.from, l.to]))];
  const nodes = ids.map((id) => f.nodes?.find((n) => n.id === id) ?? { id, label: id });
  const { rank, back } = graph(nodes, links);
  const good = links.filter((l) => !back.has(l));
  const cols = Math.max(0, ...rank.values()) + 1;
  const sum = (id: string) => Math.max(good.filter((l) => l.from === id).reduce((a, l) => a + l.value!, 0), good.filter((l) => l.to === id).reduce((a, l) => a + l.value!, 0));
  const byCol = Array.from({ length: cols }, (_, r) => nodes.filter((n) => rank.get(n.id) === r).sort((a, b) => sum(b.id) - sum(a.id)));
  const c = new Sheet(w, h ?? Math.min(s.scale * 230, Math.max(s.scale * 130, Math.max(...byCol.map((b) => b.length)) * s.scale * 32)), s);
  const gap = c.pt(12);
  const unit = Math.min(...byCol.map((b) => (c.h - gap * (b.length - 1)) / (b.reduce((a, n) => a + sum(n.id), 0) || 1)));
  const bar = c.pt(8);
  const lastW = Math.max(0, ...byCol.at(-1)!.map((n) => Math.max(c.wide(n.label, 8, { bold: true }), c.wide(tell(sum(n.id), f.unit ?? ''), 7.5)))) + c.pt(6);
  const step = cols > 1 ? (w - bar - Math.min(w * 0.3, lastW)) / (cols - 1) : 0;
  const at = new Map<string, { x: number; y: number; h: number; out: number; in: number; i: number }>();
  byCol.forEach((col, r) => {
    const tall = col.reduce((a, n) => a + sum(n.id) * unit, 0) + gap * (col.length - 1);
    let y = (c.h - tall) / 2;
    for (const n of col) {
      at.set(n.id, { x: r * step, y, h: sum(n.id) * unit, out: 0, in: 0, i: at.size });
      y += sum(n.id) * unit + gap;
    }
  });
  const colour = (id: string) => (f.mark?.length ? (f.mark.includes(nodes.find((n) => n.id === id)?.label ?? id) ? s.series[0] : mix(s.muted, s.paper, 0.4)) : s.series[at.get(id)!.i % s.series.length]);
  for (const l of [...good].sort((a, b) => at.get(a.from)!.y - at.get(b.from)!.y || at.get(a.to)!.y - at.get(b.to)!.y)) {
    const [a, b] = [at.get(l.from)!, at.get(l.to)!];
    const t = l.value! * unit;
    const [y1, y2] = [a.y + a.out, b.y + b.in];
    a.out += t;
    b.in += t;
    const [x1, x2] = [a.x + bar, b.x];
    const edge = (o: number): Pt[] => Array.from({ length: 25 }, (_, k) => {
      const q = k / 24;
      const e = q * q * (3 - 2 * q);
      return [x1 + (x2 - x1) * q, y1 + o + (y2 - y1) * e] as const;
    });
    // Out of a hub, a flow wears the colour of where it is going.
    const ink = colour(good.filter((o) => o.from === l.from).length > 1 && good.filter((o) => o.to === l.to).length === 1 ? l.to : l.from);
    c.shape([...edge(0), ...edge(t).reverse()], { fill: mix(s.paper, ink, s.dark ? 0.42 : 0.3), stroke: s.fill === 'solid' ? undefined : ink, sw: s.sw * 0.7 });
  }
  // Names beside thin bars are moved apart until each can be read.
  const mids = new Map<string, number>();
  for (const col of byCol) {
    const y = apart(col.map((n) => at.get(n.id)!.y + at.get(n.id)!.h / 2), col.map(() => c.pt(19)), 1);
    const low = Math.min(0, c.h - c.pt(10) - (y.at(-1) ?? 0));
    col.forEach((n, i) => mids.set(n.id, Math.max(c.pt(10) + i * c.pt(20), y[i] + low)));
  }
  for (const n of nodes) {
    const p = at.get(n.id)!;
    c.box(p.x, p.y, bar, Math.max(1, p.h), { fill: colour(n.id) });
    const wide = Math.min(step ? step * 0.7 : w, Math.max(c.wide(n.label, 8, { bold: true }), c.wide(tell(sum(n.id), f.unit ?? ''), 7.5)) + 2) || lastW;
    const x = p.x + bar + c.pt(4);
    const mid = mids.get(n.id)!;
    c.words(n.label, x, mid - c.pt(10), Math.max(wide, rank.get(n.id) === cols - 1 ? w - x : wide), c.pt(10), { size: 8, bold: true, at: 'bottom', lines: 1, min: 6 });
    c.words(tell(sum(n.id), f.unit ?? ''), x, mid, c.pt(70), c.pt(10), { size: 7.5, lines: 1 });
  }
  const label = new Map(nodes.map((n) => [n.id, n.label]));
  return c.done(`Flows by size. ${good.map((l) => `${label.get(l.from)} to ${label.get(l.to)} ${tell(l.value!, f.unit ?? '')}`).join('; ')}.`);
};

/** A cabinet drawn to its units: `x` is the lowest unit a thing sits in, `y` how many it takes. */
export const rack: Draw = (f, s, w, h) => {
  const items = (f.items ?? []).filter((i) => i.x);
  const top = Math.max(f.scale ?? 0, ...items.map((i) => i.x! + (i.y ?? 1) - 1), 12);
  const unit = h ? h / top : Math.max(s.scale * 7.6, Math.min(s.scale * 13, (s.scale * 420) / top));
  const c = new Sheet(w, h ?? unit * top, s);
  const hasNote = items.some((i) => i.note || i.who);
  const cab = hasNote ? Math.min(w * 0.52, c.pt(230)) : Math.min(w, c.pt(320));
  const num = c.pt(18);
  const x0 = num;
  const wide = cab - num * 2;
  c.box(x0 - c.pt(3), 0, wide + c.pt(6), unit * top, { stroke: s.ink, sw: s.sw * 2 });
  const every = unit < c.pt(6.5) ? 5 : 1;
  for (let u = 1; u <= top; u++) {
    const y = (top - u) * unit;
    if (u > 1) c.line([[x0 - c.pt(3), y + unit], [x0 + wide + c.pt(3), y + unit]], { stroke: s.hair, sw: s.sw * 0.6 });
    if (u % every === 0 || u === 1) {
      c.words(String(u), 0, y, num - c.pt(6), unit, { size: 6.5, align: 'right', at: 'middle', fill: s.muted, min: 4.6 });
    }
  }
  const kinds = [...new Set(items.map((i) => i.group ?? ''))];
  items.forEach((i) => {
    const n = i.y ?? 1;
    const y = (top - (i.x! + n - 1)) * unit;
    const p = filled(s, f.mark?.includes(i.label) ? s.series[0] : s.series[kinds.indexOf(i.group ?? '') % s.series.length], !f.mark?.includes(i.label));
    c.box(x0, y + 0.7, wide, n * unit - 1.4, { fill: p.fill, stroke: p.stroke ?? mix(s.series[kinds.indexOf(i.group ?? '') % s.series.length], s.paper, 0.3), sw: s.sw, r: Math.min(1, s.r) });
    c.words(i.label, x0 + c.pt(6), y, wide - c.pt(34), n * unit, { size: 7.5, bold: true, at: 'middle', lines: Math.max(1, Math.floor((n * unit) / c.pt(9))), min: 5 });
    c.words(`${n}U`, x0 + wide - c.pt(24), y, c.pt(19), n * unit, { size: 6.5, align: 'right', at: 'middle', fill: s.muted, min: 4.8 });
    if (i.note || i.who) {
      const mid = y + (n * unit) / 2;
      c.line([[x0 + wide + c.pt(5), mid], [cab + c.pt(6), mid]], { stroke: s.line });
      c.words([i.who, i.note].filter(Boolean).join(', '), cab + c.pt(10), y, w - cab - c.pt(10), n * unit, { size: 7.5, at: 'middle', fill: s.muted, lines: Math.max(1, Math.floor((n * unit) / c.pt(8.6))), min: 6 });
    }
  });
  const used = items.reduce((a, i) => a + (i.y ?? 1), 0);
  return c.done(`Rack of ${top} units, ${used} used. ${items.map((i) => `${i.label} at ${i.x}${(i.y ?? 1) > 1 ? ` to ${i.x! + i.y! - 1}` : ''}`).join('; ')}.`);
};
