// What can be done with a line that has gone by, each with its way back.

import type { GoneLine } from '../../../../shared/gone-by';
import { itHappened, onAnotherDay } from '../../../../shared/day-acts';
import { plusDays, sayDay, weekdayOf } from '../../../../shared/day-count';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { typedDay } from '../../desk/work/plan';
import { docs } from '../../state/docs';
import { toast } from '../../state/store';
import { today } from './known';

/** Something done: what to say, and how to take it back. */
export interface Did {
  words: string;
  undo(): Promise<void>;
}

async function write(g: GoneLine, how: (text: string) => string | null, words: string): Promise<Did> {
  const was = await docs.readThrough(g.path);
  const next = how(was);
  if (next === null) throw new Error('That line has changed since. Open the note to see it.');
  await docs.writeThrough(g.path, next, 'days');
  return {
    words,
    undo: async () => {
      if ((await docs.readThrough(g.path)) !== next) throw new Error('The note has changed since, so it was left as it is.');
      await docs.writeThrough(g.path, was, 'days');
    },
  };
}

export const happened = (g: GoneLine): Promise<Did> => write(g, (text) => itHappened(text, g, today()), g.task ? 'Ticked.' : g.kind === 'until' ? 'It says it has ended.' : 'It says it is done.');
export const moveTo = (g: GoneLine, iso: string): Promise<Did> => write(g, (text) => onAnotherDay(text, g, iso, today()), `Now it says ${sayDay(iso, today())}.`);

export async function putAside(g: GoneLine, until: 'rest' | 'never'): Promise<Did> {
  await window.nv.days.aside(g.path, g.key, until);
  return { words: until === 'rest' ? 'Still true. It isn’t brought up again for three months.' : 'That line won’t be brought up again.', undo: () => window.nv.days.aside(g.path, g.key, null) };
}

/** The days it is most likely put off to, and one of your own. */
export function newDays(go: (iso: string) => void): MenuItem[] {
  const now = today();
  const monday = plusDays(now, 7 - weekdayOf(now));
  const of: [string, string][] = [['Today', now], ['Tomorrow', plusDays(now, 1)], ['Next Monday', monday], ['In a week', plusDays(now, 7)], ['In a month', plusDays(now, 30)]];
  const own = async () => {
    const typed = await prompt('Which day now?', { message: 'Friday, 24 Jan.', ok: 'Write it in' });
    if (!typed?.trim()) return;
    const iso = typedDay(typed, now);
    if (!iso || iso < now) return toast(iso ? 'Choose a day still to come.' : 'Ironleaf can’t read that as a day. Try 24 Jan.');
    go(iso);
  };
  return [...of.filter(([, iso], i) => of.findIndex((x) => x[1] === iso) === i).map(([label, iso]) => ({ label, hint: sayDay(iso, now), run: () => go(iso) })), { separator: true }, { label: 'Another day…', run: () => void own() }];
}
