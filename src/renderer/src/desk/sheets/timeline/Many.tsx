// Every project on one plan: its run from start to due, its key dates written under it, its steps as small marks.

import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { longDay } from '../../../../../shared/hub';
import type { Project, ProjectEdit } from '../../../../../shared/project-file';
import { findProblems, isoDay, moveEdit, projectTimeline, shortDay, type Mark, type Problems, type TimelineProject, type Zoom } from '../../../../../shared/timeline';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { showError, useApp } from '../../../state/store';
import { itemOf, revealItem } from '../../../views/timeline/reveal';
import { changeCard } from '../projects/acts';
import { useCards } from '../projects/cards';
import { plain } from '../projects/edit';
import { stands } from '../projects/say';
import { many } from '../today/say';
import { Plan, type PlanMark, type PlanPart, type PlanRow } from './Plan';

/** The person's own steps late in a project, and how far along it is. */
export interface How { late: number; part: number | null }
export interface Entry { path: string; version: string; project: Project }

/** Every project with its dates, read again when the notes change. */
export function useEntries(today: number) {
  const revision = useApp((s) => s.revision);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const cards = useCards();
  /** How many of the person's own steps are late in each (a project that says on track is not, then), and how far along it is. */
  const late = useMemo(() => new Map((cards ?? []).map((c) => [c.path, { late: c.lateMine ?? 0, part: c.far?.part ?? null }])), [cards]);
  const load = useCallback(() => window.nv.projects.all().then(setEntries, showError), []);
  useEffect(() => void load(), [load, revision]);
  const rows = useMemo(() => entries?.map((e) => projectTimeline(e.path, e.project, today)) ?? null, [entries, today]);
  const problems = useMemo(() => findProblems((rows ?? []).filter((r) => !r.done), today), [rows, today]);
  return { entries, rows, problems, late, load };
}

function mark(p: TimelineProject, m: Mark, problems: Problems): PlanMark {
  const wrong = p.done ? [] : (problems.marks.get(m.id) ?? []).map((x) => x.words);
  const name = m.kind === 'due' ? 'Due' : m.kind === 'start' ? 'Start' : plain(m.words);
  return {
    id: m.id,
    day: m.day,
    name,
    // The scale says the year. A key date on the last day speaks for both.
    words: m.kind === 'due' ? (p.marks.some((x) => x.kind === 'date' && x.day === m.day) ? undefined : `Due ${shortDay(m.day, m.day)}`) : m.kind === 'date' ? `${name}, ${shortDay(m.day, m.day)}` : undefined,
    more: [`${p.name}.`, m.who ? `${plain(m.who)}.` : '', ...wrong].filter(Boolean).join(' '),
    tone: p.done || m.done ? undefined : problems.marks.get(m.id)?.some((x) => x.kind !== 'clash') ? 'late' : wrong.length ? 'soon' : undefined,
    done: m.done || p.done,
    due: m.kind === 'due',
    movable: m.movable,
  };
}

export function rowOf(p: TimelineProject, problems: Problems, today: number, how?: How): PlanRow {
  const s = stands(p, { overdue: p.due !== undefined && p.due < today, lateMine: how?.late });
  return {
    key: p.path,
    name: p.name,
    say: s.words,
    tone: s.tone === 'bad' ? 'late' : s.tone === 'warn' ? 'soon' : undefined,
    done: p.done,
    from: p.start,
    to: p.due,
    part: how?.part,
    marks: p.marks.filter((m) => m.kind !== 'decision' && m.kind !== 'update' && !(m.kind === 'next' && m.done)).map((m) => mark(p, m, problems)),
  };
}

/** The live ones in their groups, then the ones with no dates, then the finished. */
export function partsOf(groups: { key: string; label: string; rows: TimelineProject[] }[], problems: Problems, today: number, late: ReadonlyMap<string, How>): PlanPart[] {
  const all = groups.flatMap((g) => g.rows);
  const live = (r: TimelineProject) => !r.done && r.marks.length > 0;
  const part = (key: string, name: string | undefined, rows: TimelineProject[]) => ({ key, name, rows: rows.map((r) => rowOf(r, problems, today, late.get(r.path))) });
  return [
    ...groups.map((g) => part(g.key, groups.length > 1 ? g.label : undefined, g.rows.filter(live))),
    part('~none', 'No dates yet', all.filter((r) => !r.done && !r.marks.length)),
    part('~done', 'Finished', all.filter((r) => r.done)),
  ].filter((p) => p.rows.length);
}

export function Many({ parts, entries, rows, load, today, zoom, onZoom, menu, fill }: { parts: PlanPart[]; entries: Entry[]; rows: TimelineProject[]; load(): Promise<unknown>; today: number; zoom: Zoom; onZoom(z: Zoom): void; menu?(path: string): MenuItem[]; fill?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const of = (path: string) => rows.find((r) => r.path === path)!;
  const save = async (path: string, edits: ProjectEdit[], words: string) => {
    await changeCard({ path, name: of(path).name }, edits, () => undefined, words, entries.find((e) => e.path === path)?.version);
    await load();
  };
  const open = (path: string, id: string | undefined, e: MouseEvent) => {
    const m = id && of(path).marks.find((x) => x.id === id);
    if (m) revealItem(path, itemOf(m));
    A.openPath(path, { where: A.whereOf(e), mode: 'page' });
  };
  const unread = rows.filter((r) => !r.done).reduce((n, r) => n + r.unread, 0);
  const hint: ReactNode = unread ? `${many(unread, true)} ${unread === 1 ? 'date is' : 'dates are'} written in words, like “end of month”, so ${unread === 1 ? 'it is' : 'they are'} not drawn here.` : undefined;
  return (
    <Plan
      name="Every project over time"
      parts={parts}
      today={today}
      zoom={zoom}
      onZoom={onZoom}
      onOpen={open}
      menu={menu}
      fill={fill}
      hint={hint}
      onMove={canEdit ? async (path, id, day) => {
        const m = of(path).marks.find((x) => x.id === id)!;
        const edit = moveEdit(m, day);
        const on = longDay(isoDay(day), isoDay(today));
        if (edit) await save(path, [edit], m.kind === 'due' ? `${of(path).name} is now due ${on}.` : m.kind === 'start' ? `${of(path).name} now starts ${on}.` : `${plain(m.words)} is now ${on}.`);
      } : undefined}
      onShift={canEdit ? async (path, days) => {
        const p = of(path);
        const edits = p.marks.filter((m) => m.kind === 'start' || m.kind === 'due').flatMap((m) => moveEdit(m, m.day + days) ?? []);
        await save(path, edits, `${p.name} now runs from ${shortDay(p.start! + days, today)} to ${shortDay(p.due! + days, today)}.`);
      } : undefined}
    />
  );
}
