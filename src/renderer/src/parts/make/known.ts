// The blocks there are, as the window knows them: asked for once a name and place, and again when a note in a Blocks folder
// changes.

import { blockOfPath, type BlockFound } from '../../../../shared/block-note';
import { getState } from '../../state/store';

const asked = new Map<string, Promise<BlockFound | null>>();
const told = new Set<() => void>();
let timer = 0;
let seen = -1;
let print = '';

/** Every note that draws a block, and when each last changed. */
const printNow = (): string => getState().notes.filter((n) => blockOfPath(n.path)).map((n) => `${n.path}:${n.mtime}`).join('|');

export function forgetBlocks(): void {
  asked.clear();
  print = printNow();
  for (const fn of [...told]) fn();
}

export function findBlock(name: string, from: string): Promise<BlockFound | null> {
  const key = `${name.toLowerCase()}\n${from.slice(0, from.lastIndexOf('/') + 1)}`;
  let got = asked.get(key);
  if (!got) asked.set(key, (got = window.nv.make.find(name, from)));
  return got;
}

/** Told when any block's code may have changed. */
export function onBlocks(fn: () => void): () => void {
  told.add(fn);
  if (!timer) {
    [seen, print] = [getState().revision, printNow()];
    timer = window.setInterval(() => {
      if (getState().revision === seen) return;
      seen = getState().revision;
      if (printNow() !== print) forgetBlocks();
    }, 800);
  }
  return () => {
    told.delete(fn);
    if (told.size) return;
    window.clearInterval(timer);
    timer = 0;
    asked.clear();
  };
}
