// A note on paper (9.0): which paper it is on, turning its pages on and off, and what is made of them: printed, or saved as a
// PDF. The pages are laid out by lib/pages.ts, the same ones that are seen in the note.

import { displayTitle } from '../../../shared/markdown';
import { readProps, changeProps } from '../../../shared/frontmatter';
import { openFree } from '../../../shared/free-page';
import { isFreePage } from '../../../shared/notebooks';
import { paperProps, PAPERS, plainPaper, readPaper, type Paper, type PaperSize } from '../../../shared/paper';
import { paperLook } from '../../../shared/paper-lines';
import { noteFontCss } from '../lib/noteFont';
import type { PageOf } from '../lib/pages';
import { frontOf } from '../../../shared/page-back';
import { stripTitleHeading } from '../../../shared/note-page';
import { stripRepeatHeading } from '../../../shared/notes-list';
import { docs } from './docs';
import { openModal } from './modals';
import { isPrivatePath } from '../../../shared/private';
import { prefs, showError, toast } from './store';

/** The paper used where this PC says it is: Letter across North America, A4 everywhere else. */
export const paperHere = (): PaperSize => (/-(?:US|CA|MX|PH|CL|CO|VE)\b/i.test(navigator.language) ? 'letter' : 'a4');
export const usualPaper = (): PaperSize => prefs().paper || paperHere();
export const paperOf = (props: Record<string, unknown> | null | undefined): Paper | null => readPaper(props, usualPaper());

/** What a note was on before its pages were turned off, so turning them on again brings it back. */
const was = new Map<string, Paper>();

function put(path: string, props: Record<string, string | null>): void {
  const now = docs.text(path);
  if (now === undefined) return;
  try {
    const next = changeProps(now, (doc) => {
      for (const [key, value] of Object.entries(props)) if (value === null) doc.delete(key);
      else doc.set(key, value);
    });
    if (next !== now) docs.update(path, next, 'paper');
  } catch (err) {
    showError(err);
  }
}
export const setPaper = (path: string, paper: Paper): void => put(path, paperProps(paper));
export function turnPages(path: string): void {
  const now = paperOf(readProps(docs.text(path) ?? ''));
  if (now) was.set(path, now);
  put(path, now ? Object.fromEntries(Object.keys(paperProps(now)).map((k) => [k, null])) : paperProps(was.get(path) ?? plainPaper(usualPaper())));
}
export const setUpPages = (path: string): void => openModal({ kind: 'paper', path });

/** A note as it is laid on paper: its words without the heading that says its name again. */
export function pageOf(path: string, whole: string, paper?: Paper): PageOf {
  const text = frontOf(whole);
  const props = readProps(text) as Record<string, unknown>;
  const title = displayTitle(path, props);
  const size = props['text size'];
  const free = isFreePage(props);
  // One laid out wide is easier to read on a sheet turned on its side.
  const usual = (): Paper => ({ ...plainPaper(usualPaper()), ...(free && openFree(text).boxes.some((b) => b.left + b.width > 900) ? { sideways: true } : {}) });
  const { lines } = paperLook(text);
  return {
    path,
    text: stripTitleHeading(free ? text : stripRepeatHeading(text, title, true), title, true),
    title,
    paper: paper ?? paperOf(props) ?? usual(),
    size: typeof size === 'number' && size >= 10 && size <= 40 ? size : prefs().fontSize,
    face: noteFontCss(props.font),
    ...(lines === 'plain' ? {} : { lines }),
  };
}

/** The note in the look's inks by day, for paper or for a file; null for a private one, which stays where it is. */
async function byDay(path: string): Promise<PageOf | null> {
  if (isPrivatePath(path)) {
    toast('Private notes stay private: they can’t be printed or saved as another file.');
    return null;
  }
  await docs.settle();
  const { look, lookChanges, looks } = prefs();
  return { ...pageOf(path, docs.text(path) ?? (await window.nv.notes.read(path))), ink: { look, lookChanges, looks } };
}

async function onPaper<T>(path: string, make: (title: string, mm: { w: number; h: number }) => Promise<T>): Promise<T | null> {
  const o = await byDay(path);
  if (!o) return null;
  const { layPages } = await import('../lib/pages');
  const { pages } = await layPages(o);
  const root = document.createElement('div');
  root.className = 'print-root paper-print';
  root.append(...pages);
  document.body.append(root);
  try {
    await (await import('../parts/pen/onSheets')).dressSheets(root, path, docs.text(path) ?? o.text);
    await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)));
    document.body.classList.add('is-printing');
    const { w, h } = PAPERS[o.paper.size];
    return await make(o.title ?? 'Note', o.paper.sideways ? { w: h, h: w } : { w, h });
  } finally {
    document.body.classList.remove('is-printing');
    root.remove();
  }
}

export async function printNote(path: string): Promise<void> {
  try {
    await onPaper(path, (title, mm) => window.nv.exports.print(title, mm));
  } catch (err) {
    showError(err);
  }
}
export async function savePages(path: string): Promise<void> {
  try {
    const file = await onPaper(path, (title, mm) => window.nv.exports.pdf(title, mm));
    if (file) saved(file);
  } catch (err) {
    showError(err);
  }
}

const saved = (file: string) => toast(`Saved ${file.split(/[\\/]/).pop()}.`, { label: 'Show', run: () => void window.nv.exports.reveal(file) });

export async function saveWord(path: string): Promise<void> {
  try {
    const o = await byDay(path);
    if (!o) return;
    const { wordOf } = await import('../lib/wordOf');
    const date = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
    const file = await window.nv.exports.word(o.title ?? 'Note', await wordOf(o, date));
    if (!file) return;
    saved(file);
    if (await (await import('../parts/pen/onSheets')).hasInk(path)) toast('The Word file has the words only. Save the pages as a PDF to keep your drawing with them.');
  } catch (err) {
    showError(err);
  }
}
