// A PDF brought into a note to write on: from this computer, from among the notes, or dropped on the page.

import type { EditorView } from '@codemirror/view';
import { openMenu } from '../../components/Menu';
import { pick } from '../../components/Pickers';
import { fuzzyFilter } from '../../lib/fuzzy';
import { writeLink } from '../../lib/links';
import { titleOf } from '../../state/actions';
import { getState, loadFiles, showError } from '../../state/store';
import { setPen } from './pen';

const ask = (tab: string, file: string) => setPen({ asking: { tab, for: 'pdf', file } });

/** Keeps a copy with the note's other files, and gives back where. */
async function keep(file: File, note: string): Promise<string | null> {
  try {
    const rel = await window.nv.files.saveAttachment(file.name, new Uint8Array(await file.arrayBuffer()), note);
    await loadFiles();
    return rel;
  } catch (err) {
    showError(err);
    return null;
  }
}

export async function choosePdf(tab: string, note: string): Promise<void> {
  const pdfs = getState().files.filter((f) => /\.pdf$/i.test(f.rel)).sort((a, b) => b.mtime - a.mtime).map((f) => f.rel);
  const here = '\u0000';
  const chosen = pdfs.length
    ? await pick({
        placeholder: 'Which PDF?',
        items: (q) => {
          const found = fuzzyFilter(pdfs, q, (p) => p).slice(0, 200).map((p) => ({ id: p, label: titleOf(p), detail: p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : undefined }));
          const other = { id: here, label: 'Choose one from this computer…' };
          return q.trim() ? [...found, other] : [other, ...found];
        },
      })
    : here;
  if (!chosen) return;
  if (chosen !== here) return ask(tab, chosen);
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/pdf,.pdf' });
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void keep(file, note).then((rel) => rel && ask(tab, rel));
  });
  input.click();
}

/** Dropped on the page: written on, shown in its frame, or only linked to. */
export function droppedPdf(view: EditorView, at: { clientX: number; clientY: number }, tab: string, note: string, what: File | string): void {
  const pos = view.posAtCoords({ x: at.clientX, y: at.clientY }) ?? view.state.selection.main.head;
  const place = async () => (typeof what === 'string' ? what : keep(what, note));
  const put = (embed: boolean) => async () => {
    const rel = await place();
    if (!rel) return;
    const insert = writeLink(rel, note, { embed });
    const to = Math.min(pos, view.state.doc.length);
    view.dispatch({ changes: { from: to, insert }, selection: { anchor: to + insert.length }, userEvent: 'input.drop' });
    view.focus();
  };
  view.dispatch({ selection: { anchor: pos } });
  openMenu(at, [
    { label: 'Put its pages in the note, to write on', icon: 'pencil', run: () => void place().then((rel) => rel && ask(tab, rel)) },
    { label: 'Show it in the note', icon: 'pdf', run: () => void put(true)() },
    { label: 'Link to it', icon: 'link', run: () => void put(false)() },
  ]);
}
