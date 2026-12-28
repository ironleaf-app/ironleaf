// Marking a note as right for a while: how long, and what is written in it. All of it is in the note's own details.

import { againOn, checkedOf, LENGTHS, markChecked, markWrong, sameAgain, unmark, type Checked, type HowLong } from '../../../../shared/checked';
import { sayDay } from '../../../../shared/day-count';
import { readProps } from '../../../../shared/frontmatter';
import { isPrivatePath } from '../../../../shared/private';
import { choose, prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { dayTyped, typedDay } from '../../desk/work/plan';
import { docs } from '../../state/docs';
import { getState, showError, toast } from '../../state/store';
import { today } from './known';

/** What the note says of itself: as it stands this moment when it is open, or else as it was saved. */
function checkOf(path: string): Checked | null {
  const text = docs.text(path);
  return checkedOf(text === undefined ? getState().byPath.get(path)?.props : readProps(text));
}

let me: string | null | undefined;
/** Your own name, asked for once. */
export async function myName(): Promise<string | null> {
  me ??= await window.nv.days.me().catch(() => null);
  return me ?? null;
}

/** Takes a change back. */
export type Undo = () => void;

/** Changes a note's details, open or not, and says so. */
async function change(path: string, how: (text: string) => string, words: string): Promise<Undo> {
  const was = await docs.readThrough(path);
  const next = how(was);
  await docs.writeThrough(path, next, 'days');
  const back = async () => {
    if ((await docs.readThrough(path)) !== next) return toast('The note has changed since, so it was left as it is.');
    await docs.writeThrough(path, was, 'days');
  };
  const undo = () => void back().catch(showError);
  toast(words, { label: 'Undo', run: undo }, 8000);
  return undo;
}

export async function check(path: string, long: HowLong): Promise<Undo> {
  const day = today();
  const again = againOn(day, long);
  const by = await myName();
  const undo = await change(path, (text) => markChecked(text, day, long, by), again ? `Checked. Ironleaf asks again on ${sayDay(again, day)}.` : 'Checked, for good.');
  // The words it had, so a change since can be told. Nothing is kept of a private note.
  if (!isPrivatePath(path)) await window.nv.days.checked(path, day, await docs.readThrough(path));
  return undo;
}
export const checkAgain = (path: string): Promise<Undo> => check(path, sameAgain(checkOf(path) ?? { on: today() }, today()));
export const outOfDate = (path: string): Promise<Undo> => change(path, (text) => markWrong(text, today()), 'It says at the top that it is out of date.');
const clear = (path: string): Promise<Undo> => change(path, unmark, 'No longer marked as checked.');

async function chooseDay(path: string): Promise<void> {
  const typed = await prompt('Good until when?', { value: dayTyped(againOn(today(), { months: 3 })!), message: 'Friday, 24 Mar, 30 Jun 2027.', ok: 'Mark as checked' });
  if (!typed?.trim()) return;
  const iso = typedDay(typed, today());
  if (!iso || iso <= today()) return toast(iso ? 'Choose a day still to come.' : 'Ironleaf can’t read that as a day. Try 24 Mar.');
  await check(path, { until: iso });
}

const run = (job: Promise<unknown>) => void job.catch(showError);
/** How long it is good for, each with its day. */
export function lengths(path: string): MenuItem[] {
  const day = today();
  const has = checkOf(path);
  return [
    ...LENGTHS.map((l): MenuItem => ({ label: l.label, hint: sayDay(againOn(day, l.long)!, day), run: () => run(check(path, l.long)) })),
    { label: 'Until a day of your own…', run: () => run(chooseDay(path)) },
    { label: 'For good', run: () => run(check(path, 'always')) },
    ...(has
      ? [
          { separator: true } as MenuItem,
          ...(has.wrong ? [] : [{ label: 'It’s out of date', icon: 'flag', run: () => run(outOfDate(path)) } as MenuItem]),
          { label: 'Take the mark off', icon: 'close', run: () => run(clear(path)) } as MenuItem,
        ]
      : []),
  ];
}

/** Its row in a note's menu. */
export function checkMenu(path: string, canEdit: boolean): MenuItem {
  const has = checkOf(path);
  const hint = has && (has.wrong ? 'Out of date' : has.again ? `Until ${sayDay(has.again, today())}` : 'For good');
  return { label: 'Mark as checked', icon: 'check', disabled: !canEdit, ...(hint && { hint }), submenu: lengths(path) };
}

/** The same choices from the keys, where there is no button to hang a menu on. */
export async function askHowLong(path: string): Promise<void> {
  const day = today();
  const id = await choose('Good for how long?', [...LENGTHS.map((l) => ({ id: l.id, label: l.label, primary: l.id === '3' })), { id: 'day', label: 'A day of my own' }, { id: 'always', label: 'For good' }], `Marks this note as right today, and asks again when the time is up. Three months is ${sayDay(againOn(day, { months: 3 })!, day)}.`);
  if (id === 'day') return chooseDay(path);
  const long = id === 'always' ? id : LENGTHS.find((l) => l.id === id)?.long;
  if (long) await check(path, long);
}
