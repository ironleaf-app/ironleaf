// One page of a PDF standing in a note as a picture of itself, to be written on: drawn by the reader's own PDF code,
// as sharp as it is shown, and only when it is near being seen.

import { pdfjs, type PdfPageProxy } from '../../lib/pdfThumb';
import { fileUrl } from '../../lib/resolve';
import { askToDraw } from '../../views/pdf/drawQueue';

type Doc = { numPages: number; getPage(n: number): Promise<PdfPageProxy> };
const docs = new Map<string, { doc: Promise<Doc>; users: number; close(): void }>();

/** The PDF, open while any page of it is wanted. */
function hold(file: string): Promise<Doc> {
  let has = docs.get(file);
  if (!has) {
    let task: { destroy(): Promise<void> } | null = null;
    const doc = (async () => {
      const [m, data] = await Promise.all([pdfjs(), fetch(fileUrl(file)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('gone'))))]);
      const opened = m.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableAutoFetch: true, disableStream: true });
      task = opened;
      return opened.promise;
    })();
    has = { doc, users: 0, close: () => void task?.destroy().catch(() => undefined) };
    docs.set(file, has);
  }
  has.users++;
  return has.doc;
}
function letGo(file: string): void {
  const has = docs.get(file);
  if (!has || --has.users > 0) return;
  // Scrolling away and back again opens it once, not every time.
  setTimeout(() => {
    if (has.users > 0 || docs.get(file) !== has) return;
    docs.delete(file);
    has.close();
  }, 8000);
}

export async function pagesOf(file: string): Promise<number> {
  try {
    return (await hold(file)).numPages;
  } finally {
    letGo(file);
  }
}

/** A picture of a page this many pixels wide, and how tall it is for its width. */
export async function picturePage(file: string, page: number, wide: number): Promise<{ url: string; tall: number }> {
  try {
    const doc = await hold(file);
    if (page < 1 || page > doc.numPages) throw new Error('no such page');
    const one = await doc.getPage(page);
    const life = one.getViewport({ scale: 1 });
    const viewport = one.getViewport({ scale: Math.min(6, wide / Math.max(1, life.width)) });
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(viewport.width)), height: Math.max(1, Math.round(viewport.height)) });
    await one.render({ canvasContext: canvas.getContext('2d')!, viewport, background: '#ffffff' }).promise;
    const blob = await new Promise<Blob | null>((go) => canvas.toBlob(go, 'image/png'));
    if (!blob) throw new Error('not drawn');
    return { url: URL.createObjectURL(blob), tall: life.height / Math.max(1, life.width) };
  } finally {
    letGo(file);
  }
}

const said = (box: HTMLElement, words: string) => {
  box.textContent = words;
  box.dataset.gone = '';
};

/** Fills the box of a page. Straight away for paper; otherwise when it comes near, and again when it is shown larger. */
export function fillPage(box: HTMLElement, now = false, changed?: () => void): Promise<void> {
  const file = box.dataset.file ?? '';
  const page = Number(box.dataset.page) || 1;
  if (!file || box.dataset.filled) return Promise.resolve();
  box.dataset.filled = '1';
  const img = new Image();
  img.alt = `Page ${page} of ${file.split('/').pop()}`;
  img.draggable = false;
  let drawn = 0;
  const draw = async () => {
    const wide = Math.ceil((box.clientWidth || 640) * (now ? 3 : Math.max(1.5, window.devicePixelRatio)));
    if (wide <= drawn * 1.1) return;
    drawn = wide;
    try {
      const { url, tall } = await picturePage(file, page, wide);
      const was = img.src;
      img.src = url;
      await img.decode();
      if (was) URL.revokeObjectURL(was);
      box.style.aspectRatio = String(1 / tall);
      if (!img.isConnected) box.replaceChildren(img);
      changed?.();
    } catch {
      said(box, `Page ${page} of ${file.split('/').pop()} can’t be shown.`);
    }
  };
  if (now) return draw();
  const near = new IntersectionObserver((all) => {
    if (!all.some((e) => e.isIntersecting)) return;
    near.disconnect();
    askToDraw(0, draw);
    let wait: ReturnType<typeof setTimeout> | undefined;
    new ResizeObserver((_all, see) => {
      if (!box.isConnected) return see.disconnect();
      clearTimeout(wait);
      wait = setTimeout(() => askToDraw(1, draw), 250);
    }).observe(box);
  }, { rootMargin: '900px 0px' });
  near.observe(box);
  return Promise.resolve();
}
