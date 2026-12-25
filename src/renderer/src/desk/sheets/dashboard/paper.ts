// A report copied out alone, its name and the words under it first: on paper, in ink whatever the desk is, or as one
// long picture of how it stands on the desk now. Its charts are drawn again as wide as they stand there.

import { inHouseInk } from '../../../lib/wear';
import { pictureOf } from '../view/Plot';

const INKS = ['--sheet-2', '--sheet-3', '--rule', '--rule-2', '--ink', '--ink-2', '--ink-3', '--ink-4', '--leaf', '--leaf-2', '--wash', '--wash-2', '--red', '--amber', '--hi', '--hi-green', '--hi-blue', '--hi-pink', '--hi-purple', '--hi-orange'];
const drawn = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

function copyOut(page: HTMLElement, title: string, say: string, width?: number): { paper: HTMLElement; copy: HTMLElement } {
  const paper = document.createElement('div');
  paper.className = 'print-root rc rc-paper';
  if (width) paper.style.width = `${width}px`;
  const [name, words, copy] = [document.createElement('h1'), document.createElement('p'), page.cloneNode(true) as HTMLElement];
  name.textContent = title;
  words.textContent = say;
  paper.append(name, words, copy);
  document.body.append(paper);
  // A table or a timeline wider than its place is set smaller as a whole; a narrower table is spread to fill it.
  copy.querySelectorAll<HTMLElement>('.rc-grid, .rc-time-in').forEach((el) => {
    const box = el.parentElement!;
    delete box.dataset.over;
    const [room, wide] = [box.clientWidth, el.offsetWidth];
    if (wide > room) return void (el.style.zoom = String(room / wide));
    el.querySelectorAll('col').forEach((c) => (c.style.width = `${(100 * parseFloat(c.style.width)) / wide}%`));
    el.style.width = '100%';
  });
  return { paper, copy };
}

/** Each chart as a picture of itself. */
function drawCharts(page: HTMLElement, copy: HTMLElement): void {
  const boxes = copy.querySelectorAll<HTMLElement>('.rc-plot-ink');
  page.querySelectorAll<HTMLElement>('.rc-plot-ink').forEach((el, i) => {
    const picture = new Image();
    picture.src = pictureOf(el, boxes[i].clientWidth);
    boxes[i].replaceChildren(picture);
    for (const held of [boxes[i], boxes[i].closest<HTMLElement>('.rc-plot')!.parentElement!]) held.style.height = 'auto';
  });
}
const pictures = (copy: HTMLElement) => [...copy.querySelectorAll('img')];
const ready = (copy: HTMLElement) => Promise.all(pictures(copy).map((img) => img.decode().catch(() => {})));

/** Saved as a PDF where the person says; null when they change their mind. */
export async function printPage(page: HTMLElement, title: string, say: string): Promise<string | null> {
  const { paper, copy } = copyOut(page, title, say);
  try {
    // The desk turns light for as long as it takes to read its inks and draw the charts in them.
    await inHouseInk(async () => {
      await drawn();
      for (const ink of INKS) paper.style.setProperty(ink, getComputedStyle(document.documentElement).getPropertyValue(ink));
      drawCharts(page, copy);
    });
    await ready(copy);
    document.body.classList.add('is-printing');
    return await window.nv.exports.pdf(title);
  } finally {
    document.body.classList.remove('is-printing');
    paper.remove();
  }
}

const asData = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob();
  return new Promise((done, failed) => {
    const read = new FileReader();
    read.onload = () => done(String(read.result));
    read.onerror = () => failed(read.error);
    read.readAsDataURL(blob);
  });
};

const bare = (family: string) => family.trim().replace(/["']/g, '');

/** Every rule the desk is drawn by, and the letters it is using: a picture has nothing else to go by. The rules are read
 *  as they were written, because the browser's own words for one leave out a `font` made of tokens. */
async function dress(): Promise<string> {
  const inUse = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => bare(f.family)));
  const out: string[] = [];
  for (const sheet of document.styleSheets) {
    const { href, ownerNode } = sheet;
    let rules = href ? await (await fetch(href)).text() : (ownerNode?.textContent ?? '');
    for (const [face] of rules.matchAll(/@font-face\s*\{[^}]*\}/g)) {
      const file = /url\(["']?([^"')]+)/.exec(face)?.[1];
      const letters = file && inUse.has(bare(/font-family:([^;}]+)/.exec(face)?.[1] ?? '')) ? face.replace(/url\([^)]*\)/, `url("${await asData(new URL(file, href ?? location.href).href)}")`) : '';
      rules = rules.replace(face, () => letters);
    }
    out.push(rules);
  }
  return out.join('\n');
}

const EDGE = 48;

/** Saved as one picture, as long as the page is, where the person says; null when they change their mind. */
export async function savePicture(page: HTMLElement, title: string, say: string): Promise<string | null> {
  const width = page.clientWidth;
  const { paper, copy } = copyOut(page, title, say, width);
  try {
    drawCharts(page, copy);
    await ready(copy);
    for (const img of pictures(copy)) if (!img.src.startsWith('data:')) img.src = await asData(img.src).catch(() => img.src);
    const [wide, tall] = [width + 2 * EDGE, paper.offsetHeight + 2 * EDGE];
    paper.style.cssText += `; position: static; padding: ${EDGE}px; box-sizing: content-box;`;
    const root = document.documentElement;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${tall}" data-theme="${root.dataset.theme ?? ''}" style="${(root.getAttribute('style') ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"><style><![CDATA[${await dress()}]]></style><foreignObject width="${wide}" height="${tall}">${new XMLSerializer().serializeToString(paper)}</foreignObject></svg>`;
    const picture = new Image();
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await picture.decode();
    const canvas = document.createElement('canvas');
    // Twice as fine as the desk, as far as a canvas goes.
    const fine = Math.min(2, 16000 / tall);
    [canvas.width, canvas.height] = [wide * fine, tall * fine];
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = getComputedStyle(root).getPropertyValue('--sheet');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('This page is too long to save as a picture. Print it as a PDF instead.');
    return await window.nv.exports.drawing(title, 'png', new Uint8Array(await blob.arrayBuffer()));
  } finally {
    paper.remove();
  }
}
