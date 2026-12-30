// SPDX-License-Identifier: AGPL-3.0-or-later
// What OneNote's tags say. An export draws each as a small picture with the tag's name on it: "To Do" is a box or a ring,
// and whether it is ticked shows only in the drawing. So the drawing is looked at, which works in every language OneNote
// is used in. A star, a question mark and the rest are signs, and become tags in Ironleaf.

import { inflateSync } from 'node:zlib';

export type Sign = 'open' | 'done' | 'sign';

interface Dots { width: number; height: number; at(x: number, y: number): [number, number, number, number] }

/** A small PNG's dots (8 bits a colour, not interlaced, which is how these are saved); null for any other picture. */
export function readDots(b: Uint8Array): Dots | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 45 || v.getUint32(0) !== 0x89504e47) return null;
  const [width, height, bits, kind, laced] = [v.getUint32(16), v.getUint32(20), b[24], b[25], b[28]];
  const each = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind as 0 | 2 | 3 | 4 | 6];
  if (!each || bits !== 8 || laced || !width || !height || width > 64 || height > 64) return null;
  const parts: Uint8Array[] = [];
  let [palette, clear] = [new Uint8Array(), new Uint8Array()];
  for (let i = 8; i + 12 <= b.length; ) {
    const size = v.getUint32(i);
    const name = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const data = b.subarray(i + 8, i + 8 + size);
    if (name === 'IDAT') parts.push(data);
    if (name === 'PLTE') palette = data.slice();
    if (name === 'tRNS') clear = data.slice();
    if (name === 'IEND') break;
    i += size + 12;
  }
  let raw: Uint8Array;
  try {
    raw = inflateSync(Buffer.concat(parts), { maxOutputLength: 70_000 });
  } catch {
    return null;
  }
  const row = width * each;
  if (raw.length < (row + 1) * height) return null;
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const how = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= each ? out[y * row + x - each] : 0;
      const up = y ? out[(y - 1) * row + x] : 0;
      const c = y && x >= each ? out[(y - 1) * row + x - each] : 0;
      const near = [Math.abs(up - c), Math.abs(a - c), Math.abs(a + up - 2 * c)];
      const paeth = near[0] <= near[1] && near[0] <= near[2] ? a : near[1] <= near[2] ? up : c;
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, up, (a + up) >> 1, paeth][how > 4 ? 0 : how];
    }
  }
  return {
    width,
    height,
    at: (x, y) => {
      const p = out.subarray((y * width + x) * each, (y * width + x + 1) * each);
      if (kind === 3) return [palette[p[0] * 3], palette[p[0] * 3 + 1], palette[p[0] * 3 + 2], clear[p[0]] ?? 255];
      if (each < 3) return [p[0], p[0], p[0], p[1] ?? 255];
      return [p[0], p[1], p[2], p[3] ?? 255];
    },
  };
}

/** What a tag's picture shows: an empty box, a ticked one, or a sign. */
export function signIn(png: Uint8Array): Sign {
  const d = readDots(png);
  if (!d) return 'sign';
  const at = (x: number, y: number) => d.at(Math.round(x * (d.width - 1)), Math.round(y * (d.height - 1)));
  const drawn = ([r, g, b, a]: number[]) => a > 100 && Math.min(r, g, b) < 215;
  const bright = ([r, g, b, a]: number[]) => a > 100 && Math.max(r, g, b) - Math.min(r, g, b) > 70;
  const share = (x0: number, x1: number, y0: number, y1: number, is: (c: number[]) => boolean) => {
    let [n, yes] = [0, 0];
    for (let y = y0; y <= y1 + 1e-9; y += 1 / 15) for (let x = x0; x <= x1 + 1e-9; x += 1 / 15) {
      n++;
      if (is(at(x, y))) yes++;
    }
    return yes / n;
  };
  const middle = share(0.4, 0.8, 0.4, 0.8, drawn);
  // The box: its right side and its foot, which nothing in it covers.
  const box = share(1, 1, 0.3, 1, bright) > 0.9 && share(0.1, 1, 1, 1, bright) > 0.9;
  if (box) {
    const red = share(0.4, 0.8, 0.4, 0.8, ([r, g, b, a]) => a > 100 && r > 170 && g < 130 && b < 130);
    return middle === 0 ? 'open' : red > 0.08 && red < 0.7 && share(0.4, 0.8, 0.4, 0.8, bright) < 0.7 ? 'done' : 'sign';
  }
  // The ring: its four sides are drawn and its corners aren't. Ticked, it is filled, with the tick left light.
  const sides = [at(0, 0.5), at(1, 0.5), at(0.5, 0), at(0.5, 1)].every(drawn);
  const corners = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)].some(drawn);
  if (!sides || corners) return 'sign';
  if (middle === 0) return 'open';
  return share(0.15, 0.85, 0.15, 0.85, bright) > 0.6 && share(0.25, 0.75, 0.25, 0.75, ([r, g, b, a]) => a > 100 && Math.min(r, g, b) > 180) > 0.03 ? 'done' : 'sign';
}
