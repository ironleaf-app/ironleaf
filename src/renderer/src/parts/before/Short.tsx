// The page made shorter, on the page itself, with a list beside it of everything that would go. Each line can be put back
// before anything is changed; then it takes the page's place, or is a copy of its own.

import { useMemo, useState } from 'react';
import { readPage } from '../../../../shared/before/read';
import { cutKey, fits, goesWith, type Cut, type Gone } from '../../../../shared/before/shorter';
import { plural } from '../../../../shared/words';
import { Btn, Part } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import type { On } from './on';
import { closeBefore } from './open';

export interface Shorter {
  cuts: Cut[];
  /** The ones put back, by `cutKey`. */
  back: ReadonlySet<string>;
}
/** What it comes to on the page as it stands now. */
export function useShorter(on: On | null, short: Shorter | null) {
  return useMemo(() => {
    if (!on || !short) return null;
    const page = readPage(on.text);
    const all = fits(page, short.cuts);
    const cuts = all.filter((c) => !short.back.has(cutKey(c)));
    const whole = goesWith(page, all);
    const now = goesWith(page, cuts);
    const lost = new Map(now.gone.map((g) => [cutKey(g.cut), g.lost]));
    // A line put back stays in the list, so it can go again.
    return { page, now, gone: whole.gone.map((g): Gone & { in: boolean } => ({ ...g, lost: lost.get(cutKey(g.cut)) ?? g.lost, in: short.back.has(cutKey(g.cut)) })) };
  }, [on, short]);
}

export function Short({ on, short, setShort, onClose }: { on: On; short: Shorter; setShort(next: Shorter): void; onClose(): void }) {
  const is = useShorter(on, short)!;
  const [busy, setBusy] = useState(false);
  const [rest, setRest] = useState(false);
  const turn = (g: Gone & { in: boolean }): void => {
    const back = new Set(short.back);
    if (g.in) back.delete(cutKey(g.cut));
    else back.add(cutKey(g.cut));
    setShort({ ...short, back });
  };
  const tell = is.gone.filter((g) => g.lost.length);
  const quiet = is.gone.filter((g) => !g.lost.length);
  const loses = tell.filter((g) => !g.in);
  const copy = (): void => {
    setBusy(true);
    void window.nv.before.copy({ path: on.path, title: on.title, text: is.now.shorter }, `${on.title}, shorter`).then((path) => {
      if (!path) return;
      closeBefore();
      A.openPath(path);
      toast('The shorter one is a note of its own. This one is as it was.');
    }, showError).finally(() => setBusy(false));
  };
  const put = (): void => {
    on.change(is.now.shorter, `Now ${plural(is.now.words, 'word')}.`);
    onClose();
  };
  const List = ({ of }: { of: typeof is.gone }) => (
    <ul className="x-bf x-bf-goes">
      {of.map((g) => (
        <li key={cutKey(g.cut)} data-in={g.in || undefined}>
          <p>{marked(g.was, g.lost)}{g.cut.now && !g.in && <small>Now: {g.cut.now}</small>}</p>
          <Btn kind="quiet" aria-label={`${g.in ? 'Leave it out' : 'Put it back'}: ${g.was}`} onClick={() => turn(g)}>{g.in ? 'Leave it out' : 'Put it back'}</Btn>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <p className="x-bf-count"><b>{is.page.words}</b> words to <b>{is.now.words}</b>.{' '}
        {loses.length ? `${plural(loses.length, 'line')} would take something with ${loses.length === 1 ? 'it' : 'them'} that the shorter page says nowhere else.` : 'Every sum, day, number and name on the page is still on it.'}</p>
      {tell.length > 0 && <Part name="What would go" count={tell.length}>{List({ of: tell })}</Part>}
      {quiet.length > 0 && (
        <Part name="The rest that goes" count={quiet.length} acts={<Btn kind="quiet" onClick={() => setRest((v) => !v)}>{rest ? 'Put them away' : 'Show them'}</Btn>}>
          {rest ? List({ of: quiet }) : <p className="x-bf-none">These name no sum, day, number or person that the shorter page doesn’t.</p>}
        </Part>
      )}
      <div className="x-bf-ends">
        <Btn kind="main" disabled={!on.canEdit || busy || is.now.shorter === is.page.text} onClick={put}>Make this {on.path ? 'page' : 'message'} shorter</Btn>
        {on.path && <Btn disabled={!on.canEdit || busy} onClick={copy}>Make a shorter copy</Btn>}
        <Btn kind="quiet" onClick={onClose}>Leave it as it is</Btn>
      </div>
    </>
  );
}

/** Its words with what would be lost told apart. */
function marked(words: string, lost: readonly string[]) {
  if (!lost.length) return words;
  const cut = new RegExp(`(${lost.toSorted((a, b) => b.length - a.length).map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gu');
  return words.split(cut).map((w, i) => (i % 2 ? <mark key={i}>{w}</mark> : w));
}
