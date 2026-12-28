// A PowerPoint file slide by slide: every shape, picture, table and piece of writing where it stands, with what it takes
// from its layout, its master and the theme.

import type { Bit, Cell, Crop, Edge, Edges, Item, Look, OfficePreview, Para, Shape, Slide, Table } from '../../shared/office-preview';
import { down, EMU, find, flag, fontName, hex, kid, kids, lit, num, Parts, readTheme, shaded, type Node, type Theme } from './xml';
import { chartOf } from './chart';
import { unsymbol, written } from './word';

const strip = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };
const emu = (v: string | undefined): number => (num(v) ?? 0) / EMU;
const part = (v: string | undefined): number => (num(v) ?? 0) / 100000;

interface Box { x: number; y: number; w: number; h: number; turn: number; flipX: boolean; flipY: boolean }
/** Where a group puts what is inside it. */
interface Fit { (b: Box): Box }
const asIs: Fit = (b) => b;
interface Place { rels: Map<string, { type: string; to: string }>; map: Record<string, string>; layout?: Node; master?: Node }

const NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', orange: '#ffa500' };

class Reader {
  left = 40_000;
  constructor(readonly parts: Parts, readonly theme: Theme, readonly rest: Node | undefined) {}

  /** A colour, with what is done to it; `own` stands for the shape's own in its style. */
  colour(at: Node | undefined, on: Place, own?: string): string | undefined {
    const c = at?.c.find((x) => /^a:(srgbClr|schemeClr|sysClr|prstClr)$/.test(x.n));
    if (!c) return undefined;
    const name = c.a.val ?? '';
    let v = c.n === 'a:srgbClr' ? hex(name) : c.n === 'a:sysClr' ? hex(c.a.lastClr) : c.n === 'a:prstClr' ? (NAMED[name] ?? '#808080') : name === 'phClr' ? own : this.theme.colours[on.map[name] ?? name];
    if (!v) return undefined;
    let clear = 1;
    for (const x of c.c) {
      const p = part(x.a.val);
      if (x.n === 'a:lumMod') v = lit(v, p, 0);
      else if (x.n === 'a:lumOff') v = lit(v, 1, p);
      else if (x.n === 'a:tint') v = shaded(v, 1 - p);
      else if (x.n === 'a:shade') v = shaded(v, p - 1);
      else if (x.n === 'a:alpha') clear = p;
    }
    return clear < 1 ? `${v}${Math.round(clear * 255).toString(16).padStart(2, '0')}` : v;
  }
  /** What a shape is filled with, as a colour or colours running into each other; null when it says it has none. */
  fill(at: Node | undefined, on: Place, own?: string): string | null | undefined {
    if (kid(at, 'a:noFill')) return null;
    const solid = kid(at, 'a:solidFill');
    if (solid) return this.colour(solid, on, own);
    const run = kid(at, 'a:gradFill');
    if (run) {
      const stops = kids(kid(run, 'a:gsLst'), 'a:gs').map((g) => ({ at: part(g.a.pos) * 100, c: this.colour(g, on, own) })).filter((g) => g.c).sort((a, b) => a.at - b.at);
      if (!stops.length) return undefined;
      const list = stops.map((s) => `${s.c} ${s.at.toFixed(1)}%`).join(', ');
      return kid(run, 'a:path') ? `radial-gradient(${list})` : `linear-gradient(${((num(kid(run, 'a:lin')?.a.ang) ?? 0) / 60000 + 90) % 360}deg, ${list})`;
    }
    const spots = kid(at, 'a:pattFill');
    return spots ? this.colour(kid(spots, 'a:fgClr'), on, own) : undefined;
  }
  line(at: Node | undefined, on: Place, own?: string): Edge | null | undefined {
    if (!at) return undefined;
    if (kid(at, 'a:noFill')) return null;
    const colour = this.colour(kid(at, 'a:solidFill'), on, own) ?? (kid(at, 'a:gradFill') ? this.colour(down(at, 'a:gradFill', 'a:gsLst', 'a:gs'), on, own) : undefined);
    const dash = kid(at, 'a:prstDash')?.a.val;
    if (!colour && at.a.w === undefined && !dash) return undefined;
    return { w: Math.max(0.25, at.a.w === undefined ? 0.75 : emu(at.a.w)), colour: colour ?? own ?? '#000000', style: !dash || dash === 'solid' ? 'solid' : /dot/i.test(dash) && !/dash/i.test(dash) ? 'dotted' : 'dashed' };
  }

  box(at: Node | undefined): Box | null {
    const [off, ext] = [kid(at, 'a:off')?.a, kid(at, 'a:ext')?.a];
    if (!at || !off || !ext) return null;
    return { x: emu(off.x), y: emu(off.y), w: emu(ext.cx), h: emu(ext.cy), turn: (num(at.a.rot) ?? 0) / 60000, flipX: at.a.flipH === '1' || at.a.flipH === 'true', flipY: at.a.flipV === '1' || at.a.flipV === 'true' };
  }

  look(at: Node | undefined, on: Place): Look {
    if (!at) return {};
    const size = num(at.a.sz);
    const face = kid(at, 'a:latin')?.a.typeface;
    const base = num(at.a.baseline);
    return strip({
      size: size && size / 100,
      bold: at.a.b === undefined ? undefined : flag(at.a.b),
      italic: at.a.i === undefined ? undefined : flag(at.a.i),
      under: at.a.u === undefined ? undefined : flag(at.a.u),
      strike: at.a.strike === undefined ? undefined : at.a.strike !== 'noStrike',
      font: /^\+mj/.test(face ?? '') ? this.theme.major : /^\+mn/.test(face ?? '') ? this.theme.minor : fontName(face),
      colour: this.fill(at, on)?.replace(/^(linear|radial).*?(#[0-9a-f]{6}).*$/, '$2') ?? undefined,
      mark: this.colour(kid(at, 'a:highlight'), on),
      raise: base ? (base > 0 ? 'up' : 'down') : undefined,
      caps: at.a.cap === 'all' ? 'all' : at.a.cap === 'small' ? 'small' : undefined,
      apart: at.a.spc ? (num(at.a.spc) ?? 0) / 100 : undefined,
    } as Look);
  }
  para(at: Node | undefined): Partial<Para> & { every?: number } {
    if (!at) return {};
    const space = (name: string) => { const s = kid(at, name); const pts = kid(s, 'a:spcPts'); const pct = kid(s, 'a:spcPct'); return pts ? { pts: (num(pts.a.val) ?? 0) / 100 } : pct ? { pct: part(pct.a.val) } : undefined; };
    const [line, before, after] = ['a:lnSpc', 'a:spcBef', 'a:spcAft'].map(space);
    const al = at.a.algn;
    return strip({
      align: al === 'ctr' ? 'center' as const : al === 'r' ? 'right' as const : al === 'just' || al === 'dist' ? 'justify' as const : al ? 'left' as const : undefined,
      left: at.a.marL === undefined ? undefined : emu(at.a.marL),
      first: at.a.indent === undefined ? undefined : emu(at.a.indent),
      line: line ? (line.pts ?? line.pct) : undefined,
      exact: line ? line.pts !== undefined : undefined,
      before: before?.pts ?? (before?.pct ? before.pct * -1 : before ? 0 : undefined),
      after: after?.pts ?? (after?.pct ? after.pct * -1 : after ? 0 : undefined),
    });
  }

  /** The writing in a box. `styles` are the lists of looks it takes from, the furthest first. */
  words(body: Node | undefined, styles: (Node | undefined)[], on: Place, first: Look, shrink: { size: number; line: number }): Para[] {
    const counts: number[] = [];
    let kinds: string[] = [];
    return kids(body, 'a:p').map((p) => {
      this.left--;
      const pr = kid(p, 'a:pPr');
      const level = Math.min(8, num(pr?.a.lvl) ?? 0);
      const from = [...styles, kid(body, 'a:lstStyle')].flatMap((s) => [kid(s, 'a:defPPr'), kid(s, `a:lvl${level + 1}pPr`)]).filter((x): x is Node => !!x);
      const look: Look = Object.assign({}, first, ...from.map((x) => this.look(kid(x, 'a:defRPr'), on)));
      const para = Object.assign({}, ...from.map((x) => this.para(x)), this.para(pr)) as Partial<Para>;
      const small = (l: Look): Look => (shrink.size === 1 || !l.size ? l : { ...l, size: l.size * shrink.size });
      const bits: Bit[] = [];
      for (const r of p.c) {
        const l = small({ ...look, ...this.look(kid(r, 'a:rPr'), on) });
        const link = !!down(r, 'a:rPr', 'a:hlinkClick');
        if (link && !kid(kid(r, 'a:rPr'), 'a:solidFill')) (l.colour = this.theme.colours.hlink ?? l.colour), (l.under = true);
        if (r.n === 'a:r') { const t = kid(r, 'a:t')?.t ?? ''; for (const [i, s] of t.split(/[\v\n]/).entries()) { if (i) bits.push({ br: true }); if (s) bits.push(strip({ text: unsymbol(s, l.font), look: l, link: link || undefined })); } }
        else if (r.n === 'a:br') bits.push({ br: true });
        else if (r.n === 'a:fld') bits.push(/^slidenum$/i.test(r.a.type ?? '') ? { count: 'page', look: l } : { text: kid(r, 'a:t')?.t ?? '', look: l });
      }
      const marks = [...from, pr].filter((x): x is Node => !!x);
      const last = (names: RegExp) => marks.reduce<Node | undefined>((f, m) => m.c.find((c) => names.test(c.n)) ?? f, undefined);
      const bullet = last(/^a:bu(None|Char|AutoNum|Blip)$/);
      const size = small({ size: (bits.find((b) => 'text' in b) as { look?: Look } | undefined)?.look?.size ?? { ...look, ...this.look(kid(p, 'a:endParaRPr'), on) }.size ?? 18 });
      let marker: Para['marker'];
      if (bullet && bullet.n !== 'a:buNone' && bits.length) {
        const face = fontName(last(/^a:buFont$/)?.a.typeface);
        const ink = this.colour(last(/^a:buClr$/), on);
        const pct = last(/^a:buSzPct$/);
        const ml: Look = strip({ ...look, ...(bits.find((b) => 'text' in b) as { look?: Look })?.look, under: undefined, colour: ink ?? (bits.find((b) => 'text' in b) as { look?: Look })?.look?.colour, size: size.size! * (pct ? part(pct.a.val) : 1) });
        if (bullet.n === 'a:buAutoNum') {
          const kind = `${bullet.a.type} ${bullet.a.startAt ?? 1}`;
          counts[level] = kinds[level] === kind && counts[level] !== undefined ? counts[level] + 1 : num(bullet.a.startAt) ?? 1;
          kinds[level] = kind;
          const n = written(counts[level], /alpha/i.test(kind) ? (/^alphaUc/.test(kind) ? 'upperLetter' : 'lowerLetter') : /roman/i.test(kind) ? (/^romanUc/.test(kind) ? 'upperRoman' : 'lowerRoman') : 'decimal');
          marker = { text: /ParenBoth/.test(kind) ? `(${n})` : /ParenR/.test(kind) ? `${n})` : /Period/.test(kind) ? `${n}.` : n, look: ml };
        } else marker = { text: bullet.n === 'a:buChar' ? unsymbol(bullet.a.char ?? '•', face) : '•', look: ml };
      }
      if (!marker || bullet?.n !== 'a:buAutoNum') (counts.length = Math.min(counts.length, level)), (kinds = kinds.slice(0, level));
      else counts.length = level + 1;
      const pts = (v: number | undefined) => (v === undefined ? undefined : v < 0 ? -v * size.size! : v);
      return strip({ kind: 'p' as const, ...para, line: para.line === undefined ? undefined : para.exact ? para.line : para.line * shrink.line, before: pts(para.before), after: pts(para.after), first: marker ? para.first : para.first && para.left ? Math.max(para.first, -para.left) : para.first, look: { ...look, ...size }, bits, marker }) as Para;
    });
  }

  shape(at: Node | undefined, w: number, h: number): Shape | undefined {
    const own = kid(at, 'a:custGeom');
    if (own) {
      const paths = kids(kid(own, 'a:pathLst'), 'a:path');
      const pw = num(paths[0]?.a.w) || w * EMU, ph = num(paths[0]?.a.h) || h * EMU;
      const d = paths.flatMap((p) => p.c.map((c) => {
        const pts = kids(c, 'a:pt').map((q) => `${num(q.a.x) ?? 0} ${num(q.a.y) ?? 0}`).join(' ');
        return c.n === 'a:moveTo' ? `M${pts}` : c.n === 'a:lnTo' ? `L${pts}` : c.n === 'a:cubicBezTo' ? `C${pts}` : c.n === 'a:quadBezTo' ? `Q${pts}` : c.n === 'a:close' ? 'Z' : '';
      })).join('');
      return d ? { kind: 'path', d, w: pw, h: ph } : undefined;
    }
    const pre = kid(at, 'a:prstGeom');
    if (!pre) return undefined;
    const adj = kids(kid(pre, 'a:avLst'), 'a:gd').map((g) => num(g.a.fmla?.replace('val ', '')) ?? 0);
    const name = pre.a.prst ?? 'rect';
    const s = Math.min(w, h);
    if (/^(rect|flowChartProcess|textBox)$/.test(name)) return { kind: 'rect' };
    if (/^(ellipse|flowChartConnector)$/.test(name)) return { kind: 'ellipse' };
    if (/^(line|straightConnector1)$/.test(name)) return { kind: 'line' };
    if (/^(roundRect|flowChartAlternateProcess)$/.test(name)) return { kind: 'round', r: s * Math.min(0.5, (adj[0] ?? 16667) / 100000) };
    if (name === 'round2SameRect') return { kind: 'round', r: s * Math.min(0.5, (adj[0] ?? 16667) / 100000), only: 'top' };
    const k = (i: number, d: number) => (adj[i] ?? d) / 100000;
    const poly = (...p: [number, number][]): Shape => ({ kind: 'path', d: `M${p.map(([x, y]) => `${(x * w).toFixed(2)} ${(y * h).toFixed(2)}`).join('L')}Z`, w, h });
    const tip = Math.min(1, (k(0, 50000) * s) / Math.max(1, w));
    if (/^(triangle|flowChartExtract)$/.test(name)) return poly([k(0, 50000), 0], [1, 1], [0, 1]);
    if (name === 'rtTriangle') return poly([0, 0], [1, 1], [0, 1]);
    if (/^(diamond|flowChartDecision)$/.test(name)) return poly([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
    if (name === 'parallelogram') { const t = Math.min(1, (k(0, 25000) * s) / w); return poly([t, 0], [1, 0], [1 - t, 1], [0, 1]); }
    if (name === 'trapezoid') { const t = Math.min(0.5, (k(0, 25000) * s) / w); return poly([t, 0], [1 - t, 0], [1, 1], [0, 1]); }
    if (name === 'homePlate') return poly([0, 0], [1 - tip, 0], [1, 0.5], [1 - tip, 1], [0, 1]);
    if (name === 'chevron') return poly([0, 0], [1 - tip, 0], [1, 0.5], [1 - tip, 1], [0, 1], [tip, 0.5]);
    if (name === 'hexagon') { const t = Math.min(0.5, (k(0, 25000) * s) / w); return poly([t, 0], [1 - t, 0], [1, 0.5], [1 - t, 1], [t, 1], [0, 0.5]); }
    if (/^(right|left|up|down)Arrow$/.test(name)) {
      const across = /^(right|left)/.test(name);
      const t = Math.min(1, (k(1, 50000) * s) / (across ? w : h)), a = (1 - k(0, 50000)) / 2;
      const p: [number, number][] = [[0, a], [1 - t, a], [1 - t, 0], [1, 0.5], [1 - t, 1], [1 - t, 1 - a], [0, 1 - a]];
      return poly(...p.map(([x, y]): [number, number] => { const u = /^(left|up)/.test(name) ? 1 - x : x; return across ? [u, y] : [y, u]; }));
    }
    if (/Connector\d$/.test(name)) return { kind: 'path', d: `M0 0H${w / 2}V${h}H${w}`, w, h };
    return { kind: 'rect' };
  }

  cellStyle(id: string | undefined, styles: Node | undefined): Node | undefined { return kids(styles, 'a:tblStyle').find((s) => s.a.styleId === id); }
  table(at: Node, on: Place, styles: Node | undefined, base: (Node | undefined)[]): Table {
    const pr = kid(at, 'a:tblPr');
    const id = kid(pr, 'a:tableStyleId')?.t.trim();
    const style = this.cellStyle(id, styles);
    const plain = /^\{(2D5ABB26-0587-4C30-8999-92F81FD0307C|5940675A-B579-460E-94D1-54222C63F5DA)\}$/i.test(id ?? '');
    const accent = this.theme.colours.accent1 ?? '#4472c4';
    const rows = kids(at, 'a:tr');
    const open: (Cell | null)[] = [];
    return {
      kind: 't',
      cols: kids(kid(at, 'a:tblGrid'), 'a:gridCol').map((c) => emu(c.a.w)),
      rows: rows.map((tr, ri) => {
        const head = pr?.a.firstRow === '1' && ri === 0;
        const band = pr?.a.bandRow === '1' && !head ? ((ri - (pr?.a.firstRow === '1' ? 1 : 0)) % 2 ? 2 : 1) : 0;
        const cells: Cell[] = [];
        kids(tr, 'a:tc').forEach((tc, ci, all) => {
          if (tc.a.hMerge === '1') return;
          if (tc.a.vMerge === '1') { const top = open[ci]; if (top) top.down = (top.down ?? 1) + 1; return; }
          const tcPr = kid(tc, 'a:tcPr');
          const which = [kid(style, 'a:wholeTbl'), band ? kid(style, `a:band${band}H`) : undefined, pr?.a.firstCol === '1' && ci === 0 ? kid(style, 'a:firstCol') : undefined, pr?.a.lastRow === '1' && ri === rows.length - 1 ? kid(style, 'a:lastRow') : undefined, head ? kid(style, 'a:firstRow') : undefined];
          let fill: string | null | undefined, look: Look = {};
          const edges: Record<string, Edge | null | undefined> = {};
          if (!style && !plain && id) {
            // PowerPoint's own first table style, which files name without holding.
            fill = head ? accent : shaded(accent, band === 1 ? 0.8 : 0.9);
            look = head || (pr?.a.firstCol === '1' && ci === 0) ? { bold: true, colour: head ? '#ffffff' : undefined } : {};
            for (const k of ['top', 'right', 'bottom', 'left']) edges[k] = { w: 1, colour: '#ffffff', style: 'solid' };
          } else if (/^\{5940675A/i.test(id ?? '')) for (const k of ['top', 'right', 'bottom', 'left']) edges[k] = { w: 1, colour: '#000000', style: 'solid' };
          for (const x of which) {
            const s = kid(x, 'a:tcStyle');
            const f = this.fill(kid(s, 'a:fill'), on);
            if (f !== undefined) fill = f;
            const t = kid(x, 'a:tcTxStyle');
            if (t) look = { ...look, ...strip({ bold: t.a.b === 'on' || undefined, italic: t.a.i === 'on' || undefined, colour: this.colour(t, on) }) };
            const b = kid(s, 'a:tcBdr');
            const e = (n: string) => this.line(down(b, n, 'a:ln'), on);
            for (const [k, n] of [['top', ri === 0 ? 'a:top' : 'a:insideH'], ['bottom', ri === rows.length - 1 ? 'a:bottom' : 'a:insideH'], ['left', ci === 0 ? 'a:left' : 'a:insideV'], ['right', ci === all.length - 1 ? 'a:right' : 'a:insideV']] as const) { const v = e(n); if (v !== undefined) edges[k] = v; }
          }
          for (const [k, n] of [['top', 'a:lnT'], ['right', 'a:lnR'], ['bottom', 'a:lnB'], ['left', 'a:lnL']] as const) { const v = this.line(kid(tcPr, n), on); if (v !== undefined) edges[k] = v; }
          const own = this.fill(tcPr, on);
          const across = num(tc.a.gridSpan) ?? 1;
          const pad = (k: string, d: number) => (tcPr?.a[k] === undefined ? d : emu(tcPr.a[k]));
          const cell: Cell = strip({
            blocks: this.words(kid(tc, 'a:txBody'), base, on, strip({ size: 18, font: this.theme.minor, colour: this.theme.colours[on.map.tx1 ?? 'dk1'], ...look }), { size: 1, line: 1 }).map((p) => (look.colour || look.bold ? recolour(p, look, kid(tc, 'a:txBody')) : p)),
            across: across > 1 ? across : undefined,
            fill: (own !== undefined ? own : fill) ?? undefined,
            edges: strip({ top: edges.top ?? undefined, right: edges.right ?? undefined, bottom: edges.bottom ?? undefined, left: edges.left ?? undefined }) as Edges,
            pad: [pad('marT', 3.6), pad('marR', 7.2), pad('marB', 3.6), pad('marL', 7.2)] as [number, number, number, number],
            at: tcPr?.a.anchor === 'ctr' ? 'middle' as const : tcPr?.a.anchor === 'b' ? 'bottom' as const : undefined,
            turned: /vert/.test(tcPr?.a.vert ?? '') || undefined,
          });
          cells.push(cell);
          for (let k = 0; k < across; k++) open[ci + k] = k ? null : cell;
        });
        return { cells, h: emu(tr.a.h) };
      }),
    };
  }

  /** The place in the layout or the master that a placeholder on the slide stands for. */
  stands(ph: Node, tree: Node | undefined): Node | undefined {
    const kind = ph.a.type ?? 'body';
    const same = (t: string | undefined) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || !t || t === 'obj' ? 'body' : t);
    const all = (tree?.c ?? []).filter((s) => s.n === 'p:sp' || s.n === 'p:pic').map((s) => ({ s, ph: placeholder(s) })).filter((x) => x.ph);
    return (all.find((x) => ph.a.idx !== undefined && x.ph!.a.idx === ph.a.idx && (ph.a.type === undefined || same(x.ph!.a.type) === same(kind))) ?? all.find((x) => x.ph!.a.type === ph.a.type && ph.a.type !== undefined) ?? all.find((x) => same(x.ph!.a.type) === same(kind) && (ph.a.type !== undefined || ph.a.idx === undefined || !tree?.a.layout)))?.s;
  }

  async items(tree: Node | undefined, on: Place, fit: Fit, mine: boolean, tables: Node | undefined): Promise<Item[]> {
    const out: Item[] = [];
    for (const raw of tree?.c ?? []) {
      if (this.left <= 0) break;
      this.left--;
      const s = raw.n === 'mc:AlternateContent' ? (kid(raw, 'mc:Fallback')?.c[0] ?? kid(raw, 'mc:Choice')?.c[0]) : raw;
      if (!s) continue;
      const about = s.c[0] && kid(s.c[0], 'p:cNvPr')?.a;
      if (about?.hidden === '1') continue;
      if (s.n === 'p:grpSp') {
        const x = down(s, 'p:grpSpPr', 'a:xfrm');
        const b = this.box(x);
        const [co, ce] = [kid(x, 'a:chOff')?.a, kid(x, 'a:chExt')?.a];
        const inner: Fit = !b || !co || !ce ? fit : (c) => { const kx = b.w / (emu(ce.cx) || b.w || 1), ky = b.h / (emu(ce.cy) || b.h || 1); return fit({ ...c, x: b.x + (c.x - emu(co.x)) * kx, y: b.y + (c.y - emu(co.y)) * ky, w: c.w * kx, h: c.h * ky, turn: c.turn + b.turn }); };
        out.push(...(await this.items(s, on, inner, mine, tables)));
        continue;
      }
      if (!/^p:(sp|pic|cxnSp|graphicFrame)$/.test(s.n)) continue;
      const ph = placeholder(s);
      // A layout's own placeholders only say where a slide's things go; they are not drawn.
      if (ph && !mine) continue;
      const above = ph ? [this.stands(ph, on.layout), this.stands(ph, on.master)] : [];
      const prs = [kid(s, 'p:spPr'), ...above.map((a) => kid(a, 'p:spPr'))];
      const placed = (s.n === 'p:graphicFrame' ? this.box(kid(s, 'p:xfrm')) : null) ?? prs.map((p) => this.box(kid(p, 'a:xfrm'))).find(Boolean);
      if (!placed) continue;
      const b = fit(placed);
      const item: Item = strip({ x: b.x, y: b.y, w: b.w, h: b.h, turn: b.turn || undefined, flipX: b.flipX || undefined, flipY: b.flipY || undefined });
      const pr = prs.find((p) => p && (kid(p, 'a:prstGeom') || kid(p, 'a:custGeom'))) ?? prs[0];
      if (s.n === 'p:graphicFrame') {
        const data = find(s, 'a:graphicData');
        const tbl = kid(data, 'a:tbl');
        if (tbl) item.table = this.table(tbl, on, tables, [kid(this.rest, 'p:defaultTextStyle')]);
        else {
          const seen = await this.parts.pic(on.rels.get(find(data, 'a:blip')?.a['r:embed'] ?? '')?.to);
          const chart = !seen && kid(data, 'c:chart') ? await chartOf(this.parts, on.rels.get(kid(data, 'c:chart')!.a['r:id'])?.to, b.w, b.h, { ...this.theme, colours: { ...this.theme.colours, ...Object.fromEntries(Object.entries(on.map).flatMap(([k, v]) => (this.theme.colours[v] ? [[k, this.theme.colours[v]]] : []))) } }) : undefined;
          if (seen ?? chart?.pic) (item.pic = seen ?? chart!.pic), (item.alt = about?.descr || chart?.alt || undefined);
          else item.said = chart ? chart.alt : /chart/.test(data?.a.uri ?? '') ? 'A chart' : /diagram/.test(data?.a.uri ?? '') ? 'A diagram' : `${about?.name?.replace(/\s*\d+$/, '') || 'Something'} from another program`;
        }
        out.push(item);
        continue;
      }
      const style = kid(s, 'p:style');
      const ref = (n: string) => { const r = kid(style, n); return r && r.a.idx !== '0' ? this.colour(r, on) : undefined; };
      const fills = prs.map((p) => this.fill(p, on)).find((f) => f !== undefined);
      item.fill = (fills !== undefined ? fills : ref('a:fillRef')) ?? undefined;
      const lines = prs.map((p) => this.line(kid(p, 'a:ln'), on, ref('a:lnRef'))).find((l) => l !== undefined);
      const given = ref('a:lnRef');
      item.edge = (lines !== undefined ? lines : given ? { w: 1, colour: given, style: 'solid' as const } : undefined) ?? undefined;
      item.shape = this.shape(pr, b.w, b.h);
      if (item.shape?.kind === 'line' || item.shape?.kind === 'path') {
        const ln = kid(prs[0], 'a:ln');
        const ends = [kid(ln, 'a:headEnd'), kid(ln, 'a:tailEnd')].map((e) => !!e?.a.type && e.a.type !== 'none') as [boolean, boolean];
        if (ends.some(Boolean)) item.arrows = ends;
      }
      const blip = kid(s, 'p:blipFill') ?? prs.map((p) => kid(p, 'a:blipFill')).find(Boolean);
      if (blip) {
        const pic = await this.parts.pic(on.rels.get(kid(blip, 'a:blip')?.a['r:embed'] ?? '')?.to);
        const cut = kid(blip, 'a:srcRect')?.a;
        const crop = cut && (['l', 't', 'r', 'b'].map((k) => part(cut[k])) as unknown as Crop);
        if (pic) (item.pic = pic), (item.alt = about?.descr || undefined), (item.crop = crop?.some(Boolean) ? crop : undefined);
        else if (s.n === 'p:pic') item.said = about?.descr || 'A picture';
      }
      const body = kid(s, 'p:txBody');
      if (body && kids(body, 'a:p').some((p) => p.c.some((c) => /^a:(r|fld)$/.test(c.n)))) {
        const bodies = [kid(body, 'a:bodyPr'), ...above.map((a) => down(a, 'p:txBody', 'a:bodyPr'))].filter((x): x is Node => !!x);
        const said = (k: string) => bodies.find((x) => x.a[k] !== undefined)?.a[k];
        const kind = ph?.a.type;
        const text = ph ? kid(kid(on.master, 'p:txStyles') ?? on.master?.c.find((c) => c.n === 'p:txStyles'), kind === 'title' || kind === 'ctrTitle' ? 'p:titleStyle' : /^(dt|ftr|sldNum)$/.test(kind ?? '') ? 'p:otherStyle' : 'p:bodyStyle') : undefined;
        const fits = bodies.map((x) => x.c.find((c) => /^a:(normAutofit|noAutofit|spAutoFit)$/.test(c.n))).find(Boolean);
        const shrink = fits?.n === 'a:normAutofit' ? { size: fits.a.fontScale ? part(fits.a.fontScale) : 1, line: 1 - part(fits.a.lnSpcReduction) } : { size: 1, line: 1 };
        const ink = this.colour(kid(style, 'a:fontRef'), on) ?? this.theme.colours[on.map.tx1 ?? 'dk1'];
        const inset = (k: string, d: number) => (said(k) === undefined ? d : emu(said(k)));
        const anchor = said('anchor');
        const vert = said('vert');
        item.words = strip({
          paras: this.words(body, [kid(this.rest, 'p:defaultTextStyle'), text, ...above.reverse().map((a) => down(a, 'p:txBody', 'a:lstStyle'))], on, strip({ size: 18, font: this.theme.minor, colour: ink }), shrink).map((p) => (style && !ph ? recolour(p, { colour: this.colour(kid(style, 'a:fontRef'), on) }, body) : p)),
          pad: [inset('tIns', 3.6), inset('rIns', 7.2), inset('bIns', 3.6), inset('lIns', 7.2)] as [number, number, number, number],
          at: anchor === 'ctr' ? 'middle' as const : anchor === 'b' ? 'bottom' as const : 'top' as const,
          wrap: said('wrap') !== 'none',
          turned: vert === 'vert270' ? 'up' as const : vert === 'vert' || vert === 'eaVert' ? 'down' as const : undefined,
          grows: fits?.n === 'a:spAutoFit' || undefined,
        });
      }
      if (item.fill || item.edge || item.pic || item.words || item.said) out.push(strip(item));
    }
    return out;
  }

  async ground(at: Node | undefined, on: Place): Promise<Pick<Slide, 'fill' | 'pic'> | null> {
    const bg = down(at, 'p:cSld', 'p:bg');
    if (!bg) return null;
    const pr = kid(bg, 'p:bgPr');
    if (pr) {
      const pic = await this.parts.pic(on.rels.get(down(pr, 'a:blipFill', 'a:blip')?.a['r:embed'] ?? '')?.to);
      return pic ? { pic } : { fill: this.fill(pr, on) ?? undefined };
    }
    return { fill: this.colour(kid(bg, 'p:bgRef'), on) };
  }
}

/** A look that comes from the shape or the table, under what the words say for themselves. */
function recolour(p: Para, under: Look, body: Node | undefined): Para {
  const said = kids(body, 'a:p').some((x) => x.c.some((r) => kid(kid(r, 'a:rPr'), 'a:solidFill')));
  if (said && !under.bold) return p;
  const over = (l: Look | undefined): Look | undefined => ({ ...l, ...(under.colour && !said ? { colour: under.colour } : {}), ...(under.bold && l?.bold === undefined ? { bold: true } : {}) });
  return { ...p, look: over(p.look), bits: p.bits.map((b) => ('text' in b ? { ...b, look: over(b.look) } : b)), ...(p.marker ? { marker: { ...p.marker, look: over(p.marker.look) } } : {}) };
}
const placeholder = (s: Node): Node | undefined => kid(s.c[0] && kid(s.c[0], 'p:nvPr'), 'p:ph');

const said = (at: Node | undefined): string => (at ? (at.n === 'a:t' ? at.t : at.n === 'a:p' ? `${at.c.map(said).join('')}\n` : at.c.map(said).join('')) : '');
const MOST = 400;

export async function slidePages(buf: Buffer): Promise<OfficePreview> {
  const parts = new Parts(buf);
  const main = 'ppt/presentation.xml';
  const show = await parts.xml(main);
  if (!show) throw new Error('Not a presentation.');
  const rels = await parts.rels(main);
  const themes = new Map<string, Theme>();
  const known = new Map<string, Node | undefined>();
  const get = async (name: string | undefined) => { if (name && !known.has(name)) known.set(name, await parts.xml(name)); return name ? known.get(name) : undefined; };
  const size = kid(show, 'p:sldSz')?.a ?? {};
  const tables = await get('ppt/tableStyles.xml');
  const slides: Slide[] = [];
  let left = 40_000;
  for (const ref of kids(kid(show, 'p:sldIdLst'), 'p:sldId').slice(0, MOST)) {
    const name = rels.get(ref.a['r:id'])?.to;
    const slide = await parts.xml(name ?? '');
    if (!name || !slide) continue;
    const own = await parts.rels(name);
    const to = (r: Map<string, { type: string; to: string }>, type: string) => [...r.values()].find((x) => x.type === type)?.to;
    const layoutName = to(own, 'slideLayout');
    const layoutRels = layoutName ? await parts.rels(layoutName) : new Map();
    const masterName = to(layoutRels, 'slideMaster');
    const masterRels = masterName ? await parts.rels(masterName) : new Map();
    const themeName = to(masterRels, 'theme') ?? 'ppt/theme/theme1.xml';
    if (!themes.has(themeName)) themes.set(themeName, readTheme(await get(themeName)));
    const [layout, master] = [await get(layoutName), await get(masterName)];
    const map = kid(master, 'p:clrMap')?.a ?? {};
    const over = (at: Node | undefined) => down(at, 'p:clrMapOvr', 'a:overrideClrMapping')?.a;
    const tree = (at: Node | undefined) => down(at, 'p:cSld', 'p:spTree');
    const r = new Reader(parts, themes.get(themeName)!, show);
    r.left = left;
    const masterTree = tree(master) && { ...tree(master)!, c: [...tree(master)!.c, ...kids(master, 'p:txStyles')] };
    const on: Place = { rels: own, map: over(slide) ?? over(layout) ?? map, layout: tree(layout), master: masterTree };
    const items: Item[] = [];
    if (slide.a.showMasterSp !== '0') {
      if (layout?.a.showMasterSp !== '0') items.push(...(await r.items(tree(master), { ...on, rels: masterRels }, asIs, false, tables)));
      items.push(...(await r.items(tree(layout), { ...on, rels: layoutRels }, asIs, false, tables)));
    }
    items.push(...(await r.items(tree(slide), on, asIs, true, tables)));
    left = r.left;
    const ground = (await r.ground(slide, on)) ?? (await r.ground(layout, { ...on, rels: layoutRels })) ?? (await r.ground(master, { ...on, rels: masterRels })) ?? {};
    const notes = await parts.xml(to(own, 'notesSlide') ?? '');
    const spoken = (tree(notes)?.c ?? []).filter((s) => placeholder(s)?.a.type === 'body').map((s) => said(kid(s, 'p:txBody'))).join('\n').trim();
    slides.push({ name: `Slide ${slides.length + 1}`, ...ground, items, notes: spoken });
    if (left <= 0) break;
  }
  return { kind: 'slides', w: emu(size.cx) || 960, h: emu(size.cy) || 540, slides, pics: parts.pics };
}
