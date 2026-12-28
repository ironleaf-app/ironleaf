// The starting point chosen, shown beside the others: what it is for, what it starts with, and its page as it would be
// made today.

import { useMemo, useState } from 'react';
import { dayLabel } from '../../../../../shared/days';
import { joinNames } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { todayIso } from '../../../state/starterTemplates';
import { Btn } from '../../kit/parts';
import { called, Fact, Facts, inWords } from '../places/parts';
import { madeFrom, plainWords } from './made';
import { SetPicture } from './SetPicture';
import { factsOf, type Point } from './Wall';

/** The last few notes made from it, then all of them. */
function MadeOf({ of }: { of: Point['made'] }) {
  const [all, setAll] = useState(false);
  if (!of.length) return null;
  const most = all || of.length < 5 ? of.length : 3;
  return (
    <Fact name="Made from it">
      <span className="pl-labels">{of.slice(0, most).map((n) => <button key={n.path} type="button" className="d-link" onClick={(e) => A.openPath(n.path, { where: A.whereOf(e) })}>{called(n.title)}</button>)}</span>
      {most < of.length && <button type="button" className="pl-add" onClick={() => setAll(true)}>and {of.length - most} more</button>}
    </Fact>
  );
}

export function Look({ of, project, canEdit }: { of: Point; project?: string; canEdit: boolean }) {
  const { mine, holds } = of;
  const first = holds?.first;
  const page = useMemo(() => madeFrom(mine ?? { kind: first ? 'report' : 'note', name: of.name, text: first ? ('text' in first ? first.text : '') : of.gallery!.body }, project), [of, mine, first, project]);
  const counts = mine?.counts;
  return (
    <>
      <h2>{plainWords(of.name)}</h2>
      <p className="d-facts">{[holds ? factsOf(of) : of.group, mine && !mine.builtIn && 'Yours'].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}</p>
      <div className="pl-acts">
        {of.use && <Btn kind="main" disabled={!canEdit} onClick={of.go}>{of.use}</Btn>}
        {mine && <Btn onClick={() => A.openPath(mine.path, { where: 'tab' })}>Change the template</Btn>}
      </div>
      <p className="pl-about">{plainWords(mine ? `${[mine.description, mine.usedFor].filter(Boolean).join('. ')}.`.replaceAll('..', '.') : of.say)}</p>
      {counts && <dl className="lb-sums">{([['First steps', counts.next], ['Key dates', counts.dates], ['Risks', counts.risks]] as const).map(([name, n]) => <div key={name}><dt>{name}</dt><dd data-nought={!n || undefined}>{n}</dd></div>)}</dl>}
      <Facts>
        {!holds && page.facts.map(([k, v]) => <Fact key={k} name={k}>{inWords(v)}</Fact>)}
        {holds?.folders.map((f) => <Fact key={f.name} name={f.name || 'Its folder'}>{joinNames(f.notes.map((n) => (n === 'Starter manifest' ? 'a list of what was added' : called(n))))}</Fact>)}
        {holds && <Fact name="Views">{joinNames(holds.views)}</Fact>}
        {!!of.used && <Fact name="Last used">{dayLabel(new Date(of.used))}</Fact>}
        <MadeOf of={of.made} />
      </Facts>
      {first && <h3 className="tp-first">It opens on {first.name}</h3>}
      {first && 'def' in first ? <div className="pl-leafed tp-set" inert><SetPicture of={first} book={holds!.book} today={todayIso()} big /></div> : <div className="markdown pl-leafed tp-page" inert dangerouslySetInnerHTML={{ __html: page.html }} />}
    </>
  );
}
