// A figure drawn where it stands in a note, in the letters and colours of the look the window is wearing, and as wide as
// the page. Drawn again when the look or the width changes.

import { bare, drawFigure, figureKind, figureBlock, learn, missing, readFigure, shownAs, skinOf, toSvg, waysToShow, type FigureKind, type Skin } from '../../../../shared/figure';
import { drawnInLines, onWorn } from '../../lib/wear';
import { inks } from '../../lib/inks';
import { openMenu, type MenuItem } from '../../components/Menu';
import { iconMarkup, type IconName } from '../../components/Icon';

export interface FigureHands {
  /** The whole block, fences and all, in place of the one there now. */
  put?(next: string): void;
  /** To its words, to change them by hand. */
  open?(): void;
}

/** One unit of a drawing on the screen, in pixels: its small words come out near the size of the page's own. */
const UNIT = 1.5;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let pen: CanvasRenderingContext2D | null = null;
/** A family of letters the engine knows by name, once they have been measured. */
function face(css: string, bold: number): { css: string; key: string; bold: number } {
  const key = `worn ${bold} ${css}`;
  pen ??= document.createElement('canvas').getContext('2d')!;
  learn(key, (words, heavy) => {
    pen!.font = `${heavy ? bold : 400} 100px ${css}`;
    return pen!.measureText(words).width;
  });
  return { css: css.replace(/"/g, "'"), key, bold };
}

/** The style figures are drawn in here: the look's own paper, ink, colour and letters. */
export function skinHere(at: Element = document.documentElement): Skin {
  const css = getComputedStyle(at);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const { sheet, ink, leaf } = inks(at);
  return skinOf({
    paper: sheet, ink, accent: leaf,
    faces: { head: face(v('--head'), 600), body: face(v('--prose'), 600), label: face(v('--fact'), 600), mono: face(v('--mono'), 600) },
    r: Math.min(4, (parseFloat(v('--r-s')) || 0) / UNIT), sw: 0.75, fill: drawnInLines() ? 'line' : 'solid',
  });
}
/** Once the letters it needs are here: measured before they come, every word would be set to the wrong width. */
export const lettersHere = async (at: Element = document.documentElement): Promise<void> => {
  const css = getComputedStyle(at);
  await Promise.all(['--head', '--prose', '--fact', '--mono'].flatMap((n) => [400, 600].map((w) => document.fonts.load(`${w} 16px ${css.getPropertyValue(n)}`).catch(() => []))));
};

interface Live {
  source: string;
  info: string;
  hands: FigureHands;
  wide: number;
}
const all = new Map<HTMLElement, Live>();
let ids = 0;

function draw(fig: HTMLElement): void {
  const l = all.get(fig);
  if (!l) return;
  const room = fig.querySelector<HTMLElement>('.x-fig-draw')!;
  const wide = Math.max(220, Math.round(room.clientWidth || fig.parentElement?.clientWidth || 680));
  l.wide = wide;
  const f = readFigure(l.source, l.info);
  const why = f ? missing(f) : 'It doesn’t say what kind of drawing it is.';
  fig.toggleAttribute('data-empty', !!why);
  if (!f || why) {
    room.innerHTML = `<p class="x-fig-why">${f ? `${esc(figureKind(f.kind).name)}. ` : ''}${esc(why!)}</p>`;
    return;
  }
  const paper = fig.closest('.paper-ink') ?? fig;
  try {
    const skin = skinHere(paper);
    const d = drawFigure(f, skin, wide / UNIT);
    const { title, sub, source } = f;
    fig.querySelector('.x-fig-name')!.textContent = title ?? '';
    const foot = fig.querySelector('.x-fig-foot')!;
    foot.textContent = [sub, source && `Source: ${source}`].filter(Boolean).join(' ');
    room.innerHTML = toSvg(d, skin, { id: `n${++ids}`, width: `${Math.round(d.w * UNIT)}`, height: `${Math.round(d.h * UNIT)}`, cls: 'x-fig-svg' });
  } catch (err) {
    console.error('figure', err);
    room.innerHTML = '<p class="x-fig-why">This couldn’t be drawn from what it says.</p>';
  }
}

let watching: ResizeObserver | null = null;
/** What has left the window is let go; the rest is drawn again. */
const again = (): void => {
  for (const fig of [...all.keys()]) if (fig.isConnected) draw(fig);
    else (all.delete(fig), watching?.unobserve(fig));
};
let worn = false;

/** The picture itself, on its own paper, for another program. */
async function picture(fig: HTMLElement): Promise<Blob | null> {
  const svg = fig.querySelector('.x-fig-svg');
  if (!svg) return null;
  const [w, h] = [Number(svg.getAttribute('width')), Number(svg.getAttribute('height'))];
  const paper = getComputedStyle(fig).getPropertyValue('--sheet').trim() || '#ffffff';
  const canvas = Object.assign(document.createElement('canvas'), { width: (w + 48) * 2, height: (h + 48) * 2 });
  const on = canvas.getContext('2d')!;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await withLetters(new XMLSerializer().serializeToString(svg)))}`;
  await img.decode();
  on.scale(2, 2);
  on.fillStyle = paper;
  on.fillRect(0, 0, w + 48, h + 48);
  on.drawImage(img, 24, 24, w, h);
  return new Promise((r) => canvas.toBlob(r, 'image/png'));
}
/** A picture of its own has none of the window's letters: those it uses go in with it. */
async function withLetters(svg: string): Promise<string> {
  const rules: string[] = [];
  for (const sheet of document.styleSheets) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of list) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style.getPropertyValue('font-family').replace(/["']/g, '');
      const url = /url\("?([^")]+)"?\)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (!url || !svg.includes(name)) continue;
      const data = await fetch(new URL(url, sheet.href ?? location.href)).then((r) => r.blob()).then((b) => new Promise<string>((ok) => {
        const read = new FileReader();
        read.onload = () => ok(String(read.result));
        read.readAsDataURL(b);
      })).catch(() => '');
      if (data) rules.push(`@font-face{font-family:'${name}';font-weight:${rule.style.getPropertyValue('font-weight') || 'normal'};font-style:${rule.style.getPropertyValue('font-style') || 'normal'};src:url(${data})}`);
    }
  }
  return rules.length ? svg.replace(/(<svg\b[^>]*>)/, `$1<style>${rules.join('')}</style>`) : svg;
}
async function copy(fig: HTMLElement): Promise<void> {
  const { toast } = await import('../../state/store');
  const png = await picture(fig).catch(() => null);
  if (!png) return toast('That couldn’t be copied as a picture.');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  toast('Copied as a picture.');
}

export function waysMenu(source: string, info: string, put: (next: string) => void): MenuItem[] {
  const now = readFigure(source, info)?.kind;
  const table = bare(source, info);
  return [
    { heading: 'Show it as' },
    ...waysToShow(source, info).map((k): MenuItem => ({ label: figureKind(k).name, checked: k === now, run: () => {
      const next = k === now ? null : shownAs(source, info, k);
      if (next) put(next);
    } })),
    ...(table ? [{ separator: true } as MenuItem, { label: 'A plain table', icon: 'table', run: () => put(table) } as MenuItem] : []),
  ];
}

/** The drawing put in its box, with what can be done to it. Called again with other words, it is drawn from those. */
export async function live(fig: HTMLElement, source: string, info: string, hands: FigureHands = {}): Promise<void> {
  if (!all.has(fig)) {
    fig.innerHTML = '<p class="x-fig-name"></p><div class="x-fig-draw"></div><figcaption class="x-fig-foot"></figcaption><div class="x-fig-tools"></div>';
    const tools = fig.querySelector('.x-fig-tools')!;
    const tool = (icon: IconName, say: string, run: (b: HTMLElement) => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'd-tool';
      b.title = say;
      b.setAttribute('aria-label', say);
      b.innerHTML = iconMarkup(icon, 17);
      b.onclick = (e) => (e.preventDefault(), e.stopPropagation(), run(b));
      tools.append(b);
      return b;
    };
    if (hands.put) tool('chart', 'Show it another way', (b) => { const l = all.get(fig); if (l) openMenu(b, waysMenu(l.source, l.info, (next) => l.hands.put?.(next))); });
    if (hands.open) tool('edit', 'Change what it says', () => all.get(fig)?.hands.open?.());
    tool('copy', 'Copy as a picture', () => void copy(fig));
    if (hands.put) fig.querySelector<HTMLElement>('.x-fig-draw')!.ondblclick = () => all.get(fig)?.hands.open?.();
  }
  all.set(fig, { source, info, hands, wide: 0 });
  await lettersHere(fig);
  draw(fig);
  watching ??= new ResizeObserver((seen) => {
    for (const { target } of seen) {
      const l = all.get(target as HTMLElement);
      const room = (target as HTMLElement).querySelector('.x-fig-draw');
      if (l && room && room.clientWidth && Math.abs(room.clientWidth - l.wide) > 6) draw(target as HTMLElement);
    }
  });
  watching.observe(fig);
  if (!worn) {
    worn = true;
    onWorn(() => void lettersHere().then(again));
  }
}
export { figureBlock };
export type { FigureKind };
