// An answer on its sheet: the words, a small number after each fact, and in the margin the line each number came from.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { wholeMarks } from '../../../../../shared/ask-marks';
import { lineMark } from '../../../../../shared/line-source';
import { foldSteps, stepWords } from '../../../../../shared/chat-steps';
import type { ChatSource, ChatStep } from '../../../../../shared/types';
import { hoverProps } from '../../../components/LinkParts';
import { hydrate } from '../../../lib/hydrate';
import { renderMarkdown, wikilinkFromClick } from '../../../lib/markdownRender';
import { useSmoothText } from '../../../lib/smoothText';
import * as A from '../../../state/actions';
import type { ChatMessage } from '../../../state/chat';
import { openProjectFileLink } from '../../../state/fileSearch';
import { useApp } from '../../../state/store';
import { openMeetingPassage } from '../../../views/meeting/openMeetingPassage';
import { saidTitle } from '../../work/notes';
import { factWords } from '../../words';
import { passage } from '../../../../../shared/words';

/** The place a number points at: the note, laid beside the conversation, at that line. */
export function openSource(s: ChatSource, e: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): void {
  const where = A.whereOf(e);
  if (s.meetingDecision) return void openMeetingPassage(s.path, 'decisions', s.meetingDecision, where === 'beside' ? 'beside' : 'current');
  A.openPath(s.path, { where, ...(s.line === undefined ? {} : { line: s.line, span: 0 }) });
}

/** Its numbers as buttons. A number no source goes by is dropped rather than left pointing nowhere. */
function marked(html: string, sources: readonly ChatSource[], pending: boolean): string {
  const by = new Map(sources.flatMap((s) => (s.n ? [[s.n, s] as const] : [])));
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return html.replace(/(<[^>]+>)|[ \t]*\[\^(\d{1,3})\]/g, (_, tag: string | undefined, n: string | undefined) => {
    if (tag) return tag;
    const s = by.get(Number(n));
    if (!s) return pending ? `<span class="a-mark">${n}</span>` : '';
    return `<button type="button" class="a-mark" data-n="${n}" aria-label="${esc(`From ${s.title}${s.quote ? `: “${s.quote}”` : ''}`)}">${n}</button>`;
  });
}

/** A note that isn't there (any more) by its name alone: a link would offer to make it. */
const named = (html: string): string => html.replace(/<a class="internal-link is-unresolved"[^>]*>([\s\S]*?)<\/a>/g, '<span>$1</span>');

export function Words({ m, on, onMark }: { m: ChatMessage; on: number | null; onMark(n: number | null): void }) {
  // Links to notes the answer itself made are found once those notes are listed.
  const notes = useApp((s) => s.notes);
  const words = wholeMarks(useSmoothText(m.content, !!m.pending));
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the notes decide which links are found
  const html = useMemo(() => named(marked(renderMarkdown(words, { remoteImages: false }), m.sources ?? [], !!m.pending)), [words, m.sources, m.pending, notes]);
  // Charts, diagrams and sums are drawn once the words have stopped moving.
  useEffect(() => {
    if (!m.pending && box.current) void hydrate(box.current);
  }, [html, m.pending]);
  // Before it is seen, so nothing moves under the hand.
  useLayoutEffect(() => {
    if (!m.pending && box.current) sayNone(box.current, m.none);
  }, [html, m.pending, m.none]);
  useEffect(() => {
    for (const el of box.current?.querySelectorAll<HTMLElement>('.a-mark') ?? []) el.toggleAttribute('data-on', on !== null && el.dataset.n === String(on));
  }, [on, html]);
  const over = (e: { target: EventTarget }) => onMark(Number((e.target as HTMLElement).closest<HTMLElement>('.a-mark')?.dataset.n) || null);
  return (
    <div
      ref={box}
      className="markdown a-words"
      data-pending={m.pending || undefined}
      onMouseOver={over}
      onMouseLeave={() => onMark(null)}
      onFocus={over}
      onBlur={() => onMark(null)}
      onClick={(e) => {
        const at = e.target as HTMLElement;
        const source = m.sources?.find((s) => s.n === Number(at.closest<HTMLElement>('.a-mark')?.dataset.n));
        if (source) return openSource(source, e);
        const file = at.closest('a.project-file-link')?.getAttribute('data-file');
        const link = file ? null : wikilinkFromClick(e);
        if (!file && link === null) return;
        e.preventDefault();
        if (file) openProjectFileLink(file, A.whereOf(e));
        else void A.openLink(link!, m.note, A.whereOf(e));
      }}
      // Drawn with raw HTML switched off.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Says under a paragraph that it is from no note, when nothing the AI was given says it; under the last of an answer that
 *  is all its own. */
function sayNone(box: HTMLElement, none: ChatMessage['none']): void {
  if (!none?.length) return;
  const say = (el: Element) => el.append(Object.assign(document.createElement('small'), { className: 'x-none', textContent: 'From no note of yours' }));
  if (none === 'all') return void say(box);
  const marks = new Set(none);
  for (const el of box.querySelectorAll('p, li')) {
    const own = [...el.childNodes].filter((n) => !(n instanceof HTMLElement && /^(?:UL|OL|P|SMALL)$/.test(n.tagName))).map((n) => n.textContent ?? '').join('');
    if (marks.has(lineMark(own))) say(el);
  }
}

const SHOWN = 6;

/** The sources worth a place beside an answer: the numbered ones; without numbers, those its words don't already link
 *  to. A note that has gone since is left out. */
export function worthShowing(m: ChatMessage, there: (path: string) => boolean): ChatSource[] {
  const here = (m.sources ?? []).filter((s) => !/\.md$/i.test(s.path) || there(s.path));
  const cited = here.filter((s) => s.n);
  const said = m.content.toLowerCase();
  return cited.length ? cited : here.filter((s) => !said.includes(`[[${s.title.toLowerCase()}`) && !said.includes(`[[${s.path.replace(/\.md$/i, '').toLowerCase()}`));
}

/** Where the answer came from: beside it on a wide sheet, under it on a narrow one. */
export function From({ list, on, onMark }: { list: readonly ChatSource[]; on: number | null; onMark(n: number | null): void }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all || list.length <= SHOWN + 1 ? list : list.slice(0, SHOWN);
  return (
    <aside className="a-from" aria-label="Where this came from">
      <ol>
        {shown.map((s) => (
          <li key={`${s.n ?? ''}${s.path}${s.line ?? ''}`}>
            <button type="button" className="a-source" data-on={(s.n !== undefined && s.n === on) || undefined} {...hoverProps(s.path)} onPointerEnter={() => onMark(s.n ?? null)} onPointerLeave={() => onMark(null)} onClick={(e) => openSource(s, e)}>
              {s.n && <i>{s.n}</i>}
              <b>{saidTitle(s.title)}</b>
              {s.quote ? <q>{passage(factWords(s.quote), 200)}</q> : s.section ? <small>{s.section}</small> : null}
            </button>
          </li>
        ))}
      </ol>
      {shown.length < list.length && <button type="button" className="d-btn" data-kind="quiet" onClick={() => setAll(true)}>{list.length - shown.length} more</button>}
    </aside>
  );
}

const StepLine = ({ s }: { s: ChatStep }) =>
  s.path && s.kind !== 'say' ? <button type="button" onClick={(e) => A.openPath(s.path!, { where: A.whereOf(e) })}>{stepWords(s)}</button> : <>{stepWords(s)}</>;

/** What it is doing now, a line at a time, in pencil. */
export function Doing({ steps, quiet }: { steps: readonly ChatStep[]; quiet: boolean }) {
  const last = steps.slice(-3);
  if (!last.length && quiet) return null;
  return (
    <ol className="a-doing d-pencil" aria-live="polite">
      {last.length ? last.map((s, i) => <li key={`${steps.length - last.length + i}`} data-now={i === last.length - 1 || undefined}>{passage(stepWords(s), 110)}</li>) : <li data-now>Reading your question</li>}
    </ol>
  );
}

/** What it did, in one line that opens to all of it. */
export function Did({ steps }: { steps: readonly ChatStep[] }) {
  const did = steps.filter((s) => s.kind !== 'say');
  if (!did.length) return null;
  const words = foldSteps(did);
  if (did.length === 1 && did[0].kind !== 'search') return <p className="a-did d-pencil"><StepLine s={did[0]} /></p>;
  return (
    <details className="a-did d-pencil">
      <summary>{words}</summary>
      <ol>{did.map((s, i) => <li key={i}><StepLine s={s} /></li>)}</ol>
    </details>
  );
}
