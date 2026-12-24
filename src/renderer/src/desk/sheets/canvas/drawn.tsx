// Cards drawn from something else: where a project stands, the latest under a tag or in a folder, the budgets, a pack. An
// older dashboard reads them down its page and a canvas shows them on its cards. A canvas file can ask to be shown any of
// these, never for something to be done.

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { allPanels, dashboardActionChoices, dashboardActionNames, metricChoices } from '../../../../../shared/dashboard';
import { dedupeActionRecords } from '../../../../../shared/dash-query';
import { productionStages, type Assignment, type QuoteRow, type WeekChanges } from '../../../../../shared/dashboard-workflows';
import { firstLines } from '../../../../../shared/doc-file';
import { todayIso } from '../../../../../shared/health';
import { moduleInfo, moduleOn, partOn } from '../../../../../shared/life-modules';
import { changedWords } from '../../../../../shared/notes-list';
import { isPrivatePath } from '../../../../../shared/private';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { isProjectText, parseProject, type Project } from '../../../../../shared/project-file';
import { isViewPath } from '../../../../../shared/views';
import { plural } from '../../../../../shared/words';
import { cleanTaskWords } from '../../../components/plan/plan';
import { errorMessage } from '../../../lib/errors';
import { dueWords, healthTone, readDate } from '../../../lib/projectLook';
import * as A from '../../../state/actions';
import { askAboutPack } from '../../../state/chat';
import { openModal } from '../../../state/modals';
import { openModule, useModules, useModuleTick } from '../../../state/modules';
import { useFinance, useModel } from '../../../state/recordModules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { useNoteText } from '../../../views/canvas/cardText';
import { openDashboardAction, useProjectActionRows } from '../../../views/canvas/projectActions';
import { useWorkflowFilter } from '../../../views/canvas/workflowFilters';
import { ViewEmbed } from '../../../views/saved/ViewEmbed';
import { revealItem } from '../../../views/timeline/reveal';
import { Facts } from '../../kit/pack';
import { Btn, Meter, Pick, Row, Rows, Wait } from '../../kit/parts';
import { Answered } from '../../work/Marked';
import { saidName, saidTitle } from '../../work/notes';
import { WhereItGoes } from '../packs/money/Month';
import { Months } from '../packs/money/Spending';
import { act, askWho } from '../packs/publications/pub';
import { Reading } from '../packs/ph';
import { cash, Ledger, State } from '../packs/pw/parts';
import { tone, weekName } from '../packs/weekly/week';
import { sentence } from './projects';

interface Source {
  kind: 'folder' | 'tag' | 'budget' | 'pack';
  value: string;
  metric?: unknown;
  actions?: unknown;
}
const sourceOf = (n: CanvasNode): Source | null => {
  const s = (n.type === 'text' && n.dashboardSource) as Partial<Source> | false | undefined;
  return s && typeof s.value === 'string' && /^(folder|tag|budget|pack)$/.test(String(s.kind)) ? (s as Source) : null;
};
/** Whether a card is one of these. */
export const isDrawn = (n: CanvasNode): boolean => !!sourceOf(n) || (n.type === 'file' && !!n.file && (isViewPath(n.file) || (/\.md$/i.test(n.file) && allPanels.includes(String(n.dashboardPanel)))));

/** Whether it is a table or several parts, which half a page would squeeze. */
export function isWide(n: CanvasNode): boolean {
  const from = sourceOf(n);
  return from?.kind === 'budget' || (from?.kind === 'pack' && from.value in WORKS);
}

/** `board`: the canvas it is on, for what is changed on the card itself. */
export function Drawn({ node, board }: { node: CanvasNode; board: string }) {
  const from = sourceOf(node);
  if (!from) return isViewPath(node.file!) ? <ViewEmbed path={node.file!} part={node.subpath?.replace(/^#/, '')} /> : <OfProject path={node.file!} panel={String(node.dashboardPanel)} />;
  if (from.kind === 'tag' || from.kind === 'folder') return <Latest kind={from.kind} of={from.value} />;
  return <OfPack from={from} change={() => openModal({ kind: 'dashboard-action', request: { kind: 'edit', canvas: board, card: node.id } })} />;
}

// ── Projects and notes ──

interface Thing {
  item: string;
  name: string;
  say?: string;
  who?: string;
  day?: string;
  /** What the day says about it: a finished one is never late. */
  status?: string;
  aside?: string;
}
const words = (s = '') => firstLines(s, 1)[0] ?? '';

/** Things a project holds, each opened where it stands on the project's page. */
function Things({ path, name, of }: { path: string; name: string; of: Thing[] }) {
  const open = (e: MouseEvent, item: string) => {
    revealItem(path, item);
    A.openPath(path, { where: A.whereOf(e) });
  };
  return (
    <Rows name={name}>
      {of.slice(0, 5).map((t) => {
        const day = t.day ? dueWords(t.day, t.status) : null;
        return <Row key={t.item} name={words(t.name)} say={t.say && words(t.say)} facts={t.who && <span>{t.who}</span>} aside={t.aside ?? day?.words} late={day?.tone === 'bad'} onOpen={(e) => open(e, t.item)} />;
      })}
      {of.length > 5 && <li><Btn kind="quiet" className="d-rows-more" onClick={(e) => open(e, of[5].item)}>And {of.length - 5} more</Btn></li>}
    </Rows>
  );
}

const onDay = (t: Thing) => readDate(t.day) ?? Infinity;
const latest = (of: Thing[]) => of.toSorted((a, b) => (readDate(b.day) ?? 0) - (readDate(a.day) ?? 0)).map((t) => ({ ...t, status: 'done' }));

function OfProject({ path, panel }: { path: string; panel: string }) {
  const text = useNoteText(path);
  if (text === null) return <Wait lines={3} name="Reading the project" />;
  if (!isProjectText(text)) return <p className="d-said">This project isn’t there any more.</p>;
  const p = parseProject(text, path);
  if (panel === 'Status') return <Standing p={p} path={path} />;
  if (panel === 'Next actions') return <Next path={path} />;
  const [name, none, of]: [string, string, Thing[]] =
    panel === 'People' ? [panel, 'Nobody is on it yet.', p.people.map((x, i) => ({ item: `people:${i}`, name: x.name, say: x.role }))]
    : panel === 'Decisions' ? [panel, 'Nothing has been decided yet.', latest(p.decisions.map((d, i) => ({ item: `decisions:${i}`, name: d.what, say: d.why, day: d.date })))]
    : panel === 'Latest updates' ? [panel, 'No updates yet.', latest(p.updates.map((u, i) => ({ item: `updates:${i}`, name: u.what, who: u.from, day: u.date })))]
    : ['Dates', '', [...p.dates.map((d, i) => ({ item: `dates:${i}`, name: d.what, day: d.when, status: d.status })), ...(p.due ? [{ item: 'due', name: 'The project is due', day: p.due, status: p.status }] : [])].sort((a, b) => onDay(a) - onDay(b))];
  if (none) return of.length ? <Things path={path} name={name} of={of} /> : <p className="d-said">{none}</p>;
  const risks = p.risks.flatMap((r, i) => (r.closed ? [] : [{ item: `risks:${i}`, name: r.what, who: r.owner, aside: r.level && sentence(r.level) }]));
  return risks.length || of.length ? <>{of.length > 0 && <Things path={path} name={name} of={of} />}{risks.length > 0 && <><h4 className="ov-also">Risks</h4><Things path={path} name="Risks" of={risks} /></>}</> : <p className="d-said">No dates or open risks.</p>;
}

function Standing({ p, path }: { p: Project; path: string }) {
  const found = useProjectActionRows([path]).get(path);
  const actions = found ? dedupeActionRecords(found).length : 0;
  const risks = p.risks.filter((r) => !r.closed).length;
  const due = dueWords(p.due, p.status);
  const health = healthTone(p.health);
  return (
    <>
      {p.summary && <p className="ov-says">{firstLines(p.summary, 3).join(' ')}</p>}
      <Facts of={[
        ['Going', p.health ? <State key="h" tone={health === 'none' ? undefined : health} words={sentence(p.health)} /> : ''],
        ['Status', p.status ? sentence(p.status) : ''],
        ['Done', p.progress === undefined ? '' : <Meter key="p" done={p.progress} of={100} say={`${p.progress}%`} />],
        ['Due', due ? <span key="d" className={due.tone === 'bad' ? 'd-late' : undefined}>{due.words}</span> : ''],
        ['Owner', p.owner],
        ['Still open', [actions && plural(actions, 'action'), risks && plural(risks, 'risk')].filter(Boolean).join(', ')],
      ]} />
    </>
  );
}

function Next({ path }: { path: string }) {
  const found = useProjectActionRows([path]).get(path);
  if (!found) return found === null ? <p className="d-said">Its actions couldn’t be read.</p> : <Wait lines={3} name="Reading its actions" />;
  const of = dedupeActionRecords(found);
  if (!of.length) return <p className="d-said">Nothing is open.</p>;
  return (
    <Rows name="Next actions">
      {of.slice(0, 6).map((a) => {
        const day = dueWords(a.when || a.due);
        return <Row key={a.id} name={cleanTaskWords(a.title)} facts={<>{a.owner && <span>{a.owner}</span>}{a.path !== path && <span>{saidTitle(A.titleOf(a.path))}</span>}</>} aside={day?.words} late={day?.tone === 'bad'} onOpen={(e) => openDashboardAction(a, A.whereOf(e))} />;
      })}
      {of.length > 6 && <li><Btn kind="quiet" className="d-rows-more" onClick={(e) => A.openPath(path, { where: A.whereOf(e) })}>And {of.length - 6} more</Btn></li>}
    </Rows>
  );
}

/** A note on a page about other things: how it starts, its parts, and what is still to do in it. */
export function Outline({ path }: { path: string }) {
  const text = useNoteText(path);
  if (text === null) return <Wait lines={3} name="Reading the note" />;
  if (isProjectText(text)) return <OfProject path={path} panel="Status" />;
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '').replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1.*$/gm, '');
  const lead = body.split('\n').find((l) => /^\p{L}/u.test(l));
  const parts = [...body.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)].map((m) => m[1]).filter((h) => h !== A.titleOf(path));
  const left = [...body.matchAll(/^\s*[-*+] \[ \] (.+)/gm)].map((m) => cleanTaskWords(m[1]));
  if (!lead && !parts.length && !left.length) return <p className="d-said">Nothing is written in it yet.</p>;
  return (
    <>
      {lead && <p className="ov-says">{words(lead)}</p>}
      {parts.length > 0 && <Rows name="Its parts">{parts.slice(0, 5).map((h, i) => <Row key={i} name={words(h)} onOpen={(e) => A.openPath(path, { heading: h, where: A.whereOf(e) })} />)}</Rows>}
      {left.length > 0 && <><h4 className="ov-also">Still to do <span className="d-count">{left.length}</span></h4><ul className="ov-lines">{left.slice(0, 4).map((t, i) => <li key={i}>{t}</li>)}</ul></>}
    </>
  );
}

function Latest({ kind, of }: { kind: 'tag' | 'folder'; of: string }) {
  const notes = useApp((s) => s.notes);
  const found = useMemo(() => notes.filter((n) => !isPrivatePath(n.path) && (kind === 'tag' ? n.tags.includes(of) : n.path.startsWith(`${of}/`))).sort((a, b) => b.mtime - a.mtime), [notes, kind, of]);
  if (!found.length) return <p className="d-said">Nothing is {kind === 'tag' ? `tagged #${of}` : `in ${of}`} yet.</p>;
  return (
    <Rows name={kind === 'tag' ? `Tagged #${of}` : of}>
      {found.slice(0, 10).map((n) => <Row key={n.path} name={saidName(n)} aside={changedWords(n.mtime)} onOpen={(e) => A.openPath(n.path, { where: A.whereOf(e) })} />)}
      {found.length > 10 && <li><Btn kind="quiet" className="d-rows-more" onClick={(e) => (kind === 'tag' ? A.openTag(of, A.whereOf(e)) : A.openPlace('notes', of, A.whereOf(e)))}>All {found.length}</Btn></li>}
    </Rows>
  );
}

// ── Packs ──

/** What each pack answers when its card asks for nothing in particular. */
const ASKED: Record<string, string> = {
  health: 'health_appointments', family: 'family_week_ahead', finance: 'finance_bills_due', documents: 'document_expiring', house: 'home_maintenance_due', vehicles: 'vehicle_due',
  career: 'career_application_list', travel: 'travel_trip_list', meetings: 'meeting_list', sites: 'site_list', business: 'business_support_open', systems: 'system_map', goals: 'goal_list', lists: 'list_overview',
};
/** The packs with something to work on where it stands. */
const WORKS: Record<string, (p: { root: string }) => ReactNode> = { vendors: Quotes, weekly: Weeks, publications: Pieces };

function OfPack({ from, change }: { from: Source; change(): void }) {
  const on = useModules();
  const root = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const budget = from.kind === 'budget';
  const info = moduleInfo(budget ? 'finance' : from.value);
  if (!info || !root) return <p className="d-said">Ironleaf has no pack by this name.</p>;
  if (!(budget ? partOn(on, 'finance', 'spending') : moduleOn(on, info.id))) {
    return <p className="d-said">{budget && moduleOn(on, 'finance') ? 'Spending' : info.name} is switched off. <button type="button" className="d-link" onClick={() => A.openSettings('packs', 'tab', info.name)}>Open its settings</button></p>;
  }
  if (budget) return <Budgets />;
  const Work = WORKS[info.id];
  const metric = metricChoices(info.id).find((t) => t.name === from.metric);
  const can = dashboardActionChoices(info.id);
  const pinned = dashboardActionNames(info.id, from.actions);
  return (
    <>
      {pinned.length > 0 && (
        <div className="d-bar" role="group" aria-label={`Kept at hand for ${info.name}`}>
          {pinned.map((name) => <Btn key={name} disabled={!canEdit} onClick={() => openModal({ kind: 'dashboard-action', request: { kind: 'run', pack: info.id, name } })}>{can.find((t) => t.name === name)!.title}</Btn>)}
        </div>
      )}
      {Work && <Work root={root} />}
      {(metric || !Work) && <Answer root={root} title={metric?.title} name={metric?.name ?? ASKED[info.id]} />}
      <div className="ov-ways">
        <Btn kind="quiet" onClick={(e) => openModule(info.id, undefined, A.whereOf(e))}>Open {info.name}</Btn>
        <Btn kind="quiet" onClick={() => askAboutPack(info.id)}>Ask about it</Btn>
        {canEdit && can.length > 0 && <Btn kind="quiet" onClick={change}>{pinned.length ? 'Change its buttons' : 'Add a button'}</Btn>}
      </div>
    </>
  );
}

/** Packs answer one question at a time, so cards take turns. */
let before: Promise<unknown> = Promise.resolve();
const ask = (root: string, name: string): Promise<string> => {
  const mine = before.then(() => window.nv.ai.packAction(root, name, {})).then((r) => r.text);
  before = mine.catch(() => undefined);
  return mine;
};
function Answer({ root, name, title }: { root: string; name: string; title?: string }) {
  const revision = useApp((s) => s.revision);
  const tick = useModuleTick();
  const [said, setSaid] = useState('');
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void ask(root, name).then((w) => live && setSaid(w), (e) => live && setSaid(errorMessage(e))), said ? 900 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, name, revision, tick]);
  return <>{title && <h4 className="ov-also">{title}</h4>}{said ? <Answered text={said} /> : <Wait lines={3} name="Reading it" />}</>;
}

function Budgets() {
  const { data: f, error, reload } = useFinance();
  return f ? <><WhereItGoes f={f} /><Months f={f} /></> : <Reading error={error} again={reload} />;
}

function Quotes({ root }: { root: string }) {
  const { data, error, reload } = useWork<QuoteRow[]>('vendors', 'decision-board');
  const canEdit = useApp((s) => s.canEdit);
  const [project, choose] = useWorkflowFilter(JSON.stringify([root, 'supplierProject']));
  if (!data) return <Reading error={error} again={reload} />;
  const projects = [...new Set(data.map((q) => q.project).filter(Boolean))];
  const shown = data.filter((q) => !project || q.project === project);
  const open = (q: QuoteRow) => /^(Valid|Lapses soon|Requested)$/.test(q.state);
  return (
    <>
      {projects.length > 0 && <div className="d-bar"><Pick name="Project" menu={() => ['', ...projects].map((p) => ({ label: p || 'Every project', checked: p === project, run: () => choose(p) }))}>{project || 'Every project'}</Pick></div>}
      {shown.length ? (
        <Ledger
          name="Quotes"
          first="Quote"
          of={shown}
          id={(q) => q.path}
          title={(q) => q.name}
          say={(q) => q.vendor}
          open={(q, e) => A.openPath(q.path, { where: A.whereOf(e) })}
          cols={[
            { name: 'Amount', n: true, cell: (q) => (q.amount === null ? '' : q.currency ? cash(q.amount, q.currency) : `${q.amount.toLocaleString('en-AU')}, no currency`) },
            ...(shown.some((q) => q.lead) ? [{ name: 'Lead time', cell: (q: QuoteRow) => q.lead }] : []),
            ...(shown.some((q) => q.terms) ? [{ name: 'Terms', wide: true, cell: (q: QuoteRow) => q.terms }] : []),
            { name: 'Where it stands', cell: (q) => <><State tone={q.state === 'Accepted' ? 'ok' : q.state === 'Lapses soon' ? 'warn' : undefined} words={q.state} />{canEdit && open(q) && <> <button type="button" className="d-link" aria-label={`Accept ${q.name}`} onClick={() => openModal({ kind: 'dashboard-action', request: { kind: 'run', pack: 'vendors', name: 'quote_accept', args: { quote: q.path } } })}>Accept it</button></>}</> },
          ]}
        />
      ) : (
        <p className="d-said">No quotes yet.</p>
      )}
    </>
  );
}

function Weeks({ root }: { root: string }) {
  const [week, choose] = useWorkflowFilter(JSON.stringify([root, 'week']));
  const { data: w, error, reload } = useWork<WeekChanges>('weekly', 'changes', [week]);
  if (!w) return <Reading error={error} again={reload} />;
  const go = (path: string | undefined, heading?: string) => path && ((e: MouseEvent) => A.openPath(path, { heading, where: A.whereOf(e) }));
  const lines = (of: string[]) => (of.length ? <ul className="ov-lines">{of.map((l, i) => <li key={i}>{words(l)}</li>)}</ul> : '');
  return (
    <>
      <div className="d-bar">
        <input type="date" className="d-inplace" aria-label="A day in the week shown" value={week || w.week} onChange={(e) => choose(e.target.value)} />
        {w.current ? <button type="button" className="d-link" onClick={go(w.current) || undefined}>{weekName(w.week, todayIso())}</button> : <span className="d-said">Nothing is written for this week.</span>}
        {w.previous && <button type="button" className="d-link" onClick={go(w.previous) || undefined}>The week before</button>}
      </div>
      {w.streams.filter((s) => s.now || s.progress.length + s.blockers.length + s.carried.length + s.next.length).map((s) => (
        <section key={s.name} className="ov-stream">
          <h4>{w.current ? <button type="button" onClick={go(w.current, s.name) || undefined}>{s.name}</button> : s.name}</h4>
          <p className="d-facts">
            {s.now ? <State tone={tone(s.now)} words={s.now} /> : <span>Not said</span>}
            {s.before && s.before !== s.now && <span>was {s.before.toLocaleLowerCase('en-AU')} the week before</span>}
            {s.project && <button type="button" className="d-link" onClick={go(s.project) || undefined}>Its project</button>}
          </p>
          <Facts of={[['Moved', lines(s.progress)], ['In the way', lines(s.blockers)], ['Still in the way', lines(s.carried)], ['Next', lines(s.next)]]} />
        </section>
      ))}
    </>
  );
}

function Pieces({ root }: { root: string }) {
  const { data, error, reload } = useModel(() => window.nv.pub.production(), true);
  const canEdit = useApp((s) => s.canEdit);
  const [at, choose] = useWorkflowFilter(JSON.stringify([root, 'edition']));
  if (!data) return <Reading error={error} again={reload} />;
  const ed = data.find((e) => e.path === at) ?? data[0];
  if (!ed) return <p className="d-said">There is no edition to work on yet.</p>;
  const to = (piece: string, next: Partial<Assignment>) => void act(() => window.nv.pub.assign({ edition: ed.path, piece, ...next }));
  return (
    <>
      <div className="d-bar"><Pick name="Edition" menu={() => data.map((e) => ({ label: e.title, checked: e === ed, run: () => choose(e.path) }))}>{ed.title}</Pick></div>
      {!ed.pieces.length && <p className="d-said">No pieces are planned for it yet.</p>}
      {productionStages.map((stage) => {
        const of = ed.pieces.filter((p) => p.stage === stage);
        return of.length > 0 && (
          <section key={stage} className="ov-stream">
            <h4>{stage} <span className="d-count">{of.length}</span></h4>
            <Rows name={stage}>
              {of.map((p) => {
                const day = dueWords(p.deadline);
                return (
                  <Row
                    key={p.id}
                    name={p.headline}
                    facts={<><span>{p.section}</span>{p.owner && <span>with {p.owner}</span>}</>}
                    aside={day?.words}
                    late={day?.tone === 'bad' && stage !== 'Ready'}
                    onOpen={(e) => A.openPath(ed.path, { heading: p.headline, where: A.whereOf(e) })}
                    menu={canEdit ? () => [...productionStages.map((s) => ({ label: s, checked: s === stage, run: () => to(p.id, { stage: s }) })), { separator: true }, { label: 'Who has it, and by when', icon: 'person', run: () => askWho(ed.path, p.id, p.headline, p) }] : undefined}
                  />
                );
              })}
            </Rows>
          </section>
        );
      })}
    </>
  );
}
