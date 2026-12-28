// Said over a note whose properties can't be read, with the one thing to press: mended when an earlier copy of the note, or
// the person's other notes, leave no doubt what belongs where, else shown as plain Markdown to mend by hand.

import { useEffect, useMemo, useState } from 'react';
import { propsReadable } from '../../../shared/frontmatter';
import { propsBook, repairProps } from '../../../shared/props-repair';
import { Btn } from '../desk/kit/parts';
import { docs } from '../state/docs';
import { getState, toast } from '../state/store';
import { Icon } from './Icon';

/** Earlier copies whose properties can be read: a few of the newest are enough. */
const COPIES = 4;
async function readableCopies(path: string): Promise<string[]> {
  const out: string[] = [];
  for (const v of (await window.nv.recovery.versions(path)).toSorted((a, b) => b.time - a.time).slice(0, 60)) {
    const text = await window.nv.recovery.read(path, v.id).catch(() => '');
    if (text.startsWith('---') && propsReadable(text)) out.push(text);
    if (out.length === COPIES) break;
  }
  return out;
}

export function PropsBroken({ path, text, readOnly, onChange, onSource }: { path: string; text: string; readOnly: boolean; onChange(next: string): void; onSource(): void }) {
  // null until they have been looked for: nothing is offered, and nothing is said to be past mending, before then.
  const [copies, setCopies] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    readableCopies(path).then((c) => live && setCopies(c), () => live && setCopies([]));
    return () => {
      live = false;
    };
  }, [path]);
  const book = useMemo(() => {
    const notes = [...getState().byPath.values()];
    const titles = new Set(notes.map((n) => n.title.toLowerCase()));
    return propsBook(notes.filter((n) => n.path !== path).map((n) => n.props ?? {}), (t) => titles.has((t.split('/').pop() ?? t).toLowerCase()));
  }, [path]);
  const mended = useMemo(() => (readOnly || !copies ? null : repairProps(text, book, copies)), [text, readOnly, copies, book]);
  const mend = () => {
    if (!mended) return;
    onChange(mended.text);
    toast(mended.moved ? 'The words are in the note now, under its properties.' : 'The properties can be read again.', {
      label: 'Undo',
      run: () => (docs.text(path) === mended.text ? onChange(text) : toast('The note has changed since. Ctrl+Z in the note goes back a step at a time.')),
    });
  };
  return (
    <div className="properties is-broken" role="status">
      <Icon name="warning" size={16} />
      <span>{!mended ? 'The properties at the top of this note can’t be read.' : mended.moved ? 'Some of this note’s words are in among its properties, so neither shows properly.' : 'A property at the top of this note has a sign in it that stops them being read.'}</span>
      {mended ? <Btn kind="main" onClick={mend}>Put it right</Btn> : !readOnly && copies && <Btn onClick={onSource}>Show them as text</Btn>}
    </div>
  );
}
