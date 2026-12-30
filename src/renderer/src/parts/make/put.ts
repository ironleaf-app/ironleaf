// A block put in a note: where the caret is, with the lines it starts with. One that came with Ironleaf is written to the
// Blocks folder the first time, so it is there to be changed and goes with the notes.

import type { EditorView } from '@codemirror/view';
import { BLOCKS_FOLDER, blockWords, type BlockFound } from '../../../../shared/block-note';
import { READY_NAMES, startsNow } from '../../../../shared/blocks-ready/names';
import { pick, pickFile } from '../../components/Pickers';
import { insertBlock } from '../../editor/commands';
import { toType } from '../../editor/onPage';
import * as A from '../../state/actions';
import { editorFor, getWorkspace } from '../../state/layout';
import { getState, showError, toast } from '../../state/store';
import * as W from '../../state/workspace';
import { openBlock } from './open';

type Putting = Pick<BlockFound, 'name' | 'starts' | 'path'>;

export function putBlock(view: EditorView, block: Putting): void {
  insertBlock(view, blockWords(block.name, startsNow(block.starts, new Date())));
  // A line after it, to go on writing on.
  const { state } = view;
  const { head } = state.selection.main;
  if (head === state.doc.length) view.dispatch({ changes: { from: head, insert: '\n' }, selection: { anchor: head } });
  if (!block.path) window.nv.make.keep(block.name).catch(showError);
  // It has no height until it runs: then all of it is brought into sight.
  for (const ms of [350, 1000]) window.setTimeout(() => view.dom.querySelector('.x-make-slot[data-chosen]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), ms);
}
export const putReady = (view: EditorView, name: string): void => {
  const ready = READY_NAMES.find((r) => r.name === name)!;
  putBlock(view, { ...ready, path: getState().byPath.has(`${BLOCKS_FOLDER}/${name}.md`) ? `${BLOCKS_FOLDER}/${name}.md` : null });
};

/** Which block, of every one there is, then into the note. */
export async function choosePut(view: EditorView): Promise<void> {
  const { mine, ready } = await window.nv.make.all();
  const all = [...mine.map((b) => ({ b, section: 'Yours' })), ...ready.map((b) => ({ b, section: 'Ready to use' }))];
  const id = await pick({
    placeholder: 'Which block?',
    items: (q) => {
      const has = q.toLowerCase().split(/\s+/).filter(Boolean);
      const words = (b: BlockFound) => `${b.name} ${b.about} ${READY_NAMES.find((r) => r.name === b.name)?.keywords ?? ''}`.toLowerCase();
      return all.filter(({ b }) => has.every((h) => words(b).includes(h))).map(({ b, section }) => ({ id: b.path ?? b.name, label: b.name, sub: b.about, section }));
    },
    extraRow: () => ({ label: 'Make a new one…', run: () => openBlock(null) }),
  });
  const chosen = all.find(({ b }) => (b.path ?? b.name) === id)?.b;
  if (chosen) putBlock(view, chosen);
}

/** From the page of blocks: into a note chosen there, at its end, or where its caret was left. */
export async function putInANote(block: Putting): Promise<void> {
  const open = W.groups(getWorkspace().root).flatMap((g) => g.tabs).filter((t) => t.type === 'note' && t.path);
  const notes = getState().notes.map((n) => n.path).filter((p) => !/(?:^|\/)Blocks\//.test(p));
  const path = await pickFile('Put it in which note?', [...new Set([...open.map((t) => t.path!).reverse(), ...notes])], A.titleOf);
  if (!path) return;
  A.openPath(path, { where: 'beside', mode: 'live' });
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const tab = W.activeTab(getWorkspace());
    const whole = tab.path === path ? editorFor(tab.id)?.view() : null;
    if (!whole) continue;
    const view = toType(whole);
    if (!view.state.selection.main.head) view.dispatch({ selection: { anchor: view.state.doc.length } });
    putBlock(view, block);
    view.dispatch({ scrollIntoView: true });
    return toast(`${block.name} is in ${A.titleOf(path)}`);
  }
  toast('That note didn’t open for writing, so the block isn’t in it.');
}
