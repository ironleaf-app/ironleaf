// The review's second step: the changes it would make, ticked or not and changed where they stand, with the person's own
// beside them. How a project stands is written at once; the rest waits until the week is finished.

import { useState, type ReactNode } from 'react';
import type { ProjectReview } from '../../../../../shared/weekly-review';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { AddLine } from '../projects/edit';
import { Change } from './Change';
import { Head, type Look, Quiet } from './Back';
import { counted } from './say';
import { WithAi } from '../../kit/doors';

/** Something finished that is still lying about, and the way to go through it. */
export interface Loose {
  id: string;
  name: string;
  say: string;
  go(): void;
}

export function Right({ draft, busy, tidy, ...look }: Look & { busy: string; tidy: readonly Loose[] }) {
  const { canEdit, review } = look;
  const [opened, setOpened] = useState<readonly string[]>([]);
  // One the review leaves as it is takes a line, until the person has something to say about it.
  const some = draft.projects.filter((p) => p.proposals.length || opened.includes(p.path));
  const none = draft.projects.filter((p) => !some.includes(p));
  const all = draft.projects.flatMap((p) => p.proposals);
  const on = all.filter((x) => x.accept).length;
  return (
    <>
      {!draft.projects.length && <p className="d-said rv-says">There are no projects yet, so there is nothing to change.</p>}
      {draft.projects.length > 0 && <div className="d-bar rv-bar">
        <p>{all.length ? <><b>{on}</b> of {all.length} {all.length === 1 ? 'change' : 'changes'} ticked</> : 'Nothing needs changing'}</p>
        {canEdit && on < all.length && <Btn kind="quiet" onClick={() => review.tickAll(true)}>Tick all</Btn>}
        {canEdit && on > 0 && <Btn kind="quiet" onClick={() => review.tickAll(false)}>Tick none</Btn>}
        <span className="d-gap" />
        <WithAi><Btn disabled={!!busy || !canEdit} title="The assistant reads the week and the project files and suggests what was missed. Nothing it suggests is ticked for you." onClick={() => void review.lookOver()}>{busy === 'look' ? 'Looking it over' : 'Ask for a second look'}</Btn></WithAi>
      </div>}
      {review.note && <p className="d-said rv-says" role="status">{review.note}</p>}
      {some.map((r) => <Fix key={r.path} r={r} open={!r.proposals.length} {...look} />)}
      {none.length > 0 && (
        <Part name="Nothing to change" count={none.length}>
          <Quiet name="Nothing to change" of={none} {...look} acts={canEdit ? (r) => <Btn kind="quiet" onClick={() => setOpened([...opened, r.path])}>Add something</Btn> : undefined} />
        </Part>
      )}
      {tidy.length > 0 && (
        <Part name="Put away" count={tidy.length}>
          <Rows name="Put away" className="rv-loose">{tidy.map((t) => <Row key={t.id} name={t.name} say={t.say} onOpen={t.go} always acts={<Btn onClick={t.go}>Go through it</Btn>} />)}</Rows>
        </Part>
      )}
    </>
  );
}

function Counted({ r }: { r: ProjectReview }): ReactNode {
  const n = counted(r);
  return (
    <p className="rv-strip">
      {n.changed > 0 && <span data-is="changed"><b>{n.changed}</b> moved</span>}
      {n.slipped > 0 && <span data-is="slipped"><b>{n.slipped}</b> slipped</span>}
      {n.chase > 0 && <span data-is="chase"><b>{n.chase}</b> to chase</span>}
      {r.quiet && <span>Quiet this week</span>}
    </p>
  );
}

function Fix({ r, open, review, ...look }: Omit<Look, 'draft'> & { r: ProjectReview; open: boolean }) {
  const { canEdit, today } = look;
  return (
    <section className="rv-one" data-fix aria-label={r.name}>
      <Head r={r} {...look}><Counted r={r} /></Head>
      <div className="rv-changes">
        {r.proposals.length > 0 && (
          <Rows name={`${r.name}: to change`} className="pj-words">
            {r.proposals.map((x) => <Change key={x.id} x={x} health={r.health} today={today} canEdit={canEdit} set={(next) => review.set(r.path, x, next)} drop={x.id.startsWith('own-') ? () => review.drop(r.path, x.id) : undefined} />)}
          </Rows>
        )}
        {canEdit && <AddLine say="Add a next step" open={open} onAdd={(words) => review.add(r.path, 'next', words)} />}
        {canEdit && !r.proposals.some((x) => x.kind === 'update') && <AddLine say="Say how the week went" onAdd={(words) => review.add(r.path, 'update', words)} />}
      </div>
    </section>
  );
}
