// Which pages are turned over, by tab: the button, the key, the menu and Find all turn the same one.

import { useSyncExternalStore } from 'react';
import { inWords } from '../../../../shared/noticed/say';
import { wordsFrom } from '../../editor/propsGuard';
import { openPath } from '../../state/actions';
import { docs } from '../../state/docs';
import { editorFor } from '../../state/layout';
import { toast } from '../../state/store';

const over = new Map<string, string>();
const listeners = new Set<() => void>();
const say = () => listeners.forEach((fn) => fn());

export const isOver = (tab: string, path: string): boolean => over.get(tab) === path;
export const useOver = (tab: string, path: string): boolean =>
  useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => isOver(tab, path));

/** Turns a tab's page over, or back to its front. */
export function turnOver(tab: string, path: string, to = !isOver(tab, path)): void {
  if (to && docs.isShared(path)) {
    toast('Other people have this folder too, so its pages have no back. Keep words of your own in a note of your own.');
    return;
  }
  if (to) over.set(tab, path);
  else over.delete(tab);
  say();
  if (!to) requestAnimationFrame(() => editorFor(tab)?.focus());
}

let wanted = '';
/** Opens a page on its back. */
export function openBack(path: string, where?: Parameters<typeof openPath>[1]): void {
  wanted = path;
  openPath(path, where);
  say();
}
/** Whether this page was asked for by its back: the first sheet that shows it turns it over. */
export const useWanted = (path: string): boolean => useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => wanted === path);
export const found = (): void => void (wanted = '');

/** The lines chosen on the front, or the one the caret is in, go to the back, with one Undo. */
export function moveToBack(tab: string, path: string): void {
  const view = editorFor(tab)?.view();
  const had = docs.back(path);
  if (!view || had === undefined || isOver(tab, path)) return turnOver(tab, path, true);
  const { from, to } = view.state.selection.main;
  const { doc } = view.state;
  const [a, b] = [doc.lineAt(from), doc.lineAt(to)];
  const words = view.state.sliceDoc(a.from, b.to).trim();
  if (!words || a.from < wordsFrom(view.state)) return void toast('Put the caret in a line of the page first, or choose the lines to move.');
  const before = doc.toString();
  const last = b.to === doc.length;
  view.dispatch({ changes: { from: last ? Math.max(0, a.from - 1) : a.from, to: last ? b.to : b.to + 1 }, userEvent: 'delete.cut' });
  const front = view.state.doc.toString();
  const now = [had, words].filter(Boolean).join('\n\n');
  docs.setBack(path, now);
  const many = words.split('\n').filter((l) => l.trim()).length;
  toast(many === 1 ? 'That line is on the back now.' : `Those ${inWords(many)} lines are on the back now.`, {
    label: 'Undo',
    run: () => {
      if (docs.text(path) !== front || docs.back(path) !== now) return void toast('The page changed since, so nothing was undone.');
      docs.setBack(path, had);
      docs.update(path, before, 'undo-back');
      toast('Undone.');
    },
  });
}
