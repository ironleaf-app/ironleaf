// What was heard while a meeting is still going: what was decided, who will do what and what is still open, in pencil
// until it is kept, and the notes the talk is about. It is worked out on this PC as people speak.

import { useEffect, useMemo, useState } from 'react';
import type { CopilotAnalyzeResponse, LiveCopilotSignals } from '../../../../../shared/live-copilot';
import { actionLine, resolveDueWords } from '../../../../../shared/meeting-notes';
import { escapeRegExp } from '../../../../../shared/markdown';
import * as A from '../../../state/actions';
import { usePerson } from '../../../state/person';
import { addTimedNote, addToMeeting, peopleNames } from '../../../state/recorder';
import { showError, toast } from '../../../state/store';
import { Btn } from '../../kit/parts';
import { sentence } from '../../words';
import type { useSaid } from './Live';
import { bare } from './say';

type Kind = 'decisions' | 'actions' | 'questions';
interface Line { id: string; kind: Kind; text: string; at: number; owner?: string; due?: string }

const WORD: Record<Kind, string> = { decisions: 'Decided', actions: 'To do', questions: 'Still open' };
/** How many wait on the page at once: the newest, so a long meeting never pushes the words away. */
const SHOWN = 5;
const SHUT = 'meeting-heard-shut';

/** What has been kept or rubbed out of each meeting, so it is never put to them twice. */
const settled = new Map<string, Line[]>();
const EMPTY: Line[] = [];

const linesOf = (s: LiveCopilotSignals): Line[] =>
  (['decisions', 'actions', 'questions'] as const).flatMap((kind) => s[kind].map((x) => ({ ...x, kind }) as Line)).sort((a, b) => b.at - a.at);

/** Keeps a line in the note: a job as a tick box the rest of Ironleaf reads, anything else beside its time. */
async function keep(path: string, l: Line): Promise<void> {
  const words = sentence(l.text).replace(/[.\s]+$/, '');
  if (l.kind === 'actions') {
    const what = l.due ? words.replace(new RegExp(`[,\\s]+(?:by\\s+)?${escapeRegExp(l.due)}$`, 'i'), '') : words;
    await addToMeeting(path, 'Actions', actionLine({ what, who: l.owner ?? '', ...resolveDueWords(l.due ?? '') }, peopleNames()));
  }
  else if (!(await addTimedNote(path, `${WORD[l.kind]}: ${words}${/\?$/.test(words) ? '' : '.'}`, l.at))) throw new Error('That line couldn’t be written into the note. Try again.');
}

export function Heard({ path, said, known }: { path: string; said: ReturnType<typeof useSaid>; known: string[] }) {
  const me = usePerson() ?? undefined;
  const [found, setFound] = useState<CopilotAnalyzeResponse | null>(null);
  const [done, setDone] = useState(() => settled.get(path) ?? EMPTY);
  const [all, setAll] = useState(false);
  const [shut, setShut] = useState(() => localStorage.getItem(SHUT) === '1');
  const print = `${said.length}:${said.at(-1)?.text.length ?? 0}`;

  useEffect(() => {
    if (!said.length || shut) return;
    let live = true;
    const later = setTimeout(() => {
      const of = (kind: Kind) => done.filter((l) => l.kind === kind) as never[];
      window.nv.copilot
        .analyze({ notePath: path, turns: said.slice(-60).map(({ at, text, who }) => ({ at, text, who })), attendees: known, me, alreadySpotted: { decisions: of('decisions'), actions: of('actions'), questions: of('questions') }, vaultLimit: 4 })
        .then((r) => live && setFound(r), () => undefined);
    }, 900);
    return () => {
      live = false;
      clearTimeout(later);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, print, done, shut]);

  const waiting = useMemo(() => (found ? linesOf(found).filter((l) => !done.some((d) => d.id === l.id)) : []), [found, done]);
  const about = [...new Map((found?.vaultHits ?? []).filter((h) => h.path).map((h) => [bare(h.title), h])).values()];
  if (!waiting.length && !about.length) return null;

  const settle = (l: Line) => {
    const next = [...done, l];
    settled.set(path, next);
    setDone(next);
  };
  const back = (l: Line) => {
    setDone((was) => {
      const next = was.filter((x) => x.id !== l.id);
      settled.set(path, next);
      return next;
    });
  };
  const flip = () => {
    localStorage.setItem(SHUT, shut ? '' : '1');
    setShut(!shut);
  };
  const shown = all ? waiting : waiting.slice(0, SHOWN);
  return (
    <section className="pp-heard" aria-label="Heard so far">
      <header>
        <h2>Heard so far</h2>
        <button type="button" className="d-link" aria-expanded={!shut} onClick={flip}>{shut ? 'Show it' : 'Hide it'}</button>
      </header>
      {!shut && (
        <>
          {waiting.length > 0 && (
            <ul>
              {shown.map((l) => (
                <li key={l.id}>
                  <b>{WORD[l.kind]}</b>
                  <p>
                    {sentence(l.text)}
                    {(l.owner || l.due) && <span>{[l.owner, l.due && `by ${l.due}`].filter(Boolean).join(', ')}</span>}
                  </p>
                  <Btn aria-label={`Keep: ${l.text}`} onClick={() => void keep(path, l).then(() => settle(l), showError)}>Keep</Btn>
                  <Btn kind="quiet" aria-label={`Rub out: ${l.text}`} onClick={() => (settle(l), toast('Rubbed out.', { label: 'Undo', run: () => back(l) }))}>Rub out</Btn>
                </li>
              ))}
            </ul>
          )}
          {waiting.length > SHOWN && <button type="button" className="d-link" onClick={() => setAll(!all)}>{all ? 'Show the newest only' : `Show all ${waiting.length}`}</button>}
          {about.length > 0 && (
            <p className="pp-near">
              Your notes about this:{' '}
              {about.map((h, i) => (
                <span key={h.id}>
                  {i > 0 && (i === about.length - 1 ? ' and ' : ', ')}
                  <button type="button" className="d-link" onClick={() => A.openPath(h.path!, { where: 'beside' })}>{bare(h.title)}</button>
                </span>
              ))}
              .
            </p>
          )}
        </>
      )}
    </section>
  );
}
