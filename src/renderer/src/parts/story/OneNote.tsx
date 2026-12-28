// One note as it was, beside how it reads today, line against line, with what changed marked on both sides.

import { useEffect, useMemo, useRef, useState } from 'react';
import { dayLabel } from '../../../../shared/days';
import { noteThen, type Kept } from '../../../../shared/rewind';
import { authorWords } from '../../../../shared/versions';
import { plural } from '../../../../shared/words';
import { called } from '../../desk/sheets/places/parts';
import { showMarks, weave, withoutProps } from '../../desk/sheets/note/changes';
import { Btn, None, Wait } from '../../desk/kit/parts';
import { hydrate } from '../../lib/hydrate';
import { renderMarkdown } from '../../lib/markdownRender';
import { copyOut, putBack } from './rewound';
import { tried } from './state';

const clock = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
const whenSaid = (t: number) => `${dayLabel(new Date(t))}, ${clock.format(t)}`;

/** A page's own name is over it already. */
const bare = (text: string, title: string): string => {
  const said = withoutProps(text);
  const h = /^\s*#\s+(.+?)\s*(?:\r?\n|$)/.exec(said.slice(0, 600));
  return h && h[1].trim().toLowerCase() === title.trim().toLowerCase() ? said.slice(h[0].length) : said;
};

/** How far apart the two are, in lines. A changed line is one of each. */
function differs(out: number, put: number): string {
  const lines = (n: number) => plural(n, 'line');
  if (out === put) return `${lines(out)} ${out === 1 ? 'is' : 'are'} different now.`;
  if (!put) return `${lines(out)} ${out === 1 ? 'has' : 'have'} gone since.`;
  if (!out) return `${lines(put)} ${put === 1 ? 'has' : 'have'} been added since.`;
  return `${lines(out)} ${out === 1 ? 'has' : 'have'} changed or gone since, and ${put} ${put === 1 ? 'is' : 'are'} new or changed.`;
}

const EMPTY = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, ul, ol';

/** The two sides of a page of marks: each block beside the same block, and one a side hasn't got left open. */
function lay(box: HTMLElement, html: string): void {
  box.replaceChildren(
    ...['ins', 'del'].flatMap((others, col) => {
      const page = document.createElement('div');
      page.innerHTML = html;
      for (const other of page.querySelectorAll(others)) {
        let at = other.parentElement;
        other.remove();
        for (; at && at !== page && !at.textContent?.trim() && !at.querySelector('img, input'); at = at.parentElement) if (at.matches(EMPTY)) at.dataset.none = '';
      }
      return [...page.children].map((el, i) => {
        (el as HTMLElement).style.gridArea = `${i + 1} / ${col + 1}`;
        return el;
      });
    }),
  );
}

export function OneNote({ note, authors, t, canEdit, onBack, onDone }: { note: Kept; authors: readonly string[]; t: number; canEdit: boolean; onBack(): void; onDone(): void }) {
  const then = noteThen(note, t);
  const at = then && then.copy >= 0 ? note.at[then.copy] : undefined;
  const [words, setWords] = useState<Record<number, string>>({});
  const [now, setNow] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const one = useRef<HTMLDivElement>(null);
  const all = useRef<HTMLElement>(null);
  useEffect(() => all.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    if (!note.here) return setNow('');
    let live = true;
    void tried(window.nv.notes.read(note.path)).then((text) => live && setNow(text ?? ''));
    return () => {
      live = false;
    };
  }, [note.path, note.here, note.changed]);
  useEffect(() => {
    if (at === undefined || words[at] !== undefined) return;
    let live = true;
    void window.nv.story.read(note.path, at).then((text) => live && setWords((w) => ({ ...w, [at]: text })), () => live && setWords((w) => ({ ...w, [at]: '' })));
    return () => {
      live = false;
    };
  }, [note.path, at, words]);

  const was = then?.state === 'same' && at === undefined ? (now ?? undefined) : at === undefined ? undefined : words[at];
  // While the next copy is read the last one stays, so nothing blinks as the days are dragged.
  const shown = useRef<string | undefined>(undefined);
  if (was !== undefined) shown.current = was;
  const old = was ?? shown.current;
  const page = useMemo(() => {
    if (old === undefined || now === null) return null;
    const both = weave(bare(old, note.title), note.here ? bare(now, note.title) : bare(old, note.title));
    return { ...both, html: showMarks(renderMarkdown(both.text, { from: note.path, interactive: false })) };
  }, [old, now, note]);
  useEffect(() => {
    if (!page) return;
    if (box.current) (lay(box.current, page.html), void hydrate(box.current));
    if (one.current) ((one.current.innerHTML = page.html), void hydrate(one.current));
  }, [page]);

  const known = then && (then.state === 'changed' || then.state === 'gone' || then.state === 'same');
  const name = note.names?.find(([until]) => until > t)?.[1];
  const said = !then
    ? note.here ? 'This note wasn’t here yet.' : 'This note was gone by then.'
    : then.state === 'new'
      ? 'This note hadn’t been written yet.'
      : then.state === 'unkept'
        ? 'This note was here, but its words from then weren’t kept.'
        : then.state === 'gone'
          ? `As it was then. It has gone since.`
          : then.state === 'same'
            ? 'It said just what it says now.'
            : page
              ? differs(page.out, page.put)
              : '';
  return (
    <section ref={all} className="x-story-one" tabIndex={-1} aria-label={called(note.title)}>
      <header>
        <div>
          <h2 className="d-sub">{called(note.title)}</h2>
          <p>{said}{name && ` It was called “${called(name)}”.`}</p>
        </div>
        <div className="x-story-acts">
          <Btn kind="quiet" onClick={onBack}>All the notes</Btn>
          {at !== undefined && <Btn onClick={() => void copyOut(note.path, at, called(note.title))} disabled={!canEdit}>Copy it out as a new note</Btn>}
          {at !== undefined && then?.state !== 'same' && <Btn kind="main" disabled={!canEdit} onClick={() => void putBack([{ path: note.path, at }], onDone)}>Put this back</Btn>}
        </div>
      </header>
      {!known ? (
        <None title={said}>{then?.state === 'unkept' ? `Its file says it was made before then and changed on ${dayLabel(new Date(note.changed))}. The first copy of it is from after that day.` : 'Go to a later day to see it.'}</None>
      ) : !page ? (
        <Wait lines={6} />
      ) : (
        <div className="x-story-pages" data-one={!note.here || then.state === 'same' || undefined}>
          <p className="x-story-over">
            <span>{at === undefined ? 'Then and now' : `${whenSaid(at)}, ${authorWords(authors[note.by[then.copy]])}`}</span>
            <span>Now</span>
          </p>
          <div ref={box} className="x-story-two markdown" />
          <div ref={one} className="x-story-woven markdown" />
        </div>
      )}
    </section>
  );
}
