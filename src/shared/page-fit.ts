// How large the pages of a file are drawn, and how many stand side by side, so that together they take up the room they have.

export type Size = 'fit' | number;

export const GAP = 20;
export const SIDE = 24;
/** A page is read well from about this wide; past twice it, two stand side by side, and so on. */
const READS = 680;
const WIDEST = 1.36;

export interface Fit { across: number; scale(i: number): number }
/** How many pages stand side by side and how large each is, so that together they take up the room they have. */
export function fitPages(of: readonly { w: number; h: number }[], size: Size, room: { w: number; h: number }, whole: boolean): Fit {
  const wide = Math.max(1, room.w - 2 * SIDE);
  const most = of.reduce((n, p) => Math.max(n, p.w), 1);
  if (size !== 'fit') return { across: Math.max(1, Math.min(of.length, Math.floor((wide + GAP) / (most * size + GAP)))), scale: () => size };
  if (whole) {
    // Slides: the whole of one in view, and as many across as make them largest.
    const high = Math.max(1, room.h - 2 * GAP);
    const tall = of.reduce((n, p) => Math.max(n, p.h), 1);
    const at = (n: number) => Math.min((wide - GAP * (n - 1)) / n / most, high / tall);
    const across = [1, 2, 3].filter((n) => n <= Math.max(1, of.length)).reduce((best, n) => (n * at(n) ** 2 > best * at(best) ** 2 * 1.05 ? n : best), 1);
    return { across, scale: () => at(across) };
  }
  const across = Math.max(1, Math.min(of.length, Math.floor(wide / READS)));
  const each = (wide - GAP * (across - 1)) / across;
  return { across, scale: (i) => Math.min(each / of[i].w, WIDEST) };
}
