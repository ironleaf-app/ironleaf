// On a project's page, when it is come back to: the pages that were open when it was left, and one press to have them back.

import { Fragment } from 'react';
import { Btn } from '../../desk/kit/parts';
import { getState } from '../../state/store';
import { sinceWords } from '../trial/News';
import { layOut, leaveIt, useLeft } from './desks';

const NAMED = 4;

export function LeftDesk({ path }: { path: string }) {
  const left = useLeft(path);
  if (!left) return null;
  const { desk, away } = left;
  const named = away.length > NAMED + 1 ? away.slice(0, NAMED) : away;
  const more = away.length - named.length;
  const title = (s: (typeof away)[number]) => (s.path && getState().byPath.get(s.path)?.title) || s.title;
  return (
    <aside className="h-desk" aria-label="Your desk here, as you left it">
      <p>
        Your desk here, as you left it {/^\d/.test(sinceWords(desk.at)) ? `at ${sinceWords(desk.at)}` : `on ${sinceWords(desk.at)}`}:{' '}
        {named.map((s, i) => <Fragment key={s.id}>{i > 0 && (i === named.length - 1 && !more ? ' and ' : ', ')}<b>{title(s)}</b></Fragment>)}{more > 0 && ` and ${more} more`}.
      </p>
      <Btn kind="quiet" onClick={() => leaveIt(path)}>Not now</Btn>
      <Btn onClick={() => layOut(path, desk, away)}>Lay it out</Btn>
    </aside>
  );
}
