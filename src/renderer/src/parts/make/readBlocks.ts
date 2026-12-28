// The page being read. Blocks: each place the page leaves for one (read.ts) is given its box, and the box its lines again
// whenever the note's words change.

import type { BlockChange } from '../../../../shared/block-frame';
import { blocksIn, changeLines } from '../../../../shared/block-note';
import type { NotePlace } from '../types';
import type { BlockBox } from './box';
import { readAsks } from './readAsks';
import { readTabs } from './readTabs';

const pages = new Map<HTMLElement, NotePlace>();
const boxes = new Map<HTMLElement, { nth: number; box?: BlockBox }>();

function write(page: HTMLElement, nth: number, changes: BlockChange[]): void {
  const at = pages.get(page);
  const block = at && blocksIn(at.text)[nth];
  if (!block || !at.canEdit) return;
  const lines = at.text.split('\n');
  const next = changeLines(block.source, changes, block.indent);
  lines.splice(block.start + 1, block.end - block.start - 1, ...(next ? next.split('\n') : []));
  at.change(lines.join('\n'));
}

function tend(page: HTMLElement, at: NotePlace): void {
  for (const [slot, { box }] of boxes)
    if (!slot.isConnected) {
      box?.gone();
      boxes.delete(slot);
    }
  const slots = [...page.querySelectorAll<HTMLElement>('.x-make-slot[data-line]')];
  if (!slots.length) return;
  const blocks = blocksIn(at.text);
  for (const slot of slots) {
    const held = boxes.get(slot);
    if (held) {
      const now = blocks[held.nth];
      if (now) held.box?.take(now.source);
      continue;
    }
    const nth = blocks.findIndex((b) => b.start === Number(slot.dataset.line));
    if (nth < 0) continue;
    const mine: { nth: number; box?: BlockBox } = { nth };
    boxes.set(slot, mine);
    void import('./box').then((m) => {
      const block = slot.isConnected && blocksIn(pages.get(page)?.text ?? '')[nth];
      if (!block) return;
      mine.box = new m.BlockBox({ name: block.name, path: at.path, canEdit: at.canEdit, change: (c) => write(page, nth, c), out: () => page.focus() }, block.source);
      slot.append(mine.box.dom);
    });
  }
}

/** The note's page as it now stands. Gives back what to do when it goes. */
export function readBlocks(at: NotePlace): (() => void) | undefined {
  const page = at.within.current;
  if (!page || at.mode !== 'reading' || at.onPaper) return undefined;
  pages.set(page, at);
  tend(page, at);
  return () => void pages.delete(page);
}
/** The page has been drawn again with the same words. */
export function pageAgain(root: HTMLElement): void {
  for (const [page, at] of pages)
    if (page.contains(root)) {
      readTabs(page, at.path);
      readAsks(page, at.path);
      tend(page, at);
    }
}
/** The sheet has closed, or turned from Reading. */
export function endBlocks(page: HTMLElement): void {
  for (const [slot, { box }] of boxes)
    if (page.contains(slot) || !slot.isConnected) {
      box?.gone();
      boxes.delete(slot);
    }
}
