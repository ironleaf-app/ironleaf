// The canvases a note sits on (3.1 links3, #25), for its context: each canvas read once and kept until its file changes
// (its modified time in the file list), so opening a note's context costs one look over the kept answers. Pure reading
// lives in src/shared/canvas-refs.ts.

import { canvasFileRefs, cardsFor, type CanvasRef } from '../../../shared/canvas-refs';
import { getState } from '../state/store';

const kept = new Map<string, { mtime: number; refs: CanvasRef[] }>();

export interface NoteOnCanvas {
  canvas: string;
  title: string;
  card: string;
  /** How many cards there show the note. */
  cards: number;
}

/** The canvases whose cards show a note, by name. */
export async function canvasesHolding(notePath: string): Promise<NoteOnCanvas[]> {
  const canvases = getState().files.filter((f) => /\.canvas$/i.test(f.rel));
  const stale = canvases.filter((f) => kept.get(f.rel)?.mtime !== f.mtime);
  // A few at a time, so a vault of boards never floods the bridge.
  for (let i = 0; i < stale.length; i += 8)
    await Promise.all(
      stale.slice(i, i + 8).map(async (f) => {
        const text = await window.nv.files.readText(f.rel).catch(() => '');
        kept.set(f.rel, { mtime: f.mtime, refs: canvasFileRefs(text) });
      }),
    );
  const live = new Set(canvases.map((f) => f.rel));
  for (const k of kept.keys()) if (!live.has(k)) kept.delete(k);
  const out: NoteOnCanvas[] = [];
  for (const f of canvases) {
    const cards = cardsFor(kept.get(f.rel)?.refs ?? [], notePath);
    if (cards.length) out.push({ canvas: f.rel, title: f.rel.split('/').pop()!.replace(/\.canvas$/i, ''), card: cards[0], cards: cards.length });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}
