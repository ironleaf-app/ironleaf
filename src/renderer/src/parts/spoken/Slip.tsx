// A talk, laid out before it is a page: each thing with what was said of it, what there is to do, what was left open, and what
// was left out. Any of it can be moved, and any point plays, or opens, where it was said.

import { useEffect, useState } from 'react';
import { inWords, upper } from '../../../../shared/noticed/say';
import { plural } from '../../../../shared/words';
import { sortLine } from '../../../../shared/head/sort';
import { MOST_SAID, orderAsk, readOrder } from '../../../../shared/spoken/ask';
import { pageOf } from '../../../../shared/spoken/page';
import { pointsIn, type LaidOut, type Point, type PointIs } from '../../../../shared/spoken/points';
import { markWords } from '../../../../shared/voice-note';
import { WithAi } from '../../desk/kit/doors';
import { Btn, None, Part, Pick, Slip, Tick } from '../../desk/kit/parts';
import { saidTitle } from '../../desk/work/notes';
import { when } from '../../desk/sheets/head/Goes';
import * as A from '../../state/actions';
import { playAt } from '../../state/playback';
import { getState, showError, toast, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import { keyOf, readSaid, soundOf } from './read';

const KINDS: { is: PointIs; says: string }[] = [{ is: 'point', says: 'A point' }, { is: 'task', says: 'To do' }, { is: 'open', says: 'Left open' }];

export function SpokenSlip({ with: given, onClose }: SlipOf) {
  const { path, text } = given as { path: string; text: string };
  const canEdit = useApp((s) => s.canEdit);
  const [here] = useState(() => readSaid(path, text));
  const [of, setOf] = useState<LaidOut>(here.of);
  const [by, setBy] = useState<'turns' | 'ai'>('turns');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => void window.nv.spoken.stop(), []);

  const note = getState().byPath.get(path);
  const title = note?.title ?? path.split('/').pop()!.replace(/\.md$/i, '');
  const sound = here.audio ? soundOf(here.audio, path) : null;
  const all = pointsIn(of);
  const kept = all.filter((p) => p.is !== 'left');
  const open = all.filter((p) => p.is === 'open').toSorted((a, b) => a.n - b.n);
  const left = all.filter((p) => p.is === 'left').toSorted((a, b) => a.n - b.n);

  const make = (p: Point, is: PointIs): Point => {
    const { item: _, why: __, ...rest } = p;
    return is === 'task' ? { ...rest, is, item: p.item ?? sortLine(p.words, p.n, here.known, undefined, { kind: 'task', project: null, person: null }) } : { ...rest, is };
  };
  const set = (n: number, is: PointIs) => setOf({ subjects: of.subjects.map((s) => ({ ...s, points: s.points.map((p) => (p.n === n ? make(p, is) : p)) })) });
  const order = async () => {
    setAsking(true);
    try {
      const got = readOrder(await window.nv.spoken.order(path, orderAsk(pointsIn(here.of).toSorted((a, b) => a.n - b.n))), here.of, here.known);
      if (got) (setOf(got), setBy('ai'));
      else toast('The AI’s answer couldn’t be used, so it is laid out as it was.');
    } catch (e) {
      showError(e);
    }
    setAsking(false);
  };
  const page = async () => {
    setBusy(true);
    await window.nv.noticed.not(keyOf(path)).catch(() => undefined);
    const folder = path.split('/').slice(0, -1).join('/');
    const made = await A.newNote(folder, 'current', pageOf(of, { title, ...(sound && { audio: sound }) }), `${title}, in order`);
    if (!made) return void window.nv.noticed.not(keyOf(path), true).then(() => setBusy(false), () => setBusy(false));
    onClose();
    toast('It has a page of its own now. What you said is still where it was.', { label: 'Undo', run: () => void window.nv.noticed.not(keyOf(path), true).then(() => A.trashPath(made, { quiet: true })).then(() => toast('The page is gone.'), showError) }, 9000);
  };
  const go = (p: Point) => {
    if (p.at !== undefined && sound && playAt(sound, p.at)) return;
    onClose();
    A.openAtLine(path, p.line, 'current');
  };

  const row = (p: Point) => (
    <li key={p.n} data-off={p.is === 'left' || undefined}>
      <Tick on={p.is !== 'left'} name={`On the page: “${p.words}”`} onChange={(on) => set(p.n, on ? 'point' : 'left')} />
      <div>
        <p><button type="button" className="gf-said" title={sound && p.at !== undefined ? 'Play it from here' : 'Where you said it'} onClick={() => go(p)}>{p.is === 'task' && p.item ? p.item.words : p.words}</button></p>
        <small>
          {p.is === 'left' ? <span>{p.why === 'twice' ? 'Said twice' : p.why === 'nothing' ? 'Nothing in it' : 'Left out'}</span> : <Pick name={`What “${p.words}” is`} menu={() => KINDS.map((k) => ({ label: k.says, checked: k.is === p.is, run: () => set(p.n, k.is) }))}>{KINDS.find((k) => k.is === p.is)!.says}</Pick>}
          {p.is === 'task' && p.item && when(p.item) && <span>{when(p.item)}</span>}
          {p.at !== undefined && sound && <span>{markWords(p.at).slice(1, -1)}</span>}
        </small>
      </div>
    </li>
  );
  const list = (name: string, points: readonly Point[]) => points.length > 0 && <Part key={name || 'first'} name={name || 'To begin with'}><ul className="gf-pieces" aria-label={name || 'To begin with'}>{points.map(row)}</ul></Part>;

  return (
    <Slip wide name="Put it in order" className="gf-apart" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{saidTitle(title)}, in order</h2>
        {!kept.length ? <None title="Nothing said here can be laid out.">A note you talked into, or one with a voice note, is put in order here.</None> : (
          <>
            <p className="d-slip-say">{`${plural(kept.length, 'point')} from what you said, in your own words, ${by === 'ai' ? 'ordered by the AI you chose' : 'grouped where you moved on to something else'}.${left.length ? ` ${upper(inWords(left.length))} ${left.length === 1 ? 'is' : 'are'} left out, at the end.` : ''}`}</p>
            {of.subjects.map((s) => list(s.name, s.points.filter((p) => p.is === 'point' || p.is === 'task')))}
            {list('What you left open', open)}
            {list('Left out', left)}
          </>
        )}
        <div className="d-slip-acts">
          {kept.length > 0 && by === 'turns' && all.length <= MOST_SAID && <WithAi>{asking ? <><p role="status" className="gf-goes">Putting it in order…</p><Btn kind="quiet" onClick={() => void window.nv.spoken.stop()}>Stop</Btn></> : <Btn kind="quiet" title="It only says which sentences go together, by number. The words stay yours." onClick={() => void order()}>Order it with AI</Btn>}</WithAi>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {kept.length > 0 && <Btn kind="main" disabled={busy || asking || !canEdit} onClick={() => void page()}>Make the page</Btn>}
        </div>
      </div>
    </Slip>
  );
}
