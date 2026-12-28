// What later notes say about the questions still open, on the window's side: what was found, looking for more, and saying
// that one is the answer or isn't.

import { useEffect, useMemo, useState } from 'react';
import type { FoundAnswer, OpenQuestion } from '../../../../preload/parts/answers';
import { plural } from '../../../../shared/words';
import { changeIn } from '../../desk/sheets/meeting/note';
import { askedToStop } from '../../lib/errors';
import { showError, toast, useApp } from '../../state/store';
import { workCall } from '../../state/workModules';

const heard = new Set<() => void>();
const again = () => heard.forEach((h) => h());
let looking = false;

type Q = { line: number; raw: string; what: string };
export const openOnes = (of: readonly { m: { path: string; date: string }; q: Q & { answered: boolean } }[]): OpenQuestion[] =>
  of.filter((x) => !x.q.answered).map(({ m, q }) => ({ path: m.path, line: q.line, raw: q.raw, what: q.what, day: m.date }));

/** What was found for these questions and still stands, by question. Read again a moment after the notes change. */
export function useAnswers(of: readonly OpenQuestion[]): { at(q: { path: string; raw: string }): FoundAnswer | undefined; n: number; first?: FoundAnswer; looking: boolean } {
  const revision = useApp((s) => s.revision);
  const [found, setFound] = useState<ReadonlyMap<string, FoundAnswer>>(new Map());
  const [asked, ask] = useState(0);
  // The same questions make the same words, whichever way the page made its list.
  const key = JSON.stringify(of);
  useEffect(() => {
    const h = () => ask((n) => n + 1);
    heard.add(h);
    return () => void heard.delete(h);
  }, []);
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => void window.nv.answers.found(JSON.parse(key)).then((f) => on && setFound(new Map(f.map((x) => [`${x.path}\n${x.raw}`, x]))), () => undefined), 250);
    return () => { on = false; clearTimeout(t); };
  }, [key, revision, asked]);
  return useMemo(() => ({ at: (q) => found.get(`${q.path}\n${q.raw}`), n: found.size, first: [...found.values()][0], looking }), [found, asked]);
}

/** Has the AI read what the notes since say about them. */
export async function lookForAnswers(of: readonly OpenQuestion[]): Promise<void> {
  if (looking) return void window.nv.answers.stop();
  looking = true;
  again();
  try {
    const { found, asked } = await window.nv.answers.look(of);
    toast(found.length ? `Your later notes may answer ${plural(found.length, 'question')}. Say which are right.` : asked === 1 ? 'Nothing in your later notes answers it yet.' : 'Nothing in your later notes answers them yet.');
  } catch (err) {
    if (!askedToStop(err)) showError(err);
  } finally {
    looking = false;
    again();
  }
}

/** That is the answer: written beside the question, with the note it came from. */
export async function takeAnswer(q: Q & { path: string }, f: FoundAnswer): Promise<void> {
  const from = f.by.path.replace(/^.*\//, '').replace(/\.md$/i, '');
  if (await changeIn(q.path, () => workCall('meetings', 'answer-question', q.path, q.line, q.raw, `${f.answer} ([[${from}]])`), 'The answer is beside its question.')) again();
}
export async function notTheAnswer(f: FoundAnswer): Promise<void> {
  await window.nv.answers.no(f).then(() => toast('It won’t be offered for that question again.'), showError);
  again();
}
