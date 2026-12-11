// Renders the visible widget dashboard to a high-DPI PNG Uint8Array by reading the live DOM
// geometry, palette tokens, text content and ECharts canvas bitmaps — no network or extra packages.

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      if (lines.length >= maxLines) return lines;
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

export async function renderDashboardToPng(container: HTMLElement, title: string): Promise<Uint8Array> {
  const rect = container.getBoundingClientRect();
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;

  const bg = v('--bg', '#ffffff');
  const cardBg = v('--bg-raised', '#ffffff');
  const border = v('--border', '#e2e7ee');
  const textStrong = v('--text-strong', '#141a2e');
  const textMuted = v('--text-muted', '#565e70');
  const accent = v('--accent', '#357553');
  const fontUi = v('--font-ui', 'system-ui, sans-serif');

  const pad = 32;
  const headerH = 60;
  const width = Math.max(800, Math.round(rect.width) + pad * 2);
  const height = Math.max(480, Math.round(rect.height) + pad * 2 + headerH);
  const scale = Math.min(2, window.devicePixelRatio || 2);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create image canvas.');
  ctx.scale(scale, scale);

  // Page background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Title header
  ctx.fillStyle = textStrong;
  ctx.font = `650 24px ${fontUi}`;
  ctx.fillText(title, pad, pad + 26);

  ctx.fillStyle = textMuted;
  ctx.font = `400 13px ${fontUi}`;
  const stamp = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  ctx.fillText(stamp, pad, pad + 46);

  // Draw each widget card at its live position
  const cards = container.querySelectorAll<HTMLElement>('.biz-dash-widget');
  for (const card of cards) {
    const cr = card.getBoundingClientRect();
    const x = pad + (cr.left - rect.left);
    const y = pad + headerH + (cr.top - rect.top);
    const w = cr.width;
    const h = cr.height;

    ctx.save();
    // Rounded card background + hairline border
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();

    // Widget heading
    const headText = card.querySelector('.biz-dash-w-head h3')?.textContent?.trim() ?? '';
    ctx.fillStyle = textStrong;
    ctx.font = `600 14px ${fontUi}`;
    ctx.fillText(headText, x + 16, y + 28);

    // Draw embedded ECharts canvas or image directly if present
    const innerCanvas = card.querySelector<HTMLCanvasElement>('canvas');
    const innerImg = card.querySelector<HTMLImageElement>('img');
    if (innerCanvas && innerCanvas.width > 0 && innerCanvas.height > 0) {
      const ir = innerCanvas.getBoundingClientRect();
      ctx.drawImage(
        innerCanvas,
        pad + (ir.left - rect.left),
        pad + headerH + (ir.top - rect.top),
        ir.width,
        ir.height,
      );
    } else if (innerImg && innerImg.complete && innerImg.naturalWidth > 0) {
      const ir = innerImg.getBoundingClientRect();
      ctx.drawImage(
        innerImg,
        pad + (ir.left - rect.left),
        pad + headerH + (ir.top - rect.top),
        ir.width,
        ir.height,
      );
    } else {
      // Big number widget
      const bigVal = card.querySelector('.biz-dash-number-val')?.textContent?.trim();
      if (bigVal) {
        ctx.fillStyle = textStrong;
        ctx.font = `700 36px ${fontUi}`;
        ctx.fillText(bigVal, x + 16, y + 76);
        const delta = card.querySelector('.biz-dash-delta')?.textContent?.trim();
        if (delta) {
          ctx.fillStyle = textMuted;
          ctx.font = `400 12px ${fontUi}`;
          ctx.fillText(delta, x + 16, y + 98);
        }
        const target = card.querySelector('.biz-dash-target-label')?.textContent?.trim();
        if (target) {
          ctx.fillStyle = accent;
          ctx.font = `500 12px ${fontUi}`;
          ctx.fillText(target, x + 16, y + 118);
        }
      } else {
        // Structured text / list / table summary inside the card
        const body = card.querySelector('.biz-dash-w-body');
        const rawLines = (body?.textContent ?? '')
          .split(/\n+/)
          .map((l) => l.replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        ctx.fillStyle = textMuted;
        ctx.font = `400 12px ${fontUi}`;
        let cy = y + 52;
        for (const chunk of rawLines) {
          if (cy > y + h - 14) break;
          for (const line of wrapLines(ctx, chunk, w - 32, 2)) {
            if (cy > y + h - 14) break;
            ctx.fillText(line, x + 16, cy);
            cy += 18;
          }
        }
      }
    }
    ctx.restore();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode PNG.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}
