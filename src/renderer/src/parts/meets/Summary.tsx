// The summary at the top of a long note, once a line it was written from says something else: the line as it was and as it is,
// above the note, and the sentence put right at a press.

import { useState } from 'react';
import { putRight, shortOf, type Stale } from '../../../../shared/meets/summary';
import { quote } from '../../../../shared/noticed/say';
import { useReading } from '../../desk/kit/reading';
import { useStill } from '../../desk/kit/still';
import { Btn, Word } from '../../desk/kit/parts';
import { showError, toast, useApp } from '../../state/store';
import type { NotePlace } from '../types';
import { takeBack } from './editor';

export function SummaryAbove(at: NotePlace) {
  const has = !at.isPrivate && at.canEdit && shortOf(at.text) !== null;
  return has ? <Held key={at.path} {...at} /> : null;
}

function Held(at: NotePlace) {
  const [turn, setTurn] = useState(0);
  const [nth, setNth] = useState(0);
  const [busy, setBusy] = useState(false);
  // Read again once it is saved: what it said before is a copy kept by the saving.
  const saved = useApp((s) => s.byPath.get(at.path)?.mtime ?? 0);
  const all = useReading(at.path, [at.text, turn, saved], () => window.nv.meets.summary(at.path, at.text), 1800) ?? [];
  const s = useStill(all[nth % Math.max(1, all.length)]);
  // Changed again since it was read: the next reading says how it stands.
  if (!s || !all.some((x) => x.key === s.key) || !shortOf(at.text)?.says.some((x) => x.words === s.says.words)) return null;
  const right = async (of: Stale) => {
    setBusy(true);
    try {
      const fix = of.fix ?? (await window.nv.meets.summaryFix(at.path, of));
      const was = at.text;
      const next = fix && putRight(was, of.says, fix);
      if (!next) {
        at.jump(of.says.line);
        return void toast('This one needs your own words. Here is the sentence.');
      }
      at.change(next);
      toast('The summary is put right.', { label: 'Undo', run: () => takeBack(at, was, next) });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };
  const holds = () => void window.nv.meets.holds(at.path, s.key).then(() => (setTurn((n) => n + 1), toast('It won’t be asked about that line again.', { label: 'Undo', run: () => void window.nv.meets.holds(at.path, s.key, true).then(() => setTurn((n) => n + 1), showError) })), showError);
  // The one word that changed says it: the whole line only where it takes the whole line.
  const now = <button type="button" className="x-said-go" title={`Go to “${s.now.words}”`} onClick={() => at.jump(s.now.line)}>{s.is && s.now.words.includes(s.is) ? s.is : quote(s.now.words, 110)}</button>;
  return (
    <div className="n-bar x-said" role="status">
      <p>
        {s.was === null ? <>The summary says {quote(s.says.words, 110)}. A line written since says {now}.</> : <>The summary was written before {quote(s.was, 110)} changed. That line says {now} now.</>}
        {all.length > 1 && <> <Word onClick={() => setNth(nth + 1)}>{all.length === 2 ? 'And one other' : `And ${all.length - 1} others`}</Word></>}
      </p>
      <Btn disabled={busy} title={s.fix ? `It will say “${s.fix}”` : 'The sentence of the summary that stands on it'} onClick={() => void right(s)}>{busy ? 'Putting it right' : 'Put it right'}</Btn>
      <Btn kind="quiet" onClick={holds}>It still holds</Btn>
    </div>
  );
}
