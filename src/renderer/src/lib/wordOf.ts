// A note read off its page for a Word file (9.0): what is drawn is what is written down, so a colour, a size, a ticked cell or
// a picture's width goes across however the note says it. Drawn in the look's inks by day, out of sight, by lib/pages.ts.

import { fontForWord, type WordAlign, type WordBlock, type WordCell, type WordFile, type WordPara, type WordRun, type WordStyle } from '../../../shared/word-file';
import { drawFlow, type PageOf } from './pages';
import { diagramPicture, figurePicture } from './drawings';

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
const seen = new Map<string, [string, number]>();
/** Any colour the page is drawn in, as six hex digits on white and how solid it is. */
function inkOf(css: string): [string, number] {
  const known = seen.get(css);
  if (known) return known;
  const ctx = pen.getContext('2d', { willReadFrequently: true })!;
  const read = (under: string | null) => {
    ctx.clearRect(0, 0, 1, 1);
    if (under) (ctx.fillStyle = under), ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data;
  };
  const solid = read(null)[3] / 255;
  const made: [string, number] = [[...read('#ffffff')].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join(''), solid];
  seen.set(css, made);
  return made;
}
const fillOf = (css: CSSStyleDeclaration): string | undefined => {
  const [colour, solid] = inkOf(css.backgroundColor);
  return solid > 0.02 && colour !== 'ffffff' ? colour : undefined;
};
const OUTSIDE = /^(?:inline|contents|none|ruby)/;
const WHOLE = 'img, svg, input, .katex, .katex-display';
const isBlock = (el: Element): boolean => !el.matches(WHOLE) && (!OUTSIDE.test(getComputedStyle(el).display) || [...el.children].some(isBlock));
const SKIP = '.code-copy, .nv-cell-edit, .callout-icon, .callout-fold, button.icon, script, style, .katex-html';

async function pictureData(img: HTMLImageElement): Promise<string> {
  const [w, h] = [img.clientWidth || img.naturalWidth, img.clientHeight || img.naturalHeight];
  // Three times as fine as it stands, as far as the picture goes: sharp on paper without the weight of the first one.
  const fine = Math.min(3, Math.max(1, img.naturalWidth / Math.max(1, w)));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * fine)), height: Math.max(1, Math.round(h * fine)) });
  const ctx = canvas.getContext('2d')!;
  let from: CanvasImageSource = img;
  if (!img.src.startsWith('data:')) from = await fetch(img.src).then((r) => r.blob()).then((b): Promise<CanvasImageSource> | CanvasImageSource => (/svg/.test(b.type) ? img : createImageBitmap(b))).catch(() => img);
  ctx.drawImage(from, 0, 0, canvas.width, canvas.height);
  return /\.jpe?g(?:$|[?#])/i.test(img.src) ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png');
}

interface Hand {
  bold: boolean;
  under: boolean;
  strike: boolean;
  link?: string;
  fill?: string;
}
interface Base {
  color: string;
  size: number;
  font: string;
  bold: boolean;
  italic: boolean;
}

export async function wordOf(o: PageOf, date: string): Promise<WordFile> {
  const flow = await drawFlow(o);
  try {
    const css = getComputedStyle(flow);
    const say = (el: Element) => getComputedStyle(el);
    const px = (v: string) => parseFloat(v) || 0;
    const baseOf = (el: Element): Base => {
      const c = say(el);
      return { color: inkOf(c.color)[0], size: px(c.fontSize), font: fontForWord(c.fontFamily), bold: Number(c.fontWeight) >= 600, italic: c.fontStyle === 'italic' };
    };
    const plain = baseOf(flow);
    // Each heading as this note draws it, whether it has one or not.
    const heads = {} as WordFile['heads'];
    for (const k of ['title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const) {
      const el = document.createElement(k === 'title' ? 'h1' : k);
      if (k === 'title') el.className = 'paper-title';
      el.textContent = 'A';
      flow.append(el);
      const b = baseOf(el);
      heads[k] = { font: b.font, size: b.size, color: b.color };
      el.remove();
    }
    const mono = document.createElement('code');
    flow.append(mono);
    const monoFont = fontForWord(say(mono).fontFamily);
    mono.remove();

    let lists = 0;
    let fresh = false;

    const runsOf = async (nodes: Iterable<Node>, base: Base, hand: Hand, pre = false): Promise<WordRun[]> => {
      const out: WordRun[] = [];
      for (const n of nodes) {
        if (n.nodeType === Node.TEXT_NODE) {
          const el = n.parentElement!;
          const c = say(el);
          const words = n.textContent!;
          const look = baseOf(el);
          const run: WordRun = {
            bold: look.bold && !base.bold ? true : undefined,
            italic: look.italic && !base.italic ? true : undefined,
            under: hand.under || undefined,
            strike: hand.strike || undefined,
            color: look.color !== base.color ? look.color : undefined,
            fill: hand.fill,
            size: Math.abs(look.size - base.size) > 0.4 && !/^(?:sup|sub)$/.test(c.verticalAlign) && !/super|sub/.test(c.verticalAlign) ? look.size : undefined,
            font: look.font !== base.font ? look.font : undefined,
            sup: c.verticalAlign === 'super' || !!el.closest('sup') || undefined,
            sub: c.verticalAlign === 'sub' || !!el.closest('sub') || undefined,
            link: hand.link,
          };
          if (pre) words.split('\n').forEach((line, i) => (i && out.push({ br: true }), line && out.push({ ...run, text: line.replace(/\t/g, '    ') })));
          else if (words) out.push({ ...run, text: words.replace(/[\t\n\r ]+/g, ' ') });
          continue;
        }
        if (!(n instanceof Element) || n.matches(SKIP)) continue;
        if (n.localName === 'br') {
          out.push({ br: true });
          continue;
        }
        const c = say(n);
        if (c.display === 'none') continue;
        if (n instanceof HTMLInputElement) {
          if (n.type === 'checkbox') out.push({ text: n.checked ? '\u2612 ' : '\u2610 ', font: 'Segoe UI Symbol' });
          continue;
        }
        if (n instanceof HTMLImageElement) {
          if (!n.naturalWidth) {
            if (n.alt) out.push({ text: `[${n.alt}]`, italic: true });
            continue;
          }
          const side = say(n.closest('.nv-pic') ?? n).float;
          out.push({ picture: { data: await pictureData(n), w: n.clientWidth || n.naturalWidth, h: n.clientHeight || n.naturalHeight, alt: n.alt, ...(side === 'left' || side === 'right' ? { beside: side } : {}) } });
          continue;
        }
        const tex = n.matches('.katex, .katex-display') ? n.querySelector('annotation')?.textContent : null;
        if (tex) {
          out.push({ maths: tex });
          continue;
        }
        if (n.localName === 'svg') {
          const fig = n.closest<HTMLElement>('.x-fig[data-src]');
          const made = fig ? await figurePicture(fig.dataset.src!, fig.dataset.info ?? '').then((p) => p && { ...p, w: n.clientWidth, h: (n.clientWidth * p.h) / p.w }).catch(() => null) : n.textContent?.trim() || n.clientWidth > 60 ? await diagramPicture(n.outerHTML).catch(() => null) : null;
          if (made) out.push({ picture: { data: made.src, w: Math.min(made.w, n.clientWidth || made.w), h: (Math.min(made.w, n.clientWidth || made.w) * made.h) / made.w, alt: made.alt } });
          continue;
        }
        const href = n instanceof HTMLAnchorElement && !n.matches('.internal-link, .tag') ? n.getAttribute('href') : null;
        const line = c.textDecorationLine;
        const away = !!href && /^(?:https?:|mailto:|tel:)/i.test(href);
        out.push(...(await runsOf(n.childNodes, base, {
          bold: hand.bold,
          under: hand.under || (/underline/.test(line) && !n.matches('a')),
          strike: hand.strike || /line-through/.test(line),
          link: away ? href : hand.link,
          fill: fillOf(c) ?? hand.fill,
        }, pre)));
      }
      return out;
    };
    /** No space at either end of a line, and never two together. */
    const tidy = (runs: WordRun[]): WordRun[] => {
      const out: WordRun[] = [];
      for (const r of runs) {
        const last = out.at(-1);
        if (r.text !== undefined && (!last || last.br || last.text?.endsWith(' '))) r.text = r.text.replace(/^ +/, '');
        if (r.br && last?.text) last.text = last.text.replace(/ +$/, '');
        if (r.text !== '') out.push(r);
      }
      while (out.at(-1)?.br) out.pop();
      const end = out.at(-1);
      if (end?.text) end.text = end.text.replace(/ +$/, '');
      return out;
    };

    interface Around { style?: WordStyle; indent?: number; shade?: string; bar?: string; close?: boolean; keep?: boolean; align?: WordAlign }
    const para = async (el: Element, nodes: Node[], around: Around, more: Partial<WordPara> = {}): Promise<WordPara | null> => {
      const c = say(el);
      const style = more.style ?? around.style;
      const head = style && style in heads ? heads[style as keyof typeof heads] : null;
      const pre = style === 'code';
      const base: Base = head ? { ...head, bold: true, italic: false } : pre ? { ...baseOf(el), bold: false, italic: false } : style === 'quote' || style === 'caption' ? { ...baseOf(el), italic: true } : plain;
      // A line crossed out or underlined as a whole, as a finished tick-box is.
      const line = [el, el.parentElement!].map((x) => say(x).textDecorationLine).join(' ');
      const got = await runsOf(nodes, base, { bold: false, under: /underline/.test(line), strike: /line-through/.test(line) }, pre);
      const runs = pre ? got : tidy(got);
      if (!runs.length && !more.tick) return null;
      const side = c.textAlign === 'center' || c.textAlign === 'right' || c.textAlign === 'justify' ? (c.textAlign as WordAlign) : c.textAlign === 'end' ? 'right' : undefined;
      const lead = px(c.lineHeight) / px(c.fontSize);
      const usual = px(css.lineHeight) / px(css.fontSize);
      const out: WordPara = { kind: 'p', runs, ...around, ...more, ...(side && !pre ? { align: side } : {}), ...(!head && !pre && Math.abs(lead - usual) > 0.06 && lead < 4 ? { lead: lead / 1.2 } : {}), ...(fresh ? { fresh: true } : {}) };
      fresh = false;
      return out;
    };

    const walk = async (el: Element, around: Around, list?: { id: number; level: number; ordered: boolean; from: number }): Promise<WordBlock[]> => {
      const out: WordBlock[] = [];
      let run: Node[] = [];
      const flush = async (more: Partial<WordPara> = {}) => {
        const nodes = run;
        run = [];
        if (nodes.some((n) => n instanceof Element || n.textContent!.trim())) {
          const p = await para(el, nodes, around, more);
          if (p) out.push(p);
        }
      };
      for (const n of el.childNodes) {
        if (!(n instanceof Element) || n.matches(SKIP) || !isBlock(n)) {
          run.push(n);
          continue;
        }
        await flush();
        out.push(...(await block(n, around, list)));
      }
      await flush();
      return out;
    };

    const block = async (el: Element, around: Around, list?: { id: number; level: number; ordered: boolean; from: number }): Promise<WordBlock[]> => {
      const c = say(el);
      if (c.display === 'none' && !el.matches('.nv-page-break')) return [];
      const tag = el.localName;
      if (el.matches('.nv-page-break')) {
        fresh = true;
        return [];
      }
      if (/^h[1-6]$/.test(tag)) {
        const p = await para(el, [...el.childNodes], around, { style: el.matches('.paper-title') ? 'title' : (tag as WordStyle) });
        return p ? [p] : [];
      }
      if (tag === 'hr') return [{ kind: 'rule' }];
      if (tag === 'pre' || el.matches('.code-block')) {
        const code = el.querySelector('code') ?? el;
        const p = await para(code, [...code.childNodes], { ...around, shade: fillOf(say(el)) ?? 'f4f3ef' }, { style: 'code' });
        while (p?.runs.at(-1)?.br) p.runs.pop();
        return p ? [p] : [];
      }
      if (tag === 'ul' || tag === 'ol') {
        const next = { id: ++lists, level: list ? list.level + 1 : 0, ordered: tag === 'ol', from: (el as HTMLOListElement).start || 1 };
        const out: WordBlock[] = [];
        for (const li of el.children) {
          const box = li.querySelector<HTMLInputElement>(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]');
          const got = await walk(li, { ...around, close: true }, next);
          const first = got[0];
          if (first?.kind === 'p' && !first.list) {
            if (box) {
              first.tick = box.checked ? 'done' : 'open';
              const at = first.runs.findIndex((r) => r.text === '\u2612 ' || r.text === '\u2610 ');
              if (at >= 0) first.runs.splice(at, 1);
              if (first.runs[0]?.text) first.runs[0].text = first.runs[0].text.replace(/^ +/, '');
            }
            first.list = next;
          } else got.unshift({ kind: 'p', runs: [], list: next, close: true });
          for (const p of got.slice(1)) if (p.kind === 'p' && !p.list && !p.indent) p.indent = next.level + 1;
          out.push(...got);
        }
        // Room after the last line of the whole list.
        const last = out.at(-1);
        if (!list && last?.kind === 'p') delete last.close;
        return out;
      }
      if (tag === 'table') {
        const rows: { head: boolean; cells: WordCell[] }[] = [];
        let widths: number[] = [];
        for (const tr of el.querySelectorAll<HTMLTableRowElement>(':scope > * > tr, :scope > tr')) {
          const cells: WordCell[] = [];
          for (const td of tr.cells) {
            const fill = fillOf(say(td)) ?? (td.firstElementChild && td.childNodes.length === 1 ? fillOf(say(td.firstElementChild)) : undefined);
            const blocks = await walk(td, {});
            for (const b of blocks) if (b.kind === 'p') {
              if (!b.align && say(td).textAlign === 'center') b.align = 'center';
              for (const r of b.runs) if (fill && r.fill === fill) delete r.fill;
              if (td.localName === 'th') for (const r of b.runs) r.bold = true;
            }
            cells.push({ blocks, ...(fill ? { fill } : {}), ...(td.colSpan > 1 ? { span: td.colSpan } : {}) });
          }
          if (tr.cells.length > widths.length) widths = [...tr.cells].map((x) => x.getBoundingClientRect().width);
          rows.push({ head: !!tr.closest('thead'), cells });
        }
        return rows.length ? [{ kind: 'table', widths, rows }] : [];
      }
      if (el.matches('.nv-columns')) {
        const cells: WordCell[] = [];
        for (const col of el.children) cells.push({ blocks: await walk(col, {}) });
        return cells.length ? [{ kind: 'table', bare: true, widths: cells.map(() => 100), rows: [{ head: false, cells }] }] : [];
      }
      if (tag === 'blockquote' && !el.matches('.callout')) return walk(el, { ...around, style: 'quote' }, list);
      if (el.matches('.callout, .nv-callout, [data-callout]')) {
        const shade = fillOf(c) ?? 'f4f3ef';
        const bar = px(c.borderInlineStartWidth) ? inkOf(c.borderInlineStartColor)[0] : inkOf(say(el.querySelector('.callout-title') ?? el).color)[0];
        const got = await walk(el, { ...around, shade, bar }, list);
        // Its name is never left at the foot of a page without what it says.
        for (const b of got.slice(0, -1)) if (b.kind === 'p') b.keep = true;
        return got;
      }
      // A picture stays with its words, and a drawing with its name.
      if (el.matches('.nv-pic, .x-fig')) {
        const place = el.getAttribute('data-place');
        const got = await walk(el, { ...around, ...(place === 'center' || place === 'right' ? { align: place } : {}) }, list);
        for (const b of got.slice(0, -1)) if (b.kind === 'p') b.keep = true;
        return got;
      }
      if (el.matches('.math-block')) return walk(el, { ...around, align: 'center' }, list);
      if (el.matches('.nv-pic-say, figcaption')) {
        const p = await para(el, [...el.childNodes], around, { style: 'caption' });
        return p ? [p] : [];
      }
      return walk(el, around, list);
    };

    const blocks: WordBlock[] = [];
    for (const el of flow.children) blocks.push(...(await block(el, {})));
    return {
      title: o.title ?? '',
      date,
      paper: o.paper,
      font: plain.font,
      mono: monoFont,
      size: plain.size,
      ink: plain.color,
      rule: inkOf(css.getPropertyValue('--rule').trim() || '#d0ccc0')[0],
      accent: inkOf(css.getPropertyValue('--leaf').trim() || '#1f4e79')[0],
      lead: (px(css.lineHeight) / px(css.fontSize) || 1.6) / 1.2,
      heads,
      blocks,
    };
  } finally {
    flow.remove();
  }
}
