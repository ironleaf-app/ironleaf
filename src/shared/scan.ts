// SPDX-License-Identifier: AGPL-3.0-or-later
// The document scanner (3.1 wave D, 9 Dec 2026, item #6): a photo of a page, from the phone or this PC, is squared up,
// cleaned and filed as a picture or a PDF into a chosen folder or record. The window does the picture work on a canvas
// (views/scan/*); this pure half holds the geometry (four corners to a flat page) and writes the PDF itself: one JPEG
// per page, embedded as it is (no new library, nothing re-encoded). No reading of the words: no text recogniser ships
// with Ironleaf on this system, so a scan is filed as a picture of the page.

export type Pt = { x: number; y: number };

/** A 3×3 matrix (row-major, last entry 1) that maps the unit square's corners to four points: (0,0)→a, (1,0)→b,
 *  (1,1)→c, (0,1)→d. Used backwards to flatten a photographed page. */
export function squareToQuad(a: Pt, b: Pt, c: Pt, d: Pt): number[] {
  const dx1 = b.x - c.x;
  const dx2 = d.x - c.x;
  const dy1 = b.y - c.y;
  const dy2 = d.y - c.y;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    // Three corners in a line (dragged so): no true page shape, read as the nearest flat one rather than nothing.
    if (Math.abs(den) > 1e-9) {
      g = (sx * dy2 - dx2 * sy) / den;
      h = (dx1 * sy - sx * dy1) / den;
    }
  }
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h, 1];
}

/** Where a point of the flat page (u, v in 0..1) was in the photo. */
export function mapPoint(m: number[], u: number, v: number): Pt {
  const w = m[6] * u + m[7] * v + m[8];
  if (Math.abs(w) < 1e-9) return { x: Number.NaN, y: Number.NaN };
  return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w };
}

/** The flat page's size: the longer of each pair of opposite edges, kept within `max` on its longer side. */
export function flatSize(quad: readonly Pt[], max = 2400): { w: number; h: number } {
  const q = orderCorners(quad);
  const len = (p: Pt, r: Pt) => Math.hypot(p.x - r.x, p.y - r.y);
  let w = Math.max(len(q[0], q[1]), len(q[3], q[2]));
  let h = Math.max(len(q[0], q[3]), len(q[1], q[2]));
  const k = Math.min(1, max / Math.max(w, h, 1));
  w = Math.max(16, Math.round(w * k));
  h = Math.max(16, Math.round(h * k));
  return { w, h };
}

/** Four corners in page order, top left, top right, bottom right, bottom left, however they were given or dragged: round
 *  the middle clockwise (as the screen sees it), starting from the one nearest the top left. A corner dragged past its
 *  neighbour would otherwise cross the page over itself and twist the result. */
export function orderCorners(q: readonly Pt[]): [Pt, Pt, Pt, Pt] {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  const round = [...q].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let first = 0;
  for (let i = 1; i < 4; i++) {
    const d = round[i].x + round[i].y - (round[first].x + round[first].y);
    if (d < -1e-6 || (Math.abs(d) <= 1e-6 && round[i].y < round[first].y)) first = i;
  }
  return [0, 1, 2, 3].map((k) => round[(first + k) % 4]) as [Pt, Pt, Pt, Pt];
}

/** The page flattened: for every pixel of the w×h result, where it was in the W×H photo (RGBA, row by row), blended
 *  from the four pixels round that spot so straight lines stay smooth. `quad` is in photo pixels, in any order. */
export function warpPage(src: ArrayLike<number>, W: number, H: number, quad: readonly Pt[], w: number, h: number): Uint8ClampedArray {
  const q = orderCorners(quad);
  const m = squareToQuad(q[0], q[1], q[2], q[3]);
  const out = new Uint8ClampedArray(Math.max(0, w * h * 4));
  if (W <= 0 || H <= 0 || w <= 0 || h <= 0) return out;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = mapPoint(m, (x + 0.5) / w, (y + 0.5) / h);
      // A spot the page's shape can't place (a corner folded through) takes the nearest edge, never a black hole.
      const fx = Math.min(W - 1, Math.max(0, Number.isFinite(p.x) ? p.x - 0.5 : 0));
      const fy = Math.min(H - 1, Math.max(0, Number.isFinite(p.y) ? p.y - 0.5 : 0));
      const x0 = fx | 0;
      const y0 = fy | 0;
      const x1 = Math.min(W - 1, x0 + 1);
      const y1 = Math.min(H - 1, y0 + 1);
      const ax = fx - x0;
      const ay = fy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i10 = (y0 * W + x1) * 4;
      const i01 = (y1 * W + x0) * 4;
      const i11 = (y1 * W + x1) * 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * ax;
        const bottom = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * ax;
        out[o + c] = top + (bottom - top) * ay;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/** A JPEG's size in pixels and its colour channels, read from its frame header; null when it isn't a JPEG. */
export function jpegInfo(bytes: Uint8Array): { width: number; height: number; channels: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    // A marker may follow any number of 0xFF fill bytes (ISO 10918-1 B.1.1.2).
    while (bytes[i + 1] === 0xff && i + 10 < bytes.length) i++;
    const marker = bytes[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (len < 2) return null;
    // Start of frame (baseline, extended, progressive), not DHT/JPG/DAC.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const info = { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], channels: bytes[i + 9] };
      // A page with no size, or colours a PDF can't name, is no page.
      return info.width > 0 && info.height > 0 && [1, 3, 4].includes(info.channels) ? info : null;
    }
    i += 2 + len;
  }
  return null;
}

/** Pages as one PDF: each JPEG drawn to fill an A4-width page of its own shape (595 points wide). */
export function jpegsToPdf(pages: Uint8Array[], title = 'Scan'): Uint8Array {
  if (!pages.length) throw new Error('There is no page to file.');
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (p: Uint8Array | string) => {
    const b = typeof p === 'string' ? enc.encode(p) : p;
    parts.push(b);
    size += b.length;
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // Objects: 1 catalog, 2 pages, 3 info, then per page: page, image, contents.
  const pageObj = (k: number) => 4 + k * 3;
  const obj = (num: number, body: string | (() => void)) => {
    offsets[num] = size;
    push(`${num} 0 obj\n`);
    if (typeof body === 'string') push(body);
    else body();
    push('\nendobj\n');
  };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, k) => `${pageObj(k)} 0 R`).join(' ')}] /Count ${n} >>`);
  const safeTitle = title.replace(/[()\\]/g, ' ').replace(/[^\x20-\x7e]/g, '').slice(0, 120);
  obj(3, `<< /Title (${safeTitle}) /Producer (Ironleaf) >>`);
  pages.forEach((jpg, k) => {
    const info = jpegInfo(jpg);
    if (!info) throw new Error('A page isn’t a JPEG picture.');
    const w = 595;
    const h = Math.round((595 * info.height) / Math.max(1, info.width));
    const p = pageObj(k);
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im${k} ${p + 1} 0 R >> /ProcSet [/PDF /ImageC /ImageB] >> /Contents ${p + 2} 0 R >>`);
    obj(p + 1, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /${info.channels === 1 ? 'DeviceGray' : info.channels === 4 ? 'DeviceCMYK' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      push(jpg);
      push('\nendstream');
    });
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im${k} Do Q`;
    obj(p + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const total = 4 + n * 3;
  const xref = size;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A scan's file name: what the person called it, else "Scan" and the day and time. */
export function scanName(words: string, now: Date): string {
  const clean = words.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
  if (clean) return clean;
  const p = (n: number) => String(n).padStart(2, '0');
  return `Scan ${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}`;
}

/** A folder path as given by the window, made safe (no going up, no private place), '' for the top. */
export function cleanScanFolder(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Spaces off each part and empty parts dropped (" / " is the top, " /Inbox " is Inbox, "Inbox/ .. " is a step up
  // like any other: Windows drops a name's trailing spaces; 3.1, 10 Dec 2026).
  const parts = raw.replace(/\\/g, '/').split('/').map((p) => p.trim()).filter(Boolean);
  if (parts.some((p) => p === '..' || p === '.' || p.startsWith('.'))) throw new Error('Choose a folder in your notes.');
  return parts.join('/');
}

/** Otsu's threshold for a 256-bin histogram: the grey that best splits the paper from what is round it. */
export function otsu(hist: ArrayLike<number>): number {
  let total = 0;
  let sum = 0;
  for (let v = 0; v < 256; v++) {
    total += hist[v];
    sum += v * hist[v];
  }
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let at = 128;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) {
      best = between;
      at = v;
    }
  }
  return at;
}

const cross2 = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The 2D convex hull of boundary points (Andrew's monotone chain). */
function convexHull(pts: Pt[]): Pt[] {
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross2(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross2(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** The page's four corners in a small grey copy of the photo (0..255 per pixel, row by row), as fractions of its size:
 *  the paper is the bright part, and its corners are the largest quadrilateral on its convex hull (rotation- and
 *  perspective-invariant, so steep tilt or a 45° angle never collapses two corners together). Null when no clear page
 *  stands out (too little or nearly all of the photo is bright). */
export function findPageCorners(lum: ArrayLike<number>, w: number, h: number): [Pt, Pt, Pt, Pt] | null {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < w * h; i++) hist[lum[i] | 0]++;
  const t = otsu(hist);
  const boundary: Pt[] = [];
  let n = 0;
  for (let y = 0; y < h; y++) {
    let minX = -1;
    let maxX = -1;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (lum[row + x] <= t) continue;
      n++;
      if (minX < 0) minX = x;
      maxX = x;
    }
    if (minX >= 0) {
      boundary.push({ x: minX, y });
      if (maxX !== minX) boundary.push({ x: maxX, y });
    }
  }
  const share = n / Math.max(1, w * h);
  if (share < 0.12 || share > 0.95 || boundary.length < 4) return null;
  const hull = convexHull(boundary);
  const m = hull.length;
  if (m < 4) return null;
  let best: [Pt, Pt, Pt, Pt] = [hull[0], hull[1], hull[2], hull[3]];
  if (m > 4) {
    let bestArea = -1;
    for (let i = 0; i < m - 2; i++) {
      let j = i + 1;
      let l = (i + 3) % m;
      for (let k = i + 2; k < m; k++) {
        if (i === 0 && k === m - 1) break;
        if ((k - i) >= ((l - i + m) % m)) l = (k + 1) % m;
        while ((j + 1) % m !== k && Math.abs(cross2(hull[i], hull[(j + 1) % m], hull[k])) >= Math.abs(cross2(hull[i], hull[j], hull[k]))) j = (j + 1) % m;
        while ((l + 1) % m !== i && Math.abs(cross2(hull[k], hull[(l + 1) % m], hull[i])) >= Math.abs(cross2(hull[k], hull[l], hull[i]))) l = (l + 1) % m;
        const area = Math.abs(cross2(hull[i], hull[j], hull[k])) + Math.abs(cross2(hull[k], hull[l], hull[i]));
        if (area > bestArea) {
          bestArea = area;
          best = [hull[i], hull[j], hull[k], hull[l]];
        }
      }
    }
  }
  const f = (p: Pt): Pt => ({ x: (p.x + 0.5) / w, y: (p.y + 0.5) / h });
  return orderCorners([f(best[0]), f(best[1]), f(best[2]), f(best[3])]);
}
