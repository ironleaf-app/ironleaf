// Next time you talk to them. On a note with somebody (a meeting still to be held or today's, a page written today with their
// name on it), what there is to raise stands above the page, ticked as you talk. On their own page it is a part of its own,
// with a line to write one more on.

import { useEffect, useState } from 'react';
import { firstName } from '../../../../shared/letters';
import { joinNames } from '../../../../shared/words';
import type { RaiseItem } from '../../../../shared/raise';
import { dueDayWords, midDay, plainDay } from '../../../../shared/hub';
import { useStill } from '../../desk/kit/still';
import { Btn, Part, Row, Rows, Tick, Tool } from '../../desk/kit/parts';
import { AddHere } from '../../desk/sheets/tasks/Add';
import type { JobsApi } from '../../desk/work/jobs';
import * as A from '../../state/actions';
import { today } from '../days/known';
import type { NotePlace } from '../types';
import { useTalk, type Talk } from './raised';

const open = (x: RaiseItem) => (e: React.MouseEvent) => A.openAtLine(x.path, x.line, A.whereOf(e));
/** What it is, beside the words: a promise, a question left with them, or the note it is in. */
const about = (x: RaiseItem): string =>
  x.kind === 'promised' ? `you said you would, ${midDay(plainDay(x.day!, today()))}` : x.kind === 'question' ? `asked ${midDay(plainDay(x.day!, today()))}` : x.due ? midDay(dueDayWords(x.due, today())) : '';

const FEW = 4;
export function TalkAbove(at: NotePlace) {
  const talk = useTalk(at.isPrivate ? undefined : at.path);
  const [all, setAll] = useState(false);
  const [away, setAway] = useState('');
  useEffect(() => setAll(false), [at.path]);
  // It comes when the hand is still; ticks show at once.
  const there = useStill(!!talk?.items.length);
  if (!talk?.items.length || !there || away === at.path) return null;
  const { items, who } = talk;
  const left = items.filter((x) => !talk.ticked.has(x.key)).length;
  const shown = all ? items : items.slice(0, FEW + (items.length === FEW + 1 ? 1 : 0));
  return (
    <section className="x-talk" aria-label={`To raise with ${joinNames(who.map(firstName))}`}>
      <header>
        <h2>To raise with {joinNames(who.map(firstName))}</h2>
        <span>{left ? `${left} left` : 'All of it raised'}</span>
        {shown.length < items.length && <Btn kind="quiet" onClick={() => setAll(true)}>All {items.length}</Btn>}
        <Tool icon="close" name="Put this list away" onClick={() => setAway(at.path)} />
      </header>
      <ul>
        {shown.map((x) => {
          const done = talk.ticked.has(x.key);
          return (
            <li key={x.key} data-done={done || undefined}>
              <Tick on={done} name={`${done ? 'Not raised' : 'Raised'}: ${x.words}`} disabled={!at.canEdit} onChange={(on) => talk.tick(x, on)} />
              <button type="button" title={`Open “${x.from}” where it is written`} onClick={open(x)}>{x.words}</button>
              <small data-late={(!done && x.due && x.due < today()) || undefined}>{[who.length > 1 && firstName(x.who), about(x)].filter(Boolean).join(', ')}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** On their own page. */
export function TalkPart({ path, name, canEdit, api, talk }: { path: string; name: string; canEdit: boolean; api: JobsApi; talk: Talk | null }) {
  const first = firstName(name);
  if (!talk || (!talk.items.length && !canEdit)) return null;
  const write = async (words: string, due: string | null) => {
    await window.nv.said.raise(path, due ? `${words} 📅 ${due}` : words);
    talk.load();
  };
  return (
    <Part name={`Next time you talk to ${first}`} count={talk.items.length - talk.ticked.size || undefined}>
      {talk.items.length > 0 && (
        <Rows name={`To raise with ${first}`}>
          {talk.items.map((x) => {
            const done = talk.ticked.has(x.key);
            return <Row key={x.key} name={x.words} done={done} tick={<Tick on={done} name={`${done ? 'Not raised' : 'Raised'}: ${x.words}`} disabled={!canEdit} onChange={(on) => talk.tick(x, on)} />} facts={x.path !== path && <span>{x.from}</span>} aside={about(x)} late={!done && !!x.due && x.due < today()} onOpen={open(x)} />;
          })}
        </Rows>
      )}
      {canEdit && <AddHere under={{ say: `Something to raise with ${first}`, write }} api={api} />}
    </Part>
  );
}
