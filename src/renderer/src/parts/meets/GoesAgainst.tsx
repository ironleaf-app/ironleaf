// "Hold on, that isn't what we said": under a meeting's page while it is written, and in the recording's own panel. The old
// words, when and with whom, and two presses.

import { EditorView } from '@codemirror/view';
import { useEffect, useState } from 'react';
import type { Against } from '../../../../shared/meets/against';
import { stoodSaid } from '../../../../shared/meets/stood';
import { isMeetingNote } from '../../../../shared/meetings';
import { joinNames, plural } from '../../../../shared/words';
import { put } from '../../desk/sheets/meeting/note';
import { bare } from '../../desk/sheets/meeting/say';
import { Btn, Word } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { docs } from '../../state/docs';
import { hasKeys } from '../../editor/onPage';
import { editorFor } from '../../state/layout';
import { showError, toast, useApp } from '../../state/store';
import type { NotePlace } from '../types';
import { CHANGED, changedMinds, notSame, onDay, readAgainst, useAgainst } from './against';
import { holding, markAgainst, takeBack } from './editor';

const some = (names: readonly string[]) => joinNames(names.length > 3 ? [...names.slice(0, 2), plural(names.length - 2, 'other')] : names);

function Bar({ of, place, onLine, onChanged, again, path }: { of: readonly Against[]; place: string; path: string; onLine?(a: Against): void; onChanged(a: Against): void; again(): void }) {
  // The one written last, until another is asked for.
  const [back, setBack] = useState(0);
  const a = of[of.length - 1 - (back % of.length)];
  const d = a.decision;
  const now = a.kind !== 'no' && a.kind !== 'who' && a.now ? `“${a.now}”` : 'This';
  return (
    <div className={`n-bar ${place}`} role="status">
      <p>
        {onLine ? <button type="button" className="x-said-go" title={`Go to “${a.words}”`} onClick={() => onLine(a)}>{now}</button> : now} isn’t what you settled {onDay(d.day)}{d.with.length > 0 && ` with ${some(d.with)}`}: “{d.words}”, in{' '}
        <button type="button" className="x-said-go" title="Open it where it was settled" onClick={(e) => A.openAtLine(d.path, d.line, A.whereOf(e))}>{bare(d.title)}</button>.{d.stood && ` ${stoodSaid(d.stood)}`}
        {of.length > 1 && <> <Word onClick={() => setBack(back + 1)}>{of.length === 2 ? 'And one other' : `And ${of.length - 1} others`}</Word></>}
      </p>
      <Btn title="Written down as a decision that takes its place" onClick={() => onChanged(a)}>We changed our mind</Btn>
      <Btn kind="quiet" onClick={() => notSame(path, a, again)}>Not the same thing</Btn>
    </div>
  );
}

/** How long after the last letter. */
const STILL = 900;
export function AgainstBelow(at: NotePlace) {
  const props = useApp((s) => s.byPath.get(at.path)?.props);
  const met = at.canEdit && !at.isPrivate && at.mode === 'live' && isMeetingNote(at.path, props ?? {});
  const all = useAgainst(at.path);
  const mine = met ? all : [];
  useEffect(() => {
    if (!met) return;
    const t = setTimeout(() => void readAgainst(at.path, at.text), STILL);
    return () => clearTimeout(t);
  }, [met, at.path, at.text]);
  useEffect(() => {
    const view = editorFor(at.tabId)?.view();
    if (!view) return;
    markAgainst(view, mine);
    // The strip takes its room from the page: what is being written stays in sight above it.
    if (mine.length && hasKeys(view)) view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest', yMargin: 24 }) });
  }, [at.tabId, all, met]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mine.length) return null;
  const again = () => void readAgainst(at.path, at.text);
  const changed = (a: Against) => {
    const was = at.text;
    const next = changedMinds(was, a);
    holding(editorFor(at.tabId)?.view(), a.line, () => at.change(next));
    toast(CHANGED, { label: 'Undo', run: () => takeBack(at, was, next, a.line) });
  };
  return <Bar of={mine} place="x-below" path={at.path} onLine={(a) => at.jump(a.line)} onChanged={changed} again={again} />;
}

/** The same for what is being said, while it is recorded. */
export function AgainstHeard({ path, said }: { path: string; said: readonly { text: string }[] }) {
  const all = useAgainst(path);
  const text = said.slice(-30).map((l) => l.text).join('\n');
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => void readAgainst(path, text), STILL);
    return () => clearTimeout(t);
  }, [path, text]);
  if (!all.length) return null;
  const again = () => void readAgainst(path, text);
  const changed = (a: Against) => void docs.readThrough(path).then((t) => put(path, changedMinds(t, a), CHANGED, () => void window.nv.meets.notSame(a.key, true).then(again, showError))).then(() => window.nv.meets.notSame(a.key)).then(again).catch(showError);
  return <Bar of={all} place="x-said" path={path} onChanged={changed} again={again} />;
}
