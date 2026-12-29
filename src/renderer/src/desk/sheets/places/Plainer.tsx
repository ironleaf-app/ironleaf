// Notes that came in full of bold and code marks, offered to be set plain: after an import, and after an assistant has been
// through them. Not a word is changed, and one press puts every mark back.

import { useEffect, useMemo, useState } from 'react';
import { plainMarks } from '../../../../../shared/plain-marks';
import { MARKS_MIN } from '../../../../../shared/weekly-tidy';
import { plural } from '../../../../../shared/words';
import { tried } from '../../../parts/story/state';
import { docs } from '../../../state/docs';
import { toast, useApp } from '../../../state/store';
import { useStill } from '../../kit/still';
import { Btn } from '../../kit/parts';

interface Marked {
  path: string;
  was: string;
  now: string;
}

const markedIn = (read: readonly { path: string; was: string }[]): Marked[] => read.flatMap(({ path, was }) => {
  const { text, n } = path.endsWith('.md') ? plainMarks(was) : { text: was, n: 0 };
  return n >= MARKS_MIN ? [{ path, was, now: text }] : [];
});

async function markedOf(paths: readonly string[], live: () => boolean): Promise<Marked[]> {
  const out: Marked[] = [];
  for (let i = 0; i < paths.length && live(); i += 8) {
    out.push(...markedIn(await Promise.all(paths.slice(i, i + 8).map(async (path) => ({ path, was: await docs.readThrough(path).catch(() => '') })))));
  }
  return out;
}

/** A line over the notes that says how many of them it is, and the one press; nothing at all when none are. `read`: their
 *  words, where the page has them already. Then it stands from the start, and never comes in above a button being pressed. */
export function Plainer({ paths, read, onDone }: { paths: readonly string[]; read?: readonly { path: string; was: string }[]; onDone?: () => void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [late, setLate] = useState<Marked[]>([]);
  const [pressed, setPressed] = useState<readonly Marked[] | null>(null);
  const known = useMemo(() => read && markedIn(read), [read]);
  // Read after the page has opened, it waits for the hand to be still.
  const calm = useStill(late);
  const found = known ?? calm;
  const [turn, setTurn] = useState(0);
  const key = paths.join('\n');
  const has = !!known;
  useEffect(() => {
    if (has) return;
    let live = true;
    void markedOf(key ? key.split('\n').filter((p) => p.endsWith('.md')) : [], () => live).then((m) => live && setLate(m));
    return () => {
      live = false;
    };
  }, [key, turn, has]);
  if (!found.length || pressed === found) return null;
  const write = async (which: 'was' | 'now', of: readonly Marked[]) => {
    // One that has changed since it was read is left alone.
    for (const m of of) if ((await docs.readThrough(m.path).catch(() => null)) === (which === 'now' ? m.was : m.now)) await tried(docs.writeThrough(m.path, m[which], 'rewind'));
    setTurn((n) => n + 1);
    onDone?.();
  };
  const all = async () => {
    const of = found;
    setPressed(of);
    await write('now', of);
    toast(`${plural(of.length, 'note')} ${of.length === 1 ? 'is' : 'are'} set plain, with every word kept.`, { label: 'Undo', run: () => void write('was', of) }, 12_000);
  };
  return (
    <p className="d-said pl-plainer">
      <span>{found.length === 1 ? 'One note is' : `${found.length} notes are`} hard to read: bold and code marks stand all through {found.length === 1 ? 'it' : 'them'}.</span>
      <Btn disabled={!canEdit} onClick={() => void all()}>Set {found.length === 1 ? 'it' : 'them'} plain</Btn>
    </p>
  );
}
