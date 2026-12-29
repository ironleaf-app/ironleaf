// A note written every so often, and the next one about due: ready to open, with what was still open in the last.

import { dayWords } from '../../../../../shared/days';
import { dateOf, midDay, plainDay } from '../../../../../shared/hub';
import { isDueUpdate, leaveNext, startNext, useNextNotes } from '../../../parts/again/again';
import { useState } from 'react';
import { today } from '../../../parts/days/known';
import { useApp } from '../../../state/store';
import { openMenu } from '../../../components/Menu';
import { Btn } from '../../kit/parts';
import { Line } from './Line';
import { some } from './say';

export function NextNotes() {
  const canEdit = useApp((s) => s.canEdit);
  const due = useNextNotes().filter((n) => !isDueUpdate(n, today()));
  const [all, setAll] = useState(false);
  if (!canEdit) return null;
  // Two at a time: more would be a list to get through.
  const shown = all || due.length < 4 ? due : due.slice(0, 2);
  return (
    <>
      {shown.map((n) => {
        const day = plainDay(n.next, today());
        return (
          <Line
            key={n.key}
            say={`The next ${n.name} ${n.next < today() ? 'was due' : 'is'} ${/^(Today|Tomorrow|Yesterday)$/.test(day) ? midDay(day) : `on ${dayWords(dateOf(n.next))}`}. Its note is ready.`}
            more={`You write one ${n.beat}.${n.open.length ? ` ${some(n.open.length, 'thing is', 'things are', true)} still open from the last.` : ''}`}
            open={() => void startNext(n)}
            always
            acts={
              <>
                <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [{ label: 'Not this time', icon: 'close', run: () => leaveNext(n, false) }, { label: 'Never for these', icon: 'close', run: () => leaveNext(n, true) }])}>Not now</Btn>
                <Btn onClick={() => void startNext(n)}>Start it</Btn>
              </>
            }
          />
        );
      })}
      {shown.length < due.length && <Line say={`${some(due.length - shown.length, 'more is', 'more are', true)} ready to start.`} more={due.slice(shown.length).map((n) => n.name).join(', ')} open={() => setAll(true)} />}
    </>
  );
}
