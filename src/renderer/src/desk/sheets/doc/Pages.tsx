// A Word file, or a plain one, as pages. Its paragraphs are laid out once, out of sight, at their printed size; the pages
// are cut between their lines and rows, and shown larger or smaller without the words ever moving.

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Block, Section, Table } from '../../../../../shared/office-preview';
import { markRanges, searchWords } from '../../../state/fileSearch';
import { None, Wait } from '../../kit/parts';
import { Leaves } from './Frame';
import { Blocks, Count, ParaView, PT, saidIn, TableView, useTextBlocks } from './words';

/** One page: which blocks are on it, from where to where down the length of them all, and what stands above and below. */
interface Cut { s: number; from: number; to: number; y0: number; y1: number; shift: number; top: number; heads?: number; headH: number; first: boolean }
/** What must stay on one page: a line or two of a paragraph, a row of a table. */
interface Piece { block: number; top: number; end: number; fresh?: boolean; keep?: boolean; headH: number; el: Element }

const rowsOfWords = (el: Element): [number, number][] => {
  const r = document.createRange();
  r.selectNodeContents(el);
  const out: [number, number][] = [];
  for (const b of [...r.getClientRects()].filter((b) => b.width > 0 && b.height > 0).sort((a, b) => a.top - b.top)) {
    const last = out[out.length - 1];
    if (last && b.top < last[1] - 0.35 * Math.min(b.height, last[1] - last[0])) last[1] = Math.max(last[1], b.bottom);
    else out.push([b.top, b.bottom]);
  }
  return out;
};

const headRows = (t: Table) => { const n = t.rows.findIndex((r) => !r.head); return n < 0 ? 0 : n; };

function piecesOf(flow: Element, blocks: readonly Block[]): Piece[] {
  const zero = flow.getBoundingClientRect().top;
  const out: Piece[] = [];
  [...flow.children].forEach((el, i) => {
    const b = blocks[i];
    const inner = el.firstElementChild!.getBoundingClientRect();
    if (b.kind === 't') {
      const rows = [...el.querySelector('table')!.rows];
      const heads = headRows(b);
      const headH = heads && heads < 6 ? rows[heads - 1].getBoundingClientRect().bottom - inner.top : 0;
      let until = -1, open: Piece | null = null;
      rows.forEach((r, n) => {
        const at = r.getBoundingClientRect();
        // A cell that reaches down over the next rows holds them together with this one.
        if (open && n <= until) open.end = at.bottom - zero;
        else out.push((open = { block: i, top: at.top - zero, end: at.bottom - zero, headH: n >= heads && n > 0 ? headH : 0, keep: n < heads || undefined, el: r }));
        for (const c of r.cells) until = Math.max(until, n + c.rowSpan - 1);
        if (at.bottom - open.top - zero > 900) until = n;
      });
      return;
    }
    const whole: Piece = { block: i, top: inner.top - zero, end: inner.bottom - zero, fresh: b.fresh, keep: b.keep, headH: 0, el };
    const lines = inner.height > 60 ? rowsOfWords(el.firstElementChild!) : [];
    if (lines.length < 4) return void out.push(whole);
    // Never one line of a paragraph by itself at the foot of a page or the top of the next.
    const cuts = lines.slice(2, -1).map((l, n) => (lines[n + 1][1] + l[0]) / 2 - zero);
    cuts.forEach((y, n) => out.push({ ...whole, top: n ? cuts[n - 1] : whole.top, end: y, fresh: n ? undefined : b.fresh, keep: undefined }));
    out.push({ ...whole, top: cuts[cuts.length - 1], fresh: undefined });
  });
  return out;
}

/** Where a row taller than a page can be cut without cutting a line of words. */
function between(el: Element, zero: number, from: number, to: number): number {
  let y = to;
  const all = [...el.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].flatMap(rowsOfWords);
  for (let turn = 0; turn < 40; turn++) {
    const hit = all.find(([a, b]) => a - zero < y - 0.5 && b - zero > y + 0.5);
    if (!hit) break;
    y = hit[0] - zero - 1;
  }
  return y > from + 40 ? y : to;
}

export function cutPages(root: Element, sections: readonly Section[]): Cut[] {
  const out: Cut[] = [];
  sections.forEach((sec, s) => {
    const el = root.children[s];
    const flow = el.querySelector(':scope > [data-flow]')!;
    const zero = flow.getBoundingClientRect().top;
    const tall = (name: string) => el.querySelector<HTMLElement>(`:scope > [data-${name}]`)?.offsetHeight ?? 0;
    const { paper } = sec;
    const roomOf = (first: boolean) => {
      const [h, f] = first && sec.firstHead ? [tall('first-head'), tall('first-foot')] : [tall('head'), tall('foot')];
      const top = Math.max(paper.top * PT, h ? paper.head * PT + h : 0);
      return { top, room: Math.max(120, paper.h * PT - top - Math.max(paper.bottom * PT, f ? paper.foot * PT + f : 0)) };
    };
    const tops = [...flow.children].map((c) => c.getBoundingClientRect().top - zero);
    const all = piecesOf(flow, sec.blocks);
    let first = true, { top, room } = roomOf(true);
    const close = (a: number, b: number, y0: number, y1: number) => {
      const from = all[a].block;
      const starts = y0 >= all[a].top - 0.01 && (a === 0 || all[a - 1].block !== from);
      out.push({ s, from, to: all[b].block, y0, y1, shift: y0 - tops[from], top, headH: starts ? 0 : all[a].headH, heads: !starts && all[a].headH ? from : undefined, first });
      if (first) (first = false), ({ top, room } = roomOf(false));
    };
    if (!all.length) out.push({ s, from: 0, to: -1, y0: 0, y1: 0, shift: 0, top, headH: 0, first: true });
    for (let a = 0, y0 = all[0]?.top ?? 0; a < all.length; ) {
      const headH = a > 0 && all[a - 1].block === all[a].block ? all[a].headH : 0;
      let b = a;
      while (b < all.length && all[b].end - y0 + headH <= room + 0.5 && (b === a || !all[b].fresh)) b++;
      if (b === a) {
        // Taller than a page by itself: cut between its lines.
        const y = between(all[a].el, zero, y0, y0 + room - headH);
        close(a, a, y0, y);
        y0 = y;
        if (all[a].end - y0 < 1) (a++, (y0 = all[a]?.top ?? 0));
        continue;
      }
      // A heading goes over with what it heads.
      if (b < all.length && !all[b].fresh) { let k = b; while (k > a && all[k - 1].keep) k--; if (k > a) b = k; }
      close(a, b - 1, y0, all[b - 1].end);
      a = b;
      y0 = all[a]?.top ?? 0;
    }
  });
  return out;
}

const width = (s: Section) => Math.max(80, (s.paper.w - s.paper.left - s.paper.right) * PT);
const One = ({ b }: { b: Block }) => (b.kind === 'p' ? <ParaView p={b} /> : <TableView t={b} />);

function Laid({ sections, onCut }: { sections: readonly Section[]; onCut(c: Cut[]): void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let live = true;
    const cut = () => live && box.current && onCut(cutPages(box.current, sections));
    // The fonts of this PC are there already; one still being read would move every line after it.
    if (document.fonts.status === 'loaded') cut();
    else void document.fonts.ready.then(cut);
    return () => void (live = false);
  }, [sections]);
  return (
    <div className="rd-laid" aria-hidden="true" inert>
      <div ref={box} className="rd-doc">
        {sections.map((s, i) => (
          <div key={i} style={{ width: width(s) }}>
            {([['head', s.head], ['foot', s.foot], ['first-head', s.firstHead], ['first-foot', s.firstFoot]] as const).map(([n, of]) => !!of?.length && <div key={n} {...{ [`data-${n}`]: '' }} className="rd-flow"><Blocks of={of} /></div>)}
            <div data-flow className="rd-flow">{s.blocks.map((b, n) => <One key={n} b={b} />)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Sheet({ s, c, page, pages, scale }: { s: Section; c: Cut; page: number; pages: number; scale: number }) {
  const { paper } = s;
  const [head, foot] = c.first && s.firstHead ? [s.firstHead, s.firstFoot ?? []] : [s.head, s.foot];
  const table = c.heads === undefined ? null : (s.blocks[c.heads] as Table);
  const count = useMemo(() => ({ page, pages }), [page, pages]);
  const side = { left: paper.left * PT, width: width(s) };
  return (
    <Count value={count}>
      <div className="rd-doc" data-lint="quiet" style={{ width: paper.w * PT, height: paper.h * PT, transform: `scale(${scale})` }}>
        {head.length > 0 && <div className="rd-flow" style={{ ...side, top: paper.head * PT }}><Blocks of={head} /></div>}
        <div className="rd-flow" style={{ ...side, top: c.top }}>
          {table && <TableView t={table} rows={table.rows.slice(0, headRows(table))} />}
          <div className="rd-clip" style={{ height: c.y1 - c.y0 + 1 }}>
            <div style={{ marginTop: -c.shift }}>{s.blocks.slice(c.from, c.to + 1).map((b, n) => <One key={c.from + n} b={b} />)}</div>
          </div>
        </div>
        {foot.length > 0 && <div className="rd-flow" style={{ ...side, bottom: paper.foot * PT }}><Blocks of={foot} /></div>}
      </div>
    </Count>
  );
}

export function Pages({ id, sections, cut, find, own }: { id: string; sections: readonly Section[]; cut?: boolean; find?: string; own?: boolean }) {
  const [cuts, setCuts] = useState<Cut[]>();
  const onCut = useCallback((c: Cut[]) => setCuts(c), []);
  const of = useMemo(() => cuts?.map((c) => ({ w: sections[c.s].paper.w * PT, h: sections[c.s].paper.h * PT })) ?? [], [cuts]);
  const start = useMemo(() => {
    const words = searchWords(find ?? '');
    if (!cuts || !words.length) return 0;
    for (const [s, sec] of sections.entries()) {
      const b = sec.blocks.findIndex((x) => markRanges(saidIn(x), words).length);
      if (b >= 0) return Math.max(0, cuts.findIndex((c) => c.s === s && c.from <= b && c.to >= b));
    }
    return 0;
  }, [cuts, find]);
  if (!sections.some((s) => s.blocks.length)) return <div className="d-fill d-page"><None title="There is nothing in it to read." /></div>;
  return (
    <>
      {!cuts && <><Laid sections={sections} onCut={onCut} /><Wait name="Laying out its pages" /></>}
      {cuts && <Leaves id={id} of={of} own={own} start={start} find={find} draw={(i, k) => <Sheet s={sections[cuts[i].s]} c={cuts[i]} page={i + 1} pages={cuts.length} scale={k} />} under={cut ? (i) => i === cuts.length - 1 && <p className="rd-under">That is the start of it. The rest is in the file.</p> : undefined} />}
    </>
  );
}

const PAPER = { w: 595.3, h: 841.9, top: 48, right: 48, bottom: 48, left: 48, head: 24, foot: 24 };
/** Words without a look of their own, on pages in the colours of the app. */
export function TextPages({ id, text, cut, find }: { id: string; text: string; cut?: boolean; find?: string }) {
  const got = useTextBlocks(text);
  const sections = useMemo((): Section[] => [{ paper: PAPER, blocks: got.blocks, head: [], foot: [] }], [got]);
  return <Pages id={id} sections={sections} cut={cut || got.cut} find={find} own />;
}
