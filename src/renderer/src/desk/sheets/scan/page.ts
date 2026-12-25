// The picture work of the scanner, on a canvas in this window: a photo's page found, squared up, turned and cleaned.

import { findPageCorners, flatSize, warpPage, type Pt } from '../../../../../shared/scan';

export type Look = 'photo' | 'clean' | 'mono';
export type Quad = [Pt, Pt, Pt, Pt];
/** How a photo is made a page: its corners, quarter turns, and how it is cleaned. */
export interface Cut {
  quad: Quad;
  turns: number;
  look: Look;
  contrast: number;
}
export const WHOLE: Quad = [{ x: 0.04, y: 0.04 }, { x: 0.96, y: 0.04 }, { x: 0.96, y: 0.96 }, { x: 0.04, y: 0.96 }];

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That picture couldn’t be opened.'));
    img.src = URL.createObjectURL(blob);
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
}

/** How light each point is, 0 to 255. */
function lightness(d: Uint8ClampedArray, n: number): Uint8Array {
  const lum = new Uint8Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return lum;
}

/** The page's corners (the bright paper against what is round it), or the whole photo. */
export function findPage(img: HTMLImageElement): Quad {
  const k = 240 / Math.max(img.naturalWidth, img.naturalHeight, 1);
  const w = Math.max(8, Math.round(img.naturalWidth * k));
  const h = Math.max(8, Math.round(img.naturalHeight * k));
  const { ctx } = canvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return findPageCorners(lightness(ctx.getImageData(0, 0, w, h).data, w * h), w, h) ?? WHOLE;
}

export function flatten(img: HTMLImageElement, { quad, turns, look, contrast }: Cut, max = 2200): HTMLCanvasElement {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const q = quad.map((p) => ({ x: p.x * W, y: p.y * H })) as Quad;
  const { w, h } = flatSize(q, max);
  const from = canvas(W, H).ctx;
  from.drawImage(img, 0, 0);
  const { c: out, ctx } = canvas(w, h);
  const page = ctx.createImageData(w, h);
  const d = page.data;
  d.set(warpPage(from.getImageData(0, 0, W, H).data, W, H, q, w, h));
  const k = 1 + contrast / 100;
  if (look === 'photo' && contrast) for (let i = 0; i < d.length; i++) if (i % 4 !== 3) d[i] = (d[i] - 128) * k + 128;
  if (look !== 'photo') {
    // Levels from the page itself: the darkest 2% become ink, the paper (the 90th percentile) becomes white.
    const lum = lightness(d, w * h);
    const hist = new Uint32Array(256);
    for (const v of lum) hist[v]++;
    const at = (part: number) => {
      let n = 0;
      return Math.max(0, hist.findIndex((c) => (n += c) >= lum.length * part));
    };
    const ink = at(0.02);
    const paper = Math.max(ink + 16, at(0.9));
    lum.forEach((l, i) => {
      const v = (((l - ink) / (paper - ink)) * 255 - 128) * k + 128;
      d.fill(look === 'mono' ? (v < 150 ? 0 : 255) : v, i * 4, i * 4 + 3);
    });
  }
  ctx.putImageData(page, 0, 0);
  const t = ((turns % 4) + 4) % 4;
  if (!t) return out;
  const { c, ctx: r } = canvas(t % 2 ? h : w, t % 2 ? w : h);
  r.translate(c.width / 2, c.height / 2);
  r.rotate((t * Math.PI) / 2);
  r.drawImage(out, -w / 2, -h / 2);
  return c;
}

export const toJpeg = (c: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? void b.arrayBuffer().then((a) => resolve(new Uint8Array(a))) : reject(new Error('The page couldn’t be made.'))), 'image/jpeg', 0.86));
