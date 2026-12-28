// SPDX-License-Identifier: AGPL-3.0-or-later
// How wide words are, without a window to set them in: the width of every plain letter in each typeface a document can
// be set in, in hundredths of its size, regular and bold. So a box in a figure is made to fit its words before anything is
// drawn, and the same figure comes out the same in a PDF, in Word and in PowerPoint. Pure.

const WIDTHS: Record<string, readonly [regular: string, bold: string]> = {
  geist: ['0p0l0z1c1r281q0i0r0r171k0k160k1c1u121q1p1q1r1n1g1o1n0u0u1i1i1i1k2j1v1w1y1x1o1n1y1z0r1o1s1m2g22221t211v1s1j1x1v2n1p1m1i0z1a0z171k0p1j1o1j1o1k0y1n1m0o0q1n0r2g1m1l1o1o121g0z1m1i2a1n1i1i130q131g', '0n0p121l1u2a1x0k0w0w161l0n160n1g1x181t1s1t1u1q1i1t1r0v0v1j1j1j1n2n201y211z1q1o21200u1q1w1n2j23251v241x1w1n1y202s1v1q1n121d121a1k0r1n1r1n1r1o131r1p0s0w1s0v2i1p1p1r1r161k141o1o2c1s1m1m150t151g'],
  serif: ['0n0t101h1e2g200i0y0y181h0u0v0u0x1e1e1e1e1e1e1e1e1e1e0u0u1h1h1h162c1u1r1r1z1o1m1w2711111v1o2i221z1n1z1t1f1o211v2o1t1r1j0w0x0w1h1f141f1m1d1l1f0x1g1o0u0s1j0u2i1p1j1m1k16170x1m1f241h1f1a0y0t0y1h', '0m0x161k1h2g200m1111171i0u0x0u111h1h1h1h1h1h1h1h1h1h0u0u1i1i1i182g1v1t1q1z1o1m1w2512131x1n2i211y1p1y1v1h1r211v2q1t1r1k0y110y1i1h141h1o1f1n1g0y1i1p0v0u1m0w2j1p1k1o1m19190z1o1g261j1h1a0y0v0y1i'],
  besley: ['0u0w121u1u2s2f0k19191s1h0p1a0o1g1n1h1l1h1i1g1j1g1h1j0o0p1k1k1k1j2y2e23292a24202f2h161n2f212w2g2b1x2b251v262c2e3a2f27240x1g0x1j1k141k1s1i1s1j121o1u0x0t1p0v2k1v1l1s1r1c1e101u1m2e1m1q1i0r0u0r1x', '0u0z1a1u1x302h0o1b1b1s1h0t1a0r1g1r1k1r1l1n1l1o1k1m1o0r0t1k1k1k1k322i272b2e27242i2m1b1s2j23322j2e212e291y272g2i3e2h2b26101g101j1k141p1w1m1w1m141s1y110y1w102r1z1o1w1v1j1h151y1q2h1s1u1k0v0u0u1x'],
  familjen: ['0k11171o1l2d1w0p0z0z121l0k0u0k0z1l1l1l1l1l1l1l1l1l1l0s0s1l1l1l1c2b1o1m1q1s1i1g1u1v0p0p1m1e2e1w1u1m1u1m1l1m1t1o2i1n1h1n0z0x0z1l1o1e1j1j1d1j1f0t1i1i0n0n1e0n2a1i1h1j1j0z190t1i1c231b1c1a0z0u0z1l', '0k121b1o1l2d1z0p0z0z141l0o0u0o0z1l1l1l1l1l1l1l1l1l1l0u0u1l1l1l1d2d1q1p1q1t1j1g1t1w0r0r1r1e2h1z1v1o1v1p1m1m1v1q2k1q1k1n0z0z0z1l1o1e1l1l1f1l1g0x1k1k0q0q1i0q2d1k1j1l1l131b0x1k1f291f1e1b0z0u0z1l'],
  caslon: ['0l0o0t1h171u1s0h0o0o12140l110l0t1f0y1a181a171b131b1b0m0n1519150x1y1n1k1q1t1j1g1s1x0u0t1q1g291u1v1h1v1n1c1o1q1m2g1r1l1i0q0t0q131j0h161c161d190s161e0o0n1a0o231e1d1d1c0y0z0s1d171u1b19150q0m0q1a', '0k0q0u1h18261t0h0p0p12130m0z0m0u1f101b191b181c151d1c0o0o1417140x201p1n1s1x1l1i1v200x0w1s1j2c1x1w1j1w1p1f1p1s1p2n1u1n1l0r0u0r131i0i1a1f181h1b0v1a1i0s0q1g0r271i1f1h1g12110w1g1c221f1c190r0m0r19'],
  instrument: ['0k0r12201p27240n1515151h0q1f0q181v131j1l1o1l1o1h1m1p0q0q1h1h1h1l2d211s22231s1o25220p1a1x1n2j22271u271u1p1t1z21311x1w1q1518151h170z1h1p1h1p1k0z1p1o0o0o1i0o2k1o1m1p1p121b121n1g1z1j1g1e150o151h', '0j0u1b211t27250q1919181j0s1d0s191w131k1m1q1m1q1l1o1q0s0s1j1j1j1m2f221t23241r1n24200p16201n2i20281v291v1t1v1y22311z1z1r1919191j1c0z1l1q1k1q1l111q1q0r0r1k0r2n1q1o1q1q131e151p1i201o1i1g190n191j'],
  sofia: ['0k0m0w1l1o2h1r0i0q0q141l0n1a0m0z1j181f1g1g1e1i1e1j1j0m0n1l1l1l192m1h1j1o1p1f1c1q1r0o0p1k19211r1p1g1p1l1i1f1p1k291g1f1g0q0z0q1c1e0l1b1f1d1f1d0z1d1h0m0m1b0m281h1f1f1f0y18111g1b1w1a1b180q0o0q1l', '0k0o101m1o2i1s0j0q0q141l0p1a0p111k1a1g1h1i1f1j1g1k1k0o0p1l1l1l1a2m1k1k1p1q1g1d1r1r0p0q1m1a231s1q1h1q1m1i1g1q1l2b1j1h1h0r110r1d1f0n1c1f1e1g1e101e1h0n0n1d0n281h1g1f1g0z19121g1d1y1c1c190r0p0r1l'],
  newsreader: ['0n0r0z1l1l26200k0t0t181f0o0z0n141l1l1l1l1l1l1l1l1l1l0p0r1f1f1f182h1z1s1z241s1n23280y19211o2q25261p261t1j1v251x2p201w1r0x140x1f151e1a1j181k1a0w1e1k0s0p1i0r2b1l1h1k1i13120y1i1h221f1g170w0p0w1f', '0m0t141q1q2d230l0u0u171f0q100p151q1q1q1q1q1q1q1q1q1q0r0s1f1f1f1d2i251y20271w1r262c121c261t2w26271u271z1n1z27222w25211u0x150x1f151e1e1l1b1m1d0z1h1o0v0t1n0u2g1p1j1n1l1816131m1k271i1k1b0w0p0w1f'],
  vollkorn: ['0k150y1n1j2e220k0t0t181j0q160o111n111h1f1k1e1i1c1g1i0o0q1j1j1j1i2s1y1q1t211o1k21230z0x1w1k2l22211m211w1j1n1w1x2s1v1r1r0r120r1j1j0u1e1j191k1b0y1f1o0u0s1j0u2h1o1h1l1j16170z1k1h251g1i1e0x0h0x1j', '0k15111p1k2e250m0w0w1b1j0s160r121q131g1f1n1e1k1c1i1k0r0s1j1j1j1i2s1z1u1t211q1n20251210201n2o21221r221y1k1s1w1y2s1x1r1p0t130t1j1j0u1i1n1a1o1e111i1s0y0v1n0x2n1t1k1q1n1a1a111o1j261k1k1f110j111j'],
  figtree: ['0p0u0w1r1k271s0k0z0z1c1q0n160l131s151k1i1q1m1l1i1p1l0p0q1q1q1q1e2r1w1p201x1n1i24230r1g1p1g2d25261m261r1p1j1z1x2o1p1o1s0w130w1j180m1f1n1i1n1j111n1k0n0r1d0m2d1k1m1n1m0y1b121k1g261c1h1d130q131l', '0o0v131r1k291t0o12121d1r0p150o161t161m1j1r1m1m1j1p1m0t0u1r1r1r1f2r1z1p201y1n1j23230t1j1u1h2e25271o271s1p1m1y202q1v1s1r0y160y1m180q1h1n1j1n1j131o1l0q0t1h0o2f1l1m1o1n111b141l1j2b1g1l1c130q131t'],
  arial: ['0s0s0z1k1k2h1v0j0x0x131m0s0x0s0s1k1k1k1k1k1k1k1k1k1k0s0s1m1m1m1k2u1v1v20201v1p26200s1e1v1k2b20261v26201v1p201v2m1v1v1p0s0s0s1b1k0x1k1k1e1k1k0s1k1k0m0m1e0m2b1k1k1k1k0x1e0s1k1e201e1e1e0x0q0x1m', '0s0x1b1k1k2h200o0x0x131m0s0x0s0s1k1k1k1k1k1k1k1k1k1k0x0x1m1m1m1p2q202020201v1p26200s1k201p2b20261v26201v1p201v2m1v1v1p0x0s0x1m1k0x1k1p1k1p1k0x1p1p0s0s1k0s2h1p1p1p1p131k0x1p1k261k1k1e130s131m'],
  times: ['0p0x151e1e2b260i0x0x1e1k0p0x0p0s1e1e1e1e1e1e1e1e1e1e0s0s1k1k1k182k201v1v201p1k20200x13201p2h20201k201v1k1p20202m20201p0x0s0x1b1e0x181e181e180x1e1e0s0s1e0s261e1e1e1e0x130s1e1e201e1e181c0k1c1i', '0p0x1k1e1e2s2b0s0x0x1e1l0p0x0p0s1e1e1e1e1e1e1e1e1e1e0x0x1l1l1l1e2l201v20201v1p2626131e261v2m20261p26201k1v20202s20201v0x0s0x1m1e0x1e1k181k180x1e1k0s0x1k0s2b1k1e1k1k18130x1k1e201e1e18130m131g'],
};
/** The faces whose letters are all one width. */
const EVEN = new Set(['jetbrains', 'courier', 'redhat', 'mono']);

const tables = new Map<string, number[]>();
/** Letters there is no table for, measured where they can be: `width` says how wide some words are at 100 units high. */
export function learn(face: string, width: (words: string, bold: boolean) => number): void {
  for (const bold of [false, true]) {
    const key = `${face}${bold ? '!' : ''}`;
    if (!tables.has(key)) tables.set(key, Array.from({ length: 95 }, (_, i) => width(String.fromCharCode(i + 32), bold)));
  }
}
function widthsOf(face: string, bold: boolean): number[] {
  const key = `${face}${bold ? '!' : ''}`;
  let t = tables.get(key);
  if (!t) {
    const packed = (WIDTHS[face] ?? WIDTHS.arial)[bold ? 1 : 0];
    t = Array.from({ length: 95 }, (_, i) => parseInt(packed.slice(i * 2, i * 2 + 2), 36));
    tables.set(key, t);
  }
  return t;
}

/** How wide one line of words is, in the units of `size`. */
export function widthOf(words: string, size: number, face: string, bold = false): number {
  // Georgia sets a good deal wider than Times.
  if (face === 'georgia') return widthOf(words, size * 1.11, 'times', bold);
  let sum = 0;
  if (EVEN.has(face)) {
    for (const ch of words) sum += ch.codePointAt(0)! > 0x2e7f ? 100 : 60;
  } else {
    const t = widthsOf(face, bold);
    for (const ch of words) {
      const c = ch.codePointAt(0)!;
      // An accented letter is as wide as the letter; writing that fills a square is as wide as it is high.
      sum += c >= 32 && c < 127 ? t[c - 32] : c > 0x2e7f ? 100 : c === 0x2009 || c === 0x202f ? 20 : c === 0x2014 ? 92 : t[(ch.normalize('NFD').codePointAt(0)! || 110) - 32] ?? t[78];
    }
  }
  return (sum * size) / 100;
}

/** A word too long for its line, in pieces that fit: after a mark it could be broken at, else anywhere. */
function pieces(word: string, room: number, size: number, face: string, bold: boolean): string[] {
  const out: string[] = [];
  let rest = word;
  while (rest && widthOf(rest, size, face, bold) > room) {
    let n = 1;
    while (n < rest.length && widthOf(rest.slice(0, n + 1), size, face, bold) <= room) n++;
    const soft = Math.max(...['/', '-', '_', '.', '@', ','].map((m) => rest.slice(0, n).lastIndexOf(m) + 1));
    const cut = soft > n * 0.4 ? soft : n;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

/** Words set in lines no wider than `room`, the lines as even as they can be without there being more of them. */
export function wrap(words: string, room: number, size: number, face: string, bold = false): string[] {
  const set = (w: number): string[] => {
    const lines: string[] = [];
    for (const para of String(words).split(/\r?\n/)) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (widthOf(next, size, face, bold) <= w) line = next;
        else {
          if (line) lines.push(line);
          const parts = pieces(word, room, size, face, bold);
          lines.push(...parts.slice(0, -1));
          line = parts.at(-1) ?? '';
        }
      }
      lines.push(line);
    }
    return lines.filter((l) => l || lines.length === 1);
  };
  const first = set(room);
  if (first.length < 2 || first.length > 4) return first;
  // The narrowest measure that makes no more lines: two even lines, never a long one and a stray word.
  let [lo, hi] = [room * 0.4, room];
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    if (set(mid).length <= first.length) hi = mid;
    else lo = mid;
  }
  return set(hi);
}
