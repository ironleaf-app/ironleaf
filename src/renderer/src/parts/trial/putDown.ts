// The desk put down and laid out again: what each sheet needs to come back as it was, and the clearing between.

import type { KeptSheet, PutDown } from '../../../../shared/put-down';
import { guesses, type Guess } from '../../../../shared/put-down-next';
import type { ViewMode } from '../../../../shared/prefs';
import { isPrivatePath } from '../../../../shared/private';
import { sheetName } from '../../desk/names';
import { projectInFolder } from '../../state/projectWorkspace';
import { folderOf } from '../../state/actions';
import { docs } from '../../state/docs';
import { editorFor, getWorkspace, setWorkspace } from '../../state/layout';
import { armRestore, noteScroll, placeKey, readScroll } from '../../state/pageScroll';
import { getState, showError, toast } from '../../state/store';
import * as W from '../../state/workspace';
import { pickedNow, setPicked } from './downs';

const deskTabs = (): W.TabState[] => W.activeGroup(getWorkspace()).tabs.filter((t) => t.type !== 'empty' && !isPrivatePath(t.path));
const caretOf = (id: string) => editorFor(id)?.view()?.state.selection.main.head;

/** What the slip opens with. */
export interface Asked { name: string; line: string; guesses: Guess[]; sheets: string[]; locked: number; again: PutDown | null }

/** The project a note is in, else the note. */
function nameFor(tab: W.TabState | undefined): string {
  if (!tab) return '';
  const known = getState().byPath;
  const project = tab.path && tab.type === 'note' ? projectInFolder(folderOf(tab.path)) : tab.path;
  return (project && known.get(project)?.title) || sheetName(tab);
}

export async function lookAtDesk(): Promise<Asked> {
  const tabs = deskTabs();
  const front = tabs.find((t) => t.id === W.activeTab(getWorkspace()).id) ?? tabs[0];
  const known = getState().byPath;
  // A project and its try are the same note: read once.
  const notes = [front, ...tabs.filter((t) => t !== front)].filter((t, i, all): t is W.TabState => !!t?.path && known.has(t.path) && all.findIndex((x) => x?.path === t.path) === i);
  const texts = await Promise.all(
    notes.map(async (t) => {
      const text = editorFor(t.id)?.getText() ?? (await window.nv.notes.read(t.path!).catch(() => ''));
      return { title: known.get(t.path!)!.title, path: t.path, text, caret: caretOf(t.id) };
    }),
  );
  const found = guesses(texts, new Date());
  // Picked up a while ago and put down again: the same one, with its own name and line.
  const on = pickedNow();
  const again = on && tabs.some((t) => t.id === on.tab) ? on.down : null;
  const locked = W.activeGroup(getWorkspace()).tabs.filter((t) => isPrivatePath(t.path)).length;
  return { name: again?.name ?? nameFor(front), line: again?.line || found[0]?.words || '', guesses: found, sheets: tabs.map(sheetName), locked, again };
}

export const keptSheet = (t: W.TabState): KeptSheet => {
  const top = readScroll(placeKey(t.id, t.type, t.path, t.section));
  const caret = caretOf(t.id);
  return {
    id: t.id, type: t.type, title: sheetName(t),
    ...(t.path ? { path: t.path } : {}), ...(t.mode ? { mode: t.mode } : {}), ...(t.section ? { section: t.section } : {}), ...(t.from ? { from: t.from } : {}),
    ...(t.pinned ? { pinned: true } : {}), ...(t.kept ? { kept: true } : {}), ...(top ? { top } : {}), ...(caret ? { caret } : {}),
  };
};

/** Other sheets on the desk, as one step: Back has the ones before. */
export const lay = (tabs: W.TabState[], active: string) => setWorkspace((w) => ({ ...w, root: { ...W.activeGroup(w), tabs, active }, activeGroup: W.activeGroup(w).id, nav: (w.nav ?? 0) + 1 }));

export async function putDown(name: string, line: string, again: PutDown | null): Promise<void> {
  const sheets = deskTabs().map(keptSheet);
  if (!sheets.length) return toast('There is nothing on the desk to put down.');
  // Words still being typed are part of what is put down.
  await docs.settle();
  const was = W.activeGroup(getWorkspace());
  const down: PutDown = { id: again?.id ?? W.newId('d'), name, line, at: new Date().toISOString(), front: was.active, sheets };
  await window.nv.trial.putDown(down);
  setPicked(null);
  const clear = W.emptyTab();
  lay([clear], clear.id);
  const undo = async () => {
    await (again ? window.nv.trial.putDown(again) : window.nv.trial.forget(down.id));
    for (const t of was.tabs) armRestore(t.id);
    lay(was.tabs, was.active);
  };
  toast(`Put down: ${name}.`, { label: 'Undo', run: () => void undo().catch(showError) });
}

/** The caret back where it stood, once the sheet's editor is there. */
function caretBack(tab: string, at: number, tries = 0): void {
  const view = editorFor(tab)?.view();
  if (view) view.dispatch({ selection: { anchor: Math.min(at, view.state.doc.length) } });
  else if (tries < 25) window.setTimeout(() => caretBack(tab, at, tries + 1), 120);
}

/** Sheets as they were kept, each a new one, that will open where they were being read; and the new name of the one in front. */
export function bringBack(here: readonly KeptSheet[], inFront: string, movedTo: (path: string) => string = (p) => p): { tabs: W.TabState[]; front?: string } {
  const ids = new Map(here.map((s) => [s.id, W.newId('t')]));
  const tabs: W.TabState[] = here.map((s) => ({
    ...W.emptyTab(), id: ids.get(s.id)!, type: s.type as W.ViewType,
    ...(s.path ? { path: movedTo(s.path) } : {}), ...(s.mode ? { mode: s.mode as ViewMode } : {}), ...(s.section ? { section: s.section } : {}),
    ...(s.from && ids.has(s.from) ? { from: ids.get(s.from) } : {}), ...(s.pinned ? { pinned: true } : {}), ...(s.kept ? { kept: true } : {}),
  }));
  here.forEach((s, i) => {
    const t = tabs[i];
    if (s.top) {
      noteScroll(placeKey(t.id, t.type, t.path, t.section), s.top);
      armRestore(t.id);
    }
    if (s.caret) caretBack(t.id, s.caret);
  });
  return { tabs, front: ids.get(inFront) };
}

export async function pickUp(down: PutDown): Promise<void> {
  const since = await window.nv.trial.since(down.id);
  const back = bringBack(down.sheets.filter((s) => !s.path || since[s.path]?.path !== null), down.front, (p) => since[p]?.path ?? p);
  const tabs = back.tabs.length ? back.tabs : [W.emptyTab()];
  const front = back.front ?? tabs[0].id;
  setPicked({ down, tab: front, since });
  lay(tabs, front);
}

export async function forget(down: PutDown, says: string): Promise<void> {
  await window.nv.trial.forget(down.id);
  const was = pickedNow();
  if (was?.down.id === down.id) setPicked(null);
  toast(says, { label: 'Undo', run: () => void window.nv.trial.remember(down.id).then(() => was && was.down.id === down.id && setPicked(was), showError) });
}
