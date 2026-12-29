// The back of a page: the note turned over, with words only the person who wrote them reads. It is kept at the end of the
// same file, and everything that sends, prints or reads a page is given its front (shared/page-back.ts).

import { useEffect, useRef } from 'react';
import { completionStatus } from '@codemirror/autocomplete';
import { EditorState, Prec, Transaction } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { buildExtensions, newCompartments } from '../../editor/setup';
import { docs, useBack } from '../../state/docs';
import { backEditors } from '../../state/layout';
import { getState, prefs } from '../../state/store';
import { noteEditorHost } from '../../views/note/editorHost';
import type { NotePlace } from '../types';
import { found, turnOver, useOver, useWanted } from './state';

function Words({ tab, path, canEdit }: { tab: string; path: string; canEdit: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const words = useBack(path);
  useEffect(() => {
    const v = new EditorView({
      parent: box.current!,
      state: EditorState.create({
        doc: docs.back(path) ?? '',
        extensions: [Prec.highest(keymap.of([{ key: 'Escape', run: (at) => !prefs().vimMode && !completionStatus(at.state) && (turnOver(tab, path, false), true) }])), buildExtensions(
          { ...noteEditorHost(path), path, version: () => getState().revision, onChange: (t) => docs.setBack(path, t), aside: 'Doubts, prices, what they said…' },
          document.createElement('div'),
          newCompartments(),
          'live',
          prefs(),
          canEdit,
        )],
      }),
    });
    view.current = v;
    backEditors.set(tab, v);
    v.focus();
    v.dispatch({ selection: { anchor: v.state.doc.length } });
    return () => {
      view.current = null;
      backEditors.delete(tab);
      v.destroy();
    };
  }, [tab, path, canEdit]);
  // Changed by something else: another window, another of this person's PCs, an Undo.
  useEffect(() => {
    const v = view.current;
    if (!v || words === undefined || v.state.doc.toString().trim() === words) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: words }, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] });
  }, [words]);
  return <div ref={box} className="note-editor" />;
}

export function BackOver({ path, tabId: tab, title, canEdit }: NotePlace) {
  const on = useOver(tab, path);
  const wanted = useWanted(path);
  useEffect(() => {
    if (!wanted) return;
    found();
    turnOver(tab, path, true);
  }, [wanted, tab, path]);
  if (!on) return null;
  return (
    <section className="x-back" aria-label={`The back of ${title}`}>
      <header>
        <p><b>The back of this page.</b> Only you read this side. It is left out when the page is sent, shared, printed or read by AI.</p>
      </header>
      <Words key={path} tab={tab} path={path} canEdit={canEdit} />
    </section>
  );
}
