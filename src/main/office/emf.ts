// A drawing made of lines and fills that Office files carry (EMF: most often a logo), as an SVG picture. Only numbers and
// colours are taken from it. One that also holds writing or photographs is left to its own program.

type M = [number, number, number, number, number, number];
const times = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
interface State { world: M; win: number[]; view: number[]; fill: string | null; ink: string | null; wide: number; even: boolean }

export function emfToSvg(buf: Buffer): string | undefined {
  if (buf.length < 88 || buf.readUInt32LE(0) !== 1 || buf.readUInt32LE(40) !== 0x464d4520) return undefined;
  const int = (at: number) => buf.readInt32LE(at);
  const frame = [24, 28, 32, 36].map(int);
  const [dw, dh, mw, mh] = [72, 76, 80, 84].map(int);
  const box = [(frame[0] * dw) / mw / 100, (frame[1] * dh) / mh / 100, (frame[2] * dw) / mw / 100, (frame[3] * dh) / mh / 100];
  const [w, h] = [box[2] - box[0], box[3] - box[1]];
  if (!(w > 0 && h > 0)) return undefined;
  const colour = (at: number) => `#${[0, 1, 2].map((i) => buf[at + i].toString(16).padStart(2, '0')).join('')}`;
  const things = new Map<number, { fill?: string | null; ink?: string | null; wide?: number }>();
  let s: State = { world: [1, 0, 0, 1, 0, 0], win: [0, 0, 1, 1], view: [0, 0, 1, 1], fill: '#ffffff', ink: '#000000', wide: 1, even: true };
  const saved: State[] = [];
  let path = '', inPath = false, whole = '', at = 0;
  const put = (x: number, y: number) => {
    const [a, b, c, d, e, f] = s.world;
    const X = (x * a + y * c + e - s.win[0]) * (s.view[2] / s.win[2]) + s.view[0], Y = (x * b + y * d + f - s.win[1]) * (s.view[3] / s.win[3]) + s.view[1];
    return `${(X - box[0]).toFixed(2)} ${(Y - box[1]).toFixed(2)}`;
  };
  const drawn = (d: string, fill: boolean, stroke: boolean) => {
    if (!d) return;
    const scale = Math.abs(s.view[2] / s.win[2]) || 1;
    out.push(`<path d="${d}" fill="${(fill && s.fill) || 'none'}"${s.even ? ' fill-rule="evenodd"' : ''}${stroke && s.ink ? ` stroke="${s.ink}" stroke-width="${Math.max(0.5, s.wide * scale).toFixed(2)}"` : ''}/>`);
  };
  const out: string[] = [];
  while (at + 8 <= buf.length && out.length < 5000) {
    const kind = buf.readUInt32LE(at);
    const size = buf.readUInt32LE(at + 4);
    if (size < 8 || at + size > buf.length) break;
    const p = at + 8;
    const small = kind >= 85 && kind <= 91;
    const like = small ? kind - 83 : kind;
    const points = (from: number, n: number) => Array.from({ length: Math.min(n, 100_000) }, (_, i) => (small ? put(buf.readInt16LE(from + i * 4), buf.readInt16LE(from + i * 4 + 2)) : put(int(from + i * 8), int(from + i * 8 + 4))));
    const say = (d: string, fill: boolean) => (inPath ? void (path += d) : drawn(d, fill, true));
    if (like >= 2 && like <= 6) {
      const got = points(p + 20, buf.readUInt32LE(p + 16));
      if (like === 2) say(`M${got[0]}C${got.slice(1).join(' ')}`, false);
      else if (like === 3) say(`M${got.join('L')}Z`, true);
      else if (like === 4) say(`M${got.join('L')}`, false);
      else if (like === 5) say(`${inPath ? '' : `M${whole}`}C${got.join(' ')}`, false);
      else say(`${inPath ? '' : `M${whole}`}L${got.join('L')}`, false);
      whole = got[got.length - 1] ?? whole;
    } else if (like === 7 || like === 8) {
      const n = buf.readUInt32LE(p + 16);
      const each = Array.from({ length: Math.min(n, 10_000) }, (_, i) => buf.readUInt32LE(p + 24 + i * 4));
      let from = p + 24 + n * 4, d = '';
      for (const c of each) (d += `M${points(from, c).join('L')}${like === 8 ? 'Z' : ''}`), (from += c * (small ? 4 : 8));
      say(d, like === 8);
    } else if (kind === 27) { whole = put(int(p), int(p + 4)); if (inPath) path += `M${whole}`; }
    else if (kind === 54) { const to = put(int(p), int(p + 4)); say(`${inPath ? '' : `M${whole}`}L${to}`, false); whole = to; }
    else if (kind === 43) { const [l, t, r, b] = [0, 4, 8, 12].map((k) => int(p + k)); say(`M${[put(l, t), put(r, t), put(r, b), put(l, b)].join('L')}Z`, true); }
    else if (kind === 9) s = { ...s, win: [s.win[0], s.win[1], int(p) || 1, int(p + 4) || 1] };
    else if (kind === 10) s = { ...s, win: [int(p), int(p + 4), s.win[2], s.win[3]] };
    else if (kind === 11) s = { ...s, view: [s.view[0], s.view[1], int(p) || 1, int(p + 4) || 1] };
    else if (kind === 12) s = { ...s, view: [int(p), int(p + 4), s.view[2], s.view[3]] };
    else if (kind === 19) s = { ...s, even: int(p) !== 2 };
    else if (kind === 33) saved.push(s);
    else if (kind === 34) { const n = int(p); for (let i = 0; i < Math.min(saved.length, n < 0 ? -n : 1); i++) s = saved.pop()!; }
    else if (kind === 35 || kind === 36) {
      const m = [0, 4, 8, 12, 16, 20].map((k) => buf.readFloatLE(p + k)) as M;
      const how = kind === 35 ? 4 : int(p + 24);
      s = { ...s, world: how === 1 ? [1, 0, 0, 1, 0, 0] : how === 2 ? times(m, s.world) : how === 3 ? times(s.world, m) : m };
    } else if (kind === 38) things.set(int(p), { ink: (int(p + 4) & 0xf) === 5 ? null : colour(p + 16), wide: int(p + 8) });
    else if (kind === 95) things.set(int(p), { ink: (int(p + 20) & 0xf) === 5 ? null : colour(p + 32), wide: int(p + 24) });
    else if (kind === 39) things.set(int(p), { fill: int(p + 4) === 1 ? null : colour(p + 8) });
    else if (kind === 37) {
      const id = buf.readUInt32LE(p);
      const stock: Record<number, { fill?: string | null; ink?: string | null; wide?: number }> = { 0: { fill: '#ffffff' }, 1: { fill: '#c0c0c0' }, 2: { fill: '#808080' }, 3: { fill: '#404040' }, 4: { fill: '#000000' }, 5: { fill: null }, 6: { ink: '#ffffff', wide: 1 }, 7: { ink: '#000000', wide: 1 }, 8: { ink: null } };
      s = { ...s, ...(id >= 0x80000000 ? stock[id - 0x80000000] : things.get(id)) };
    } else if (kind === 59) (inPath = true), (path = '');
    else if (kind === 60) inPath = false;
    else if (kind === 61) path += 'Z';
    else if (kind === 62 || kind === 63 || kind === 64) (drawn(path, kind !== 64, kind !== 62), (path = ''));
    else if (kind === 67) path = '';
    // Writing, or a photograph.
    else if (kind === 83 || kind === 84 || (kind >= 76 && kind <= 81) || kind === 114) return undefined;
    else if (kind === 14) break;
    at += size;
  }
  return out.length ? `<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}" height="${h.toFixed(2)}" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" preserveAspectRatio="none">${out.join('')}</svg>` : undefined;
}
