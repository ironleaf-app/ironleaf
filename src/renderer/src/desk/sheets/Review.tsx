// The weekly review: look back, put right, set up next week. Drafted from the project files and from what the days saw
// finished and added; the changes it would make are ticked, changed and made in one go when the week is finished, and a
// note of the week is kept in Reviews.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TidyStatus } from '../../../../main/weekly-tidy';
import { isoOf, longDay } from '../../../../shared/hub';
import { todayDay } from '../../../../shared/timeline';
import { tidyKindCountWords } from '../../../../shared/weekly-tidy';
import { plural } from '../../../../shared/words';
import * as A from '../../state/actions';
import { openNotesFolder } from '../../state/noteTypes';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Through } from '../kit/figures';
import { Btn, Keys, None, Row, Rows, SheetPage, usePageKeys, Wait } from '../kit/parts';
import { readMeTheWeek } from '../../parts/day/week';
import { useJobs } from '../work/jobs';
import { usePast } from '../work/past';
import { type Change, Far } from './projects/bits';
import { changeCard } from './projects/acts';
import { type Card, useCards } from './projects/cards';
import { useProjectCloser } from './projects/closing';
import { TidyAll } from './projects/slips';
import { Back, lastReview } from './review/Back';
import { type Finished, type Step, useReview } from './review/data';
import { Next } from './review/Next';
import { type Loose, Right } from './review/Right';
import { madeSays } from './review/say';
import { many } from './today/say';

const STEPS: Step[] = ['back', 'right', 'next'];
const NAMES: Record<Step, string> = { back: 'Look back', right: 'Put right', next: 'Set up next week' };
const KEYS: Record<Step, [string, string][]> = {
  back: [['↑ ↓', 'move'], ['Enter', 'open']],
  right: [['↑ ↓', 'move'], ['Space', 'tick']],
  next: [['X', 'done'], ['D', 'its day'], ['S', 'tomorrow'], ['M', 'Monday']],
};

export function ReviewSheet({ tab, focused }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const reviewed = useApp((s) => s.notes.some((n) => n.path.startsWith('Reviews/')));
  const today = todayDay();
  const review = useReview();
  const { draft, step, done, busy } = review;
  const list = useCards();
  const cards = useMemo(() => new Map((list ?? []).map((c) => [c.path, c])), [list]);
  const past = usePast();
  const api = useJobs();
  const { closer, requestDone } = useProjectCloser();
  const edit: Change = (c, edits, says) => void changeCard(c, edits, requestDone, says);

  const [toTidy, setToTidy] = useState(0);
  const [tidying, setTidying] = useState(false);
  const [weekly, setWeekly] = useState<TidyStatus | null>(null);
  const count = useCallback(() => void window.nv.projects.tidyAllPreview().then((rows) => setToTidy(rows.length), () => undefined), []);
  useEffect(() => {
    count();
    void window.nv.tidy.status().then(setWeekly, () => undefined);
    return window.nv.on.tidyChanged(setWeekly);
  }, [count]);
  const loose: Loose[] = [
    ...(toTidy ? [{ id: 'projects', name: `${many(toTidy, true)} ${toTidy === 1 ? 'project has' : 'projects have'} finished work to put away`, say: 'Done steps and old updates go to the end of the project’s page. Nothing is deleted.', go: () => setTidying(true) }] : []),
    ...(weekly && weekly.waiting > 0 ? [{ id: 'weekly', name: 'The weekly tidy is ready', say: `${tidyKindCountWords(weekly.byKind)}.`, go: () => A.openTidy() }] : []),
  ];

  const changes = draft?.projects.flatMap((p) => p.proposals) ?? [];
  const on = changes.filter((x) => x.accept).length;
  const at = STEPS.indexOf(step);
  const says: Record<Step, string> = {
    back: 'What moved, what slipped, who to chase',
    right: changes.length ? `${on} of ${plural(changes.length, 'change')} ticked` : 'Nothing to change',
    next: 'What is on each day, and what has none',
  };
  // The keys of a list are offered where there is one.
  const rows = { back: !!draft?.projects.length, right: changes.length > 0, next: !!api.jobs?.length }[step];
  const finish = () => canEdit && draft && !done && void review.apply();
  const page = usePageKeys(focused, (e) => {
    if (!draft || done) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) return e.preventDefault(), finish();
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
    const to = STEPS[Number(e.key) - 1];
    if (to) e.preventDefault(), go(to);
  });
  // A step begins at its top, however far down the one before it was left.
  const go = (to: Step) => {
    if (to === step) return;
    review.go(to);
    page.current?.scrollTo({ top: 0 });
  };
  const look = draft && { draft, review, cards, today, canEdit, edit };

  return (
    <SheetPage
      tab={tab}
      room="wide"
      scroll={page}
      title="Weekly review"
      className="pp-page rv-page"
      lede={draft && !done ? <>{longDay(draft.from, draft.to)} to {longDay(draft.to, draft.to)}. {draft.last ? `The last review was ${lastReview(draft.last, draft.to, isoOf(draft.last))}.` : 'This is your first.'}</> : undefined}
      menu={() => [
        { label: 'Read me the week', icon: 'audio', run: () => void readMeTheWeek() },
        { label: 'Go over it again', icon: 'refresh', run: review.again },
        ...(reviewed ? [{ label: 'Earlier reviews', icon: 'history' as const, run: () => openNotesFolder('Reviews') }] : []),
        { separator: true },
        { label: 'Tidy the projects', icon: 'sparkle', disabled: !canEdit, hint: toTidy ? String(toTidy) : undefined, run: () => setTidying(true) },
        { label: 'Tidy up', icon: 'history', run: () => A.openTidy() },
        { label: 'Projects', icon: 'layers', run: () => A.openProjects() },
      ]}
    >
      {review.failed ? <None title="The week couldn’t be drafted" act={<Btn onClick={review.again}>Try again</Btn>}>{review.failed}</None>
        : done ? <Over did={done} undo={review.undo} cards={cards} today={today} />
        : !look || !list ? <Wait lines={9} name="Going over the week in every project" />
        : (
          <>
            <Through<Step>
              name="The review’s steps"
              value={step}
              onChange={go}
              of={STEPS.map((id) => ({ id, name: NAMES[id], gone: review.been.includes(id), say: says[id] }))}
            />
            {step === 'back' && <Back {...look!} past={past} api={api} />}
            {step === 'right' && <Right {...look!} busy={busy} tidy={loose} />}
            {step === 'next' && <Next api={api} cards={list} canEdit={canEdit} day={today} />}
            <footer className="rv-end">
              <p>{on ? `${many(on, true)} ${on === 1 ? 'change' : 'changes'} to make. ` : ''}The week’s note goes in Reviews.</p>
              {at < 2 && <Btn kind="quiet" disabled={!canEdit || !!busy} title="Ctrl+Enter" onClick={finish}>Finish the week</Btn>}
              {at < 2 ? <Btn kind="main" onClick={() => go(STEPS[at + 1])}>{NAMES[STEPS[at + 1]]}</Btn>
                : <Btn kind="main" disabled={!canEdit || !!busy} title="Ctrl+Enter" aria-keyshortcuts="Control+Enter" onClick={finish}>{busy === 'apply' ? 'Making them' : on ? `Make ${on === 1 ? 'it' : 'them'} and finish` : 'Finish the week'}</Btn>}
            </footer>
            <Keys of={[['1 2 3', 'a step'], ...(rows ? KEYS[step] : []), ['Ctrl+Enter', 'finish the week']]} />
          </>
        )}
      {closer}
      {tidying && <TidyAll onClose={() => setTidying(false)} onDone={count} />}
    </SheetPage>
  );
}

/** The week done: what was changed in each project, and the way back. */
function Over({ did, undo, cards, today }: { did: Finished; undo(): void; cards: ReadonlyMap<string, Card>; today: number }) {
  const told = did.outcomes.filter((o) => o.applied.length || o.failed);
  return (
    <div className="rv-over">
      <None title="That is the week done" act={<><Btn kind="main" onClick={() => A.openPath(did.note)}>Open its note</Btn><Btn onClick={() => A.openProjects()}>Projects</Btn><Btn kind="quiet" onClick={undo}>Undo it</Btn></>}>{did.words}</None>
      {told.length > 0 && (
        <Rows name="What was changed">
          {told.map((o) => {
            const c = cards.get(o.path);
            return <Row key={o.path} lead={c && <Far c={c} today={today} size={44} />} name={o.name} say={o.failed ? `Left as it was: ${o.failed}` : o.applied.map(madeSays).join(' ')} late={!!o.failed} onOpen={(e) => A.openPath(o.path, { where: A.whereOf(e), mode: 'page' })} />;
          })}
        </Rows>
      )}
    </div>
  );
}
