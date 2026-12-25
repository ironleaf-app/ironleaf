// One week's update, written on the sheet itself: who it goes to, words at the top, then a part for each piece of work
// with how it is going, what moved, what is next, what is in the way and its numbers. Lines found in the projects' own
// notes are in pencil until they are kept.

import { useState } from 'react';
import { sameWhat } from '../../../../../../shared/meetings';
import { FLAGS, linkedWeeklyProject, metricWords, projectLink, readMetricValue, streamKey, suggestProjects, weeklyProjectLabel, type Metric, type WeeklyEdit, type WeeklyList, type WeeklyUpdate, type Workstream } from '../../../../../../shared/weekly-updates';
import { plural } from '../../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { State, Stood, Trail } from '../../../kit/figures';
import { Btn, None, Part, Row, Rows, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { day, FactList, InPlace, Ledger, LineBox, lower, openRecord, plain, shortDay } from '../ph';
import { call, change, changeWithUndo, hintsFor, justNotes, keepHints, openWeek, shapeOf, sinceFirst, stoodIn, written, type Hint, type WeeklyView } from './week';

const ISO = /^\d{4}-\d\d-\d\d$/;
const NOT_A_NUMBER = new Error('A measure is a number, like 1047 or 96.4%.');

/** `only`: the parts to show, when the numbers have been pressed: those that stand one way, are still to write, or have
 *  lines in pencil. */
export function Update({ view, u, rubbed, rub, only }: { view: WeeklyView; u: WeeklyUpdate; rubbed: ReadonlySet<string>; rub(lines: string[]): void; only: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const hints = canEdit ? hintsFor(view, u, rubbed) : { parts: [], more: [] };
  const here = new Set(u.sections.map((w) => streamKey(w.name)));
  const before = view.workstreams.filter((h) => !here.has(h.key)).slice(0, 8);
  const add = (name: string, project = '') => change(u, { kind: 'add-section', name, project });
  const header = (field: string, value: string) => change(u, { kind: 'header', field: field as 'audience', value });
  const shown = (w: Workstream, i: number) => !only || w.flag === only || (only === 'left' && !written(w)) || (only === 'pencil' && !!hints.parts[i]?.length);
  return (
    <div>
      <div className="ph-top">
        <FactList
          of={[
            { name: 'Goes to', field: 'audience', value: u.audience },
            u.status === 'Sent' && { name: 'Sent', field: 'sent', as: 'day', value: u.sent, shown: day(u.sent, view.today) },
            u.status === 'Sent' && { name: 'Sent by', field: 'sentBy', value: u.sentBy },
          ]}
          save={header}
        />
        {(canEdit || u.intro) && <div className="ph-words"><InPlace name="Words at the top" as="long" value={u.intro} empty="Add words at the top" save={(v) => header('intro', v)} /></div>}
      </div>
      <div className="ph-parts">{u.sections.map((w, i) => shown(w, i) && <Stream key={`${i}:${w.name}`} view={view} u={u} w={w} i={i} hints={hints.parts[i] ?? []} rub={rub} />)}</div>
      {canEdit && !only && (
        <div className="ph-newpart">
          <LineBox name="Add a part, like a project or an area" save={(v) => add(v)} />
          {before.length > 0 && <p className="d-said">From earlier weeks: {before.map((h) => <button key={h.key} type="button" className="d-link" onClick={() => void add(h.name, h.project)}>{h.name}</button>)}</p>}
        </div>
      )}
      <div className="d-spread ps-two">
        {hints.more.length > 0 && (!only || only === 'pencil') && (
          <Part name="Also in your projects" count={hints.more.length}>
            <Rows name="Projects with no part in this update">
              {hints.more.slice(0, all ? undefined : 6).map((m) => (
                <Row
                  key={m.project || m.name}
                  name={<span className="d-pencil">{m.name}</span>}
                  say={plain(m.hints[0].text)}
                  facts={m.hints.length > 1 && <span>and {plural(m.hints.length - 1, 'more line')}</span>}
                  acts={
                    <>
                      <Btn kind="quiet" onClick={() => void changeWithUndo(u, [{ kind: 'add-section', name: m.name, project: m.project }, ...keepHints(u.sections.length, m.hints)], `Added ${m.name}.`)}>Keep</Btn>
                      <Btn kind="quiet" onClick={() => rub(m.hints.map((h) => h.text))}>Rub out</Btn>
                    </>
                  }
                />
              ))}
            </Rows>
            {!all && hints.more.length > 6 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {hints.more.length}</Btn>}
          </Part>
        )}
        {!only && <SentWith u={u} canEdit={canEdit} />}
      </div>
    </div>
  );
}

function Stream({ view, u, w, i, hints, rub }: { view: WeeklyView; u: WeeklyUpdate; w: Workstream; i: number; hints: Hint[]; rub(lines: string[]): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [notes, setNotes] = useState(false);
  const [full, setFull] = useState(false);
  const words = justNotes(w) && !full;
  const project = linkedWeeklyProject(w.project, view.projects);
  const history = view.workstreams.find((h) => h.key === streamKey(w.name)) ?? view.workstreams.find((h) => w.project && h.project.toLowerCase() === w.project.toLowerCase());
  const earlier = history && !words ? sinceFirst(stoodIn(view, history, 30).filter((x) => x.id < u.week)).slice(-8) : [];
  const set = (field: 'name' | 'project' | 'flag' | 'status' | 'notes', value: string, words?: string) => change(u, { kind: 'section', section: i, field, value }, words);
  const link = (): MenuItem[] => {
    const best = suggestProjects(w.name, view.projects).slice(0, 5);
    const rest = view.projects.filter((p) => !best.some((b) => b.path === p.path)).sort((a, b) => a.name.localeCompare(b.name));
    const item = (p: { path: string; name: string }) => ({ label: weeklyProjectLabel(p, view.projects), checked: p.path === project?.path, run: () => void set('project', projectLink(p), `Linked ${w.name} to ${p.name}.`) });
    return [...best.map(item), { separator: true }, ...rest.slice(0, 40).map(item), { separator: true }, { label: 'No project', checked: !w.project, run: () => void set('project', '') }];
  };
  const more = (): MenuItem[] => [
    { label: 'Its story, week by week', icon: 'history', disabled: !history, run: () => history && openRecord('weekly', 'ws', history.key) },
    ...(project ? [{ label: `Open ${project.name}`, icon: 'layers' as const, run: () => A.openPath(project.path) }] : []),
    { label: 'Its project', icon: 'link', disabled: !canEdit, submenu: link() },
    { separator: true },
    { label: 'Add a measure', icon: 'plus', disabled: !canEdit, run: () => addMeasure(u, i, w) },
    words ? { label: 'Say how it is going, and what moved', icon: 'pencil', disabled: !canEdit, run: () => setFull(true) } : { label: 'Add notes', icon: 'notes', disabled: !canEdit || !!w.notes.trim(), run: () => setNotes(true) },
    { separator: true },
    { label: 'Move up', disabled: !canEdit || !i, run: () => void change(u, { kind: 'move-section', section: i, to: i - 1 }) },
    { label: 'Move down', disabled: !canEdit || i === u.sections.length - 1, run: () => void change(u, { kind: 'move-section', section: i, to: i + 1 }) },
    { separator: true },
    { label: 'Take it out of this week', icon: 'close', disabled: !canEdit, run: () => void changeWithUndo(u, [{ kind: 'remove-section', section: i }], `Took ${w.name} out.`) },
  ];
  const lines = (list: WeeklyList, name: string, add: string) => <Lines key={list} view={view} u={u} i={i} w={w} list={list} name={name} add={add} hints={hints.filter((h) => h.list === list)} rub={rub} />;
  return (
    <Part
      name={<InPlace name="Name" value={w.name} save={(v) => set('name', v)} />}
      acts={
        <>
          {earlier.length > 0 && <span className="ph-was"><Stood name={`${w.name}, the weeks before`} of={earlier} onPick={(week) => openWeek(view, week)} /></span>}
          {!words && <State of={shapeOf(w.flag)} name="How it is going" menu={canEdit ? () => [...FLAGS.map((f) => ({ label: f, checked: f === w.flag, run: () => void set('flag', f) })), { separator: true }, { label: 'Not said', checked: !w.flag, run: () => void set('flag', '') }] : undefined}>{w.flag || 'Not said'}</State>}
          <Tool icon="more" name={`More for ${w.name}`} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, more())} />
        </>
      }
    >
      {!words && <div className="ph-words"><InPlace name="How it is going, in a line" as="line" value={w.status} empty="Say how it is going in a line" save={(v) => set('status', v)} /></div>}
      {project && (
        <p className="d-facts">
          <span>Project <button type="button" className="d-link" onClick={(e) => A.openPath(project.path, { where: A.whereOf(e) })}>{project.name}</button></span>
          {project.health && <span>{cap(project.health)}</span>}
          {project.due && <span>due {ISO.test(project.due) ? shortDay(project.due, view.today) : project.due}</span>}
        </p>
      )}
      {!project && w.project && <p className="d-said">Its project, {w.project}, isn’t in your notes now. <button type="button" className="d-link" disabled={!canEdit} onClick={(e) => openMenu(e.currentTarget, link())}>Choose another</button></p>}
      {!words && (
        <div className="ph-three">
          {lines('progress', 'What moved', 'Add what moved')}
          {lines('next', 'What is next', 'Add what is next')}
          {lines('blockers', 'In the way', 'Add what is in the way')}
        </div>
      )}
      {w.metrics.length > 0 && <Measures u={u} i={i} w={w} history={history} />}
      {(notes || w.notes.trim()) && <div className="ph-words ph-notes"><InPlace name="Notes" as="long" value={w.notes} start={notes} onDone={() => setNotes(false)} save={(v) => set('notes', v)} /></div>}
    </Part>
  );
}

function Lines({ view, u, i, w, list, name, add, hints, rub }: { view: WeeklyView; u: WeeklyUpdate; i: number; w: Workstream; list: WeeklyList; name: string; add: string; hints: Hint[]; rub(lines: string[]): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const [all, setAll] = useState(false);
  const project = linkedWeeklyProject(w.project, view.projects);
  const none = list === 'blockers' && w.none;
  const items = none ? [] : w[list];
  const what = list === 'progress' ? 'progress' : 'risk';
  const there = (t: string) => !!project && (list === 'progress' ? project.updates : project.risks).some((x) => sameWhat(x) === sameWhat(t));
  const menu = (t: string, at: number): MenuItem[] => [
    ...(project && list !== 'next' ? [{ label: there(t) ? `Already in ${project.name}` : list === 'progress' ? `Write it into ${project.name}` : `Add it to the risks of ${project.name}`, icon: 'outgoing' as const, disabled: there(t), run: () => void workDid(call<string>('to-project', u.path, i, what, at)) }, { separator: true as const }] : []),
    { label: 'Move up', disabled: !at, run: () => void change(u, { kind: 'move-item', section: i, list, index: at, to: at - 1 }) },
    { label: 'Move down', disabled: at === items.length - 1, run: () => void change(u, { kind: 'move-item', section: i, list, index: at, to: at + 1 }) },
    { separator: true },
    { label: 'Take it out', icon: 'close', run: () => void changeWithUndo(u, [{ kind: 'remove-item', section: i, list, index: at }], 'Taken out.') },
  ];
  if (!canEdit && !items.length && !none) return null;
  return (
    <div className="ph-lines">
      <h3>{name}</h3>
      <ul aria-label={name}>
        {items.map((t, at) => (
          <li key={`${at}:${t}`} onContextMenu={(e) => { if (canEdit) { e.preventDefault(); openMenu(e, menu(t, at)); } }}>
            <InPlace name={name} as="line" value={t} save={(v) => change(u, { kind: 'set-item', section: i, list, index: at, text: v })} />
            {canEdit && <Tool icon="more" size={14} name={`More for “${t}”`} aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, menu(t, at))} />}
          </li>
        ))}
        {hints.slice(0, all ? undefined : 3).map((h) => (
          <li key={h.text} className="ph-hint">
            <span className="d-pencil">{plain(h.text)}</span>
            <Tool icon="check" size={14} name={`Keep “${plain(h.text)}”`} onClick={() => void change(u, keepHints(i, [h]))} />
            <Tool icon="close" size={14} name={`Rub out “${plain(h.text)}”`} onClick={() => rub([h.text])} />
          </li>
        ))}
      </ul>
      {!all && hints.length > 3 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>{hints.length - 3} more in pencil</Btn>}
      {none && <p>{w.noneWords || 'None'}</p>}
      {canEdit && <LineBox name={add} save={(v) => change(u, { kind: 'add-item', section: i, list, text: v })} />}
      {canEdit && list === 'blockers' && !items.length && !none && <button type="button" className="d-link" onClick={() => void change(u, { kind: 'none', section: i, none: true })}>Say there is nothing</button>}
    </div>
  );
}

/** A change in a measure: a percentage's in points, a count's alone (its column says of what), anything else as it reads. */
const by = (n: number, unit: string) => (unit === '%' ? `${Math.abs(Math.round(n * 10) / 10)} points` : metricWords({ value: Math.abs(Math.round(n * 100) / 100), unit: /^\p{L}{3,}$/u.test(unit) ? '' : unit }));

function Measures({ u, i, w, history }: { u: WeeklyUpdate; i: number; w: Workstream; history?: WeeklyView['workstreams'][number] }) {
  const points = (m: Metric) => history?.metrics.find((x) => x.name.toLowerCase() === m.name.toLowerCase() && x.group.toLowerCase() === m.group.toLowerCase())?.points.filter((p) => p.week <= u.week) ?? [];
  const last = (m: Metric) => points(m).filter((p) => p.week < u.week).at(-1);
  const moved = (m: Metric): string => {
    const was = last(m);
    if (!was || m.value === null) return '';
    return m.value === was.value ? 'The same' : `${m.value > was.value ? 'Up' : 'Down'} ${by(m.value - was.value, m.unit)}`;
  };
  const save = async (row: { row: number }, field: string, v: string) => {
    const m = w.metrics[row.row];
    const edit: WeeklyEdit = { kind: 'metric', section: i, index: row.row, name: m.name, value: m.value };
    if (field === 'name') return change(u, { ...edit, rename: v });
    if (field === 'group') return change(u, { ...edit, group: v });
    const read = readMetricValue(v);
    if (v && read.value === null) return showError(NOT_A_NUMBER), false;
    return change(u, { ...edit, value: read.value, unit: read.unit || m.unit });
  };
  return (
    <Ledger
      name={`Measures for ${w.name}`}
      title="name"
      cols={[
        { key: 'name', name: 'Measure' },
        { key: 'value', name: 'This week', n: true },
        { key: 'last', name: 'Last time', n: true, fixed: true },
        { key: 'moved', name: 'Change', n: true, fixed: true },
        ...(w.metrics.some((m) => points(m).length > 1) ? [{ key: 'weeks', name: 'Week by week', w: 'max-content', from: 'm' as const, draw: (row: number) => <Trail name={`${w.metrics[row].name}, week by week`} of={points(w.metrics[row]).slice(-10).map((p) => p.value)} /> }] : []),
        ...(w.metrics.some((m) => m.group) ? [{ key: 'group', name: 'Sent in one line with', under: 'in one line with', w: 'minmax(160px, 1fr)' }] : []),
      ]}
      rows={w.metrics.map((m, row) => ({ row, values: { name: m.name, value: m.value === null ? '' : metricWords(m), last: last(m) ? metricWords({ value: last(m)!.value, unit: m.unit }) : '', moved: moved(m), group: m.group } }))}
      save={save}
      remove={(row) => void changeWithUndo(u, [{ kind: 'remove-metric', section: i, index: row.row }], `Took ${row.title} out.`)}
    />
  );
}

function addMeasure(u: WeeklyUpdate, i: number, w: Workstream): void {
  openRecordForm({
    title: `A measure for ${w.name}`,
    icon: 'chart',
    line: 'A number kept each week, so it can be followed over time.',
    ok: 'Add it',
    fields: [
      { key: 'name', label: 'What is measured', kind: 'text', required: true, placeholder: 'Cups sold' },
      { key: 'value', label: 'This week', kind: 'text', placeholder: '1047, $2,400 or 96.4%' },
      { key: 'group', label: 'Sent in one line with', kind: 'text', placeholder: 'Sales by cafe', hint: 'Measures given the same words here are sent as one line.' },
    ],
    submit: async (v) => {
      const read = readMetricValue(valueWords(v, 'value'));
      if (valueWords(v, 'value') && read.value === null) throw NOT_A_NUMBER;
      await change(u, { kind: 'metric', section: i, name: valueWords(v, 'name'), value: read.value, unit: read.unit, group: valueWords(v, 'group') });
    },
  });
}

function SentWith({ u, canEdit }: { u: WeeklyUpdate; canEdit: boolean }) {
  if (!canEdit && !u.attachments.length) return null;
  return (
    <Part name="Sent with it" count={u.attachments.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => void workDid(call<string>('attach', u.path))}>Add files</Btn>}>
      {!u.attachments.length && <p className="d-said">Files that go with this update.</p>}
      <Rows name="Sent with it">
        {u.attachments.map((a, i) => (
          <Row
            key={`${i}:${a.name}`}
            name={a.link ? <button type="button" className="d-link" onClick={(e) => A.openPath(a.link, { where: A.whereOf(e) })}>{a.name}</button> : a.name}
            say={<InPlace name="What it is" value={a.what} empty="Say what it is" save={(v) => change(u, { kind: 'set-attachment', index: i, what: v })} />}
            menu={() => [{ label: 'Take it off', icon: 'close', hint: 'The file stays', disabled: !canEdit, run: () => void change(u, { kind: 'remove-attachment', index: i }) }]}
          />
        ))}
      </Rows>
    </Part>
  );
}

/** A week with nothing written: the ways to begin, and what would carry on from the last one. */
export function StartWeek({ view, week, name, start }: { view: WeeklyView; week: string; name: string; start(fromLast: boolean): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const last = view.updates.find((u) => u.week < week);
  const carried = last?.sections.filter((w) => w.flag !== 'Done') ?? [];
  return (
    <>
      <None title={`Nothing is written for the ${lower(name)}`} act={<div className="ph-ways">{last && <Btn kind="main" disabled={!canEdit} onClick={() => start(true)}>Start from the last one</Btn>}<Btn kind={last ? undefined : 'main'} disabled={!canEdit} onClick={() => start(false)}>Start with a clean page</Btn></div>}>
        {carried.length > 0 ? 'These carry on, with their next steps, what is in the way and their measures. Only what changed is left to write.' : 'A part for each piece of work: how it is going, what moved, what is next and what is in the way.'}
      </None>
      {carried.length > 0 && (
        <Part name="Carries on" count={carried.length}>
          <Rows name="Carries on">{carried.map((w) => <Row key={w.name} name={w.name} say={plain(w.status)} aside={w.flag && <State of={shapeOf(w.flag)}>{w.flag}</State>} />)}</Rows>
        </Part>
      )}
    </>
  );
}
