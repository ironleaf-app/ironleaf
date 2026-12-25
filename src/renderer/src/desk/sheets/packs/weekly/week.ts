// What Weekly's pages share: its model, changing an update, what the projects' own notes suggest for it, and the update
// as text, Word or PDF.

import { useState } from 'react';
import type { NamedBrandKit } from '../../../../../../shared/assets';
import { kitWords } from '../../../../../../shared/brand-kits';
import { sameWhat } from '../../../../../../shared/meetings';
import { daysFrom } from '../../../../../../shared/personal-records';
import { gatheredSections, linkedWeeklyProject, weekTitle, weeklyHtml, type ExportBrand, type ProjectInfo, type WeeklyEdit, type WeeklyList, type WeeklyModel, type WeeklyUpdate, type Workstream, type WorkstreamHistory } from '../../../../../../shared/weekly-updates';
import { openModule } from '../../../../state/modules';
import { noteKit } from '../../../../state/share';
import { toast } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import type { Where } from '../../../../state/workspace';
import { dayShort, type Stands } from '../../../kit/figures';
import { cap } from '../../today/Line';
import { lower, openRecord, withUndo } from '../ph';

export type Proj = ProjectInfo & { updates: string[]; risks: string[] };
export type WeeklyView = WeeklyModel & { projects: Proj[]; settings: { dueDay: number; audience: string; sentBy: string }; folder: string; importable: { path: string; title: string; weeks: number; new: number }[] };

export const call = <T>(name: string, ...args: unknown[]) => workCall<T>('weekly', name, ...args);
export const change = async (u: WeeklyUpdate, edits: WeeklyEdit | WeeklyEdit[], words?: string) => (await workDid(call<string>('edit', u.path, edits), (said) => words ?? said)) !== null;
export const markSent = (u: WeeklyUpdate) => workDid(call<string>('mark-sent', u.path, {}));

export const tone = (flag: string) => (flag === 'On track' || flag === 'Done' ? 'ok' : flag === 'At risk' ? 'warn' : flag === 'Blocked' ? 'bad' : undefined);
/** At risk and blocked are the two that stand out among the numbers. */
export const flagTone = (flag: string): 'soon' | 'late' | undefined => (flag === 'At risk' ? 'soon' : flag === 'Blocked' ? 'late' : undefined);
export const shapeOf = (flag: string): Stands => (flag === 'Done' ? 'done' : (tone(flag) ?? 'none'));
export interface WeekStood { id: string; is: Stands | null; say: string; under: string }
/** How a piece of work stood in each of the last weeks there is an update for, oldest first. */
export const stoodIn = (view: WeeklyView, h: WorkstreamHistory, weeks = 10): WeekStood[] =>
  view.updates.slice(0, weeks).toReversed().map(({ week }) => {
    const w = h.weeks.find((x) => x.week === week);
    return { id: week, is: w ? shapeOf(w.flag) : null, say: `${weekName(week, view.today)}: ${w ? w.flag || 'how it went isn’t said' : 'not in it'}`, under: dayShort(week) };
  });
/** The same from the first week it was in. */
export const sinceFirst = (of: WeekStood[]) => of.slice(Math.max(0, of.findIndex((x) => x.is)));
/** A heading with words under it and nothing else: read and written as words. */
export const justNotes = (w: Workstream) => !!w.notes.trim() && !w.flag && !w.status && !w.project && !w.progress.length && !w.next.length && !w.blockers.length && !w.metrics.length;
/** "21 December", with its year when it isn't this one. */
const dayMonth = (iso: string, today: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
export const weekName = (week: string, today: string) => `Week of ${dayMonth(week, today)}`;
/** A part with something written in it this week, or one that is only ever notes. */
export const written = (w: Workstream) => w.progress.length > 0 || w.metrics.some((m) => m.value !== null) || (!!w.notes.trim() && !w.status && !w.next.length && !w.blockers.length);

export const openWeek = (view: WeeklyView, week: string, where?: Where) => (week === view.thisWeek ? openModule('weekly', undefined, where) : openRecord('weekly', 'week', week, where));

export async function start(view: WeeklyView, week: string, fromLast: boolean): Promise<void> {
  const from = fromLast ? view.updates.find((u) => u.week < week) : undefined;
  const made = await workDid(call<string>('create', week, { fromLast }), from ? `Started from the ${lower(weekName(from.week, view.today))}.` : 'Started.');
  if (made) openWeek(view, week);
}

// ── In pencil: what the projects' notes say that the update doesn't ──

export interface Hint {
  list: WeeklyList;
  text: string;
}
const LISTS: WeeklyList[] = ['progress', 'next', 'blockers'];
const added = (now: Workstream, had?: Workstream): Hint[] => LISTS.flatMap((list) => now[list].slice(had?.[list].length ?? 0).map((text) => ({ list, text })));

/** For each part of the update, and for the projects that have no part in it yet. Nothing for one that has been sent, or for a week long gone: the
 *  projects say how things are now. */
export function hintsFor(view: WeeklyView, u: WeeklyUpdate, rubbed: ReadonlySet<string>): { parts: Hint[][]; more: { name: string; project: string; hints: Hint[] }[] } {
  if (u.status === 'Sent' || daysFrom(u.week, view.thisWeek) > 7) return { parts: [], more: [] };
  const all = gatheredSections(view.projects, u.sections).sections;
  const left = (h: Hint[], w?: Workstream) => h.filter((x) => !rubbed.has(sameWhat(x.text)) && !w?.[x.list].some((t) => sameWhat(t) === sameWhat(x.text)));
  return {
    parts: u.sections.map((w, i) => left(added(all[i], w), w)),
    more: all.slice(u.sections.length).map((w) => ({ name: w.name, project: w.project, hints: left(added(w)) })).filter((m) => m.hints.length > 0),
  };
}
export const keepHints = (section: number, hints: readonly Hint[]): WeeklyEdit[] => hints.map((h) => ({ kind: 'add-item', section, list: h.list, text: h.text }));

/** Several changes at once, and the note as it was a press away. */
export const changeWithUndo = (u: WeeklyUpdate, edits: WeeklyEdit[], words: string) => withUndo(u.path, () => call<string>('edit', u.path, edits), words);

/** The lines rubbed out of this update, so they stay out of it. */
export function useRubbed(path: string): { rubbed: ReadonlySet<string>; rub(lines: string[]): void; bringBack(): void } {
  const [kept, setKept] = useState<{ path: string; lines: string[] }>(() => JSON.parse(localStorage.getItem('ph-rubbed') ?? 'null') ?? { path: '', lines: [] });
  const lines = kept.path === path ? kept.lines : [];
  const save = (next: string[]) => {
    localStorage.setItem('ph-rubbed', JSON.stringify({ path, lines: next }));
    setKept({ path, lines: next });
  };
  return {
    rubbed: new Set(lines),
    rub: (more) => {
      save([...lines, ...more.map(sameWhat)]);
      toast('Rubbed out.', { label: 'Undo', run: () => save(lines) });
    },
    bringBack: () => save([]),
  };
}

// ── Sending it ──

export interface Saved {
  said: string;
  file: string;
}
const saved = (file: string | null, kit: NamedBrandKit | null): Saved | null => file ? { file, said: `Saved ${file.split(/[\\/]/).pop()}${kit ? ` ${kitWords(kit)}` : ''}.` } : null;

/** The colours and font of the update's own brand kit. A slow first read (a big library) never holds the file up. */
async function brandOf(u: WeeklyUpdate): Promise<{ brand: ExportBrand; kit: NamedBrandKit | null }> {
  const found = await Promise.race([noteKit(u.path), new Promise<null>((r) => setTimeout(() => r(null), 2500))]).catch(() => null);
  const kit = found?.kit;
  if (!kit) return { brand: {}, kit: null };
  const colour = kit.colours.find((c) => /head|primary|brand|main/i.test(`${c.use ?? ''} ${c.name}`)) ?? kit.colours[0];
  const font = kit.fonts.find((f) => /head|title|display/i.test(f.use ?? '')) ?? kit.fonts[0];
  return { brand: { ...(kit.name ? { name: kit.name } : {}), ...(colour ? { colour: colour.hex } : {}), ...(font ? { font: font.name } : {}) }, kit: found.multi ? kit : null };
}

export async function saveWord(u: WeeklyUpdate): Promise<Saved | null> {
  const { brand, kit } = await brandOf(u);
  return saved(await call<string | null>('export-word', u.path, brand), kit);
}

/** Printed from a page of its own (its print rules are the last of styles/work-weekly.css still in use). */
export async function savePdf(u: WeeklyUpdate, projects: Proj[]): Promise<Saved | null> {
  const { brand, kit } = await brandOf(u);
  const info = Object.fromEntries(
    u.sections.flatMap((w) => {
      const p = linkedWeeklyProject(w.project, projects);
      return p ? [[w.project.toLowerCase(), { name: p.name, health: cap(p.health), due: p.due }]] : [];
    }),
  );
  const page = document.createElement('div');
  page.className = 'print-root wu-print-root';
  page.innerHTML = weeklyHtml(u, brand, info);
  document.body.append(page);
  document.body.classList.add('is-printing');
  try {
    return saved(await window.nv.exports.pdf(weekTitle(u.week)), kit);
  } finally {
    document.body.classList.remove('is-printing');
    page.remove();
  }
}
