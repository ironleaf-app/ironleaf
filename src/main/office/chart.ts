// A chart inside a Word, Excel or PowerPoint file, drawn from the figures and the colours the file keeps with it: columns,
// bars, lines, areas, pies, rings and dots, one over another where the file has them so. A kind there is
// no drawing for (a web, a share price) has its figures as lines. The sheet the chart came from is never opened.

import { widthOf, wrap } from '../../shared/figure/measure';
import { figured, general } from './figures';
import { down, EMU, find, flag, fontName, hex, kid, kids, lit, num, type Node, type Parts, shaded, type Theme } from './xml';

interface Type { size: number; ink: string; bold: boolean }
interface Says { value: boolean; part: boolean; name: boolean; cat: boolean; code?: string; type: Type; at?: string }
interface Series { name: string; cats: string[]; vals: (number | null)[]; xs?: number[]; code: string; ink?: string | null; each: Map<number, string>; stroke?: { w: number; ink?: string | null }; dots?: boolean; smooth: boolean; says?: Says; sizes?: number[] }
type Kind = 'bar' | 'line' | 'area' | 'pie' | 'dots';
interface Group { kind: Kind; across: boolean; stack: '' | 'stacked' | 'percent'; series: Series[]; gap: number; over: number; axes: string[]; hole: number; from: number; joined: boolean; bubbles: boolean; varied: boolean }
interface Axis { id: string; value: boolean; gone: boolean; back: boolean; min?: number; max?: number; step?: number; code?: string; linked: boolean; grid?: string; line?: string | null; type: Type; title?: { text: string; type: Type }; hush: boolean; edges: boolean }
interface Chart { groups: Group[]; axes: Axis[]; title?: { text: string; type: Type; x?: number }; legend?: { at: string; type: Type; gone: Set<number> }; ground?: string | null; edge?: string | null; face: string; blanks: string }

const NAMES: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
const FACE = 'arial';
const LINE = 1.22;
const POINTS = 4000;
const SERIES = 40;

function colour(at: Node | undefined, theme: Theme): string | undefined {
  const c = at?.c.find((x) => /^a:(srgbClr|schemeClr|sysClr)$/.test(x.n));
  let v = c && (c.n === 'a:srgbClr' ? hex(c.a.val) : c.n === 'a:sysClr' ? hex(c.a.lastClr) : (theme.colours[c.a.val] ?? theme.colours[NAMES[c.a.val]]));
  if (!c || !v) return undefined;
  for (const x of c.c) {
    const p = (num(x.a.val) ?? 0) / 100000;
    if (x.n === 'a:lumMod') v = lit(v, p, 0);
    else if (x.n === 'a:lumOff') v = lit(v, 1, p);
    else if (x.n === 'a:tint') v = shaded(v, 1 - p);
    else if (x.n === 'a:shade') v = shaded(v, p - 1);
  }
  return v;
}
/** What something is filled with: a colour, null for nothing, undefined where the file leaves it to the program. */
function fill(at: Node | undefined, theme: Theme): string | null | undefined {
  if (kid(at, 'a:noFill')) return null;
  return colour(kid(at, 'a:solidFill') ?? find(kid(at, 'a:gradFill'), 'a:gs') ?? kid(kid(at, 'a:pattFill'), 'a:fgClr'), theme);
}
function type(at: Node | undefined, theme: Theme, base: Type): Type {
  const pr = find(at, 'a:defRPr') ?? find(at, 'a:rPr');
  const own = find(at, 'a:rPr');
  const size = num(own?.a.sz) ?? num(pr?.a.sz);
  return { size: size ? Math.max(5, Math.min(48, size / 100)) : base.size, ink: fill(own, theme) ?? fill(pr, theme) ?? base.ink, bold: own?.a.b !== undefined ? flag(own.a.b) : pr?.a.b !== undefined ? flag(pr.a.b) : base.bold };
}
const val = (at: Node | undefined, name: string): string | undefined => kid(at, name)?.a.val;
const on = (at: Node | undefined, name: string): boolean => { const k = kid(at, name); return !!k && flag(k.a.val); };

/** The words or figures kept with a chart, in their places. */
function kept(at: Node | undefined): { words: string[]; code: string } | null {
  const ref = at?.c.find((c) => /^c:(str|num|multiLvlStr)(Ref|Lit)$/.test(c.n));
  const cache = ref && (/Lit$/.test(ref.n) ? ref : ref.c.find((c) => /Cache$/.test(c.n)));
  const from = cache && (kid(cache, 'c:lvl') ?? cache);
  if (!from || !cache) return null;
  const n = Math.min(POINTS, num(val(cache, 'c:ptCount')) ?? kids(from, 'c:pt').length);
  const words = Array.from({ length: Math.max(0, n) }, () => '');
  for (const p of kids(from, 'c:pt')) { const i = num(p.a.idx); if (i !== undefined && i >= 0 && i < n) words[i] = kid(p, 'c:v')?.t ?? ''; }
  return { words, code: /num/.test(ref!.n) ? (kid(cache, 'c:formatCode')?.t ?? 'General') : '' };
}
const rich = (at: Node | undefined): string => {
  const out: string[] = [];
  const walk = (n: Node) => { for (const c of n.c) { if (c.n === 'a:t') out.push(c.t); else if (c.n === 'a:br') out.push(' '); else { if (c.n === 'a:p' && out.length) out.push(' '); walk(c); } } };
  if (at) walk(at);
  return out.join('').replace(/\s+/g, ' ').trim();
};

function readSeries(s: Node, theme: Theme, base: Type, labels: Node | undefined): Series {
  const cats = kept(kid(s, 'c:cat') ?? kid(s, 'c:xVal'));
  const vals = kept(kid(s, 'c:val') ?? kid(s, 'c:yVal'));
  const pr = kid(s, 'c:spPr');
  const ln = kid(pr, 'a:ln');
  const each = new Map<number, string>();
  for (const p of kids(s, 'c:dPt')) { const [i, ink] = [num(val(p, 'c:idx')), fill(kid(p, 'c:spPr'), theme)]; if (i !== undefined && ink) each.set(i, ink); }
  const says = [kid(s, 'c:dLbls'), labels].find((l) => l && !on(l, 'c:delete') && ['c:showVal', 'c:showPercent', 'c:showCatName', 'c:showSerName'].some((k) => on(l, k)));
  const nums = vals?.words.map((v) => { const n = num(v); return n === undefined || Math.abs(n) > 1e60 ? null : n; }) ?? [];
  const xs = kid(s, 'c:xVal') ? (cats?.words ?? []).map((v, i) => { const n = num(v); return n === undefined || Math.abs(n) > 1e60 ? i + 1 : n; }) : undefined;
  return {
    name: kept(kid(s, 'c:tx'))?.words.join(' ').trim() || kid(kid(s, 'c:tx'), 'c:v')?.t || '',
    cats: cats?.words.map((w) => (cats.code && num(w) !== undefined ? figured(Number(w), cats.code).text : w)) ?? [],
    vals: nums, xs, code: vals?.code ?? 'General', each,
    ink: fill(pr, theme), stroke: ln && { w: (num(ln.a.w) ?? 28575) / EMU, ink: fill(ln, theme) },
    dots: kid(s, 'c:marker') ? val(kid(s, 'c:marker'), 'c:symbol') !== 'none' : undefined,
    smooth: on(s, 'c:smooth'),
    sizes: kept(kid(s, 'c:bubbleSize'))?.words.map((v) => num(v) ?? 0),
    says: says && { value: on(says, 'c:showVal'), part: on(says, 'c:showPercent'), name: on(says, 'c:showSerName'), cat: on(says, 'c:showCatName'), code: kid(says, 'c:numFmt') && !flag(kid(says, 'c:numFmt')!.a.sourceLinked ?? '0') ? kid(says, 'c:numFmt')!.a.formatCode : undefined, type: type(kid(says, 'c:txPr'), theme, base), at: val(says, 'c:dLblPos') },
  };
}

const KINDS: Record<string, Kind> = { bar: 'bar', bar3D: 'bar', line: 'line', line3D: 'line', area: 'area', area3D: 'area', pie: 'pie', pie3D: 'pie', doughnut: 'pie', ofPie: 'pie', scatter: 'dots', bubble: 'dots', radar: 'line', stock: 'line', surface: 'line', surface3D: 'line' };
function read(space: Node, theme: Theme): Chart | null {
  const chart = kid(space, 'c:chart');
  const plot = kid(chart, 'c:plotArea');
  if (!plot) return null;
  const base = type(kid(space, 'c:txPr'), theme, { size: 10, ink: theme.colours.tx1 ?? theme.colours.dk1 ?? '#262626', bold: false });
  const groups: Group[] = [];
  for (const g of plot.c) {
    const name = /^c:(\w+)Chart$/.exec(g.n)?.[1];
    const kind = name && KINDS[name];
    if (!kind) continue;
    const series = kids(g, 'c:ser').slice(0, SERIES).map((s) => readSeries(s, theme, base, kid(g, 'c:dLbls'))).filter((s) => s.vals.some((v) => v !== null));
    if (!series.length) continue;
    const how = val(g, 'c:grouping');
    const shown = kid(g, 'c:marker') ? on(g, 'c:marker') : kind === 'dots';
    for (const s of series) s.dots ??= shown;
    groups.push({
      kind, series, across: kind === 'bar' && val(g, 'c:barDir') === 'bar', stack: how === 'stacked' ? 'stacked' : how === 'percentStacked' ? 'percent' : '',
      gap: (num(val(g, 'c:gapWidth')) ?? 150) / 100, over: (num(val(g, 'c:overlap')) ?? 0) / 100, axes: kids(g, 'c:axId').map((a) => a.a.val), hole: name === 'doughnut' ? (num(val(g, 'c:holeSize')) ?? 50) / 100 : 0,
      from: num(val(g, 'c:firstSliceAng')) ?? 0, joined: /line|smooth/i.test(val(g, 'c:scatterStyle') ?? 'lineMarker'), bubbles: name === 'bubble', varied: on(g, 'c:varyColors'),
    });
  }
  if (!groups.length) return null;
  const titled = (at: Node | undefined, bold: Type) => { const text = rich(kid(at, 'c:tx')); return text ? { text, type: type(at, theme, bold) } : undefined; };
  const axes = plot.c.filter((c) => /^c:(cat|date|val|ser)Ax$/.test(c.n)).map((a): Axis => {
    const ln = down(a, 'c:spPr', 'a:ln');
    const grid = kid(a, 'c:majorGridlines');
    const scale = kid(a, 'c:scaling');
    return {
      id: val(a, 'c:axId') ?? '', value: a.n === 'c:valAx', gone: on(a, 'c:delete'), back: val(scale, 'c:orientation') === 'maxMin', min: num(val(scale, 'c:min')), max: num(val(scale, 'c:max')), step: num(val(a, 'c:majorUnit')),
      code: kid(a, 'c:numFmt')?.a.formatCode, linked: flag(kid(a, 'c:numFmt')?.a.sourceLinked ?? '1'), grid: grid && (fill(down(grid, 'c:spPr', 'a:ln'), theme) ?? (kid(down(grid, 'c:spPr', 'a:ln'), 'a:noFill') ? undefined : '#d9d9d9')), line: ln ? fill(ln, theme) : undefined,
      type: type(kid(a, 'c:txPr'), theme, base), title: titled(kid(a, 'c:title'), { ...base, bold: true }), hush: val(a, 'c:tickLblPos') === 'none', edges: val(a, 'c:crossBetween') === 'midCat',
    };
  });
  const heading = kid(chart, 'c:title');
  const big: Type = { size: Math.max(base.size * 1.4, 12), ink: base.ink, bold: false };
  const alone = groups.length === 1 && groups[0].series.length === 1 ? groups[0].series[0].name : '';
  const name = heading && (titled(heading, big) ?? (alone ? { text: alone, type: type(heading, theme, big) } : undefined));
  const legend = kid(chart, 'c:legend');
  const pr = kid(space, 'c:spPr');
  return {
    groups, axes, title: name && { ...name, x: num(val(down(heading, 'c:layout', 'c:manualLayout'), 'c:x')) },
    legend: legend && { at: val(legend, 'c:legendPos') ?? 'r', type: type(kid(legend, 'c:txPr'), theme, base), gone: new Set(kids(legend, 'c:legendEntry').filter((e) => on(e, 'c:delete')).map((e) => num(val(e, 'c:idx')) ?? -1)) },
    ground: fill(pr, theme), edge: fill(kid(pr, 'a:ln'), theme), face: fontName(find(kid(space, 'c:txPr'), 'a:latin')?.a.typeface) ?? theme.minor ?? 'Calibri', blanks: val(chart, 'c:dispBlanksAs') ?? 'gap',
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u001f]/g, ' ');
const r = (n: number) => String(Math.round(n * 100) / 100);
/** Dark ground takes white words. */
const over = (ink: string): string => { const [a, b, c] = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)); return a * 0.299 + b * 0.587 + c * 0.114 < 150 ? '#ffffff' : '#262626'; };

interface Scale { min: number; max: number; ticks: number[]; at(v: number): number }
/** Round steps from the least to the most, from nought where the figures sit near it. */
function scaled(values: number[], axis: Axis | undefined, room: number, whole: boolean): Scale {
  let [lo, hi] = [Math.min(...values), Math.max(...values)];
  if (!values.length) [lo, hi] = [0, 1];
  if (whole || lo > 0) lo = !whole && lo > 0 && hi - lo < hi / 6 && hi > lo ? lo - (hi - lo) / 2 : Math.min(0, lo);
  if (whole || hi < 0) hi = Math.max(0, hi);
  if (hi === lo) hi = lo + (Math.abs(lo) || 1);
  // An axis set by hand to run from high to low, or to nowhere, is worked out afresh.
  if (axis && (axis.min ?? lo) >= (axis.max ?? hi)) axis = undefined;
  const [least, most] = [axis?.min ?? lo, axis?.max ?? hi];
  const want = (most - least || 1) / Math.max(2, Math.min(8, room / 26));
  const ten = 10 ** Math.floor(Math.log10(want));
  const step = axis?.step && (most - least) / axis.step <= 40 ? axis.step : [1, 2, 2.5, 5, 10].map((k) => k * ten).find((k) => k >= want * 0.999)!;
  const min = axis?.min ?? Math.floor(least / step + 1e-9) * step;
  // Room over the highest, as Excel leaves it, but nothing over a whole.
  const max = axis?.max ?? (hi > 0 ? Math.ceil((most + (most - least) * 0.05) / step - 1e-9) * step : Math.ceil(most / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 1e-6 && ticks.length < 60; v += step) ticks.push(Number(v.toPrecision(12)));
  return { min, max, ticks, at: (v) => (Math.max(min, Math.min(max, v)) - min) / (max - min || 1) };
}

function draw(c: Chart, w: number, h: number, theme: Theme): string {
  const out: string[] = [];
  const accent = (i: number): string => { const own = theme.colours[`accent${(i % 6) + 1}`] ?? ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'][i % 6]; return i < 6 ? own : shaded(own, i % 12 < 6 ? 0.4 : -0.3); };
  const words = (x: number, y: number, text: string, t: Type, to: 'start' | 'middle' | 'end' = 'start', turn?: number, ink = t.ink) => {
    out.push(`<text x="${r(x)}" y="${r(y + t.size * 0.35)}" font-size="${r(t.size)}" fill="${ink}"${t.bold ? ' font-weight="700"' : ''}${to === 'start' ? '' : ` text-anchor="${to}"`}${turn ? ` transform="rotate(${turn} ${r(x)} ${r(y)})"` : ''}>${esc(text)}</text>`);
  };
  const wide = (s: string, t: Type) => widthOf(s, t.size, FACE, t.bold);
  const rule = (x1: number, y1: number, x2: number, y2: number, ink: string, thick = 0.75) => out.push(`<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${ink}" stroke-width="${r(thick)}" fill="none"/>`);
  const PAD = Math.min(8, w * 0.03);
  const R = { x0: PAD, y0: PAD, x1: w - PAD, y1: h - PAD };
  if (c.title) {
    const lines = wrap(c.title.text, R.x1 - R.x0, c.title.type.size, FACE, c.title.type.bold).slice(0, 3);
    // One set by hand at the left stays there; anywhere else it is in the middle.
    const left = c.title.x !== undefined && c.title.x < 0.12;
    lines.forEach((l, i) => words(left ? Math.max(PAD, c.title!.x! * w) : w / 2, R.y0 + (i + 0.5) * c.title!.type.size * LINE, l, c.title!.type, left ? 'start' : 'middle'));
    R.y0 += lines.length * c.title.type.size * LINE + 8;
  }
  let n = 0;
  const seen = c.groups.flatMap((g) => g.series.map((s) => { const i = n++; return { g, s, i, ink: (g.kind === 'line' || (g.kind === 'dots' && !g.bubbles) ? s.stroke?.ink : undefined) ?? s.ink ?? s.stroke?.ink ?? accent(i) }; }));
  const pie = c.groups.every((g) => g.kind === 'pie') ? c.groups[0] : null;
  const dyed = (s: Series, i: number, own: string, varied: boolean) => s.each.get(i) ?? (varied ? accent(i) : own);
  const lone = seen.length === 1 && seen[0].g.varied && seen[0].g.kind === 'bar';
  if (c.legend) {
    const t = c.legend.type;
    const all = (pie || lone ? (seen[0].s.cats.length ? seen[0].s.cats : seen[0].s.vals.map((_, i) => String(i + 1))).map((name, i) => ({ name, ink: dyed(seen[0].s, i, seen[0].ink, true), line: false })) : seen.map((x) => ({ name: x.s.name || `Series ${x.i + 1}`, ink: x.ink, line: x.g.kind === 'line' }))).filter((_, i) => !c.legend!.gone.has(i));
    const [box, step] = [t.size * 0.75, t.size * 1.5];
    const swatch = (x: number, y: number, e: (typeof all)[number]) => (e.line ? rule(x, y, x + box, y, e.ink, 2) : out.push(`<rect x="${r(x)}" y="${r(y - box / 2)}" width="${r(box)}" height="${r(box)}" fill="${e.ink}"/>`));
    if (/^[tb]$/.test(c.legend.at)) {
      const rows: (typeof all)[] = [[]];
      let used = 0;
      for (const e of all) { const need = box + 4 + wide(e.name, t) + 14; if (used + need > R.x1 - R.x0 && rows[rows.length - 1].length) (rows.push([]), (used = 0)); rows[rows.length - 1].push(e); used += need; }
      const shown = rows.slice(0, Math.max(1, Math.floor((R.y1 - R.y0) * 0.35 / step)));
      const top = c.legend.at === 't' ? R.y0 : R.y1 - shown.length * step;
      shown.forEach((row, i) => { let x = w / 2 - (row.reduce((a, e) => a + box + 4 + wide(e.name, t) + 14, 0) - 14) / 2; for (const e of row) { swatch(x, top + (i + 0.5) * step, e); words(x + box + 4, top + (i + 0.5) * step, e.name, t); x += box + 4 + wide(e.name, t) + 14; } });
      if (c.legend.at === 't') R.y0 += shown.length * step + 4; else R.y1 -= shown.length * step + 4;
    } else {
      const most = (R.x1 - R.x0) * 0.36;
      const set = all.map((e) => ({ ...e, lines: wrap(e.name, most - box - 5, t.size, FACE, t.bold).slice(0, 2) }));
      const across = Math.min(most, Math.max(0, ...set.flatMap((e) => e.lines.map((l) => wide(l, t)))) + box + 5);
      const tall = set.reduce((a, e) => a + (e.lines.length - 1) * t.size * LINE + step, 0);
      let y = Math.max(R.y0, (R.y0 + R.y1) / 2 - tall / 2);
      const x = c.legend.at === 'l' ? R.x0 : R.x1 - across;
      for (const e of set) { if (y + step > R.y1 + 1) break; swatch(x, y + step / 2, e); e.lines.forEach((l, i) => words(x + box + 5, y + step / 2 + i * t.size * LINE, l, t)); y += (e.lines.length - 1) * t.size * LINE + step; }
      if (c.legend.at === 'l') R.x0 += across + 10; else R.x1 -= across + 10;
    }
  }
  const said = (s: Series, i: number, v: number, whole: number): string => { const l = s.says!; return [l.name && s.name, l.cat && s.cats[i], l.value && figured(v, l.code ?? s.code).text, l.part && figured(v / (whole || 1), l.code && /%/.test(l.code) ? l.code : '0%').text].filter(Boolean).join(', '); };

  if (pie) {
    const s = pie.series[0];
    const whole = s.vals.reduce<number>((a, v) => a + Math.abs(v ?? 0), 0);
    const outside = s.says && s.says.at === 'outEnd';
    const [cx, cy] = [(R.x0 + R.x1) / 2, (R.y0 + R.y1) / 2];
    const rad = Math.max(8, Math.min(R.x1 - R.x0 - (outside ? 60 : 0), R.y1 - R.y0 - (outside ? 26 : 0)) / 2 - 2);
    let a = (pie.from * Math.PI) / 180;
    const at = (t: number, d: number) => [cx + Math.sin(t) * d, cy - Math.cos(t) * d] as const;
    s.vals.forEach((v, i) => {
      const turn = whole ? (Math.abs(v ?? 0) / whole) * Math.PI * 2 : 0;
      if (!turn) return;
      const ink = dyed(s, i, s.ink ?? accent(0), true);
      const end = a + Math.min(turn, Math.PI * 2 - 1e-4);
      const [p, q, big] = [at(a, rad), at(end, rad), turn > Math.PI ? 1 : 0];
      const [i1, i2] = [at(end, rad * pie.hole), at(a, rad * pie.hole)];
      out.push(`<path d="M${r(p[0])} ${r(p[1])}A${r(rad)} ${r(rad)} 0 ${big} 1 ${r(q[0])} ${r(q[1])}${pie.hole ? `L${r(i1[0])} ${r(i1[1])}A${r(rad * pie.hole)} ${r(rad * pie.hole)} 0 ${big} 0 ${r(i2[0])} ${r(i2[1])}` : `L${r(cx)} ${r(cy)}`}Z" fill="${ink}" stroke="${s.stroke?.ink ?? '#ffffff'}" stroke-width="1"/>`);
      if (s.says) {
        const text = said(s, i, v!, whole);
        const mid = a + turn / 2;
        const fits = !outside && turn * rad * (pie.hole ? (1 + pie.hole) / 2 : 0.68) > Math.min(wide(text, s.says.type), s.says.type.size * 2.2);
        const d = fits ? rad * (pie.hole ? (1 + pie.hole) / 2 : 0.66) : rad + s.says.type.size * 0.8;
        const [x, y] = at(mid, d);
        words(x, y, text, s.says.type, fits ? 'middle' : Math.sin(mid) >= 0 ? 'start' : 'end', undefined, fits ? over(ink) : s.says.type.ink);
      }
      a += turn;
    });
    return out.join('');
  }

  const dots = c.groups.some((g) => g.kind === 'dots');
  const across = !dots && c.groups.some((g) => g.across);
  const values = c.axes.filter((a) => a.value);
  const mine = (g: Group): Axis | undefined => (dots ? values.find((a) => a.id === g.axes[1]) : values.find((a) => g.axes.includes(a.id))) ?? values[dots ? 1 : 0];
  const main = mine(c.groups[0]);
  const second = c.groups.map(mine).find((a) => a && main && a.id !== main.id);
  const flat = dots ? (values.find((a) => a.id === c.groups[0].axes[0]) ?? values[0]) : c.axes.find((a) => !a.value && c.groups[0].axes.includes(a.id)) ?? c.axes.find((a) => !a.value);
  const many = Math.max(1, ...c.groups.flatMap((g) => g.series.map((s) => Math.max(s.vals.length, dots ? 0 : s.cats.length))));
  const cats = Array.from({ length: many }, (_, i) => seen.map((x) => x.s.cats[i]).find(Boolean) ?? (dots ? '' : String(i + 1)));
  /** Where each figure starts and ends once those under it are counted. */
  const spans = new Map<Series, (readonly [number, number] | null)[]>();
  for (const g of c.groups) {
    const [up, below] = [Array<number>(many).fill(0), Array<number>(many).fill(0)];
    const whole = Array.from({ length: many }, (_, i) => g.series.reduce((a, s) => a + Math.abs(s.vals[i] ?? 0), 0) || 1);
    for (const s of g.series) spans.set(s, Array.from({ length: many }, (_, i) => {
      const v = s.vals[i] ?? (c.blanks === 'zero' || (g.kind === 'area' && g.stack) ? 0 : null);
      if (v === null) return null;
      if (!g.stack) return [0, v] as const;
      const part = g.stack === 'percent' ? v / whole[i] : v;
      const pile = part < 0 ? below : up;
      return [pile[i], (pile[i] += part)] as const;
    }));
  }
  const scaleOf = (axis: Axis | undefined, room: number): Scale => {
    const gs = c.groups.filter((g) => mine(g) === axis);
    const whole = gs.some((g) => g.kind === 'bar' || g.kind === 'area' || g.stack);
    const percent = gs.some((g) => g.stack === 'percent');
    return scaled(gs.flatMap((g) => g.series.flatMap((s) => spans.get(s)!.flatMap((p) => (p ? (g.stack ? [...p] : [p[1]]) : [])))), percent ? { ...(axis ?? ({} as Axis)), max: axis?.max ?? 1 } : axis, room, whole);
  };
  const codeOf = (axis: Axis | undefined): string => { const g = c.groups.find((x) => mine(x) === axis); return axis?.code && !axis.linked ? axis.code : g?.stack === 'percent' ? '0%' : axis?.code && !/^General$/i.test(axis.code) ? axis.code : (g?.series[0].code ?? 'General'); };
  const label = (axis: Axis | undefined, v: number) => { const code = codeOf(axis); return /^General$/i.test(code) ? general(v) : figured(v, code).text; };
  const shows = (a: Axis | undefined): a is Axis => !!a && !a.gone && !a.hush;
  for (const [a, up] of [[across ? flat : main, true], [across ? main : flat, false]] as const) {
    if (!a?.title || a.gone) continue;
    const t = a.title.type;
    if (up) (words(R.x0 + t.size * 0.6, (R.y0 + R.y1) / 2, a.title.text, t, 'middle', -90), (R.x0 += t.size * LINE + 4));
    else (words((R.x0 + R.x1) / 2, R.y1 - t.size * 0.6, a.title.text, t, 'middle'), (R.y1 -= t.size * LINE + 4));
  }
  const thin = flat?.type ?? { size: 9, ink: '#404040', bold: false };

  if (across) {
    const room = Math.max(20, (R.x1 - R.x0) * 0.38);
    const names = cats.map((k) => wrap(k, room, thin.size, FACE, thin.bold).slice(0, 2));
    if (shows(flat)) R.x0 += Math.min(room, Math.max(0, ...names.flatMap((l) => l.map((x) => wide(x, thin))))) + 7;
    if (shows(main)) R.y1 -= main.type.size * LINE + 5;
    const scale = scaleOf(main, (R.x1 - R.x0) * 0.6);
    const room2 = Math.max(0, ...seen.map((x) => (x.s.says && !x.g.stack ? Math.max(...x.s.vals.map((v, i) => (v === null ? 0 : wide(said(x.s, i, v, 1), x.s.says!.type)))) + 6 : 0)));
    const x1 = R.x1 - Math.min((R.x1 - R.x0) * 0.3, Math.max(room2, shows(main) ? wide(label(main, scale.ticks[scale.ticks.length - 1] ?? 0), main.type) / 2 : 0));
    const X = (v: number) => { const p = scale.at(v); return R.x0 + (main?.back ? 1 - p : p) * (x1 - R.x0); };
    const slot = (R.y1 - R.y0) / many;
    const Y = (i: number) => R.y0 + (flat?.back ? i : many - 1 - i) * slot;
    for (const v of scale.ticks) {
      if (main?.grid) rule(X(v), R.y0, X(v), R.y1, main.grid);
      if (shows(main)) words(X(v), R.y1 + 4 + main.type.size * 0.6, label(main, v), main.type, 'middle');
    }
    const every = Math.max(1, Math.ceil((thin.size * 1.15) / slot));
    if (shows(flat)) names.forEach((l, i) => { if (i % every) return; const set = l.length * thin.size * 1.1 > slot ? l.slice(0, 1) : l; set.forEach((x, k) => words(R.x0 - 6, Y(i) + slot / 2 + (k - (set.length - 1) / 2) * thin.size * 1.1, x, thin, 'end')); });
    for (const g of c.groups) bars(g, slot, (i, from, size, p, ink, s) => {
      const [a, b] = [X(p[0]), X(p[1])];
      const y = Y(i) + (flat?.back ? from : slot - from - size);
      out.push(`<rect x="${r(Math.min(a, b))}" y="${r(y)}" width="${r(Math.max(0.4, Math.abs(b - a)))}" height="${r(size)}" fill="${ink}"/>`);
      if (s.says && s.vals[i] !== null && s.vals[i] !== undefined) { const text = said(s, i, s.vals[i]!, 1); const inside = !!g.stack || /^(ctr|inEnd|inBase)$/.test(s.says.at ?? ''); if (!inside) words(b + (b < a ? -4 : 4), y + size / 2, text, s.says.type, b < a ? 'end' : 'start'); else if (wide(text, s.says.type) < Math.abs(b - a)) words((a + b) / 2, y + size / 2, text, s.says.type, 'middle', undefined, over(ink)); }
    });
    if (flat?.line !== null && !flat?.gone) rule(X(Math.max(scale.min, Math.min(scale.max, 0))), R.y0, X(Math.max(scale.min, Math.min(scale.max, 0))), R.y1, flat?.line ?? '#a6a6a6', 1);
    return out.join('');
  }

  const first = scaleOf(main, R.y1 - R.y0 - 24);
  const other = second && scaleOf(second, R.y1 - R.y0 - 24);
  if (shows(main)) R.x0 += Math.max(...first.ticks.map((v) => wide(label(main, v), main.type))) + 7;
  if (other && shows(second)) R.x1 -= Math.max(...other.ticks.map((v) => wide(label(second, v), second.type))) + 7;
  const flats = dots ? scaled(seen.flatMap((x) => x.s.xs ?? x.s.vals.map((_, i) => i + 1)), flat, (R.x1 - R.x0) / 1.6, false) : null;
  const edged = !dots && c.groups.every((g) => g.kind === 'area' || g.kind === 'line') && !!main?.edges && many > 1;
  // Names under the very edges keep the whole of themselves on the page.
  if (edged && shows(flat)) { const half = (k: string) => Math.min((R.x1 - R.x0) / many, wide(k, thin)) / 2; R.x0 = Math.max(R.x0, PAD + half(cats[0])); R.x1 = Math.min(R.x1, R.x1 - half(cats[many - 1])); }
  if (flats && shows(flat)) R.x1 -= wide(label(flat, flats.ticks[flats.ticks.length - 1] ?? 0), thin) / 2;
  const slot = edged ? (R.x1 - R.x0) / (many - 1) : (R.x1 - R.x0) / many;
  const set = cats.map((k) => wrap(k, slot - 3, thin.size, FACE, thin.bold));
  const longest = Math.max(0, ...cats.map((k) => wide(k, thin)));
  const leans = !dots && (set.some((l) => l.length > 3 || l.some((x) => wide(x, thin) > slot)) );
  if (shows(flat)) R.y1 -= dots ? thin.size * LINE + 5 : leans ? Math.min((R.y1 - R.y0) * 0.36, longest * 0.71 + thin.size) + 4 : Math.max(1, ...set.map((l) => l.length)) * thin.size * 1.12 + 6;
  const lifted = seen.some((x) => x.s.says && x.g.kind !== 'area' && !x.g.stack) ? Math.max(...seen.map((x) => x.s.says?.type.size ?? 0)) * 1.1 : 0;
  R.y0 += lifted;
  const Y = (v: number, s: Scale, axis: Axis | undefined) => { const p = s.at(v); return R.y1 - (axis?.back ? 1 - p : p) * (R.y1 - R.y0); };
  const X = (i: number) => { const k = flat?.back ? many - 1 - i : i; return edged ? R.x0 + k * slot : R.x0 + (k + 0.5) * slot; };
  const XV = (v: number) => { const p = flats!.at(v); return R.x0 + (flat?.back ? 1 - p : p) * (R.x1 - R.x0); };
  for (const v of first.ticks) {
    if (main?.grid) rule(R.x0, Y(v, first, main), R.x1, Y(v, first, main), main.grid);
    if (shows(main)) words(R.x0 - 6, Y(v, first, main), label(main, v), main.type, 'end');
  }
  if (other && shows(second)) for (const v of other.ticks) words(R.x1 + 6, Y(v, other, second), label(second, v), second.type);
  if (flats) for (const v of flats.ticks) { if (flat?.grid) rule(XV(v), R.y0, XV(v), R.y1, flat.grid); if (shows(flat)) words(XV(v), R.y1 + 4 + thin.size * 0.6, label(flat, v), thin, 'middle'); }
  else if (shows(flat)) {
    const every = Math.max(1, Math.ceil((thin.size * (leans ? 1.35 : 0.9)) / slot));
    cats.forEach((k, i) => {
      if (i % every) return;
      if (leans) { let t = k; while (t.length > 4 && wide(t, thin) * 0.71 > (h - R.y1) - thin.size) t = t.slice(0, -2); words(X(i) + 2, R.y1 + 6, t === k ? k : `${t.trimEnd()}.`, thin, 'end', -45); }
      else set[i].forEach((l, n2) => words(X(i), R.y1 + 5 + (n2 + 0.5) * thin.size * 1.12, l, thin, 'middle'));
    });
  }
  const order = { area: 0, bar: 1, pie: 1, line: 2, dots: 3 };
  for (const g of [...c.groups].sort((a, b) => order[a.kind] - order[b.kind])) {
    const [axis, scale] = second && mine(g) === second ? [second, other!] : [main, first];
    const zero = Math.max(scale.min, Math.min(scale.max, 0));
    if (g.kind === 'bar') bars(g, slot, (i, from, size, p, ink, s) => {
      const [a, b] = [Y(p[0], scale, axis), Y(p[1], scale, axis)];
      const x = R.x0 + (flat?.back ? many - 1 - i : i) * slot + from;
      out.push(`<rect x="${r(x)}" y="${r(Math.min(a, b))}" width="${r(size)}" height="${r(Math.max(0.4, Math.abs(b - a)))}" fill="${ink}"/>`);
      if (s.says && s.vals[i] !== null && s.vals[i] !== undefined) { const text = said(s, i, s.vals[i]!, 1); const inside = !!g.stack || /^(ctr|inEnd|inBase)$/.test(s.says.at ?? ''); if (!inside) words(x + size / 2, b + (b > a ? 1 : -1) * s.says.type.size * 0.75, text, s.says.type, 'middle'); else if (Math.abs(b - a) > s.says.type.size) words(x + size / 2, (a + b) / 2, text, s.says.type, 'middle', undefined, over(ink)); }
    });
    else for (const x of seen.filter((k) => k.g === g)) {
      const { s, ink } = x;
      const runs: (readonly [number, number, number])[][] = [[]];
      spans.get(s)!.forEach((p, i) => { if (!p) { if (c.blanks !== 'span' && runs[runs.length - 1].length) runs.push([]); return; } const px = g.kind === 'dots' ? XV(s.xs?.[i] ?? i + 1) : X(i); if (Number.isFinite(px)) runs[runs.length - 1].push([px, Y(p[1], scale, axis), i]); });
      const path = (ps: (readonly [number, number, number])[]) => ps.map((p, i) => { if (!i || !s.smooth) return `${i ? 'L' : 'M'}${r(p[0])} ${r(p[1])}`; const [a, b, d, e] = [ps[i - 2] ?? ps[i - 1], ps[i - 1], p, ps[i + 1] ?? p]; return `C${r(b[0] + (d[0] - a[0]) / 6)} ${r(b[1] + (d[1] - a[1]) / 6)} ${r(d[0] - (e[0] - b[0]) / 6)} ${r(d[1] - (e[1] - b[1]) / 6)} ${r(d[0])} ${r(d[1])}`; }).join('');
      if (g.kind === 'area') {
        for (const ps of runs) if (ps.length) { const under = [...ps].reverse().map((p) => `L${r(p[0])} ${r(Y(g.stack ? spans.get(s)![p[2]]![0] : zero, scale, axis))}`).join(''); out.push(`<path d="${path(ps)}${under}Z" fill="${s.ink ?? ink}"/>`); }
        continue;
      }
      const thick = Math.max(0.5, Math.min(8, s.stroke?.w ?? 2.25));
      if (!g.bubbles && s.stroke?.ink !== null && (g.kind === 'line' || g.joined)) for (const ps of runs) if (ps.length > 1) out.push(`<path d="${path(ps)}" fill="none" stroke="${ink}" stroke-width="${r(thick)}" stroke-linejoin="round" stroke-linecap="round"/>`);
      const most = Math.max(1, ...(s.sizes ?? [1]));
      for (const [px, py, i] of runs.flat()) {
        if (g.bubbles) out.push(`<circle cx="${r(px)}" cy="${r(py)}" r="${r(Math.sqrt(Math.max(0, s.sizes?.[i] ?? most) / most) * Math.min(R.x1 - R.x0, R.y1 - R.y0) * 0.11)}" fill="${s.each.get(i) ?? s.ink ?? ink}" fill-opacity=".75"/>`);
        else if (s.dots || runs.every((p) => p.length < 2)) out.push(`<circle cx="${r(px)}" cy="${r(py)}" r="${r(Math.max(2.4, thick * 1.25))}" fill="${s.each.get(i) ?? ink}"/>`);
        if (s.says) words(px, py - s.says.type.size * 0.95, said(s, i, s.vals[i] ?? 0, 1), s.says.type, 'middle');
      }
    }
  }
  const floor = Y(Math.max(first.min, Math.min(first.max, 0)), first, main);
  if (flat?.line !== null && !flat?.gone) rule(R.x0, floor, R.x1, floor, flat?.line ?? '#a6a6a6', 1);
  return out.join('');

  /** The bars of a group in each slot, side by side or one on another. */
  function bars(g: Group, room: number, put: (i: number, from: number, size: number, span: readonly [number, number], ink: string, s: Series) => void): void {
    const own = seen.filter((x) => x.g === g);
    const [k, lap] = g.stack ? [1, 0] : [own.length, Math.max(-1, Math.min(1, g.over))];
    const size = room / (k - (k - 1) * lap + g.gap);
    const start = (room - size * (k - (k - 1) * lap)) / 2;
    own.forEach((x, j) => spans.get(x.s)!.forEach((p, i) => { if (p) put(i, start + (g.stack ? 0 : j * size * (1 - lap)), size, p, dyed(x.s, i, x.ink, lone), x.s); }));
  }
}

/** What a chart says, for anyone who can't see it and for a kind that can't be drawn. */
function told(space: Node): string {
  const chart = kid(space, 'c:chart');
  const name = rich(down(chart, 'c:title', 'c:tx'));
  const lines: string[] = [];
  for (const g of kid(chart, 'c:plotArea')?.c ?? []) for (const s of kids(g, 'c:ser')) {
    const { name: called, cats, vals } = readSeries(s, { colours: {} }, { size: 10, ink: '#000000', bold: false }, undefined);
    const some = vals.slice(0, 12).flatMap((v, i) => (v === null ? [] : [cats[i] ? `${cats[i]} ${general(v)}` : general(v)]));
    if (some.length) lines.push(`${called ? `${called}: ` : ''}${some.join(', ')}${vals.length > 12 ? ', and more' : ''}`);
  }
  return [name || 'A chart', ...lines.slice(0, 6)].join('. ').replace(/\.\. /g, '. ');
}

/** The chart a file carries under that name, drawn `w` by `h` points: the picture it became, or only its words. */
export async function chartOf(parts: Parts, name: string | undefined, w: number, h: number, theme: Theme, ground?: string): Promise<{ pic?: string; alt: string }> {
  const space = name ? await parts.xml(name) : undefined;
  if (!name || !space) return { alt: 'A chart' };
  const alt = told(space);
  if (parts.pics[name]) return { pic: name, alt };
  const chart = w >= 24 && h >= 24 ? read(space, theme) : null;
  if (!chart) return { alt };
  const paper = chart.ground === undefined ? ground : chart.ground;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r(w)}" height="${r(h)}" viewBox="0 0 ${r(w)} ${r(h)}" font-family="${esc(`'${chart.face}', Calibri, Carlito, Arial, 'Liberation Sans', sans-serif`)}">${paper || chart.edge ? `<rect x=".5" y=".5" width="${r(w - 1)}" height="${r(h - 1)}" fill="${paper || 'none'}"${chart.edge ? ` stroke="${chart.edge}"` : ''}/>` : ''}${draw(chart, w, h, theme)}</svg>`;
  parts.pics[name] = { type: 'image/svg+xml', bytes: new Uint8Array(Buffer.from(svg)) };
  return { pic: name, alt };
}
