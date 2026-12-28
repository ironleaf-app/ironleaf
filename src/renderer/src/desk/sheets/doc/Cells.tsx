// The sheets of a workbook, or a table kept as plain text, ruled across the whole page: only the rows near what is being
// looked at are drawn, so one of many thousands opens as quickly as a small one.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { CellLook, Grid, GridCell, OfficePreview, Pictures } from '../../../../../shared/office-preview';
import { markRanges, searchWords } from '../../../state/fileSearch';
import { None } from '../../kit/parts';
import { HeadTools, SizeTools, useFoundMarks, useRoom, useSize, useSizeKeys } from './Frame';
import { dark, face, lines, looks as styled, PT, ruler, usePics } from './words';

type Book = Extract<OfficePreview, { kind: 'sheets' }>;
const PAD = 5;
const ROW = 20;
const TOP = 24;
const SOME = 400;

const letter = (c: number): string => (c < 26 ? '' : letter(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
const sizeOf = (l?: CellLook) => (l?.size ?? 11) * PT;
const wide = (text: string, l?: CellLook) => ruler(`${l?.italic ? 'italic ' : ''}${l?.bold ? '700 ' : ''}${sizeOf(l)}px ${face(l?.font)}`).measureText(text).width;
const isCode = (word: string): boolean => word.length > 40 && !/^https?:/.test(word);
/** How tall its words stand in a column this wide, its lines broken between its words as the page breaks them. */
function tall(text: string, l: CellLook | undefined, room: number): number {
  const size = sizeOf(l);
  const wide1 = Math.max(20, room);
  let n = 0;
  for (const part of text.split('\n')) {
    n++;
    if (part.length * size * 0.45 < wide1 * 0.7) continue;
    let x = 0;
    for (const word of part.split(/\S{41,}/.test(part) ? /(?<=\s)/ : /(?<=[\s-])/)) {
      const w = wide(word, l);
      if (x && x + wide(word.trimEnd(), l) > wide1) (n++, (x = 0));
      // A word longer than the column goes on over as many lines as it needs.
      // A code nobody reads (forty letters and no space) has two lines at most; the whole of it is its title.
      if (w > wide1) { const more = Math.min(isCode(word) ? 1 : 1e6, Math.floor(w / wide1)); n += more; x = w - more * wide1; } else x += w;
    }
  }
  return n * size * 1.25 + 4;
}

interface Laid { x: number[]; y: number[]; scale: number; until: Map<GridCell, number>; reach: { n: number; to: number; c: GridCell }[]; gutter: number; own?: boolean }

/** Its columns and rows at 100%, made wide enough for their figures, and then to fill the page they are on. */
function lay(g: Grid, looks: readonly CellLook[], room: number, size: number | 'fit', own?: boolean): Laid {
  const gutter = Math.max(34, String((g.rows[g.rows.length - 1]?.r ?? 0) + 1).length * 8 + 16);
  const w = g.cols.map((c) => c * PT);
  const wants = w.map(() => 0);
  const words = w.map(() => false);
  for (const r of g.rows.slice(0, SOME)) for (const [i, c] of r.cells.entries()) {
    if (!c.text || c.across || !w[c.c]) continue;
    const l = looks[c.s];
    if (c.figure) w[c.c] = Math.max(w[c.c], wide(c.text, l) + 2 * PAD + 3);
    else {
      words[c.c] = true;
      if (!l?.wrap) {
        const need = wide(c.text, l) + 2 * PAD + 3 + (l?.indent ?? 0) * 10;
        // Words with empty cells beside them run on over those, and their column can stay as it is.
        const next = need > w[c.c] ? (r.cells.slice(i + 1).find((k) => k.text)?.c ?? w.length) : 0;
        if (next <= c.c + 1 || need > w.slice(c.c, next).reduce((n, x) => n + x, 0)) wants[c.c] = Math.max(wants[c.c], Math.min(520, need));
      }
      else wants[c.c] = Math.max(wants[c.c], Math.min(420, wide(c.text, l) + 2 * PAD + 3));
    }
  }
  const sum = () => w.reduce((n, x) => n + x, 0) + gutter;
  let scale = size === 'fit' ? 1 : size;
  if (size === 'fit' && room > 0) {
    // A plain table has no widths of its own: its long columns give way until the whole of it is on the page.
    if (own && sum() > room / 0.9) {
      const gives = w.map((x, i) => (words[i] ? Math.max(0, x - 180) : 0));
      const all = gives.reduce((n, x) => n + x, 0);
      const by = Math.min(1, (sum() - room / 0.9) / Math.max(1, all));
      for (const i of w.keys()) w[i] -= gives[i] * by;
    }
    let left = room - sum();
    if (left < 0) scale = Math.max(0.8, room / sum());
    else {
      // First to the columns whose words are cut short, then everything a little larger, then a share to every column.
      for (const i of w.keys()) if (wants[i] > w[i] && left > 0) { const more = Math.min(left, wants[i] - w[i]); w[i] += more; left -= more; }
      // Charts and pictures keep their shape, so a sheet that has some grows whole before its columns are spread.
      scale = Math.min(g.pics.length ? 1.6 : 1.25, Math.max(1, room / sum()));
      left = room / scale - sum();
      const takes = w.map((x, i) => (x && words[i] ? x : 0));
      const all = takes.reduce((n, x) => n + x, 0);
      const share = all > 0 ? takes : w;
      const total = share.reduce((n, x) => n + x, 0);
      if (left > 0 && total > 0) for (const i of w.keys()) w[i] += (left * share[i]) / total;
    }
  }
  const x = [0];
  for (const c of w) x.push(x[x.length - 1] + c);
  const y = [0];
  const until = new Map<GridCell, number>();
  const spans: { n: number; c: GridCell }[] = [];
  g.rows.forEach((r, n) => {
    let h = r.h === undefined ? ROW : r.h * PT;
    r.cells.forEach((c, i) => {
      if (c.down) spans.push({ n, c });
      if (!c.text) return;
      const l = looks[c.s];
      const own = (x[Math.min(g.cols.length, c.c + (c.across ?? 1))] ?? 0) - x[c.c] - 2 * PAD - (l?.indent ?? 0) * 10;
      if ((l?.wrap || c.text.includes('\n')) && !c.down) h = Math.max(h, Math.min(1200, tall(c.text, l, own)));
      else if (r.h === undefined) h = Math.max(h, sizeOf(l) * 1.3 + 2);
      if (l?.wrap || c.figure || c.across) return;
      // Words too long for their cell run on over the empty ones beside it.
      const next = r.cells.slice(i + 1).find((k) => k.text)?.c ?? g.cols.length;
      if (next > c.c + 1) until.set(c, x[next]);
    });
    y.push(y[n] + h);
  });
  const rowAt = new Map(g.rows.map((r, n) => [r.r, n]));
  const reach = spans.map(({ n, c }) => {
    let to = n;
    for (let r = g.rows[n].r; r < g.rows[n].r + c.down!; r++) to = rowAt.get(r) ?? to;
    return { n, to, c };
  });
  return { x, y, scale, until, reach, gutter, own };
}

function CellView({ c, l, at, h }: { c: GridCell; l?: CellLook; at: Laid; h: number }) {
  const left = at.x[c.c];
  const right = at.x[Math.min(at.x.length - 1, c.c + (c.across ?? 1))];
  const side = l?.align ?? (c.figure ? 'right' : 'left');
  const run = side === 'left' ? at.until.get(c) : undefined;
  const e = l?.edges;
  const st: CSSProperties = { left: at.gutter + left - 1, width: right - left + 1, height: h + 1, background: l?.fill, ...lines(e), justifyContent: side === 'right' ? 'end' : side === 'center' ? 'center' : undefined, alignItems: l?.at === 'top' || at.own ? 'start' : l?.at === 'middle' ? 'center' : 'end', color: dark(l?.fill) ? '#ffffff' : undefined };
  return (
    <span role="cell" className="rd-one" title={isCode(c.text) && !c.text.includes(' ') ? c.text : undefined} style={st} data-runs={run ? '' : undefined}>
      {c.text && <span style={{ ...styled(l), color: c.colour ?? l?.colour, whiteSpace: l?.wrap || c.text.includes('\n') ? 'pre-wrap' : 'pre', width: run ? run - left - PAD : undefined, textAlign: side, paddingInlineStart: l?.indent ? PAD + l.indent * 10 : undefined }}>{c.text}</span>}
    </span>
  );
}

/** A sheet with little on it goes on, ruled and empty, to the edges of the page, as it does in Excel. */
function goesOn(g: Grid, at: Laid, room: { w: number; h: number }): [Grid, Laid] {
  if (!g.lines || g.more || !room.w) return [g, at];
  const x = [...at.x], y = [...at.y], cols = [...g.cols], rows = [...g.rows];
  const last = rows[rows.length - 1]?.r ?? -1;
  while ((x[x.length - 1] + at.gutter + 96) * at.scale <= room.w) cols.push(96), x.push(x[x.length - 1] + 96);
  const h = at.own && y.length > 1 ? Math.min(28, y[y.length - 1] - y[y.length - 2]) : ROW;
  while ((TOP + y[y.length - 1] + h) * at.scale <= room.h) rows.push({ r: last + 1 + rows.length - g.rows.length, cells: [] }), y.push(y[y.length - 1] + h);
  return rows.length === g.rows.length && cols.length === g.cols.length ? [g, at] : [{ ...g, cols, rows }, { ...at, x, y }];
}

function Ruled({ id, g: whole, looks, pics, own, find }: { id: string; g: Grid; looks: readonly CellLook[]; pics?: Pictures; own?: boolean; find?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const room = useRoom(box);
  const urls = usePics(pics);
  const [size, setSize] = useSize(id);
  const [g, at] = useMemo(() => goesOn(whole, lay(whole, looks, room.w, size, own), room), [whole, looks, room.w, room.h, size, own]);
  useSizeKeys(box, at.scale, setSize);
  const [seen, setSeen] = useState([0, 60]);
  const count = g.rows.length;
  const frozen = Math.min(g.frozen ? g.rows.filter((r) => r.r < g.frozen).length : 0, count);
  const held = at.y[frozen] * at.scale < room.h * 0.5 ? frozen : 0;
  const look = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const find = (y: number) => { let lo = 0, hi = count; while (lo < hi) { const m = (lo + hi) >> 1; if (at.y[m + 1] < y) lo = m + 1; else hi = m; } return lo; };
    const a = Math.max(0, Math.floor((find(el.scrollTop / at.scale) - 12) / 12) * 12);
    const b = Math.min(count, Math.ceil((find((el.scrollTop + el.clientHeight) / at.scale) + 13) / 12) * 12);
    setSeen((s) => (s[0] === a && s[1] === b ? s : [a, b]));
  }, [at, count]);
  useLayoutEffect(look, [look, room.h]);
  useEffect(() => {
    const words = searchWords(find ?? '');
    const n = words.length ? g.rows.findIndex((r) => r.cells.some((c) => markRanges(c.text, words).length)) : -1;
    if (n > 0 && room.w) box.current!.scrollTop = Math.max(0, at.y[n] * at.scale - room.h * 0.3);
  }, [g, find, room.w > 0]);
  useFoundMarks(box, find);
  const total = at.x[at.x.length - 1] + at.gutter;
  const row = (n: number, base = 0) => {
    const r = g.rows[n];
    const h = at.y[n + 1] - at.y[n];
    return (
      <div key={n} role="row" className="rd-row" style={{ top: at.y[n] - base, height: h }}>
        <span className="rd-num" style={{ width: at.gutter }}>{r.r + 1}</span>
        {r.cells.map((c) => (c.down ? null : <CellView key={c.c} c={c} l={looks[c.s]} at={at} h={h} />))}
      </div>
    );
  };
  const spans = (from: number, to: number, base = 0) => at.reach.filter((m) => m.n < to && m.to >= from).map((m) => <div key={`${m.n} ${m.c.c}`} role="row" className="rd-row rd-over" style={{ top: at.y[m.n] - base, height: 0 }}><CellView c={m.c} l={looks[m.c.s]} at={at} h={at.y[m.to + 1] - at.y[m.n]} /></div>);
  const rules = g.lines && <div className="rd-rules" aria-hidden="true">{at.x.slice(1).map((x, i) => <i key={i} style={{ left: at.gutter + x - 1 }} />)}</div>;
  return (
    <>
      <HeadTools><SizeTools size={size} now={at.scale} set={setSize} fits="Fits the width" /></HeadTools>
      <div ref={box} className="rd-pdf rd-grid" data-own={own || undefined} role="region" aria-label={g.name || 'Its rows'} tabIndex={0} onScroll={look}>
        {room.w > 0 && (
          <div role="table" aria-label={g.name || 'Its rows'} aria-rowcount={whole.rows.length} className="rd-cells" data-lint="quiet" data-lines={g.lines || undefined} style={{ width: total, zoom: at.scale }}>
            <div className="rd-held" style={{ height: TOP + at.y[held] }}>
              <div className="rd-letters" style={{ height: TOP }}><span className="rd-num" style={{ width: at.gutter }} />{g.cols.map((_, i) => at.x[i + 1] > at.x[i] && <span key={i} style={{ left: at.gutter + at.x[i], width: at.x[i + 1] - at.x[i] }}>{letter(i)}</span>)}</div>
              {held > 0 && <div className="rd-rows" style={{ height: at.y[held] }}>{rules}{g.rows.slice(0, held).map((_, n) => row(n))}{spans(0, held)}</div>}
            </div>
            <div className="rd-rows" style={{ height: at.y[count] - at.y[held] }}>
              {rules}
              {Array.from({ length: Math.max(0, Math.min(seen[1], count) - Math.max(held, seen[0])) }, (_, i) => row(Math.max(held, seen[0]) + i, at.y[held]))}
              {spans(Math.max(held, seen[0]), seen[1], at.y[held]).filter((_, i, a) => a[i])}
              {g.pics.map((p, i) => {
                const n = g.rows.findIndex((r) => r.r >= p.r);
                const top = n < 0 ? at.y[count] : at.y[n];
                const src = urls.get(p.pic);
                return src && <img key={i} src={src} alt={p.alt ?? ''} draggable={false} style={{ left: at.gutter + (at.x[p.c] ?? total) + p.x * PT, top: top - at.y[held] + p.y * PT, width: p.w * PT, height: p.h * PT }} />;
              })}
            </div>
          </div>
        )}
        {g.more && <p className="rd-under">That is the start of it. The rest is in the file.</p>}
      </div>
    </>
  );
}

export function Sheets({ id, book, own, find }: { id: string; book: Pick<Book, 'sheets' | 'looks'> & { pics?: Pictures }; own?: boolean; find?: string }) {
  const sheets = book.sheets;
  const [at, setAt] = useState(() => {
    const words = searchWords(find ?? '');
    const has = words.length ? sheets.findIndex((g) => g.rows.some((r) => r.cells.some((c) => markRanges(c.text, words).length))) : -1;
    return has >= 0 ? has : Math.max(0, sheets.findIndex((g) => g.rows.length));
  });
  const g = sheets[at];
  if (!g) return <div className="d-fill d-page"><None title="There is nothing in it to read." /></div>;
  return (
    <div className="rd-book">
      {g.rows.length || g.pics.length ? <Ruled key={at} id={`${id}\n${at}`} g={g} looks={book.looks} pics={book.pics} own={own} find={find} /> : <div className="d-fill d-page"><None title={`There is nothing on ${g.name || 'this sheet'}.`} /></div>}
      {sheets.length > 1 && (
        <nav className="rd-tabs d-scroll" aria-label="Its sheets">
          {sheets.map((s, i) => <button key={i} type="button" aria-current={i === at || undefined} onClick={() => setAt(i)}>{s.name}</button>)}
        </nav>
      )}
    </div>
  );
}

const FIGURE = /^[($€£+-]*\d[\d,.\s%)]*$/;
/** A table kept as plain text: its first row its heads, a column of figures to the right. */
export function useTable(rows: readonly (readonly string[])[]): Pick<Book, 'sheets' | 'looks'> {
  return useMemo(() => {
    const size = 10.5, font = 'Segoe UI';
    const looks: CellLook[] = [{ font, size, wrap: true, at: 'middle' }, { font, size, bold: true, at: 'middle', wrap: true }, { font, size, bold: true, at: 'middle', align: 'right' }];
    const across = rows.reduce((n, r) => Math.max(n, r.length), 0);
    const body = rows.slice(1);
    const cols = Array.from({ length: across }, (_, c) => {
      const said = [rows[0], ...body.slice(0, SOME)].map((r) => r?.[c]?.trim() ?? '');
      return { figures: body.length > 0 && body.every((r) => !r[c]?.trim() || FIGURE.test(r[c].trim())), wide: Math.min(420, Math.max(52, ...said.map((t) => Math.max(...t.split('\n').map((l) => wide(l, looks[1]))) + 24))) };
    });
    return {
      looks,
      sheets: [{ name: '', cols: cols.map((c) => c.wide / PT), frozen: rows.length > 1 ? 1 : 0, lines: true, more: false, pics: [], rows: rows.map((r, n) => ({ r: n, h: 21, cells: r.map((t, c): GridCell => ({ c, text: t.trim(), s: n ? 0 : cols[c].figures ? 2 : 1, figure: cols[c].figures || undefined })).filter((c) => c.text) })) }],
    };
  }, [rows]);
}
