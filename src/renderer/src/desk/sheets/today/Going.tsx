// How the projects are going, on Today: the ones that need a look first, then the ones that moved this week.

import { daysApart, dueDayWords, isoOf, midDay } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import { todayDay } from '../../../../../shared/timeline';
import { passage } from '../../../../../shared/words';
import type { TodayData } from '../../../../../shared/today';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { State } from '../../kit/figures';
import { Btn, Cell, type Col, Ledger, Part, Row, Rows } from '../../kit/parts';
import type { JobsApi } from '../../work/jobs';
import { changeCard } from '../projects/acts';
import { DueDay, Far, nextOf, NextStep, Stand, standOf, ToDo, type Change } from '../projects/bits';
import { type Card, isoAs, lineOf } from '../projects/cards';
import { useProjectCloser } from '../projects/closing';
import { cardGroup, cardStanding } from '../projects/say';

const RANK = { bad: 0, warn: 1, none: 2, ok: 2 };
const COLS: Col[] = [{ id: 'far', w: '46px' }, { id: 'name', w: 'minmax(0, 1fr)' }, { id: 'stand', w: 'auto' }];
const MOST = 5;

/** The worst thing that could go wrong with each project that has one written down and still open. */
export const risksOf = (data: TodayData | null): ReadonlyMap<string, string> => new Map((data?.atRisk ?? []).flatMap((r) => (r.risks.length ? [[r.project, plainText(r.risks[0].what).replace(/\s*\(owner:[^)]*\)$/i, '')]] : [])));

/** The ones that need a look, the worst first, then the ones with a risk or that moved this week, the most first. */
export function goingOf(cards: readonly Card[], moved: ReadonlySet<string>, risks: ReadonlyMap<string, string>): { look: Card[]; moved: Card[] } {
  const today = todayDay();
  const due = (c: Card) => isoAs(c.due, today) ?? '9999';
  const did = (c: Card) => c.weeks.at(-1)?.n ?? 0;
  const look = cards.filter((c) => cardGroup(c, today) === 'look').sort((a, b) => RANK[cardStanding(a, today).tone] - RANK[cardStanding(b, today).tone] || b.late - a.late || due(a).localeCompare(due(b)));
  return { look, moved: cards.filter((c) => cardGroup(c, today) === 'well' && (did(c) > 0 || moved.has(c.path) || risks.has(c.path))).sort((a, b) => Number(risks.has(b.path)) - Number(risks.has(a.path)) || did(b) - did(a) || due(a).localeCompare(due(b))) };
}

/** Its day in a few words: "3 days late", "Due tomorrow", "Due Fri 18 Dec". */
function dueOf(c: Card, today: number): { words: string; late: boolean } | null {
  const iso = isoAs(c.due, today);
  if (!iso) return null;
  const now = isoOf(Date.now());
  const n = daysApart(iso, now);
  return n > 0 ? { words: `${n} ${n === 1 ? 'day' : 'days'} late`, late: true } : { words: `Due ${midDay(dueDayWords(iso, now))}`, late: false };
}
const said = (c: Card, next: string, risk?: string) => (risk ? <>Risk: {risk}</> : lineOf(c) ? <span className="pj-line" data-tone={lineOf(c)!.tone}>{lineOf(c)!.words}</span> : next ? <>Next: {passage(next, 200)}</> : undefined);

export function Going({ cards, risks }: { cards: readonly Card[]; risks: ReadonlyMap<string, string> }) {
  const today = todayDay();
  if (!cards.length) return null;
  return (
    <Part name="How the projects are going" acts={<Btn kind="quiet" onClick={() => A.openProjects()}>All projects</Btn>}>
      <Rows name="How the projects are going" className="t-going">
        {cards.slice(0, MOST).map((c) => {
          const s = standOf(c, today);
          const day = dueOf(c, today);
          const did = c.weeks.at(-1)?.n ?? 0;
          return (
            <Row
              key={c.path}
              lead={<Far c={c} today={today} size={42} />}
              name={c.name}
              say={said(c, nextOf(c), s.open && s.is === 'ok' ? risks.get(c.path) : undefined)}
              facts={<><State of={s.is}>{s.words}</State>{c.late > 0 && <span>{c.late} late</span>}{did > 0 && <span>{did} done this week</span>}</>}
              aside={day?.words}
              late={day?.late}
              onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
            />
          );
        })}
      </Rows>
    </Part>
  );
}

/** The ones that need a look, in full: what is next is ticked here, and how each stands and its day are changed here. */
export function NeedsLook({ cards, risks, api }: { cards: readonly Card[]; risks: ReadonlyMap<string, string>; api: JobsApi }) {
  const today = todayDay();
  const canEdit = useApp((s) => s.canEdit);
  const { closer, requestDone } = useProjectCloser();
  const change: Change = (c, edits, says) => void changeCard(c, edits, requestDone, says);
  return (
    <Part name="Projects that need a look" count={cards.length} acts={<Btn kind="quiet" onClick={() => A.openProjects('current', { filter: 'risk' })}>See them in Projects</Btn>}>
      <div className="t-looks">
        <Ledger name="Projects that need a look" cols={COLS} bare>
          {cards.map((c) => (
            <Row
              key={c.path}
              lead={<Far c={c} today={today} />}
              name={c.name}
              say={said(c, '', risks.get(c.path))}
              onOpen={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
              cells={
                <>
                  <Cell end><Stand c={c} today={today} change={change} canEdit={canEdit} /><DueDay c={c} today={today} change={change} canEdit={canEdit} /></Cell>
                  <Cell><NextStep c={c} api={api} /><ToDo c={c} /></Cell>
                </>
              }
            />
          ))}
        </Ledger>
      </div>
      {closer}
    </Part>
  );
}
