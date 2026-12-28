// Days that keep their meaning, Gone by, and Checked until: the side of it that reads and writes files.

import { DayKeeper } from './days/keeper';
import type { PartHandle, PartHost } from './host';

const FIRST_LOOK = 20_000;
const LOOK_EVERY = 30 * 60_000;

export function registerDays(handle: PartHandle, host: PartHost): void {
  const keeper = new DayKeeper(host);
  // A quiet look now and then, so a line's day is known however long the notes stay open.
  const look = () => void keeper.sync().catch((e) => host.log(`Days: ${String(e)}`));
  setTimeout(look, FIRST_LOOK).unref();
  setInterval(look, LOOK_EVERY).unref();

  handle('days:note', (rel) => keeper.note(String(rel)));
  handle('days:gone', () => keeper.gone());
  handle('days:aside', async (rel, key, until) => {
    await keeper.aside(String(rel), String(key), until === 'rest' || until === 'never' ? until : null);
    host.send('days:changed');
  });
  handle('days:checked', (rel, on, text) => keeper.checked(String(rel), String(on), String(text)));
  handle('days:me', () => host.me());
}
