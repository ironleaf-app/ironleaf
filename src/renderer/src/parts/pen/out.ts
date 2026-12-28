// Taking the pen out, from wherever it was asked for.

import { isPrivatePath } from '../../../../shared/private';
import type { MenuItem } from '../../components/Menu';
import { getWorkspace, setWorkspace } from '../../state/layout';
import { toast } from '../../state/store';
import * as W from '../../state/workspace';
import { drawingOf, onPen, putPenAway, setPen, takePen, type Tool } from './pen';

/** Draws on the note in a tab: it is put back to being written first, if it was being read as source. */
export function drawOn(tab: string, tool?: Tool): void {
  const ws = getWorkspace();
  const at = ws && W.findTab(ws, tab)?.tab;
  if (!at?.path) return;
  if (isPrivatePath(at.path)) return toast('A private note can’t be drawn on: the drawing would be kept in the open, beside the locked words.');
  if (at.mode === 'source') setWorkspace((w) => W.updateTab(w, tab, { mode: 'live' }));
  takePen(tab, tool);
}

/** A ring without drawing one: round the words chosen, in the ink of the first pen. */
export function ringChosen(tab: string): void {
  const ready = drawingOf(tab);
  if (ready) return ready.ringChosen();
  // The page brings its ink out with the pen.
  takePen(tab);
  const off = onPen(() => {
    const d = drawingOf(tab);
    if (!d) return;
    off();
    d.ringChosen();
    putPenAway();
  });
}

export const askPaper = (tab: string): void => setPen({ asking: { tab, for: 'paper' } });
export const paperMenu = (tab: string): MenuItem => ({ label: 'Paper: lines and colour…', icon: 'file', run: () => askPaper(tab) });
