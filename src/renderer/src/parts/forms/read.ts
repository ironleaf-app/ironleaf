// A PDF form as PDF.js reads it: its boxes with the words beside them, and a copy with them filled. The one that was sent is
// only ever read.

import { asksOnPage, boxesOf, piecesOf, type FormBox, type Run, type Widget } from '../../../../shared/form-fill/fields';
import type { FormAnswer, FormAsk } from '../../../../shared/noticed/find/form';
import { saidName } from '../../lib/fileNames';
import { holdPdf, pageTextContent, pdfjsFull, releasePdf } from '../../views/pdf/pdfDoc';

/** The most pages looked at: a form is short, and a book is not one. */
const PAGES = 40;

export interface FormRead {
  boxes: FormBox[];
  /** What it asks where it has no boxes: each only to be answered by hand. */
  asks: string[];
  about: string;
}

export async function readForm(path: string): Promise<FormRead> {
  const doc = await holdPdf(path);
  try {
    const boxes: FormBox[] = [];
    const asks: string[] = [];
    let about = saidName(path.split('/').pop()!);
    for (let n = 1; n <= Math.min(doc.numPages, PAGES); n++) {
      const page = await doc.getPage(n);
      const widgets = (await page.getAnnotations({ intent: 'display' })).filter((a) => a.subtype === 'Widget') as unknown as Widget[];
      const words = await pageTextContent(path, doc, n);
      const runs = words.items.flatMap((i): Run[] => { const at = i as { str?: string; transform?: number[]; width?: number; height?: number }; return at.str && at.transform ? [{ str: at.str, x: at.transform[4], y: at.transform[5], w: at.width ?? 0, h: at.height || Math.abs(at.transform[3]) }] : []; });
      for (const b of boxesOf(n, widgets, runs)) { const had = boxes.find((x) => x.key === b.key); if (had) had.ids.push(...b.ids); else boxes.push(b); }
      const lines = piecesOf(runs).map((l) => l.map((p) => p.str).join('   '));
      if (n < 3) about += ` ${lines.slice(0, 12).join(' ')}`;
      if (!widgets.length) for (const a of asksOnPage(lines.length ? lines : await scanned(path, n))) if (!asks.includes(a)) asks.push(a);
    }
    return { boxes, asks: boxes.length ? [] : asks.slice(0, 60), about: about.slice(0, 2000) };
  } finally {
    releasePdf(path);
  }
}
const scanned = (path: string, n: number): Promise<string[]> => window.nv.ocr.page(path, n).then((p) => p.lines.map((l) => l.text), () => []);

export const askOf = (asked: readonly FormAsk[], about: string): string => JSON.stringify({ asked, about });
export const answersFor = async (asked: readonly FormAsk[], about: string): Promise<Record<string, FormAnswer>> => (await window.nv.noticed.ask<Record<string, FormAnswer>>('form', askOf(asked, about))) ?? {};

interface Fillable { annotationStorage: { setValue(id: string, v: { value: string }): void }; saveDocument(): Promise<Uint8Array>; numPages: number; getPage: Awaited<ReturnType<typeof holdPdf>>['getPage'] }

/** A copy of the form with these in its boxes. It is read again before it is given back, so a box that didn't take what was
 *  put in it is never passed over. */
export async function filled(path: string, values: ReadonlyMap<FormBox, string>): Promise<Uint8Array> {
  const m = await pdfjsFull();
  const open = async (data: Uint8Array) => { const task = m.getDocument({ data, isEvalSupported: false }); return { doc: (await task.promise) as unknown as Fillable, done: () => void task.destroy().catch(() => undefined) }; };
  const form = await open(await window.nv.pdf.bytes(path));
  let out: Uint8Array;
  try {
    for (const [box, value] of values) for (const id of box.ids) form.doc.annotationStorage.setValue(id, { value: box.options?.find((o) => o.says === value)?.is ?? value });
    out = await form.doc.saveDocument();
  } finally {
    form.done();
  }
  const copy = await open(out.slice());
  try {
    const has = new Map<string, string>();
    for (let n = 1; n <= Math.min(copy.doc.numPages, PAGES); n++) for (const a of (await (await copy.doc.getPage(n)).getAnnotations({ intent: 'display' })) as unknown as Widget[]) has.set(a.id, [a.fieldValue].flat().join(', '));
    const lost = [...values].filter(([b, v]) => { const got = has.get(b.ids[0]) ?? ''; return got !== v && got !== b.options?.find((o) => o.says === v)?.is; });
    if (lost.length) throw new Error(`This form wouldn’t take what goes in “${lost[0][0].label}”, so no copy was made.`);
  } finally {
    copy.done();
  }
  return out;
}
