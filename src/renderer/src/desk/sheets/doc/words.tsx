// Words, lists, pictures and tables laid out the way a Word or PowerPoint file says, for its pages (Pages.tsx) and its
// slides (Slides.tsx). Everything is drawn from what the main process read (shared/office-preview.ts); nothing in a file
// is ever HTML here.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Bit, Block, Crop, Edge, Edges, Look, Para, Pictures, Table } from '../../../../../shared/office-preview';

/** Pixels to a point, at 100%. */
export const PT = 96 / 72;

/** The pictures of the file being shown, and which page of how many this is. */
export const Pics = createContext<ReadonlyMap<string, string>>(new Map());
export const Count = createContext({ page: 1, pages: 1 });

export function usePics(pics: Pictures | undefined): ReadonlyMap<string, string> {
  const [urls, setUrls] = useState<ReadonlyMap<string, string>>(() => new Map());
  useEffect(() => {
    const made = new Map(Object.entries(pics ?? {}).map(([name, p]) => [name, URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type }))]));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [pics]);
  return urls;
}

const SERIF = /times|cambria|georgia|garamond|book antiqua|palatino|century|constantia|baskerville|serif(?<!sans.serif)|minion|caslon/i;
const MONO = /courier|consolas|mono|lucida console|menlo/i;
/** Its font, and one like it where this PC hasn't got it. */
export const face = (font = 'Calibri'): string => `"${font}", ${MONO.test(font) ? 'Consolas, "Liberation Mono", monospace' : SERIF.test(font) ? '"Times New Roman", "Liberation Serif", serif' : /calibri|aptos/i.test(font) ? 'Calibri, Carlito, "Segoe UI", sans-serif' : '"Segoe UI", Arial, sans-serif'}`;

let pen: CanvasRenderingContext2D | null = null;
export const ruler = (font: string): CanvasRenderingContext2D => {
  pen ??= document.createElement('canvas').getContext('2d')!;
  if (pen.font !== font) pen.font = font;
  return pen;
};
const heights = new Map<string, number>();
/** How tall one line of a font is, for each pixel of its size: what "single spaced" means. */
function lineOf(font?: string): number {
  const f = face(font);
  let h = heights.get(f);
  if (!h) {
    const m = ruler(`100px ${f}`).measureText('Hg');
    heights.set(f, (h = Math.max(1, Math.min(2, (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100)) || 1.2));
  }
  return h;
}

export const dark = (fill?: string): boolean => {
  const m = /#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(fill ?? '');
  return !!m && 0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16) < 120;
};
const line = (e?: Edge) => (e ? `${Math.max(1, Math.round(e.w * PT))}px ${e.style} ${e.colour}` : undefined);
export const lines = (e?: Edges): CSSProperties => (e ? { borderTop: line(e.top), borderRight: line(e.right), borderBottom: line(e.bottom), borderLeft: line(e.left) } : {});

export function looks(l: Look = {}): CSSProperties {
  const size = l.size && l.size * PT * (l.raise ? 0.66 : 1);
  return {
    fontFamily: l.font && face(l.font),
    fontSize: size,
    fontWeight: l.bold === undefined ? undefined : l.bold ? 700 : 400,
    fontStyle: l.italic === undefined ? undefined : l.italic ? 'italic' : 'normal',
    textDecoration: l.under || l.strike ? `${l.under ? 'underline' : ''} ${l.strike ? 'line-through' : ''}`.trim() : undefined,
    color: l.colour,
    background: l.mark,
    verticalAlign: l.raise ? (l.raise === 'up' ? 'super' : 'sub') : undefined,
    textTransform: l.caps === 'all' ? 'uppercase' : undefined,
    fontVariantCaps: l.caps === 'small' ? 'small-caps' : undefined,
    letterSpacing: l.apart ? l.apart * PT : undefined,
  };
}

export function Photo({ pic, w, h, alt, crop, fill }: { pic: string; w: number; h: number; alt?: string; crop?: Crop; fill?: boolean }) {
  const src = useContext(Pics).get(pic);
  const [l, t, r, b] = crop ?? [0, 0, 0, 0];
  const [wide, high] = [Math.max(0.01, 1 - l - r), Math.max(0.01, 1 - t - b)];
  const box: CSSProperties = fill ? { width: '100%', height: '100%' } : { width: w * PT, maxWidth: '100%', aspectRatio: `${w} / ${h}` };
  return (
    <span className="rd-photo" style={box}>
      {src && <img src={src} alt={alt ?? ''} draggable={false} style={{ width: `${100 / wide}%`, height: `${100 / high}%`, left: `${(-l / wide) * 100}%`, top: `${(-t / high) * 100}%` }} />}
    </span>
  );
}

function BitView({ b }: { b: Bit }) {
  const count = useContext(Count);
  if ('text' in b) return <span style={looks(b.look)}>{b.text}</span>;
  if ('count' in b) return <span style={looks(b.look)}>{b.count === 'page' ? count.page : count.pages}</span>;
  if ('br' in b) return <br />;
  if ('tab' in b) return <span className="rd-tab">{'\u200b'}</span>;
  const side = b.at && (b.at.to === 'right' ? 'right' : b.at.to === 'left' || b.at.x < 40 ? 'left' : undefined);
  const stand: CSSProperties = b.at ? { float: side, display: side ? undefined : 'block', margin: side === 'right' ? '0 0 8px 12px' : side === 'left' ? '0 12px 8px 0' : '0 auto' } : {};
  if ('pic' in b) return <span className="rd-stand" style={stand}><Photo {...b} /></span>;
  return <span className="rd-stand" style={{ ...stand, display: side ? undefined : 'inline-block', width: b.w * PT, minHeight: b.h * PT, padding: '4px 8px', background: b.fill, border: line(b.edge), maxWidth: '100%', whiteSpace: 'normal', textIndent: 0 }}><Blocks of={b.box} /></span>;
}

const TAB = 36 * PT;
/** Each tab reaches the next stop, once the words before it are laid out. */
function useTabs(p: Para) {
  const ref = useRef<HTMLParagraphElement>(null);
  const has = p.bits.some((b) => 'tab' in b);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!has || !el) return;
    const left = (p.left ?? 0) * PT;
    const stops = (p.tabs ?? []).map((t) => ({ ...t, at: Math.min(t.at * PT, left + el.clientWidth) })).sort((a, b) => a.at - b.at);
    const tabs = [...el.querySelectorAll<HTMLElement>(':scope > .rd-tab')];
    for (const t of tabs) t.style.width = '0';
    const scale = el.getBoundingClientRect().width / Math.max(1, el.offsetWidth) || 1;
    tabs.forEach((t, i) => {
      const x = t.offsetLeft + left;
      const stop = stops.find((s) => s.at > x + 1) ?? (x < left - 1 ? { at: left, to: 'left' as const, dots: false } : { at: Math.floor(x / TAB + 1.02) * TAB, to: 'left' as const, dots: false });
      let after = 0;
      if (stop.to !== 'left') {
        const r = document.createRange();
        r.setStartAfter(t);
        if (tabs[i + 1]) r.setEndBefore(tabs[i + 1]);
        else r.setEnd(el, el.childNodes.length);
        after = r.getBoundingClientRect().width / scale;
      }
      t.style.width = `${Math.max(4, stop.at - x - after * (stop.to === 'right' ? 1 : stop.to === 'center' ? 0.5 : 0) - (stop.to === 'right' ? 0.5 : 0))}px`;
      t.toggleAttribute('data-dots', !!stop.dots);
    });
  }, [p, has]);
  return ref;
}

export function ParaView({ p, slide }: { p: Para; slide?: boolean }) {
  const ref = useTabs(p);
  const size = (p.look?.size ?? 11) * PT;
  // A line of a paragraph is as tall as the words in it, not as the paragraph's own mark.
  const words = p.bits.find((b) => 'text' in b) as { look?: Look } | undefined;
  const font = words?.look?.font ?? p.look?.font;
  const high = p.exact ? `${p.line! * PT}px` : Math.max(lineOf(font) * (p.line ?? 1), (p.least ?? 0) * PT / size);
  const hang = p.marker && p.first !== undefined && p.first < 0 ? -p.first * PT : 0;
  // Its headings come under the file's own name, which is the page's first.
  const As = (!slide && p.level ? `h${Math.min(6, p.level + 1)}` : 'p') as 'p';
  return (
    <div className="rd-para" style={{ paddingTop: (p.before ?? 0) * PT, paddingBottom: (p.after ?? 0) * PT, paddingLeft: (p.left ?? 0) * PT, paddingRight: (p.right ?? 0) * PT }}>
      <As
        ref={ref}
        style={{ ...looks({ ...p.look, raise: undefined, under: undefined, strike: undefined, mark: undefined }), fontSize: words?.look?.raise ? size : ((words?.look?.size ?? p.look?.size ?? 11) * PT), lineHeight: high, textAlign: p.align, textIndent: (p.first ?? 0) * PT, background: p.fill, color: p.look?.colour ?? (dark(p.fill) ? '#ffffff' : undefined), ...lines(p.edges), ...(p.edges ? { paddingBlock: 1 } : {}) }}
      >
        {p.marker && <span className="rd-marker" style={{ ...looks(p.marker.look), minWidth: hang || 18 * PT }}>{p.marker.text}</span>}
        {p.bits.length ? p.bits.map((b, i) => <BitView key={i} b={b} />) : <br />}
      </As>
    </div>
  );
}

export function TableView({ t, rows = t.rows, scale = 1 }: { t: Table; rows?: Table['rows']; scale?: number }) {
  const wide = t.cols.reduce((n, c) => n + c, 0) * PT * scale;
  return (
    <div className="rd-table" style={{ paddingLeft: Math.max(0, t.left ?? 0) * PT, justifyContent: t.align === 'center' ? 'center' : t.align === 'right' ? 'end' : undefined }}>
      <table style={{ width: wide }}>
        <colgroup>{t.cols.map((c, i) => <col key={i} style={{ width: c * PT * scale }} />)}</colgroup>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} data-head={r.head} style={{ height: (r.h ?? 0) * PT * scale }}>
              {r.cells.map((c, j) => (
                <td key={j} colSpan={c.across} rowSpan={c.down} style={{ background: c.fill, color: dark(c.fill) ? '#ffffff' : undefined, verticalAlign: c.at ?? 'top', padding: c.pad?.map((n) => `${n * PT * scale}px`).join(' '), writingMode: c.turned ? 'sideways-lr' : undefined, ...lines(c.edges) }}>
                  <Blocks of={c.blocks} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Blocks = ({ of }: { of: readonly Block[] }): ReactNode => of.map((b, i) => (b.kind === 'p' ? <ParaView key={i} p={b} /> : <TableView key={i} t={b} />));

/** The words of a block, for finding in it. */
export const saidIn = (b: Block): string => (b.kind === 'p' ? b.bits.map((x) => ('text' in x ? x.text : 'tab' in x || 'br' in x ? ' ' : 'box' in x ? x.box.map(saidIn).join(' ') : '')).join('') : b.rows.map((r) => r.cells.map((c) => c.blocks.map(saidIn).join(' ')).join(' ')).join('\n'));

/** Text from a plain file, as the paragraphs of a page. A paragraph holds many lines: a log can have tens of thousands. */
export function useTextBlocks(text: string): { blocks: Block[]; cut: boolean } {
  return useMemo(() => {
    const all = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    const look: Look = { font: 'Consolas', size: 10 };
    const blocks: Block[] = [];
    for (let i = 0; i < Math.min(all.length, 40_000); i += 40) blocks.push({ kind: 'p', look, line: 1.12, bits: [{ text: all.slice(i, i + 40).join('\n'), look }] });
    return { blocks, cut: all.length > 40_000 };
  }, [text]);
}
