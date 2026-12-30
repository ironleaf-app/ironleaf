// While a paragraph is written about something already settled, what was settled, when and with whom stands under the page.
// It waits for the hand to stop, stays while the paragraph is about it, and goes for good with "Not about this".

import { EditorView } from '@codemirror/view';
import { useEffect, useRef, useState } from 'react';
import type { Decided } from '../../../../shared/decided';
import { stoodSaid } from '../../../../shared/meets/stood';
import { midDay, plainDay } from '../../../../shared/hub';
import { joinNames, plural } from '../../../../shared/words';
import { Btn, Tool } from '../../desk/kit/parts';
import { bare } from '../../desk/sheets/meeting/say';
import { hasKeys } from '../../editor/onPage';
import * as A from '../../state/actions';
import { editorFor } from '../../state/layout';
import { showError, toast } from '../../state/store';
import { today } from '../days/known';
import { useAgainst } from '../meets/against';
import type { NotePlace } from '../types';

const STILL = 900;
/** The paragraph the caret is in, as it is written. */
function written(at: NotePlace): { words: string; end: number } | null {
  const view = editorFor(at.tabId)?.view();
  if (!view || !hasKeys(view)) return null;
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  return /^\s*(?:$|#|```|\||---)/.test(line.text) ? null : { words: line.text, end: line.to };
}
export const onDay = (iso: string): string => midDay(plainDay(iso, today())).replace(/^(?=\p{Lu})/u, 'on ');

export function DecidedBelow(at: NotePlace) {
  const [settled, setFound] = useState<Decided | null>(null);
  // Not one a line is already told it goes against, nor one this note has just put another in the place of.
  const against = useAgainst(at.path);
  const held = !!settled && against.some((a) => a.decision.key === settled.key);
  useEffect(() => { if (held) setFound(null); }, [held]);
  const found = held || at.text.includes(`(instead of “${settled?.words}”`) ? null : settled;
  const opened = useRef({ path: at.path, text: at.text });
  const asked = useRef('');
  useEffect(() => {
    if (opened.current.path !== at.path) {
      opened.current = { path: at.path, text: at.text };
      asked.current = '';
      return setFound(null);
    }
    // Only while it is written, never on opening a note.
    if (opened.current.text === at.text || !at.canEdit || at.isPrivate) return;
    let on = true;
    const t = setTimeout(() => {
      const it = written(at);
      if (!it || it.words === asked.current) return;
      asked.current = it.words;
      void window.nv.said.decided(at.path, it.words).then((d) => on && setFound((was) => (was?.key === d?.key ? was : d)), () => undefined);
    }, STILL);
    return () => { on = false; clearTimeout(t); };
  }, [at.path, at.text]);
  // The strip takes its room from the page: what is being written stays in sight above it.
  useEffect(() => {
    const view = found && editorFor(at.tabId)?.view();
    if (view) view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest', yMargin: 24 }) });
  }, [found]);
  if (!found) return null;

  const putIn = () => {
    const view = editorFor(at.tabId)?.view();
    if (!view) return;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const base = found.path.split('/').pop()!.replace(/\.md$/i, '');
    const words = `${/\s$/.test(line.text) || !line.text ? '' : ' '}(settled ${onDay(found.day)} in [[${base}]]: ${found.words.charAt(0).toLocaleLowerCase('en-AU')}${found.words.slice(1)})`;
    view.dispatch({ changes: { from: line.to, insert: words }, selection: { anchor: line.to + words.length }, userEvent: 'input', scrollIntoView: true });
    view.focus();
    setFound(null);
  };
  const away = () => {
    const { key } = found;
    setFound(null);
    asked.current = '';
    void window.nv.said.notThat(key).then(() => toast('It won’t be brought up again.', { label: 'Undo', run: () => void window.nv.said.notThat(key, true).catch(showError) }), showError);
  };
  return (
    <div className="n-bar x-below" role="status">
      <p>
        You settled this {onDay(found.day)}{found.with.length > 0 && ` with ${joinNames(found.with.length > 3 ? [...found.with.slice(0, 2), `${plural(found.with.length - 2, 'other')}`] : found.with)}`}: “{found.words}”, in{' '}
        <button type="button" className="x-said-go" title="Open it where it was settled" onClick={(e) => A.openAtLine(found.path, found.line, A.whereOf(e))}>{bare(found.title)}</button>.{found.stood && ` ${stoodSaid(found.stood)}`}
      </p>
      <Btn title="Written after the paragraph, with a link to where it was settled" onClick={putIn}>Put it in</Btn>
      <Tool icon="close" name="Not about this" onClick={away} />
    </div>
  );
}
