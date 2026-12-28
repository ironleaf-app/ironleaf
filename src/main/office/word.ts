// A Word file as its pages are laid out: its paper, headers and footers, and each paragraph and table with the look its
// styles, its list and its own settings give it. What was struck out by tracked changes stays out.

import type { Bit, Block, Cell, Edge, Edges, Look, OfficePreview, Paper, Para, Place, Section, Table } from '../../shared/office-preview';
import { chartOf } from './chart';
import { down, EMU, find, flag, fontName, hex, kid, kids, num, Parts, readTheme, shaded, type Node, type Theme } from './xml';

const MOST = 6000;
const TW = 20;
const tw = (v: string | undefined): number | undefined => { const n = num(v); return n === undefined ? undefined : n / TW; };

const MARKS: Record<string, string> = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };
/** Letters of the symbol fonts, as the marks they draw. */
const SYMBOL: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0xd8: '➢', 0xfc: '✓', 0x76: '❖', 0xa8: '□', 0x6f: '□', 0x6e: '■', 0x71: '❑', 0x75: '◆', 0xe0: '→', 0xf0: '⇨', 0x2d: '–', 0xfe: '☑', 0xfb: '✗', 0x9f: '•', 0x6c: '●' };
export const unsymbol = (text: string, font: string | undefined): string =>
  [...text].map((ch) => {
    const code = ch.codePointAt(0)!;
    if (code >= 0xf000 && code <= 0xf0ff) return SYMBOL[code - 0xf000] ?? '•';
    return /symbol|wingdings|webdings/i.test(font ?? '') ? (SYMBOL[code] ?? ch) : font && /^courier/i.test(font) && ch === 'o' ? '○' : ch;
  }).join('');

const strip = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };

/** Word knows its own headings by their names, whether or not a file says their level. */
const headed = (name: string | undefined): { level?: number } => { const n = /^heading ([1-9])$/i.exec(name ?? '')?.[1]; return n ? { level: Number(n) } : {}; };
type ParaLook = Omit<Para, 'kind' | 'bits' | 'marker' | 'look'> & { list?: { id: string; level: number }; tight?: boolean };
interface Style { based?: string; para: ParaLook; look: Look; node: Node; table: boolean }

function edge(at: Node | undefined): Edge | null | undefined {
  const v = at?.a['w:val'];
  if (!v) return undefined;
  if (/^(nil|none)$/.test(v)) return null;
  return { w: Math.max(0.5, (num(at!.a['w:sz']) ?? 4) / 8), colour: hex(at!.a['w:color']) ?? '#000000', style: /dash/i.test(v) ? 'dashed' : /dot/i.test(v) ? 'dotted' : v === 'double' ? 'double' : 'solid' };
}
type Borders = Partial<Record<'top' | 'right' | 'bottom' | 'left' | 'insideH' | 'insideV', Edge | null>>;
const borders = (at: Node | undefined): Borders =>
  strip({ top: edge(kid(at, 'w:top')), left: edge(kid(at, 'w:left') ?? kid(at, 'w:start')), bottom: edge(kid(at, 'w:bottom')), right: edge(kid(at, 'w:right') ?? kid(at, 'w:end')), insideH: edge(kid(at, 'w:insideH')), insideV: edge(kid(at, 'w:insideV')) });

class Reader {
  styles = new Map<string, Style>();
  base: { para: ParaLook; look: Look } = { para: {}, look: {} };
  normal?: string;
  lists = new Map<string, Map<number, { fmt: string; text: string; start: number; para: ParaLook; look: Look; after: string }>>();
  counts = new Map<string, number[]>();
  listOf = new Map<string, string>();
  rels = new Map<string, { type: string; to: string }>();
  left = MOST;
  /** Whether the space after a paragraph is added to the space before the next: older files say so, and otherwise the
   *  larger of the two stands between them. */
  adds = false;
  constructor(readonly parts: Parts, readonly theme: Theme) {}

  colour(at: Node | undefined): string | undefined {
    const plain = hex(at?.a['w:val'] ?? at?.a['w:fill']);
    if (plain) return plain;
    const name = at?.a['w:themeColor'] ?? at?.a['w:themeFill'];
    if (!name) return undefined;
    const c = this.theme.colours[({ text1: 'dk1', dark1: 'dk1', background1: 'lt1', light1: 'lt1', text2: 'dk2', dark2: 'dk2', background2: 'lt2', light2: 'lt2', hyperlink: 'hlink' } as Record<string, string>)[name] ?? name];
    const lighter = at?.a['w:themeTint'] ?? at?.a['w:themeFillTint'];
    const darker = at?.a['w:themeShade'] ?? at?.a['w:themeFillShade'];
    return c && (lighter ? shaded(c, 1 - parseInt(lighter, 16) / 255) : darker ? shaded(c, parseInt(darker, 16) / 255 - 1) : c);
  }

  look(at: Node | undefined): Look {
    if (!at) return {};
    const on = (n: string) => { const k = kid(at, n); return k ? flag(k.a['w:val']) : undefined; };
    const fonts = kid(at, 'w:rFonts')?.a;
    const themed = fonts?.['w:asciiTheme'] ?? fonts?.['w:hAnsiTheme'];
    const size = num(kid(at, 'w:sz')?.a['w:val']);
    const u = kid(at, 'w:u');
    const raise = kid(at, 'w:vertAlign')?.a['w:val'];
    const shade = kid(at, 'w:shd');
    return strip({
      font: themed ? (/^major/.test(themed) ? this.theme.major : this.theme.minor) : fontName(fonts?.['w:ascii'] ?? fonts?.['w:hAnsi']),
      size: size && size / 2,
      bold: on('w:b'),
      italic: on('w:i'),
      under: u ? flag(u.a['w:val']) : undefined,
      strike: on('w:strike') ?? on('w:dstrike'),
      colour: this.colour(kid(at, 'w:color')),
      mark: MARKS[kid(at, 'w:highlight')?.a['w:val'] ?? ''] ?? this.colour(shade),
      raise: raise === 'superscript' ? 'up' : raise === 'subscript' ? 'down' : undefined,
      caps: on('w:caps') ? 'all' : on('w:smallCaps') ? 'small' : undefined,
      apart: tw(kid(at, 'w:spacing')?.a['w:val']),
    } as Look);
  }

  para(at: Node | undefined): ParaLook {
    if (!at) return {};
    const space = kid(at, 'w:spacing')?.a ?? {};
    const ind = kid(at, 'w:ind')?.a ?? {};
    const jc = kid(at, 'w:jc')?.a['w:val'];
    const list = kid(at, 'w:numPr');
    const rule = space['w:lineRule'];
    const line = num(space['w:line']);
    const level = num(kid(at, 'w:outlineLvl')?.a['w:val']);
    const b = borders(kid(at, 'w:pBdr'));
    const edges = strip({ top: b.top ?? undefined, right: b.right ?? undefined, bottom: b.bottom ?? undefined, left: b.left ?? undefined }) as Edges;
    const on = (n: string) => { const k = kid(at, n); return k ? flag(k.a['w:val']) : undefined; };
    const hang = tw(ind['w:hanging']);
    return strip({
      align: jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'justify' : jc ? 'left' : undefined,
      before: tw(space['w:before']),
      after: tw(space['w:after']),
      // One of the three takes the place of the others that a style said.
      line: line && (rule === 'exact' ? line / TW : rule === 'atLeast' ? 1 : line / 240),
      exact: line ? rule === 'exact' : undefined,
      least: line ? (rule === 'atLeast' ? line / TW : 0) : undefined,
      left: tw(ind['w:left'] ?? ind['w:start']),
      right: tw(ind['w:right'] ?? ind['w:end']),
      first: hang !== undefined ? -hang : tw(ind['w:firstLine']),
      level: level !== undefined && level < 9 ? level + 1 : undefined,
      fill: this.colour(kid(at, 'w:shd')),
      edges: Object.keys(edges).length ? edges : undefined,
      tabs: kid(at, 'w:tabs') ? kids(kid(at, 'w:tabs'), 'w:tab').filter((t) => t.a['w:val'] !== 'clear').map((t) => ({ at: tw(t.a['w:pos']) ?? 0, to: /right|end|decimal/.test(t.a['w:val']) ? 'right' as const : t.a['w:val'] === 'center' ? 'center' as const : 'left' as const, dots: /dot|hyphen|underscore/i.test(t.a['w:leader'] ?? '') || undefined })) : undefined,
      fresh: on('w:pageBreakBefore'),
      keep: on('w:keepNext'),
      tight: on('w:contextualSpacing'),
      list: list && kid(list, 'w:numId') ? { id: kid(list, 'w:numId')!.a['w:val'], level: num(kid(list, 'w:ilvl')?.a['w:val']) ?? 0 } : undefined,
    } as ParaLook);
  }

  readStyles(at: Node | undefined): void {
    this.base = { para: this.para(down(at, 'w:docDefaults', 'w:pPrDefault', 'w:pPr')), look: this.look(down(at, 'w:docDefaults', 'w:rPrDefault', 'w:rPr')) };
    for (const s of kids(at, 'w:style')) {
      const id = s.a['w:styleId'];
      if (!id) continue;
      const kind = s.a['w:type'];
      if (kind === 'paragraph' && s.a['w:default'] && flag(s.a['w:default'])) this.normal = id;
      this.styles.set(id, { based: kid(s, 'w:basedOn')?.a['w:val'], para: { ...headed(kid(s, 'w:name')?.a['w:val']), ...this.para(kid(s, 'w:pPr')) }, look: this.look(kid(s, 'w:rPr')), node: s, table: kind === 'table' });
    }
  }
  /** A style and what it is based on, the furthest first. */
  chain(id: string | undefined): Style[] {
    const out: Style[] = [];
    for (let s = id ? this.styles.get(id) : undefined; s && out.length < 12 && !out.includes(s); s = s.based ? this.styles.get(s.based) : undefined) out.unshift(s);
    return out;
  }

  readLists(at: Node | undefined): void {
    const shapes = new Map(kids(at, 'w:abstractNum').map((a) => [a.a['w:abstractNumId'], a]));
    const levelsOf = (from: Node | undefined) => new Map(kids(from, 'w:lvl').map((l) => {
      const look = this.look(kid(l, 'w:rPr'));
      return [num(l.a['w:ilvl']) ?? 0, { fmt: kid(l, 'w:numFmt')?.a['w:val'] ?? 'decimal', text: unsymbol(kid(l, 'w:lvlText')?.a['w:val'] ?? '', look.font), start: num(kid(l, 'w:start')?.a['w:val']) ?? 1, para: this.para(kid(l, 'w:pPr')), look, after: kid(l, 'w:suff')?.a['w:val'] ?? 'tab' }] as const;
    }));
    for (const n of kids(at, 'w:num')) {
      const shape = kid(n, 'w:abstractNumId')?.a['w:val'] ?? '';
      const levels = levelsOf(shapes.get(shape));
      let own = false;
      for (const o of kids(n, 'w:lvlOverride')) {
        const i = num(o.a['w:ilvl']) ?? 0;
        const start = num(kid(o, 'w:startOverride')?.a['w:val']);
        const whole = levelsOf(o).get(i);
        if (whole) levels.set(i, whole);
        if (start !== undefined && levels.has(i)) (own = true), levels.set(i, { ...levels.get(i)!, start });
      }
      this.lists.set(n.a['w:numId'], levels);
      // Lists of one shape count on from each other unless one says where it starts.
      this.listOf.set(n.a['w:numId'], own ? `own ${n.a['w:numId']}` : shape);
    }
  }
  /** The number or mark of the next paragraph in a list, and its place. */
  next(list: { id: string; level: number }): { marker: string; look: Look; para: ParaLook } | null {
    const levels = this.lists.get(list.id);
    const at = levels?.get(list.level);
    if (!levels || !at) return null;
    const key = this.listOf.get(list.id)!;
    const counts = this.counts.get(key) ?? [];
    this.counts.set(key, counts);
    counts[list.level] = (counts[list.level] ?? at.start - 1) + 1;
    counts.length = list.level + 1;
    const said = at.fmt === 'bullet' ? at.text : at.fmt === 'none' ? '' : at.text.replace(/%(\d)/g, (_, d) => {
      const i = Number(d) - 1;
      return written(counts[i] ?? levels.get(i)?.start ?? 1, levels.get(i)?.fmt ?? 'decimal');
    });
    return { marker: said, look: at.look, para: at.para };
  }

  /** Pictures and boxes of words among the words. */
  async drawing(at: Node): Promise<Bit | null> {
    const frame = kid(at, 'wp:inline') ?? kid(at, 'wp:anchor');
    const size = kid(frame, 'wp:extent')?.a;
    const w = (num(size?.cx) ?? 0) / EMU;
    const h = (num(size?.cy) ?? 0) / EMU;
    if (!frame || !w || !h) return null;
    let place: Place | undefined;
    if (frame.n === 'wp:anchor') {
      const [px, py] = [kid(frame, 'wp:positionH'), kid(frame, 'wp:positionV')];
      const from = (v: string | undefined) => (v === 'page' ? 'page' as const : v === 'margin' || v === 'leftMargin' || v === 'topMargin' ? 'margin' as const : 'here' as const);
      const to = kid(px, 'wp:align')?.t.trim();
      const lift = kid(py, 'wp:align')?.t.trim();
      place = strip({ x: (num(kid(px, 'wp:posOffset')?.t) ?? 0) / EMU, y: (num(kid(py, 'wp:posOffset')?.t) ?? 0) / EMU, from: from(px?.a.relativeFrom), fromY: lift === 'top' ? from(py?.a.relativeFrom) : from(py?.a.relativeFrom), to: to === 'right' || to === 'center' || to === 'left' ? to : undefined, behind: frame.a.behindDoc === '1' || undefined }) as Place;
    }
    const words = find(frame, 'w:txbxContent');
    const look = find(frame, 'wps:spPr');
    if (words) {
      const line = kid(look, 'a:ln');
      const ink = hex(down(line, 'a:solidFill', 'a:srgbClr')?.a.val);
      return strip({ box: await this.blocks(words.c), w, h, fill: hex(down(look, 'a:solidFill', 'a:srgbClr')?.a.val), edge: line && !kid(line, 'a:noFill') ? { w: (num(line.a.w) ?? 9525) / EMU, colour: ink ?? '#000000', style: 'solid' as const } : undefined, at: place });
    }
    const blip = find(frame, 'a:blip');
    if (!blip) {
      const data = find(frame, 'a:graphicData');
      const about = kid(frame, 'wp:docPr')?.a.descr;
      if (!kid(data, 'c:chart')) return /chart|diagram/.test(data?.a.uri ?? '') ? { text: `(${about || (/chart/.test(data!.a.uri) ? 'A chart' : 'A diagram')}, not shown here)` } : null;
      const chart = await chartOf(this.parts, this.rels.get(kid(data, 'c:chart')!.a['r:id'])?.to, w, h, this.theme);
      return chart.pic ? strip({ pic: chart.pic, w, h, alt: about || chart.alt, at: place }) : { text: `(${about || chart.alt})` };
    }
    const pic = await this.parts.pic(this.rels.get(blip.a['r:embed'])?.to);
    const alt = kid(frame, 'wp:docPr')?.a.descr;
    const cut = find(frame, 'a:srcRect')?.a;
    const crop = cut && (['l', 't', 'r', 'b'].map((k) => (num(cut[k]) ?? 0) / 100000) as [number, number, number, number]);
    return pic ? strip({ pic, w, h, alt, crop: crop?.some(Boolean) ? crop : undefined, at: place }) : { text: `(${alt || 'A picture'}, not shown here)` };
  }

  async bits(from: Node[], look: Look, out: Bit[], field: { stack: { said: string; words: boolean }[] }, link = false): Promise<void> {
    for (const c of from) {
      if (c.n === 'w:r') {
        const pr = kid(c, 'w:rPr');
        const named = this.chain(kid(pr, 'w:rStyle')?.a['w:val']);
        const l: Look = Object.assign({}, look, ...named.map((s) => s.look), this.look(pr));
        if (kid(pr, 'w:vanish') && flag(kid(pr, 'w:vanish')!.a['w:val'])) continue;
        for (const x of c.c) {
          const f = field.stack[field.stack.length - 1];
          if (x.n === 'w:fldChar') {
            const t = x.a['w:fldCharType'];
            if (t === 'begin') field.stack.push({ said: '', words: false });
            else if (t === 'separate' && f) {
              f.words = true;
              const count = counts(f.said);
              if (count) out.push({ count, look: l });
            } else if (t === 'end') {
              const done = field.stack.pop();
              if (done && !done.words && counts(done.said)) out.push({ count: counts(done.said)!, look: l });
            }
          } else if (x.n === 'w:instrText') { if (f) f.said += x.t; }
          // A page number's own words are the ones Word last counted: the page's own are said instead.
          else if (field.stack.some((s) => !s.words || counts(s.said))) continue;
          else if (x.n === 'w:t') { if (x.t) out.push(strip({ text: unsymbol(x.t, l.font), look: l, link: link || undefined })); }
          else if (x.n === 'w:sym') out.push({ text: unsymbol(String.fromCodePoint(parseInt(x.a['w:char'] ?? '2022', 16) || 0x2022), x.a['w:font']), look: l });
          else if (x.n === 'w:tab') out.push({ tab: true });
          else if (x.n === 'w:noBreakHyphen') out.push({ text: '\u2011', look: l });
          else if (x.n === 'w:br' || x.n === 'w:cr') out.push(x.a['w:type'] === 'page' ? { text: '\f' } : { br: true });
          else if (x.n === 'w:drawing') { const d = await this.drawing(x); if (d) out.push(d); }
          else if (x.n === 'mc:AlternateContent') { const d = find(kid(x, 'mc:Choice'), 'w:drawing'); const b = d && (await this.drawing(d)); if (b) out.push(b); }
        }
      } else if (c.n === 'w:hyperlink') await this.bits(c.c, look, out, field, true);
      else if (c.n === 'w:fldSimple') {
        const count = counts(c.a['w:instr'] ?? '');
        if (count) out.push({ count, look: Object.assign({}, look, this.look(kid(kid(c, 'w:r'), 'w:rPr'))) });
        else await this.bits(c.c, look, out, field, link);
      } else if (c.n === 'w:sdt') await this.bits(kid(c, 'w:sdtContent')?.c ?? [], look, out, field, link);
      else if (/^w:(ins|smartTag|moveTo)$/.test(c.n)) await this.bits(c.c, look, out, field, link);
      else if (c.n === 'm:oMath' || c.n === 'm:oMathPara') { const t = words(c); if (t) out.push({ text: t, look: { ...look, italic: true } }); }
    }
  }

  async paragraph(at: Node, over: { para: ParaLook; look: Look }[]): Promise<Para[]> {
    this.left--;
    const pr = kid(at, 'w:pPr');
    const id = kid(pr, 'w:pStyle')?.a['w:val'] ?? this.normal;
    const chain = this.chain(id);
    const own = this.para(pr);
    const styled: ParaLook = Object.assign({}, this.base.para, ...over.map((o) => o.para), ...chain.map((s) => s.para));
    const list = own.list ?? styled.list;
    const numbered = list && list.id !== '0' ? this.next(list) : null;
    const { list: _l, tight, ...p } = Object.assign({}, styled, numbered?.para, own.list || !numbered ? {} : pick(styled, ['left', 'first']), own) as ParaLook;
    // Where a list comes from the paragraph's own style, that style's indent is the one it keeps.
    const look: Look = Object.assign({}, this.base.look, ...over.map((o) => o.look), ...chain.map((s) => s.look));
    const bits: Bit[] = [];
    await this.bits(at.c, look, bits, { stack: [] });
    const mark = numbered?.marker ? { text: numbered.marker, look: strip({ ...look, ...this.look(kid(pr, 'w:rPr')), under: undefined, ...numbered.look, font: /symbol|wingdings|courier/i.test(numbered.look.font ?? '') ? look.font : numbered.look.font ?? look.font }) } : undefined;
    const whole = (b: Bit[], first: boolean, last: boolean): Para => strip({ kind: 'p' as const, ...p, look: strip({ ...look, ...this.look(kid(pr, 'w:rPr')) }), bits: b, marker: first ? mark : undefined, before: first ? p.before : 0, after: last ? p.after : 0, fresh: first ? p.fresh : true, style: tight ? id ?? '' : undefined }) as Para;
    // A page break among the words begins the rest of the paragraph on a new page.
    const cut = bits.findIndex((b) => 'text' in b && b.text === '\f');
    if (cut < 0) return [whole(bits, true, true)];
    const parts: Bit[][] = [[]];
    for (const b of bits) if ('text' in b && b.text === '\f') parts.push([]); else parts[parts.length - 1].push(b);
    return parts.map((b, i) => whole(b, i === 0, i === parts.length - 1));
  }

  async table(at: Node, over: { para: ParaLook; look: Look }[]): Promise<Table> {
    const pr = kid(at, 'w:tblPr');
    const styles = this.chain(kid(pr, 'w:tblStyle')?.a['w:val']);
    const prs = [...styles.map((s) => kid(s.node, 'w:tblPr')), pr];
    const edges: Borders = Object.assign({}, ...prs.map((x) => borders(kid(x, 'w:tblBorders'))));
    const pad = Object.assign({ top: 0, left: 5.4, bottom: 0, right: 5.4 }, ...prs.map((x) => sides(kid(x, 'w:tblCellMar'))));
    const asked = kid(pr, 'w:tblLook')?.a ?? {};
    const bitmap = parseInt(asked['w:val'] ?? '0', 16) || 0;
    const wants = (name: string, bit: number) => (asked[name] !== undefined ? flag(asked[name]) : !!(bitmap & bit));
    const rows = rowsOf(at);
    const cols = kids(kid(at, 'w:tblGrid'), 'w:gridCol').map((g) => tw(g.a['w:w']) ?? 0);
    const special = (which: string) => styles.flatMap((s) => kids(s.node, 'w:tblStylePr').filter((x) => x.a['w:type'] === which));
    const out: Table = { kind: 't', cols, rows: [] };
    const open: (Cell | null)[] = [];
    const banded = !wants('w:noHBand', 0x200);
    for (const [ri, tr] of rows.entries()) {
      const trPr = kid(tr, 'w:trPr');
      const cells: Cell[] = [];
      let col = num(kid(trPr, 'w:gridBefore')?.a['w:val']) ?? 0;
      if (col) cells.push({ blocks: [], across: col });
      const list = cellsOf(tr);
      for (const [ci, tc] of list.entries()) {
        const tcPr = kid(tc, 'w:tcPr');
        const across = Math.max(1, num(kid(tcPr, 'w:gridSpan')?.a['w:val']) ?? 1);
        const merge = kid(tcPr, 'w:vMerge');
        if (merge && merge.a['w:val'] !== 'restart') {
          const top = open[col];
          if (top) { top.down = (top.down ?? 1) + 1; const last = borders(kid(tcPr, 'w:tcBorders')).bottom; if (last) top.edges = { ...top.edges, bottom: last }; }
          col += across;
          continue;
        }
        const head = wants('w:firstRow', 0x20) && ri === 0;
        const which = [
          ...(banded && !head ? [((ri - (wants('w:firstRow', 0x20) ? 1 : 0)) % 2 ? 'band2Horz' : 'band1Horz')] : []),
          ...(wants('w:firstColumn', 0x80) && ci === 0 ? ['firstCol'] : []),
          ...(wants('w:lastColumn', 0x100) && ci === list.length - 1 ? ['lastCol'] : []),
          ...(wants('w:lastRow', 0x40) && ri === rows.length - 1 ? ['lastRow'] : []),
          ...(head ? ['firstRow'] : []),
        ].flatMap(special);
        const shaped = which.map((x) => kid(x, 'w:tcPr'));
        const own = Object.assign({}, ...shaped.map((x) => borders(kid(x, 'w:tcBorders'))), borders(kid(tcPr, 'w:tcBorders'))) as Borders;
        const side = (k: 'top' | 'right' | 'bottom' | 'left', outer: boolean): Edge | undefined => (own[k] !== undefined ? own[k] : outer ? edges[k] : edges[k === 'top' || k === 'bottom' ? 'insideH' : 'insideV']) ?? undefined;
        const fill = [...styles.map((s) => kid(s.node, 'w:tcPr')), ...shaped, tcPr].reduce<string | undefined>((f, x) => { const s = kid(x, 'w:shd'); return s ? this.colour({ ...s, a: { 'w:fill': s.a['w:fill'], 'w:themeFill': s.a['w:themeFill'], 'w:themeFillTint': s.a['w:themeFillTint'], 'w:themeFillShade': s.a['w:themeFillShade'] } as Record<string, string> }) : f; }, undefined);
        const at2 = kid(tcPr, 'w:vAlign')?.a['w:val'] ?? shaped.map((x) => kid(x, 'w:vAlign')?.a['w:val']).filter(Boolean).pop();
        const p = { ...pad, ...sides(kid(tcPr, 'w:tcMar')) };
        const looks = [...over, ...styles.map((s) => ({ para: s.para, look: s.look })), ...which.map((x) => ({ para: this.para(kid(x, 'w:pPr')), look: this.look(kid(x, 'w:rPr')) }))];
        const cell: Cell = strip({
          blocks: await this.blocks(tc.c, looks),
          across: across > 1 ? across : undefined,
          fill,
          edges: strip({ top: side('top', ri === 0), right: side('right', ci === list.length - 1), bottom: side('bottom', ri === rows.length - 1), left: side('left', ci === 0) }) as Edges,
          pad: [p.top, p.right, p.bottom, p.left] as [number, number, number, number],
          at: at2 === 'center' ? 'middle' as const : at2 === 'bottom' ? 'bottom' as const : undefined,
          turned: /btLr|tbRl/.test(kid(tcPr, 'w:textDirection')?.a['w:val'] ?? '') || undefined,
        });
        cells.push(cell);
        for (let k = 0; k < across; k++) open[col + k] = k ? null : cell;
        col += across;
      }
      const high = kid(trPr, 'w:trHeight')?.a;
      const repeats = kid(trPr, 'w:tblHeader');
      out.rows.push(strip({ cells, h: tw(high?.['w:val']), exact: high?.['w:hRule'] === 'exact' || undefined, head: repeats && flag(repeats.a['w:val']) ? true : undefined }));
      while (cols.length < col) cols.push(cols.length ? cols[cols.length - 1] : 72);
    }
    const jc = kid(pr, 'w:jc')?.a['w:val'];
    if (jc === 'center') out.align = 'center'; else if (jc === 'right' || jc === 'end') out.align = 'right';
    // Word hangs a table's edge out by its cells' own margin, so its words line up with the paragraphs'.
    out.left = tw(kid(pr, 'w:tblInd')?.a['w:w']) ?? 0;
    return out;
  }

  async blocks(from: Node[], over: { para: ParaLook; look: Look }[] = []): Promise<Block[]> {
    const out: Block[] = [];
    for (const c of from) {
      if (this.left <= 0) break;
      if (c.n === 'w:p') out.push(...(await this.paragraph(c, over)));
      else if (c.n === 'w:tbl') out.push(await this.table(c, over));
      else if (c.n === 'w:sdt') out.push(...(await this.blocks(kid(c, 'w:sdtContent')?.c ?? [], over)));
      else if (/^w:(ins|customXml|moveTo)$/.test(c.n)) out.push(...(await this.blocks(c.c, over)));
    }
    return settle(out, this.adds);
  }
}

/** Paragraphs of one style that ask for it stand close together, and the space between two is given once. */
function settle(blocks: Block[], adds: boolean): Block[] {
  const styleOf = (b: Block | undefined) => (b?.kind === 'p' ? (b as Para & { style?: string }).style : undefined);
  const styles = blocks.map(styleOf);
  let above = 0;
  return blocks.map((b, i) => {
    if (b.kind !== 'p') return (above = 0), b;
    const { style, ...p } = b as Para & { style?: string };
    const before = style !== undefined && styles[i - 1] === style ? 0 : (p.before ?? 0);
    const after = style !== undefined && styles[i + 1] === style ? 0 : (p.after ?? 0);
    const out = { ...p, before: adds ? before : Math.max(0, before - above), after };
    above = after;
    return out;
  });
}

const pick = <T extends object, K extends keyof T>(o: T, keys: K[]): Partial<T> => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) as unknown as Partial<T>;
const sides = (at: Node | undefined) => strip({ top: tw(kid(at, 'w:top')?.a['w:w']), left: tw((kid(at, 'w:left') ?? kid(at, 'w:start'))?.a['w:w']), bottom: tw(kid(at, 'w:bottom')?.a['w:w']), right: tw((kid(at, 'w:right') ?? kid(at, 'w:end'))?.a['w:w']) });
const unwrapped = (at: Node, name: string): Node[] => at.c.flatMap((c) => (c.n === name ? [c] : c.n === 'w:sdt' ? unwrapped(kid(c, 'w:sdtContent') ?? c, name) : /^w:(ins|customXml)$/.test(c.n) ? unwrapped(c, name) : []));
const rowsOf = (at: Node) => unwrapped(at, 'w:tr');
const cellsOf = (at: Node) => unwrapped(at, 'w:tc');
const words = (at: Node): string => (at.n === 'm:t' ? at.t : at.c.map(words).join(''));
const counts = (said: string): 'page' | 'pages' | undefined => (/^\s*PAGE\b/i.test(said) ? 'page' : /^\s*(NUMPAGES|SECTIONPAGES)\b/i.test(said) ? 'pages' : undefined);

export function written(n: number, fmt: string): string {
  if (/letter/i.test(fmt)) { const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1); return /upper/i.test(fmt) ? s.toUpperCase() : s; }
  if (/roman/i.test(fmt)) {
    let s = '';
    for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const) while (n >= v) (s += r), (n -= v);
    return /upper/i.test(fmt) ? s.toUpperCase() : s;
  }
  return fmt === 'decimalZero' && n < 10 ? `0${n}` : String(n);
}

const LETTER: Paper = { w: 595.3, h: 841.9, top: 72, right: 72, bottom: 72, left: 72, head: 36, foot: 36 };
export async function wordPages(buf: Buffer): Promise<OfficePreview> {
  const parts = new Parts(buf);
  const main = 'word/document.xml';
  const doc = await parts.xml(main);
  const body = kid(doc, 'w:body');
  if (!body) throw new Error('Not a Word document.');
  const rels = await parts.rels(main);
  const part = (type: string) => [...rels.values()].find((r) => r.type === type)?.to ?? `word/${type === 'numbering' ? 'numbering' : type}.xml`;
  const r = new Reader(parts, readTheme(await parts.xml([...rels.values()].find((x) => x.type === 'theme')?.to ?? 'word/theme/theme1.xml')));
  r.adds = !!down(await parts.xml('word/settings.xml'), 'w:compat', 'w:doNotUseHTMLParagraphAutoSpacing');
  r.readStyles(await parts.xml(part('styles')));
  r.readLists(await parts.xml(part('numbering')));
  r.rels = rels;
  const sections: Section[] = [];
  let kept: Record<string, Block[]> = {};
  const close = async (from: Node[], pr: Node | undefined) => {
    r.rels = rels;
    const size = kid(pr, 'w:pgSz')?.a ?? {};
    const mar = kid(pr, 'w:pgMar')?.a ?? {};
    const get = (a: Record<string, string>, k: string, d: number) => Math.abs(tw(a[`w:${k}`]) ?? d);
    const paper: Paper = { w: get(size, 'w', LETTER.w), h: get(size, 'h', LETTER.h), top: get(mar, 'top', 72), right: get(mar, 'right', 72), bottom: get(mar, 'bottom', 72), left: get(mar, 'left', 72), head: get(mar, 'header', 36), foot: get(mar, 'footer', 36) };
    const blocks = await r.blocks(from);
    const own: Record<string, Block[]> = { ...kept };
    for (const ref of pr?.c ?? []) {
      const which = ref.n === 'w:headerReference' ? 'head' : ref.n === 'w:footerReference' ? 'foot' : '';
      const to = rels.get(ref.a['r:id'])?.to;
      if (!which || !to) continue;
      r.rels = await parts.rels(to);
      own[`${which} ${ref.a['w:type'] ?? 'default'}`] = await r.blocks((await parts.xml(to))?.c ?? []);
    }
    r.rels = rels;
    kept = own;
    const first = kid(pr, 'w:titlePg') && flag(kid(pr, 'w:titlePg')!.a['w:val']);
    const on = kid(pr, 'w:type')?.a['w:val'] === 'continuous' && sections.length ? sections[sections.length - 1] : null;
    // A section that carries on down the same page, on the same paper, is more of the one before it.
    if (on && on.paper.w === paper.w && on.paper.h === paper.h) on.blocks.push(...blocks);
    else sections.push({ paper, blocks, head: own['head default'] ?? [], foot: own['foot default'] ?? [], ...(first ? { firstHead: own['head first'] ?? [], firstFoot: own['foot first'] ?? [] } : {}) });
  };
  let run: Node[] = [];
  for (const c of body.c) {
    if (c.n === 'w:sectPr') continue;
    run.push(c);
    const ends = c.n === 'w:p' ? down(c, 'w:pPr', 'w:sectPr') : undefined;
    if (ends) (await close(run, ends)), (run = []);
  }
  await close(run, kid(body, 'w:sectPr'));
  return { kind: 'word', sections, cut: r.left <= 0, pics: parts.pics };
}
