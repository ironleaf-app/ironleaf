// Notes that came in full of bold and code marks, offered to be set plain: after an import, and after an assistant has been
// through them. Not a word is changed, and one press puts every mark back.

import { useEffect, useState } from 'react';
import { plainMarks } from '../../../../../shared/plain-marks';
import { MARKS_MIN } from '../../../../../shared/weekly-tidy';
import { plural } from '../../../../../shared/words';
import { tried } from '../../../parts/story/state';
import { docs } from '../../../state/docs';
import { toast, useApp } from '../../../state/store';
import { Btn } from '../../kit/parts';

interface Marked {
  path: string;
  was: string;
  now: string;
}

async function markedOf(paths: readonly string[], live: () => boolean): Promise<Marked[]> {
  const out: Marked[] = [];
  for (let i = 0; i < paths.length && live(); i += 8) {
    const read = await Promise.all(paths.slice(i, i + 8).map(async (path) => ({ path, was: await docs.readThrough(path).catch(() => '') })));
    for (const { path, was } of read) {
      const { text, n } = plainMarks(was);
      if (n >= MARKS_MIN) out.push({ path, was, now: text });
    }
  }
  return out;
}

/** A line over the notes that says how many of them it is, and the one press; nothing at all when none are. */
export function Plainer({ paths, onDone }: { paths: readonly string[]; onDone?: () => void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [found, setFound] = useState<Marked[]>([]);
  const [turn, setTurn] = useState(0);
  const key = paths.join('\n');
  useEffect(() => {
    let live = true;
    void markedOf(key ? key.split('\n').filter((p) => p.endsWith('.md')) : [], () => live).then((m) => live && setFound(m));
    return () => {
      live = false;
    };
  }, [key, turn]);
  if (!found.length) return null;
  const write = async (which: 'was' | 'now', of: readonly Marked[]) => {
    // One that has changed since it was read is left alone.
    for (const m of of) if ((await docs.readThrough(m.path).catch(() => null)) === (which === 'now' ? m.was : m.now)) await tried(docs.writeThrough(m.path, m[which], 'rewind'));
    setTurn((n) => n + 1);
    onDone?.();
  };
  const all = async () => {
    const of = found;
    setFound([]);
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
