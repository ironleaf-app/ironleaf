// A highlight under the pointer: what it was marked as, the words round it where they stand, and what else was marked in
// the same place. What it can become is a press away.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { COLOUR_MEANING, type LibraryHighlight } from '../../../../../shared/highlights-index';
import { passage } from '../../../../../shared/note-side';
import { renderMarkdown } from '../../../lib/markdownRender';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Btn, Tool } from '../../kit/parts';
import { called } from '../places/parts';
import type { Hands } from './Marks';
import { coloursFor, copyQuote, openMark, spotOf, toCanvas, toCard, toTask } from './use';
import { passage as inShort } from '../../../../../shared/words';

interface Looked {
  h: LibraryHighlight;
  /** What else is marked in the same place. */
  others: readonly LibraryHighlight[];
  hands: Hands;
}
/** Two marks in one PDF have the same note and no line of their own, so the page says which one it is itself. */
const looked = new Map<string, Looked>();
const listeners = new Set<() => void>();
export function setLooked(tab: string, to: Looked): void {
  looked.set(tab, to);
  listeners.forEach((l) => l());
}
const listen = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

const MOST = 6;
export function NearMark({ tab }: { tab: string }) {
  const at = useSyncExternalStore(listen, () => looked.get(tab));
  return at ? <Shown key={at.h.key} {...at} /> : null;
}

function Shown({ h, others, hands }: Looked) {
  const mtime = useApp((s) => s.byPath.get(h.path)?.mtime);
  const [text, setText] = useState('');
  const words = useRef<HTMLDivElement>(null);
  // A book and a PDF are lists of what was marked in them: the others below say the same.
  const read = h.kind === 'note' || h.kind === 'clip';
  useEffect(() => {
    if (!read) return;
    let live = true;
    void window.nv.notes.read(h.path).then((t) => live && setText(t), () => live && setText(''));
    return () => void (live = false);
  }, [h.path, mtime, read]);
  const html = useMemo(() => (text && h.line !== undefined ? renderMarkdown(passage(text, h.line), { from: h.path, interactive: false }) : ''), [text, h.line, h.path]);
  useLayoutEffect(() => {
    const own = [...(words.current?.querySelectorAll('mark') ?? [])].find((m) => m.textContent?.replace(/\s+/g, ' ').trim() === h.text);
    own?.setAttribute('data-this', '');
  }, [html, h.text]);
  const folder = (h.pdf ?? h.path).split('/').slice(0, -1).join(' / ');
  return (
    <div className="lb-look">
      <button type="button" className="d-look-name" onClick={(e) => openMark(h, A.whereOf(e))}>{called(h.title)}</button>
      <p className="d-facts">{[h.by || folder, read ? '' : spotOf(h)].filter(Boolean).map((f) => <span key={f}>{f}</span>)}</p>
      {html ? <div ref={words} className="markdown hl-passage" inert dangerouslySetInnerHTML={{ __html: html }} /> : <p className="hl-words"><mark className="pl-hi" data-colour={h.colour}>{h.text}</mark></p>}
      {h.note && <p className="hl-said">{h.note}</p>}
      {coloursFor(h).length > 0 && (
        <div className="hl-means" role="group" aria-label="Its colour">
          {coloursFor(h).map((c) => <button key={c} type="button" aria-pressed={c === h.colour} disabled={!hands.canEdit} onClick={() => hands.paint(h, c)}><i className="hl-colour" data-colour={c} />{COLOUR_MEANING[c]}</button>)}
        </div>
      )}
      <div className="pl-acts">
        <Btn title="Make a flashcard of it" disabled={!hands.canEdit} onClick={() => void toCard(h)}>Flashcard</Btn>
        <Btn title="Make a task of it" disabled={!hands.canEdit} onClick={() => void toTask(h)}>Task</Btn>
        <Tool icon="canvas" name="Put it on a canvas" disabled={!hands.canEdit} onClick={() => void toCanvas(h)} />
        <Tool icon="quote" name="Copy as a quote" onClick={() => copyQuote(h)} />
      </div>
      {others.length > 0 && (
        <section className="hl-others">
          <h3>Also marked here<span>{others.length}</span></h3>
          {others.slice(0, MOST).map((x) => <button key={x.key} type="button" title={COLOUR_MEANING[x.colour]} onClick={(e) => openMark(x, A.whereOf(e))}><i className="hl-colour" data-colour={x.colour} /><span>{inShort(x.text, 120)}</span></button>)}
        </section>
      )}
    </div>
  );
}
