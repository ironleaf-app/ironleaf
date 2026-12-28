/** Until this PC's sound is really moving. Its clock ticks once when it is made, then can stand still for a second or
 *  two while a headset or the speakers wake; whatever is said then is lost, so nothing says it is listening until the
 *  clock has kept going (27 Dec 2026, timed in the app: one tick at 0.05 s, the first sound at 2.1 s). */
export async function soundRunning(ctx: Pick<AudioContext, 'currentTime'>, most = 4000): Promise<boolean> {
  const from = performance.now();
  let was = 0;
  let first = 0;
  let then = 0;
  for (;;) {
    const now = performance.now();
    if (ctx.currentTime > was) {
      was = ctx.currentTime;
      if (!first) [first, then] = [now, was];
      if (now - first >= 120 && was - then >= 0.1) return true;
    }
    if (now - from >= most) return false;
    await new Promise((r) => setTimeout(r, 15));
  }
}
