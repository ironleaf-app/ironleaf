// A note's diagrams and charts as pictures, for a page printed or designed from it: drawn in dark inks and the house
// letters for white paper, whatever the window is wearing, and handed over by the words they were written in.

import { DRAWN_BLOCK, drawingKey, type Drawings } from '../../../shared/brand-document';
import { drawFigure, fromMermaid, missing, readFigure, skinOf, toSvg, writeFigure } from '../../../shared/figure';
import { FACES, type FaceId } from '../../../shared/press';
import { HOUSE, LOOKS, lookColours, lookShape } from '../../../shared/looks';
import { drawMermaid } from './hydrate';

const WIDTH = 640;
const drawsItself = (source: string): boolean => {
  const spec = fromMermaid(source);
  return !!spec && !missing(spec);
};

/** The diagram as a picture any program can open, three times as fine as it is shown. */
export async function diagramPicture(svg: string): Promise<(Drawings[string] & { w: number; h: number }) | null> {
  const [, , , vw, vh] = /viewBox="([\d.-]+) ([\d.-]+) ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
  const w = Math.min(Math.ceil(Number(vw)), 1400);
  const h = Math.ceil((w * Number(vh)) / Number(vw));
  if (!(w > 0 && h > 0)) return null;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/<svg\b[^>]*>/, (tag) => `${tag.replace(/\s(?:width|height|style)="[^"]*"/g, '').slice(0, -1)} width="${w}" height="${h}">`))}`;
  await img.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: w * 3, height: h * 3 });
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/png'), w, h, alt: 'Diagram' };
}

/** The letters of the house, as the bundled files have them. */
const WORN: Record<'head' | 'body' | 'label' | 'mono', FaceId> = { head: 'besley', body: 'serif', label: 'geist', mono: 'jetbrains' };
let letters: Promise<string> | null = null;
/** A figure as the same kind of picture, on white, in the house's ink. */
export async function figurePicture(source: string, info: string): Promise<(Drawings[string] & { h: number }) | null> {
  const f = readFigure(source, info);
  if (!f || missing(f)) return null;
  const face = (id: FaceId) => ({ css: FACES[id].css, key: FACES[id].key, bold: FACES[id].bold });
  const { ink, accent } = LOOKS.find((l) => l.id === HOUSE)!.parts;
  const skin = skinOf({ paper: '#ffffff', ink, accent, faces: { head: face(WORN.head), body: face(WORN.body), label: face(WORN.label), mono: face(WORN.mono) }, r: 2, sw: 0.75, fill: 'solid' });
  const d = drawFigure(f, skin, 480);
  const fonts = await (letters ??= import('./press-faces').then((m) => m.carried(Object.values(WORN))));
  const got = await diagramPicture(toSvg(d, skin).replace(/(<svg\b[^>]*>)/, `$1<style>${fonts}</style>`));
  return got && { ...got, alt: d.alt, over: f.title ?? '', under: [f.sub, f.source && `Source: ${f.source}`].filter(Boolean).join(' ') };
}

/** The same words with their charts written as figures, for a design to draw in its own style: what the chart counted, as it
 *  stands now. A diagram a design can draw itself is left as it is written. */
export async function withFigures(text: string): Promise<string> {
  let out = text;
  for (const [whole, , kind, , source] of [...text.matchAll(DRAWN_BLOCK)].slice(0, 24)) {
    if (kind !== 'chart') continue;
    const got = await import('./charts').then((m) => m.chartFigure(source)).catch(() => null);
    if (got) out = out.replace(whole, () => writeFigure(got));
  }
  return out;
}

/** `own`: only what a design can't draw for itself. */
export async function drawings(text: string, own = false): Promise<Drawings> {
  const found = [...text.matchAll(DRAWN_BLOCK)].filter(([, , kind, , source]) => !own || (kind !== 'figure' && (kind !== 'mermaid' || !drawsItself(source)))).slice(0, 24);
  if (!found.length) return {};
  const paper = document.createElement('div');
  paper.hidden = true;
  const { parts } = LOOKS.find((l) => l.id === HOUSE)!;
  const worn: Record<string, string> = { ...lookColours(parts, false), ...lookShape(parts) };
  for (const [name, value] of Object.entries(worn)) paper.style.setProperty(name, value);
  document.body.append(paper);
  // A chart is drawn in whatever letters are there at that moment, and a window in another look may not have had these.
  await Promise.all([`600 16px ${worn['--head']}`, `16px ${worn['--fact']}`].map((font) => document.fonts.load(font).catch(() => [])));
  const out: Drawings = {};
  try {
    for (const [, , kind, info, source] of found) {
      const made = await (kind === 'figure' ? figurePicture(source, info.trim()) : kind === 'chart' ? import('./charts').then((m) => m.chartPicture(source, paper, WIDTH, 300)).then((src) => src && { src, w: WIDTH, alt: 'Chart' }) : drawMermaid(source, paper).then((d) => (d.svg ? diagramPicture(d.svg) : null))).catch(() => null);
      if (made) out[drawingKey(source)] = made;
    }
  } finally {
    paper.remove();
  }
  return out;
}
