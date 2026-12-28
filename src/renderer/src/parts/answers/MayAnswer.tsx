// Under a question still open: what a later note says that may answer it, the note itself, and whether it does.

import type { FoundAnswer, OpenQuestion } from '../../../../preload/parts/answers';
import { dateOf } from '../../../../shared/hub';
import { dayWords } from '../../../../shared/days';
import { WithAi } from '../../desk/kit/doors';
import { Btn } from '../../desk/kit/parts';
import { bare } from '../../desk/sheets/meeting/say';
import * as A from '../../state/actions';
import { lookForAnswers, notTheAnswer, takeAnswer } from './answers';

export const MayAnswer = ({ f, short }: { f: FoundAnswer; /** Without "This may be the answer". */ short?: boolean }) => (
  <span className="aw-may">
    {!short && 'This may be the answer: '}<q>{f.answer}</q>, in <button type="button" className="d-link" title={f.by.words} onClick={(e) => { e.stopPropagation(); A.openAtLine(f.by.path, f.by.line, A.whereOf(e)); }}>{bare(f.by.title)}</button>, {dayWords(dateOf(f.by.day))}.
  </span>
);
export const MayActs = ({ q, f }: { q: { path: string; line: number; raw: string; what: string }; f: FoundAnswer }) => (
  <>
    <Btn kind="quiet" onClick={() => void notTheAnswer(f)}>Not it</Btn>
    <Btn onClick={() => void takeAnswer(q, f)}>That answers it</Btn>
  </>
);
/** Only while there is an AI to read them. */
export const LookFor = ({ of, looking }: { of: readonly OpenQuestion[]; looking: boolean }) => (
  <WithAi>
    <Btn kind="quiet" title="The AI reads the few lines in your later notes that may answer them" onClick={() => void lookForAnswers(of)}>{looking ? 'Stop looking' : 'Look for answers'}</Btn>
  </WithAi>
);
