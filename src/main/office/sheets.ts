// An Excel file sheet by sheet: its cells with their words, figures and looks, its widths and heights, and what is kept in
// sight at the top. Hidden sheets, rows and columns stay hidden.

import type { CellLook, Edge, Edges, Grid, OfficePreview } from '../../shared/office-preview';
import { decodeXml } from '../doc-text';
import { chartOf } from './chart';
import { BUILT_IN, figured } from './figures';
import { down, EMU, find, flag, fontName, hex, kid, kids, num, Parts, readTheme, readXml, shaded, type Node, type Theme } from './xml';

const strip = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };
const ROWS = 20_000;
const CELLS = 400_000;
const COLS = 512;

const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];
/** "BC12" as a column and a row, both from nought. */
function at(ref: string | undefined): [number, number] | null {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref ?? '');
  return m && [[...m[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, Number(m[2]) - 1];
}
const range = (ref: string | undefined): [number, number, number, number] | null => {
  const [a, b] = (ref ?? '').split(':').map(at);
  return a ? [a[0], a[1], (b ?? a)[0], (b ?? a)[1]] : null;
};

const NAMES = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
const OLD = '000000 ffffff ff0000 00ff00 0000ff ffff00 ff00ff 00ffff 000000 ffffff ff0000 00ff00 0000ff ffff00 ff00ff 00ffff 800000 008000 000080 808000 800080 008080 c0c0c0 808080 9999ff 993366 ffffcc ccffff 660066 ff8080 0066cc ccccff 000080 ff00ff ffff00 00ffff 800080 800000 008080 0000ff 00ccff ccffff ccffcc ffff99 99ccff ff99cc cc99ff ffcc99 3366ff 33cccc 99cc00 ffcc00 ff9900 ff6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ');

function colour(n: Node | undefined, theme: Theme): string | undefined {
  if (!n) return undefined;
  const c = n.a.rgb ? hex(n.a.rgb.slice(-6)) : n.a.theme !== undefined ? theme.colours[NAMES[Number(n.a.theme)]] : n.a.indexed !== undefined && OLD[Number(n.a.indexed)] ? `#${OLD[Number(n.a.indexed)]}` : undefined;
  const tint = num(n.a.tint);
  return c && tint ? shaded(c, tint) : c;
}
function edge(n: Node | undefined, theme: Theme): Edge | undefined {
  const s = n?.a.style;
  if (!s || s === 'none') return undefined;
  return { w: /thick/.test(s) ? 2 : /medium|double/i.test(s) ? 1.5 : 0.75, colour: colour(kid(n, 'color'), theme) ?? '#000000', style: s === 'double' ? 'double' : /dash/i.test(s) ? 'dashed' : /dot|hair/i.test(s) ? 'dotted' : 'solid' };
}

/** The looks its cells can have, and how each reads a number. */
function readLooks(styles: Node | undefined, theme: Theme): { looks: CellLook[]; codes: string[] } {
  const own = new Map(kids(kid(styles, 'numFmts'), 'numFmt').map((f) => [Number(f.a.numFmtId), f.a.formatCode ?? '']));
  const fonts = kids(kid(styles, 'fonts'), 'font').map((f) => {
    const on = (n: string) => { const k = kid(f, n); return k ? flag(k.a.val) || undefined : undefined; };
    return strip({ font: fontName(kid(f, 'name')?.a.val), size: num(kid(f, 'sz')?.a.val), bold: on('b'), italic: on('i'), under: kid(f, 'u') && kid(f, 'u')!.a.val !== 'none' ? true : undefined, strike: on('strike'), colour: colour(kid(f, 'color'), theme) });
  });
  const fills = kids(kid(styles, 'fills'), 'fill').map((f) => { const p = kid(f, 'patternFill'); return p && p.a.patternType !== 'none' && p.a.patternType !== 'gray125' ? colour(kid(p, 'fgColor'), theme) : colour(find(kid(f, 'gradientFill'), 'color'), theme); });
  const edges = kids(kid(styles, 'borders'), 'border').map((b) => strip({ top: edge(kid(b, 'top'), theme), right: edge(kid(b, 'right') ?? kid(b, 'end'), theme), bottom: edge(kid(b, 'bottom'), theme), left: edge(kid(b, 'left') ?? kid(b, 'start'), theme) }) as Edges);
  const xfs = kids(kid(styles, 'cellXfs'), 'xf');
  return {
    codes: xfs.map((x) => own.get(Number(x.a.numFmtId)) ?? BUILT_IN[Number(x.a.numFmtId)] ?? 'General'),
    looks: xfs.map((x) => {
      const al = kid(x, 'alignment')?.a ?? {};
      const e = edges[Number(x.a.borderId)];
      return strip({
        ...fonts[Number(x.a.fontId)],
        fill: fills[Number(x.a.fillId)],
        edges: e && Object.keys(e).length ? e : undefined,
        align: /^center/.test(al.horizontal ?? '') ? 'center' as const : al.horizontal === 'right' ? 'right' as const : /left|fill|justify/.test(al.horizontal ?? '') ? 'left' as const : undefined,
        at: al.vertical === 'top' ? 'top' as const : /center|justify|distributed/.test(al.vertical ?? '') ? 'middle' as const : undefined,
        wrap: al.wrapText === '1' || al.wrapText === 'true' || undefined,
        indent: num(al.indent) || undefined,
      });
    }),
  };
}

export async function sheetPages(buf: Buffer): Promise<OfficePreview> {
  const parts = new Parts(buf);
  const main = parts.names(/^xl\/workbook\.xml$/)[0] ?? 'xl/workbook.xml';
  const book = await parts.xml(main);
  if (!book) throw new Error('Not a workbook.');
  const rels = await parts.rels(main);
  const of = (type: string) => [...rels.values()].find((r) => r.type === type)?.to;
  const theme = readTheme(await parts.xml(of('theme') ?? 'xl/theme/theme1.xml'));
  const { looks, codes } = readLooks(await parts.xml(of('styles') ?? 'xl/styles.xml'), theme);
  const shared = kids(await parts.xml(of('sharedStrings') ?? 'xl/sharedStrings.xml'), 'si').map((si) => si.c.map((c) => (c.n === 't' ? c.t : c.n === 'r' ? (kid(c, 't')?.t ?? '') : '')).join(''));
  const from1904 = flag(kid(book, 'workbookPr')?.a.date1904 ?? '0');
  const sheets: Grid[] = [];
  let left = CELLS;
  for (const s of kids(kid(book, 'sheets'), 'sheet')) {
    if (/hidden/i.test(s.a.state ?? '')) continue;
    const name = rels.get(s.a['r:id'])?.to;
    if (!name || !/(?:work|chart)sheets\//.test(name)) continue;
    const raw = (await parts.text(name))?.replace(/<(\/?)x:/g, '<$1');
    if (raw === undefined) continue;
    const from = raw.indexOf('<sheetData');
    const to = raw.lastIndexOf('</sheetData>');
    // Its cells are read as they go by: a tree of a big sheet would be many times its size.
    const rest = readXml(from < 0 ? raw : `${raw.slice(0, from)}${to < 0 ? raw.slice(raw.indexOf('>', from) + 1) : raw.slice(to + 12)}`);
    const view = down(rest, 'sheetViews', 'sheetView');
    const pane = kid(view, 'pane');
    const base = kid(rest, 'sheetFormatPr')?.a;
    const width = (chars: number) => Math.max(0, chars * 7 + 5) * 0.75;
    const usual = width(num(base?.defaultColWidth) ?? 8.43 + 0.71);
    const cols: number[] = [];
    for (const c of kids(kid(rest, 'cols'), 'col')) for (let i = Number(c.a.min) - 1; i < Math.min(Number(c.a.max), COLS); i++) cols[i] = flag(c.a.hidden ?? '0') ? 0 : c.a.width ? width(Number(c.a.width)) : usual;
    const merges = new Map<string, [number, number]>();
    const under = new Set<string>();
    for (const m of kids(kid(rest, 'mergeCells'), 'mergeCell')) {
      const r = range(m.a.ref);
      if (!r || (r[2] - r[0] + 1) * (r[3] - r[1] + 1) > 20_000) continue;
      merges.set(`${r[0]} ${r[1]}`, [r[2] - r[0] + 1, r[3] - r[1] + 1]);
      for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) if (x !== r[0] || y !== r[1]) under.add(`${x} ${y}`);
    }
    const grid: Grid = { name: s.a.name ?? '', cols: [], rows: [], frozen: pane && /frozen/i.test(pane.a.state ?? '') ? Math.min(20, num(pane.a.ySplit) ?? 0) : 0, lines: from >= 0 && view?.a.showGridLines !== '0', more: false, pics: [] };
    let row = -1, last = -1, wide = 0, lastSaid = -1;
    for (const m of raw.slice(from < 0 ? raw.length : from, to < 0 ? raw.length : to).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      row = (num(attr(m[1], 'r')) ?? row + 2) - 1;
      // Rows with nothing in them are left out of the file, and still take their place on the page.
      for (let gap = last + 1; gap < Math.min(row, last + 200); gap++) grid.rows.push({ r: gap, cells: [] });
      last = row;
      if (flag(attr(m[1], 'hidden') ?? '0')) continue;
      if (grid.rows.length >= ROWS || left <= 0) { grid.more = true; break; }
      const cells: Grid['rows'][number]['cells'] = [];
      let c = -1;
      for (const x of (m[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        c = at(attr(x[1], 'r'))?.[0] ?? c + 1;
        if (c >= COLS || cols[c] === 0 || under.has(`${c} ${row}`)) continue;
        const style = Number(attr(x[1], 's') ?? 0);
        const t = attr(x[1], 't');
        const v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(x[2] ?? '')?.[1];
        let text = '', figure = false, ink: string | undefined;
        if (t === 's') text = v === undefined ? '' : (shared[Number(v)] ?? '');
        else if (t === 'inlineStr') text = decodeXml([...(x[2] ?? '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((k) => k[1]).join(''));
        else if (t === 'b') text = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
        else if (v !== undefined) {
          const n = t === 'd' ? NaN : Number(v);
          if (t === 'str' || t === 'e' || !Number.isFinite(n)) text = decodeXml(v);
          else ({ text, colour: ink } = figured(n, codes[style] ?? 'General', from1904)), (figure = true);
        }
        const l = looks[style];
        const span = merges.get(`${c} ${row}`);
        if (!text.trim() && !l?.fill && !l?.edges && !span) continue;
        left--;
        if (text.trim()) (wide = Math.max(wide, c + (span?.[0] ?? 1))), (lastSaid = grid.rows.length);
        cells.push(strip({ c, text: text.trim() ? text : '', s: style, figure: figure || undefined, colour: ink, across: span && span[0] > 1 ? span[0] : undefined, down: span && span[1] > 1 ? span[1] : undefined }));
      }
      const high = num(attr(m[1], 'ht'));
      grid.rows.push(strip({ r: row, h: high, cells }));
    }
    const drawn = kid(rest, 'drawing')?.a['r:id'];
    const draws = drawn ? (await parts.rels(name)).get(drawn)?.to : undefined;
    let deep = -1;
    if (draws) {
      const own = await parts.rels(draws);
      const tall = new Map(grid.rows.map((r) => [r.r, r.h]));
      const usually = num(base?.defaultRowHeight) ?? 15;
      const across = (c: number) => cols[c] ?? usual;
      const down = (r: number) => tall.get(r) ?? usually;
      /** How far it is from the start of one column or row to somewhere in another. */
      const far = (a: number, b: number, each: (i: number) => number) => { let sum = 0; for (let i = a; i < Math.min(b, a + 2000); i++) sum += each(i); return sum; };
      const ends = (a: number, off: number, by: number, each: (i: number) => number) => { let [i, room] = [a, off + by]; while (room > each(i) + 1 && i < a + 2000) room -= each(i++); return i; };
      for (const a of (await parts.xml(draws))?.c ?? []) {
        const [f, t] = [kid(a, 'xdr:from'), kid(a, 'xdr:to')];
        const [pic, frame] = [kid(a, 'xdr:pic'), kid(a, 'xdr:graphicFrame')];
        const n = (at: Node | undefined, k: string) => Number(kid(at, k)?.t ?? 0) || 0;
        const [c, r, x, y] = [n(f, 'xdr:col'), n(f, 'xdr:row'), n(f, 'xdr:colOff') / EMU, n(f, 'xdr:rowOff') / EMU];
        const size = (kid(a, 'xdr:ext') ?? (t && frame ? undefined : find(kid(pic, 'xdr:spPr'), 'a:ext')))?.a;
        const w = size ? Number(size.cx) / EMU : t ? far(c, n(t, 'xdr:col'), across) - x + n(t, 'xdr:colOff') / EMU : 0;
        const h = size ? Number(size.cy) / EMU : t ? far(r, n(t, 'xdr:row'), down) - y + n(t, 'xdr:rowOff') / EMU : 0;
        if (!(w > 0) || !(h > 0)) continue;
        const about = (kid(kid(pic, 'xdr:nvPicPr') ?? kid(frame, 'xdr:nvGraphicFramePr'), 'xdr:cNvPr')?.a.descr ?? '').trim();
        const chart = frame && find(frame, 'c:chart') ? await chartOf(parts, own.get(find(frame, 'c:chart')!.a['r:id'])?.to, w, h, theme, '#ffffff') : undefined;
        const got = chart?.pic ?? (await parts.pic(own.get(find(pic, 'a:blip')?.a['r:embed'] ?? '')?.to));
        if (!got) continue;
        grid.pics.push(strip({ pic: got, c, r, x, y, w, h, alt: about || chart?.alt }));
        wide = Math.min(COLS, Math.max(wide, ends(c, x, w, across) + 1));
        deep = Math.max(deep, ends(r, y, h, down));
      }
    }
    // What is coloured in beyond the last words and the last picture is only paper.
    while (grid.rows.length > lastSaid + 1 && grid.rows[grid.rows.length - 1].r > deep) grid.rows.pop();
    for (let r = (grid.rows[grid.rows.length - 1]?.r ?? -1) + 1; r <= deep && !grid.more; r++) grid.rows.push({ r, cells: [] });
    grid.cols = Array.from({ length: wide }, (_, i) => cols[i] ?? usual);
    for (const r of grid.rows) r.cells = r.cells.filter((c) => c.c < wide);
    sheets.push(grid);
    if (left <= 0) break;
  }
  return { kind: 'sheets', sheets, looks, pics: parts.pics };
}
