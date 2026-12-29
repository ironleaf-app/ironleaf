// Facts with two answers, as every page that shows them knows them: read again when the notes change, and put right with a
// press that says which notes it changed and takes it all back with one Undo.

import { useEffect, useSyncExternalStore } from 'react';
import { midDay, plainDay } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import { putRight, type Side, type TwoAnswers } from '../../../../shared/two-answers';
import { offer } from '../../desk/work/jobs';
import { showError, toast, useApp } from '../../state/store';
import { today } from '../days/known';

let all: readonly TwoAnswers[] = [];
let at = -1;
let wait: ReturnType<typeof setTimeout> | undefined;
const heard = new Set<() => void>();
const set = (next: readonly TwoAnswers[]) => ((all = next), heard.forEach((h) => h()));
const read = () => window.nv.said.twoAnswers().then(set, () => undefined);

export function useTwoAnswers(): readonly TwoAnswers[] {
  const revision = useApp((s) => s.revision);
  useEffect(() => {
    if (at === revision) return;
    const first = at < 0;
    at = revision;
    // Never put off by the next change: while notes come in from another PC there is always a next one.
    wait ??= setTimeout(() => { wait = undefined; void read(); }, first ? 0 : 900);
  }, [revision]);
  return useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => all);
}

/** "65 is right": the others say so too. When only a day's record says otherwise nothing is written, and it isn't asked again. */
export async function isRight(t: TwoAnswers, side: 'a' | 'b'): Promise<void> {
  set(all.filter((x) => x.key !== t.key));
  const changes = putRight(t, side);
  try {
    if (!changes.length) {
      await window.nv.said.settle(t.key);
      toast(`${t[side][0].said} it is. The other was said on a day, so that day keeps it.`, { label: 'Undo', run: () => void window.nv.said.settle(t.key, true).then(read, showError) });
      return;
    }
    const { did, left } = await window.nv.carry.put(changes);
    if (!did.length) return toast('Those lines have changed since, so they were left as they are.');
    offer(`${t[side][0].said} it is. Put right in ${did.length === 1 ? `“${t[side === 'a' ? 'b' : 'a'].find((s) => s.path === did[0].path)!.title}”` : plural(did.length, 'note')}.${left ? ` ${plural(left, 'line')} had changed since.` : ''}`, async () => {
      const back = await window.nv.carry.put(did.map((c) => ({ ...c, text: c.next, next: c.text })));
      if (back.left) throw new Error(`${plural(back.left, 'line')} had changed since, so ${back.left === 1 ? 'it was' : 'they were'} left.`);
    });
  } catch (e) {
    showError(e);
    void read();
  }
}
/** Both are true: they are about two things. */
export function bothRight(t: TwoAnswers): void {
  set(all.filter((x) => x.key !== t.key));
  void window.nv.said.settle(t.key).then(() => toast('Both it is. It won’t be asked again.', { label: 'Undo', run: () => void window.nv.said.settle(t.key, true).then(read, showError) }), showError);
}

const onDay = (iso: string): string => midDay(plainDay(iso, today())).replace(/^(?=\p{Lu})/u, 'on ');
/** "“Food call” on Wed 20 May", "“Plan”". */
export const whereSaid = (s: Side): string => `“${s.title}”${s.record ? ` ${onDay(s.day)}` : ''}`;
/** The value with what it counts, when the line does: "65 guests". */
export const asSaid = (t: TwoAnswers, s: Side): string => (t.kind === 'count' && s.text.slice(s.to).trimStart().toLowerCase().startsWith(t.about.toLowerCase()) ? `${s.said} ${t.about}` : s.said);
export const aboutWords = (t: TwoAnswers): string => t.about.charAt(0).toLocaleUpperCase('en-AU') + t.about.slice(1);
