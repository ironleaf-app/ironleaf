// The column beside the parts: say what it should be, add a ready part, make the whole page into another kind, or set it
// out like a note that is already right.

import { useMemo, useState } from 'react';
import { plural } from '../../../../../shared/words';
import { type Find, PART_SHELVES, partNamed, READY_PARTS, remake, WHOLES, type Draft } from '../../../../../shared/mould';
import { Btn, Find as Search, Pick, Word } from '../../kit/parts';
import * as A from '../../../state/actions';
import { around } from './kept';

export interface Asking {
  ready: boolean;
  busy: boolean;
  wrong: string;
  said: string;
  ask(words: string): void;
  stop(): void;
}
const IDEAS = ['Put right what a look over finds', 'Make this a project', 'Put what is decided first', 'Turn the dates into a timeline', 'Break the long parts into smaller ones', 'Make every action something to tick', 'Set this out for somebody new to it'];

export function Ask({ ai, onUndo }: { ai: Asking; onUndo(): void }) {
  const [words, setWords] = useState('');
  const ask = (text: string) => {
    if (!text.trim()) return;
    ai.ask(text);
    setWords('');
  };
  return (
    <section className="dn-ask" aria-label="Your AI">
      {ai.ready ? (
        <form onSubmit={(e) => (e.preventDefault(), ai.busy ? ai.stop() : ask(words))}>
          <textarea className="d-box" rows={2} value={words} disabled={ai.busy} aria-label="Tell your AI what it should be" placeholder="What should it be?" onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <p>
            <Btn type="submit" kind={ai.busy ? undefined : 'main'} disabled={!ai.busy && !words.trim()}>{ai.busy ? 'Stop' : 'Do that'}</Btn>
            {!ai.busy && !words && <Pick name="Ideas" menu={() => IDEAS.map((x) => ({ label: x, run: () => ask(x) }))}>Ideas</Pick>}
            {ai.busy && <span role="status">Reading its parts and working out what goes where.</span>}
          </p>
        </form>
      ) : (
        <p className="d-said">Everything here works by hand. An AI can do it from a sentence too. <Word onClick={() => A.openSettings('models')}>Connect one</Word></p>
      )}
      {ai.wrong && <p className="sl-wrong" role="alert">{ai.wrong}</p>}
      {ai.said && !ai.busy && <p className="dn-said" role="status">{ai.said} <Word onClick={onUndo}>Undo it</Word></p>}
    </section>
  );
}

export function Ready({ draft, onAdd, onOwn, onBring, onLift, onDone }: { draft: Draft; onAdd(id: string): void; onOwn(title: string): void; onBring(): void; onLift(id: string, e: React.DragEvent): void; onDone(): void }) {
  const [find, setFind] = useState('');
  const words = find.trim().toLowerCase();
  const there = new Set(draft.page.parts.map((p) => partNamed(p.title)?.id));
  const shelves = PART_SHELVES.map((s) => ({ ...s, of: READY_PARTS.filter((p) => p.shelf === s.id && (!words || `${p.title} ${p.say}`.toLowerCase().includes(words) || p.also.test(find.trim()))) })).filter((s) => s.of.length);
  return (
    <div className="ar-ready">
      <Search value={find} onChange={setFind} placeholder="Find or name a part" />
      {find.trim() && <button type="button" className="ar-part" onClick={() => (onOwn(find.trim()), setFind(''))}><b>{find.trim()}</b><span>A part of your own, with nothing in it</span></button>}
      {shelves.map((s) => (
        <section key={s.id} aria-label={s.name}>
          <h3>{s.name}</h3>
          {s.of.map((p) => (
            <button key={p.id} type="button" className="ar-part" draggable onDragStart={(e) => onLift(p.id, e)} onDragEnd={onDone} onClick={() => onAdd(p.id)}>
              <b>{p.title}{there.has(p.id) && <small>Has one</small>}</b>
              <span>{p.say}</span>
            </button>
          ))}
        </section>
      ))}
      {!words && <button type="button" className="ar-part" onClick={onBring}><b>Another note</b><span>Bring all of it in as a part of this one</span></button>}
    </div>
  );
}

/** What a look over it finds, each with the one thing that puts it right. */
export function Look({ finds, onDo, onAll, onSee }: { finds: Find[]; onDo(f: Find): void; onAll(): void; onSee(id: string): void }) {
  if (!finds.length) return <p className="ar-none">Nothing to put right. Its parts are filled in, in a good order and easy to read.</p>;
  return (
    <div className="ar-ready">
      <ul className="ar-finds" aria-label="What could be better">
        {finds.map((f) => (
          <li key={f.id}>
            <Word onClick={() => onSee(f.part)}>{f.say}</Word>
            <Btn onClick={() => onDo(f)}>{f.does}</Btn>
          </li>
        ))}
      </ul>
      {finds.length > 1 && <p><Btn onClick={onAll}>Do all {finds.length}</Btn></p>}
      <p className="d-said">Found on this computer, with no AI. Each one can be undone.</p>
    </div>
  );
}

export function Into({ draft, onWhole, onLike, onScatter }: { draft: Draft; onWhole(id: string): void; onLike(): void; onScatter(): void }) {
  const { page } = draft;
  const would = useMemo(() => WHOLES.map((w) => ({ w, is: remake(page, w, around().today) })), [page]);
  return (
    <div className="ar-ready">
      <section aria-label="Make it into">
        {would.map(({ w, is }) => (
          <button key={w.id} type="button" className="ar-part" onClick={() => onWhole(w.id)}>
            <b>{w.name}</b>
            <span>{w.say}</span>
            {(is.moved.length > 0 || is.added.length > 0) && <small>{[is.moved.length && `${plural(is.moved.length, 'part')} renamed`, is.added.length && `${plural(is.added.length, 'empty part')} added`].filter(Boolean).join(', ')}</small>}
          </button>
        ))}
      </section>
      <section aria-label="Or">
        <h3>Or</h3>
        <button type="button" className="ar-part" onClick={onLike}><b>Like another note</b><span>The same headings and tables as one that is already right, and none of its words</span></button>
        {page.parts.length > 1 && <button type="button" className="ar-part" onClick={onScatter}><b>Separate notes</b><span>Each of its {page.parts.length} parts a note of its own, linked from here</span></button>}
      </section>
    </div>
  );
}
