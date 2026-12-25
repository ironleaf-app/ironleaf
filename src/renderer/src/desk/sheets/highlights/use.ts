// What a highlight can become: a flashcard, a task, a card on a canvas, a quote on the clipboard. Each leads back to
// where it was marked.

import { highlightCardLine, type HlColour, type LibraryHighlight } from '../../../../../shared/highlights-index';
import { prompt } from '../../../components/Dialogs';
import { pickFile } from '../../../components/Pickers';
import * as A from '../../../state/actions';
import { getState, showError, toast } from '../../../state/store';
import type { Where } from '../../../state/workspace';

const CARDS = 'Flashcards/Highlight cards.md';
const from = (h: LibraryHighlight) => (h.pdf ?? h.path).replace(/\.md$/i, '');
const spot = (h: LibraryHighlight) => (h.pdf && h.page ? `#page=${h.page}${h.id ? `&hl=${h.id}` : ''}` : '');
const link = (h: LibraryHighlight, at = spot(h)) => `[[${from(h)}${at}|${h.title.replace(/[|\]]/g, ' ')}]]`;

/** Opened where it is: a PDF at its page, a note at its line. */
export function openMark(h: LibraryHighlight, where: Where = 'current'): void {
  if (h.pdf && h.page) void A.openLink(`${h.pdf}${spot(h)}`, undefined, where);
  else if (typeof h.line === 'number') A.openAtLine(h.path, h.line, where);
  else A.openPath(h.path, { where });
}

export async function toCard(h: LibraryHighlight): Promise<void> {
  const question = (await prompt('What question does it answer?', { message: `“${h.text}”`, ok: 'Make the card' }))?.trim();
  if (!question) return;
  try {
    const text = await window.nv.notes.read(CARDS).catch(() => '---\ntags: [flashcards]\n---\n\n# Highlight cards\n\nCards made from highlights. Each comes back for review on Today.\n\n');
    await window.nv.notes.write(CARDS, `${text.replace(/\n*$/, '\n')}${highlightCardLine(question, h, from(h))}\n`);
    toast('The card is in Highlight cards.', { label: 'Open', run: () => A.openPath(CARDS) });
  } catch (err) {
    showError(err);
  }
}

export async function toTask(h: LibraryHighlight): Promise<void> {
  const words = (await prompt('What needs doing?', { value: h.text, message: 'It goes to your Inbox, with a link back to the highlight.', ok: 'Add the task' }))?.trim();
  if (!words) return;
  try {
    const r = await window.nv.capture.save({ kind: 'task', text: `${words} ${link(h, '')}`, project: null, pictures: [], files: [], toAssets: false });
    toast(r.words || 'The task is in your Inbox.');
  } catch (err) {
    showError(err);
  }
}

const CARD_COLOUR: Record<HlColour, string> = { yellow: '3', green: '4', blue: '5', pink: '1', purple: '6', orange: '2' };

export async function toCanvas(h: LibraryHighlight): Promise<void> {
  const all = getState().files.filter((f) => /\.canvas$/i.test(f.rel)).sort((a, b) => b.mtime - a.mtime);
  if (!all.length) return toast('There is no canvas yet. Make one, then put highlights on it.', { label: 'New canvas', run: () => void A.newCanvas() });
  const canvas = await pickFile('Put it on which canvas?', all.map((f) => f.rel), (p) => A.nameOf(p).replace(/\.canvas$/i, ''));
  if (!canvas) return;
  try {
    const text = await window.nv.files.readText(canvas).catch(() => '');
    const doc = (text.trim() ? JSON.parse(text) : {}) as { nodes?: { x: number; y: number; height: number }[]; edges?: unknown[] };
    const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
    const card = {
      id: `hl${Date.now().toString(36)}`,
      type: 'text',
      text: `> ${h.text}\n\n— ${link(h)}`,
      x: nodes.length ? Math.min(...nodes.map((n) => Number(n.x) || 0)) : 0,
      y: nodes.length ? Math.max(...nodes.map((n) => (Number(n.y) || 0) + (Number(n.height) || 0))) + 60 : 0,
      width: 420,
      height: Math.min(360, 110 + Math.ceil(h.text.length / 48) * 26),
      color: CARD_COLOUR[h.colour],
    };
    await window.nv.files.writeText(canvas, `${JSON.stringify({ ...doc, nodes: [...nodes, card], edges: Array.isArray(doc.edges) ? doc.edges : [] }, null, '\t')}\n`);
    toast('It is on the canvas, below what was there.', { label: 'Open it', run: () => A.openPath(canvas) });
  } catch (err) {
    showError(err);
  }
}

export const copyQuote = (h: LibraryHighlight): void => void navigator.clipboard.writeText(`> ${h.text}\n> — ${link(h)}`).then(() => toast('Copied as a quote, with a link back.'), showError);
