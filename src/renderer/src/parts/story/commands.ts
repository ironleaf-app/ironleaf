// Where a line came from, and Rewind: what the line, the keys and the menus run.

import { addDays, isoOf } from '../../../../shared/hub';
import { isPrivatePath } from '../../../../shared/private';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { hotkeyOf, type Command, type CommandContext } from '../../state/commands';
import { toast } from '../../state/store';
import { turnedItem } from '../meets/turned';
import { askDay, isShown, openLine, placeIn, show } from './state';
import { lineHere, lineUnder } from './where';

const onNote = (c: CommandContext) => !!placeIn(c.tab.id);

export const STORY_COMMANDS: Command[] = [
  {
    id: 'line-story',
    name: 'Where this line came from',
    keywords: 'where did this come from what does it stand on ai wrote lines of mine who wrote this line history of this line blame source origin changed before said earlier wording pasted copied from',
    hotkey: 'Mod+Alt+H',
    icon: 'history',
    note: true,
    when: onNote,
    run: (c) => {
      const line = lineHere(placeIn(c.tab.id)!);
      if (line === null) toast('Put the cursor in a line first.');
      else openLine(c.tab.id, line);
    },
  },
  {
    id: 'who-wrote-what',
    lined: true,
    name: 'Show who wrote what',
    keywords: 'authors who wrote this mine assistant ai words pasted provenance attribution blame',
    hotkey: 'Mod+Alt+W',
    icon: 'people',
    note: true,
    when: onNote,
    run: (c) => c.path && show(c.path),
  },
  {
    id: 'rewind',
    name: 'Rewind',
    keywords: 'time machine go back in time past day history all notes as they were yesterday last week last month restore deleted note earlier versions snapshot',
    hotkey: 'Mod+Alt+R',
    icon: 'history',
    run: () => A.openSingle('rewind', 'current'),
  },
];

/** The ones the toolbar's Insert offers, by id. Nothing here is put in a page. */
export const STORY_INSERTS: string[] = [];

/** For the right-click menu: the story of the line under the pointer. */
export function lineItems(target: HTMLElement | null, x: number, y: number): MenuItem[] {
  const at = lineUnder(target, x, y);
  if (!at) return [];
  return [{ separator: true }, { label: 'Where this line came from', icon: 'history', hotkey: hotkeyOf(STORY_COMMANDS[0]), run: () => openLine(at.tab, at.line) }, ...turnedItem(at.tab, at.line)];
}

/** Rewind, on a day: with a note, only that one is on the scale. */
export function rewindTo(day: string, path?: string): void {
  askDay(day, path);
  A.openSingle('rewind', 'current');
}
/** One note or project, a week back to begin with. */
export const rewindItem = (path: string, label = 'Rewind this note'): MenuItem => ({ label, icon: 'history', run: () => rewindTo(addDays(isoOf(new Date()), -7), path) });

/** For a note's own menu. */
export function noteItems(path: string, tab: string): { view: MenuItem[]; page: MenuItem[] } {
  return {
    view: placeIn(tab) && !placeIn(tab)!.free ? [{ label: 'Who wrote what', icon: 'people', checked: isShown(path), hotkey: hotkeyOf(STORY_COMMANDS[1]), run: () => show(path) }] : [],
    page: isPrivatePath(path) ? [] : [rewindItem(path)],
  };
}
