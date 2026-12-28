// Days that keep their meaning, Gone by, and Checked until: what the line, the keys and the menus run.

import * as A from '../../state/actions';
import type { Command, CommandContext } from '../../state/commands';
import { getState, prefs, savePrefs, toast } from '../../state/store';

const act = () => import('./act');
/** The note in front, as it can be changed: null, and said why, when it can't. */
async function page(c: CommandContext) {
  if (!getState().canEdit) return void toast('Your notes are read-only just now.');
  return c.path ? (await act()).pageOf(c.path, c.tab.id) : null;
}

/** The word the caret or the keys are in, or else the one word that leans on the caret's line. */
async function writeOne(c: CommandContext): Promise<void> {
  const p = await page(c);
  if (!p) return;
  const [{ writeDay }, { idOf, wordsIn }] = await Promise.all([act(), import('./known')]);
  const words = await wordsIn(p.path, p.text);
  const held = document.activeElement?.closest<HTMLElement>('.x-days-word')?.dataset.day;
  const line = c.view?.state.doc.lineAt(c.view.state.selection.main.head);
  const col = line && c.view ? c.view.state.selection.main.head - line.from : 0;
  const here = line ? words.filter((w) => w.line === line.number - 1) : [];
  const word = words.find((w) => idOf(w) === held) ?? here.find((w) => w.from <= col && col <= w.to) ?? (here.length === 1 ? here[0] : undefined);
  if (word) return writeDay(p, word);
  toast(here.length ? 'Put the caret in the one you mean.' : 'No word here leans on a day gone by, as far as Ironleaf can tell.');
}

export const DAYS_COMMANDS: Command[] = [
  { id: 'gone-by', name: 'Gone by', keywords: 'stale out of date old past expired still true no longer outdated lines happened due to be checked', icon: 'clock', run: () => A.openSingle('gone-by', 'current') },
  { id: 'write-day-in', name: 'Write in the day this meant', keywords: 'tomorrow yesterday which date did i mean friday', hotkey: 'Mod+.', icon: 'calendar', note: true, run: writeOne },
  { id: 'write-every-day', name: 'Write in every day in this note', keywords: 'tomorrow yesterday friday dates meant all fix real date', icon: 'calendar', note: true, run: async (c) => { const p = await page(c); if (p) await (await act()).writeEveryDay(p); } },
  { id: 'day-words', name: 'Say which day was meant, on or off', keywords: 'dotted line under tomorrow yesterday', icon: 'eye', run: () => { const on = !prefs().dayWords; void savePrefs({ dayWords: on }); toast(on ? 'Words like “tomorrow” say which day they meant.' : 'Words like “tomorrow” are left as they are.'); } },
  { id: 'mark-checked', name: 'Mark as checked', keywords: 'verify verified still right review date expires expiry good until check again trust correct', icon: 'check', note: true, run: async (c) => { if (c.path && getState().canEdit) await (await import('./checking')).askHowLong(c.path); } },
];

/** Nothing here is put into the page from the toolbar's Insert. */
export const DAYS_INSERTS: string[] = [];
