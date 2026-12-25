// The map as it stands on the sheet, saved as a picture, with what its colours mean along the foot.

export function savePicture(canvas: HTMLCanvasElement | null, key: readonly { name: string; ink: string }[]): void {
  if (!canvas) return;
  const css = getComputedStyle(document.documentElement);
  const one = canvas.width / canvas.clientWidth;
  const flat = document.createElement('canvas');
  const ctx = flat.getContext('2d')!;
  const font = `${13 * one}px ${css.getPropertyValue('--fact')}`;
  ctx.font = font;
  // Where each colour stands, going on to another line where one is full.
  let x = 28 * one;
  let row = 0;
  const at = key.map((k) => {
    const wide = ctx.measureText(k.name).width + 40 * one;
    if (x + wide > canvas.width && x > 28 * one) {
      x = 28 * one;
      row += 1;
    }
    const spot = { x, y: canvas.height + (26 + row * 24) * one };
    x += wide;
    return spot;
  });
  flat.width = canvas.width;
  flat.height = canvas.height + (key.length ? (52 + row * 24) * one : 0);
  ctx.fillStyle = css.getPropertyValue('--sheet');
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(canvas, 0, 0);
  ctx.font = font;
  ctx.textBaseline = 'middle';
  key.forEach((k, i) => {
    ctx.fillStyle = k.ink;
    ctx.beginPath();
    ctx.arc(at[i].x, at[i].y, 5 * one, 0, 7);
    ctx.fill();
    ctx.fillStyle = css.getPropertyValue('--ink-2');
    ctx.fillText(k.name, at[i].x + 12 * one, at[i].y);
  });
  const a = document.createElement('a');
  a.href = flat.toDataURL('image/png');
  a.download = 'Map of my notes.png';
  a.click();
}
