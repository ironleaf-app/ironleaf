// The door of the focus timer, on the side that shows the desktop's own notices: while it is shut they are held, and the
// notices list keeps them. It is kept on this PC, so a restart finds the timer and the door as they were.

import path from 'node:path';
import { isShut, mayCome, readDoor, SAID_BEFORE, type Door } from '../../shared/door';
import { clockAt } from '../../shared/noticed/say';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

export interface DoorPart {
  /** Whether a notice waits outside. */
  holds(note: { title: string; body: string }): boolean;
}

export function registerDoor(handle: PartHandle, host: PartHost): DoorPart {
  const kept = new KeptFile<Door>(() => path.join(host.dataDir, 'door', `${host.libraryKey()}.json`), readDoor);
  const now = () => (host.now?.() ?? new Date()).getTime();
  let at: { key: string; door: Door } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const mine = (): Door | null => (at && at.key === host.libraryKey() ? at.door : null);

  // A meeting about to begin is said with a notice of the desktop's, for somebody who is in another window.
  const watch = (d: Door) => {
    timers.forEach(clearTimeout);
    timers = d.clock ? d.soon.map((s) => s.at - SAID_BEFORE - now() > 0 && s.at - now() < 12 * 3_600_000 ? setTimeout(() => {
      const door = mine();
      if (!door || !isShut(door, now())) return;
      const t = new Date(s.at);
      host.tell?.({ title: `“${s.name}” is about to begin`, body: `At ${clockAt(t.getHours() * 60 + t.getMinutes())}`, ...(s.path && { path: s.path }) });
    }, s.at - SAID_BEFORE - now()) : null).filter((t) => t !== null) : [];
    timers.forEach((t) => t.unref?.());
  };
  const know = (d: Door): Door => {
    at = { key: host.libraryKey(), door: d };
    watch(d);
    return d;
  };

  handle('door:get', async () => know(await kept.read()));
  handle('door:put', async (v) => {
    const d = know(readDoor(v));
    await kept.change(() => d);
  });

  return {
    holds(note) {
      const d = mine();
      const t = now();
      return !!d && isShut(d, t) && !mayCome(d, `${note.title} ${note.body}`, t);
    },
  };
}
