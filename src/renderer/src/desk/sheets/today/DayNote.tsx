// The day's note, open for writing on Today: the same editor every note has. A day with no note yet shows an empty page;
// the note is made on the first keystroke and never before, so looking at a day leaves nothing behind. Until the note is
// there the empty page keeps the typing, so nothing typed while it is being made is lost.

import { useEffect, useRef, useState } from 'react';
import { EditorSelection, EditorState, Prec, Transaction } from '@codemirror/state';
import { EditorView, placeholder } from '@codemirror/view';
import { firstWords } from '../../../../../shared/hub';
import { buildExtensions, newCompartments, type EditorHost } from '../../../editor/setup';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { getState, prefs, showError } from '../../../state/store';
import { noteEditorHost } from '../../../views/note/editorHost';
import { Btn } from '../../kit/parts';

/** The editor's host for the day's note: the one host every note's tab uses, so the day's note edits the same here. */
function hostFor(path: string, onChange: (text: string) => void): EditorHost {
  return { ...noteEditorHost(path), path, version: () => getState().revision, onChange };
}

/** The line in an empty day's editor: what it is, in plain words. */
function emptyLine(isToday: boolean, words: string, canEdit: boolean): HTMLElement {
  const el = document.createElement('span');
    el.textContent = !canEdit ? `No note for ${isToday ? 'today' : words}.` : isToday ? 'Write anything. It becomes today’s note.' : `Write anything. It becomes the note for ${words}.`;
  return el;
}

export interface DayNoteProps {
  iso: string;
  /** "Monday 19 October": the day in words. */
  dayWords: string;
  isToday: boolean;
  daily: { path: string; exists: boolean };
  canEdit: boolean;
}

export function DayNote({ iso, dayWords, isToday, daily, canEdit }: DayNoteProps) {
  // Made on the first keystroke here: the typing so far, handed to the note's editor once it is there.
  const [made, setMade] = useState(false);
  const starterText = useRef<() => string>(() => '');
  const [ready, setReady] = useState(false);
  // Asked for once, however fast the first keys come.
  const starting = useRef(false);
  const exists = daily.exists || made;
  useEffect(() => {
    setMade(false);
    setReady(false);
    starting.current = false;
  }, [daily.path]);

  const start = () => {
    if (starting.current) return;
    starting.current = true;
    setMade(true);
    void window.nv.hub.start(iso).then(
      () => undefined,
      (err) => {
        starting.current = false;
        setMade(false);
        showError(err);
      },
    );
  };

  return (
    <section className="n-page t-note" aria-label="The day’s note">
      <header className="d-part-top">
        <h2 className="d-sub">{isToday ? 'Today’s note' : 'The day’s note'}</h2>
        <span className="d-gap" />
        {exists && <Btn kind="quiet" onClick={() => A.openPath(daily.path, { where: 'beside' })}>Open it</Btn>}
      </header>
      <div className="note-editor">
        {exists && <NoteEditorInline key={daily.path} path={daily.path} canEdit={canEdit} pending={made ? () => starterText.current() : null} onReady={() => setReady(true)} />}
        {(!exists || (made && !ready)) && <StarterEditor key={`start:${daily.path}`} path={daily.path} placeholderWords={emptyLine(isToday, dayWords, canEdit)} canEdit={canEdit} onStart={start} text={starterText} />}
      </div>
    </section>
  );
}

/** The empty day's editor: the same look as the note's, taking the first words, which make the note. */
function StarterEditor({ path, placeholderWords, canEdit, onStart, text }: { path: string; placeholderWords: HTMLElement; canEdit: boolean; onStart(): void; text: React.MutableRefObject<() => string> }) {
  const parent = useRef<HTMLDivElement>(null);
  const started = useRef(onStart);
  started.current = onStart;
  useEffect(() => {
    if (!parent.current) return;
    let view: EditorView | null = null;
    const host = hostFor(path, (t) => {
      if (t.length) started.current();
    });
    const state = EditorState.create({
      doc: '',
      extensions: [Prec.highest(placeholder(placeholderWords)), ...buildExtensions(host, document.createElement('div'), newCompartments(), 'live', getState().settings?.prefs ?? prefs(), canEdit)],
    });
    view = new EditorView({ state, parent: parent.current });
    text.current = () => view?.state.doc.toString() ?? '';
    return () => {
      view?.destroy();
      view = null;
    };
    // One editor for each day with no note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, canEdit]);
  return <div ref={parent} />;
}

/** The day's note itself, edited in place. `pending`: the words typed before it was made, put in on opening. */
function NoteEditorInline({ path, canEdit, pending, onReady }: { path: string; canEdit: boolean; pending: (() => string) | null; onReady(): void }) {
  const parent = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  useEffect(() => {
    let view: EditorView | null = null;
    let alive = true;
    let acquired = false;
    let unsubscribe = () => {};
    let tries = 0;
    const open = async (): Promise<void> => {
      // Just made: the main side may still be writing it (a moment), so a first read that misses is tried again.
      const text = await docs.acquire(path).catch(() => null);
      if (!alive) {
        if (text !== null) docs.release(path);
        return;
      }
      if (text === null) {
        if (tries++ < 20) {
          setTimeout(() => void open(), 100);
          return;
        }
        showError('Ironleaf couldn’t open the day’s note.');
        return;
      }
      if (!parent.current) {
        docs.release(path);
        return;
      }
      acquired = true;
      const host = hostFor(path, (t) => {
        if (view) docs.update(path, t, view);
      });
      const typed = pendingRef.current?.() ?? '';
      const merged = typed ? firstWords(text, typed) : null;
      const state = EditorState.create({
        doc: merged ? merged.text : text,
        selection: merged ? EditorSelection.cursor(merged.cursor) : undefined,
        extensions: buildExtensions(host, document.createElement('div'), newCompartments(), 'live', getState().settings?.prefs ?? prefs(), canEdit),
      });
      view = new EditorView({ state, parent: parent.current });
      if (merged) docs.update(path, merged.text, view);
      // Taking over the typing (the note was just made from the starter's words): keys landing between here and
      // the starter going away must land here — even when the snapshot was empty, or they die with the starter.
      if (pendingRef.current) view.focus();
      unsubscribe = docs.subscribe(path, (next, origin) => {
        if (origin === view || !view) return;
        const now = view.state.doc.toString();
        if (now === next) return;
        // Changed elsewhere (its tab, Quick capture, a sync): the smallest change, so the cursor here stays put.
        let a = 0;
        const max = Math.min(now.length, next.length);
        while (a < max && now.charCodeAt(a) === next.charCodeAt(a)) a++;
        let b = now.length;
        let c = next.length;
        while (b > a && c > a && now.charCodeAt(b - 1) === next.charCodeAt(c - 1)) {
          b--;
          c--;
        }
        view.dispatch({ changes: { from: a, to: b, insert: next.slice(a, c) }, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] });
      });
      ready.current();
    };
    void open();
    return () => {
      alive = false;
      unsubscribe();
      view?.destroy();
      view = null;
      if (acquired) docs.release(path);
    };
    // One editor for each day's note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, canEdit]);
  return <div ref={parent} />;
}
