// A Markdown file from outside the notes, written in where it is with Ironleaf's own editor and saved a moment after
// each change. Another program's save is never written over: both are kept, and the choice is made here. The window
// reads and saves it only through the number Ironleaf gave it when it was opened (main/loose-files.ts).

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { looseName } from '../../../../shared/loose-name';
import { buildExtensions, newCompartments } from '../../editor/setup';
import { errorMessage } from '../../lib/errors';
import * as A from '../../state/actions';
import { looseSaves } from '../../state/looseSaves';
import { loadFiles, loadNotes, prefs, showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { ViewHeader } from '../../views/ViewHeader';
import { Btn, None } from '../kit/parts';

type Held = { kind: 'both'; copy: string } | { kind: 'gone' };

export function LooseSheet({ tab }: { tab: TabState; focused: boolean }) {
  const abs = tab.path!;
  const name = looseName(abs);
  const canEdit = useApp((s) => s.canEdit);
  const paper = useRef<HTMLDivElement>(null);
  const [head] = useState(() => document.createElement('div'));
  const [id, setId] = useState<string>();
  const [wrong, setWrong] = useState('');
  const [saved, setSaved] = useState('Saved where it is');
  const [held, setHeld] = useState<Held | null>(null);
  const choose = useRef({ mine: () => {}, theirs: () => {}, back: () => {} });

  useEffect(() => {
    let live = true;
    let view: EditorView | null = null;
    let file = '';
    let timer: number | undefined;
    let last = '';
    let base = 0;
    let gone = false;
    let unregister = () => {};
    const say = (words: string, next: Held | null) => {
      if (!live) return;
      setSaved(words);
      setHeld(next);
    };
    const save = async ({ force = false, blind = false } = {}) => {
      timer = undefined;
      const words = view?.state.doc.toString();
      if (words === undefined || !file || (!force && words === last)) return;
      if (live) setSaved('Saving');
      try {
        const r = await window.nv.loose.write(file, words, blind ? null : base);
        if (r.missing) {
          gone = true;
          return say('Not saved', { kind: 'gone' });
        }
        last = words;
        base = r.mtime;
        gone = false;
        say('Saved where it is', r.conflict ? { kind: 'both', copy: r.conflict } : null);
      } catch (err) {
        if (live) setSaved('Not saved');
        showError(err);
      }
    };
    const put = (text: string, mtime: number) => {
      last = text;
      base = mtime;
      view!.dispatch({ changes: { from: 0, to: view!.state.doc.length, insert: text }, annotations: [Transaction.addToHistory.of(false), Transaction.remote.of(true)] });
    };
    choose.current = {
      // Mine wins: the other change is the base now, so this save lands over it. Its copy stays beside the file.
      mine: () => void save({ force: true }),
      theirs: () => void window.nv.loose.read(file).then(({ text, mtime }) => {
        if (!live) return;
        put(text, mtime);
        say('Saved where it is', null);
        toast('The other version is here now. Your words are still in the copy.');
      }).catch(showError),
      back: () => void save({ force: true, blind: true }),
    };
    void (async () => {
      try {
        // After a restart the number it had is gone, so it is opened by its place. Inside the notes now, it opens as one.
        const opened = await window.nv.loose.open(abs);
        if (!live) return;
        if (opened.kind === 'vault') return A.openLoose(opened, 'current');
        file = opened.file.id;
        setId(file);
        unregister = looseSaves.register(file, () => save());
        const { text, mtime } = await window.nv.loose.read(file);
        if (!live || !paper.current) return;
        last = text;
        base = mtime;
        const nothing = () => {};
        view = new EditorView({
          parent: paper.current,
          state: EditorState.create({
            doc: text,
            extensions: buildExtensions(
              {
                path: name,
                version: () => 0,
                openLink: (t, aside) => void A.openLink(t, undefined, aside ? 'right' : 'tab'),
                openUrl: (u) => window.open(u, '_blank'),
                openTag: nothing,
                hover: nothing,
                insertTemplate: nothing,
                linkToNote: nothing,
                saveFile: async () => (toast('Pictures go into your own notes. Copy this file into them first.'), null),
                importFiles: async () => [],
                onChange: () => {
                  window.clearTimeout(timer);
                  timer = window.setTimeout(() => void save(), 600);
                },
                dateFormat: () => prefs().dateFormat,
                timeFormat: () => prefs().timeFormat,
                wikilinks: () => prefs().wikilinks,
              },
              head,
              newCompartments(),
              prefs().defaultMode === 'source' ? 'source' : 'live',
              prefs(),
              canEdit,
            ),
          }),
        });
      } catch (err) {
        if (live) setWrong(errorMessage(err));
      }
    })();
    // Back in the window: what changed on disk meanwhile is shown, when nothing here is waiting to be saved.
    const onFocus = () => {
      if (!view || !file || timer !== undefined) return;
      void window.nv.loose.read(file).then(({ text, mtime }) => {
        const now = view!.state.doc.toString();
        if (now !== last) return;
        if (text !== now) put(text, mtime);
        else base = mtime;
      }, () => undefined);
    };
    window.addEventListener('focus', onFocus);
    return () => {
      live = false;
      window.removeEventListener('focus', onFocus);
      unregister();
      window.clearTimeout(timer);
      // Words still here on leaving go back where they were. No earlier version would catch them out there, so a file
      // that went away is made again, and that is said.
      if (view && file && (view.state.doc.toString() !== last || gone)) {
        const back = gone;
        void save({ force: true, blind: back }).then(() => back && toast('Saved it back where it was.'));
      }
      view?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one editor for each file shown
  }, [abs]);

  const copyIn = async () => {
    try {
      const rel = await window.nv.loose.copyIn(id!);
      await Promise.all([loadNotes(), loadFiles()]);
      toast(`“${A.titleOf(rel)}” is in your notes now. The file outside stays as it is.`, { label: 'Open', run: () => A.openPath(rel, { where: 'tab' }) });
    } catch (err) {
      showError(err);
    }
  };
  return (
    <article className="n-sheet">
      <ViewHeader tab={tab} title={name} hideName>
        <Btn disabled={!id || !canEdit} onClick={() => void copyIn()}>Copy into your notes</Btn>
      </ViewHeader>
      {held && (
        <div className="n-bar" role="alert">
          <p>{held.kind === 'both' ? `This file changed somewhere else. Both are kept: yours is in “${looseName(held.copy)}”.` : 'This file was moved or deleted. Your words are still here.'}</p>
          {held.kind === 'both' ? (
            <>
              <Btn kind="quiet" onClick={() => choose.current.theirs()}>Use theirs</Btn>
              <Btn kind="main" onClick={() => choose.current.mine()}>Keep mine</Btn>
            </>
          ) : <Btn kind="main" onClick={() => choose.current.back()}>Save it back</Btn>}
        </div>
      )}
      <div className="n-body">
        <div className="n-page">
          {wrong ? <div className="d-page"><None title="This file couldn’t be opened.">{wrong}</None></div> : <div className="note-editor" ref={paper} />}
          {createPortal(
            <div className="n-head">
              <h1 className="d-title n-title">{name.replace(/\.(md|markdown|txt)$/i, '')}</h1>
              <p className="d-facts"><span title={abs}>Outside your notes, in {abs.slice(0, -name.length).split(/[\\/]/).filter(Boolean).pop() ?? 'a folder of its own'}</span><span aria-live="polite">{saved}</span></p>
            </div>,
            head,
          )}
        </div>
      </div>
    </article>
  );
}
