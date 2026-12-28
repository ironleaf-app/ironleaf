/** Places along a line `width` long, each moved as little as it takes to be `gap` past the one before it. */
export function apart(at: readonly number[], gap: number, width: number): number[] {
  const out = [...at];
  const step = Math.min(gap, width / Math.max(1, out.length));
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + step);
  for (let i = out.length - 1, most = width; i >= 0; i--, most = out[i + 1] - step) out[i] = Math.min(out[i], most);
  return out;
}
