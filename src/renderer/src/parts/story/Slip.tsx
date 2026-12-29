// One line's story on a slip beside it: what is known in a sentence or two, what it said before with each wording ready
// to go back, and where its words are from.

import { isolateHistory } from '@codemirror/commands';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { changeSaid, dayName, onDay, pasteOf, plainLine, storySaid, wordsBack } from '../../../../shared/line-said';
import { detailsOf, momentOf, originOf, pastedBy, siteOf, spoken, withSource } from '../../../../shared/line-source';
import { linesOf } from '../../../../shared/line-story';
import { showMarks, weave } from '../../desk/sheets/note/changes';
import { Btn, Wait, Word } from '../../desk/kit/parts';
import { renderMarkdown } from '../../lib/markdownRender';
import { resolveFile } from '../../lib/resolve';
import * as A from '../../state/actions';
import { editorFor } from '../../state/layout';
import { playAt } from '../../state/playback';
import { toast } from '../../state/store';
import type { NotePlace } from '../types';
import { isoOf } from '../../../../shared/hub';
import { itsWordings, Stands, useStanding } from './Stands';
import { askDay, closeLine } from './state';
import { useTold } from './told';
import { rectOf, wordsOf } from './where';

/** Puts new words in one line, in the editor when it is open so its own Undo takes it back. */
function putLine(at: NotePlace, line: number, from: string, to: string): boolean {
  const view = at.mode === 'reading' ? null : editorFor(at.tabId)?.view();
  if (view) {
    const l = line < view.state.doc.lines ? view.state.doc.line(line + 1) : null;
    if (l?.text !== from) return false;
    view.dispatch({ changes: { from: l.from, to: l.to, insert: to }, annotations: isolateHistory.of('full'), userEvent: 'input' });
    return true;
  }
  const lines = wordsOf(at).split('\n');
  const end = lines[line]?.endsWith('\r') ? '\r' : '';
  if (lines[line] !== from + end) return false;
  lines[line] = to + end;
  at.change(lines.join('\n'));
  return true;
}

const woven = (was: string, now: string, path: string) => showMarks(renderMarkdown(weave(plainLine(was), plainLine(now)).text, { from: path, interactive: false }));

export default function Slip({ at, line }: { at: NotePlace; line: number }) {
  const box = useRef<HTMLDivElement>(null);
  const told = useTold(at, closeLine);
  const now = Date.now();
  const lines = useMemo(() => (told ? linesOf(told.text) : []), [told]);
  const words = lines[line] ?? '';
  const story = told?.of[line] ?? null;
  const its = useMemo(() => itsWordings(story, words), [story, words]);
  const stands = useStanding(at.path, told ? its : null);
  const pasted = useMemo(() => (told && words ? pasteOf(story, words, pastedBy(told.pasted)) : undefined), [told, words, story]);
  // Only words that came with the note are from where the whole note came from.
  const origin = useMemo(() => (told && story && !pasted && (story.before || story.since === told.oldest) ? originOf(detailsOf(told.text)) : null), [told, story, pasted]);
  const moment = useMemo(() => (told && words ? momentOf(words, told.text) : null), [told, words]);
  const recording = moment?.recording ? resolveFile(moment.recording, at.path) : null;

  // Laid under its line, or over it near the foot of the window, and it goes along when the page is scrolled.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const r = rectOf(at, line);
      if (!r) return closeLine();
      const h = el.offsetHeight;
      const under = r.bottom + 6;
      const top = under + h < innerHeight - 8 ? under : r.top - h - 6 > 8 ? r.top - h - 6 : Math.max(8, innerHeight - h - 8);
      el.style.translate = `${Math.round(Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)))}px ${Math.round(top)}px`;
      el.style.setProperty('--line-top', `${Math.round(r.top - top)}px`);
      el.style.setProperty('--line-h', `${Math.round(r.height)}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    addEventListener('scroll', place, true);
    addEventListener('resize', place);
    return () => {
      watch.disconnect();
      removeEventListener('scroll', place, true);
      removeEventListener('resize', place);
    };
  }, [at, line]);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  const put = (was: string) => {
    const to = wordsBack(was, words);
    if (!putLine(at, line, words, to)) return void toast('That line has changed since, so nothing was put back.');
    closeLine();
    toast('That line reads as it did.', { label: 'Undo', run: () => putLine(at, line, to, words) || toast('That line has changed since, so it was left as it is.') });
  };
  const addSource = () => {
    const before = wordsOf(at);
    const after = withSource(before, line, { url: pasted!.url!, day: dayName(pasted!.at, 0) });
    at.change(after);
    closeLine();
    // Undo sets the whole note back, so only while nothing else has been written in it.
    toast('The source is a footnote at the end of the note.', { label: 'Undo', run: () => (wordsOf(at) === after ? at.change(before) : toast('The note has changed since, so the footnote was left in.')) });
  };
  const play = () => {
    if (!recording || !moment) return;
    if (!playAt(recording, moment.at)) A.openPath(recording, { where: 'beside' });
    closeLine();
  };
  const rewind = () => {
    if (story) askDay(isoOf(story.changes.at(-1)?.at ?? story.since), at.path);
    closeLine();
    A.openSingle('rewind', 'current');
  };

  const from: ReactNode[] = [];
  if (pasted?.url)
    from.push(
      <p key="page">Copied from <a className="d-link" href={pasted.url} target="_blank" rel="noreferrer" title={pasted.url}>{siteOf(pasted.url)}</a>{pasted.note && <> by way of your note <b>{A.displayName(pasted.note)}</b></>}</p>,
      ...(at.canEdit && !told!.text.includes(pasted.url) ? [<Btn key="add" onClick={addSource}>Add the source to the note</Btn>] : []),
    );
  else if (pasted?.note) from.push(<p key="note">Copied from your note <Word onClick={() => (closeLine(), A.openPath(pasted.note!, { where: 'beside' }))}>{A.displayName(pasted.note)}</Word></p>);
  else if (pasted) from.push(<p key="paste">{pasted.from ? `Copied from ${pasted.from}.` : 'Where it was copied wasn’t said.'}</p>);
  if (origin?.kind === 'page') from.push(<p key="clip">This page was saved from <a className="d-link" href={origin.url} target="_blank" rel="noreferrer" title={origin.url}>{origin.site}</a>{origin.by && <>, written by {origin.by}</>}</p>);
  if (origin?.kind === 'mail') from.push(<p key="mail">This came in an e-mail from {origin.from}{origin.day && ` ${onDay(Date.parse(origin.day), now)}`}{origin.subject && <>, called “{origin.subject}”</>}</p>);
  if (moment && (recording || !spoken(words)))
    from.push(
      <div key="said" className="x-story-heard">
        {!spoken(words) && <p>{moment.exact ? `Said ${moment.says} into the recording` : <>The nearest words said, at {moment.says}{moment.heard?.who && ` by ${moment.heard.who}`}: <q>{moment.heard?.words}</q></>}</p>}
        {recording && <Btn onClick={play}>Play from {moment.says}</Btn>}
      </div>,
    );

  const changes = story?.changes.map((c, i, all) => ({ c, now: all[i + 1]?.was ?? words })).toReversed() ?? [];
  return (
    <div ref={box} popover="auto" className="x-story-slip" role="dialog" aria-label="Where this line came from" tabIndex={-1} onToggle={(e) => e.newState === 'closed' && closeLine()}>
      {!told || stands === undefined ? (
        <Wait lines={2} name="Reading the copies of this note" />
      ) : !words.trim() ? (
        <p className="x-story-says">This line is empty.</p>
      ) : (
        <>
          <p className="x-story-says">
            {(told.oldest === null && !its.length) || !story
              ? `This note last changed ${told.changed ? onDay(told.changed, now) : 'some time ago'} and no copies of it are kept from before then, so there is nothing more to tell.`
              : storySaid(story, words, { now, pasted, origin }).join(' ')}
          </p>
          {stands && <Stands path={at.path} wordings={its} now={words} got={stands} />}
          {from.length > 0 && <div className="x-story-from">{from}</div>}
          {changes.length > 0 && (
            <ol className="x-story-was" aria-label="What it said before, the latest first">
              {changes.map(({ c, now: next }, i) => (
                <li key={i}>
                  <span className="x-story-when">{changeSaid(c, now)}</span>
                  {c.kind === 'words' && at.canEdit && <Btn kind="quiet" title={`Put back “${plainLine(c.was)}”`} onClick={() => put(c.was)}>Put this back</Btn>}
                  {c.kind === 'words' && <div className="markdown" dangerouslySetInnerHTML={{ __html: woven(c.was, next, at.path) }} />}
                  {c.kind === 'split' && <div className="markdown">{plainLine(c.was)}</div>}
                </li>
              ))}
            </ol>
          )}
          {told.oldest !== null && (
            <p className="x-story-foot">
              Copies of this note go back to {dayName(told.oldest, now)}. <Word onClick={rewind}>See that day in Rewind</Word>
            </p>
          )}
        </>
      )}
    </div>
  );
}
