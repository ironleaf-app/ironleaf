// Where a line came from, and Rewind: what the page needs while it is written. A paste is noticed as it lands, so the
// page its words were copied on can be remembered; and there is room for the band of who wrote what.

import { Compartment, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { isPrivatePath } from '../../../../shared/private';
import type { EditorPlace } from '../types';

/** The band beside the lines (band.ts), put in here while it is shown. */
export const bandRoom = new Compartment();

/** A paste that puts its words in a moment after the keys, as one that asks for a page's name does. */
const SOON = 400;
/** The last words copied out of a note here, so pasting them elsewhere knows where from. */
let copied: { note: string; words: string } | null = null;
const same = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');

export function storyEditor(at: EditorPlace): Extension {
  if (!at.path || isPrivatePath(at.path)) return [];
  let pasted: { until: number; words: string } | null = null;
  const copying = (_e: ClipboardEvent, view: EditorView) => {
    const words = view.state.selection.ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join('\n');
    if (words.trim()) copied = { note: at.path, words };
  };
  return [
    bandRoom.of([]),
    EditorView.domEventObservers({
      copy: copying,
      cut: copying,
      paste: (e) => {
        const words = e.clipboardData?.getData('text/plain') ?? '';
        pasted = words.trim() ? { until: Date.now() + SOON, words } : null;
      },
    }),
    EditorView.updateListener.of((u) => {
      if (!pasted || !u.docChanged) return;
      if (Date.now() > pasted.until) return void (pasted = null);
      const lines: { text: string; share: number }[] = [];
      u.changes.iterChanges((_a, _b, from, to) => {
        for (let pos = from; pos <= to; ) {
          const line = u.state.doc.lineAt(pos);
          const own = Math.min(to, line.to) - Math.max(from, line.from);
          if (line.length) lines.push({ text: line.text, share: own / line.length });
          pos = line.to + 1;
        }
      });
      const { words } = pasted;
      pasted = null;
      // A word pasted into a line of your own doesn't make it a pasted line.
      const whole = lines.filter((l) => l.share >= 0.6).map((l) => l.text);
      if (!whole.length) return;
      const note = copied && same(copied.words, words) ? copied.note : undefined;
      void import('../../../../shared/line-source').then(({ lineMark }) => window.nv.story.pasted(at.path, { lines: whole.map(lineMark).filter(Boolean), ...(note && { note }) })).catch(() => undefined);
    }),
  ];
}
