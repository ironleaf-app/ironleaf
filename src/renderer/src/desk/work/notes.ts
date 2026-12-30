// The notes as a list: what each is, its project or area, the folder rules that keep the app's own files out of the way.
// The contents, the list and Nearby all read this, so a folder's count is always what opening it shows.

import { isProjectProps } from '../../../../shared/project-file';
import { MODULES, moduleFolder } from '../../../../shared/module-records';
import { moduleOn } from '../../../../shared/life-modules';
import { dailyPageTitle, noteRow, notesPageKeepsPath, notesPageKeepsType, recordKindWords, type NoteListRow } from '../../../../shared/notes-list';
import { typeOfNote } from '../../../../shared/note-types';
import type { MachineryCtx } from '../../../../shared/fewer-folders';
import { resolveNote } from '../../lib/resolve';
import { areaOfPath, getAreas } from '../../state/areas';
import type { NoteMeta } from '../../../../shared/types';
import { getNoteTypes } from '../../state/noteTypes';
import { notebooks, useNotebooks } from '../../state/notebooks';
import { getState, useApp, usePrefs } from '../../state/store';
import { dayWords } from '../words';
import { useMemo } from 'react';

let kept: { key: unknown[]; rows: NoteListRow[] } | null = null;

/** What the app and the person keep out of sight, before the notebooks are known. */
export function setAside(): MachineryCtx {
  const s = getState();
  const prefs = s.settings!.prefs;
  const areas = getAreas()?.areas ?? [];
  return {
    templatesFolder: prefs.templatesFolder,
    assetsFolder: prefs.assetsFolder,
    attachmentsFolder: prefs.attachmentsFolder,
    dailyFolder: s.settings?.dailyFolder ?? 'Daily',
    areas,
    moduleFolders: MODULES.filter((m) => moduleOn(prefs.modules, m.id)).map((m) => moduleFolder(m.id, areas.length ? areas : null)).filter(Boolean),
    quietFolders: prefs.quietFolders ?? [],
  };
}
export const machinery = (): MachineryCtx => ({ ...setAside(), notebookFolders: notebooks() });

/** Every note that lists, newest change first. `quiet` marks the ones kept out of the way unless asked for. */
export function noteRows(): (NoteListRow & { quiet?: boolean })[] {
  const s = getState();
  const prefs = s.settings?.prefs;
  if (!prefs) return [];
  const types = getNoteTypes();
  const areas = getAreas();
  const key = [s.notes, s.files, prefs, types, areas, notebooks()];
  if (kept && kept.key.every((k, i) => k === key[i])) return kept.rows;
  const projects = s.notes.filter((n) => isProjectProps(n.props));
  const folders = projects.map((p) => ({ path: p.path, name: p.label || p.title, folder: p.path.includes('/') ? p.path.slice(0, p.path.lastIndexOf('/')) : '' })).filter((p) => p.folder).sort((a, b) => b.folder.length - a.folder.length);
  const ctx = machinery();
  const rows: (NoteListRow & { quiet?: boolean })[] = [];
  for (const n of s.notes) {
    const typeId = typeOfNote(n, types, prefs.templatesFolder);
    const base = noteRow({ path: n.path, title: n.title, label: n.label, mtime: n.mtime, typeId, props: n.props, headings: n.headings, tags: n.tags });
    if (!notesPageKeepsType(typeId, base.kind)) continue;
    const type = types.find((t) => t.id === typeId);
    const record = !!type?.module;
    const home = folders.find((p) => n.path !== p.path && n.path.startsWith(`${p.folder}/`));
    const ref = typeof n.props?.project === 'string' ? String(n.props.project).replace(/^\[\[|\]\]$/g, '') : '';
    const named = ref ? projects.find((p) => p.path === resolveNote(ref, n.path)) : undefined;
    const project = home ? { path: home.path, name: home.name } : named ? { path: named.path, name: named.label || named.title } : undefined;
    rows.push({
      ...base,
      ...(record && type ? { record, kindLabel: recordKindWords(type, n.props) } : {}),
      ...(project ? { project } : { area: areaOfPath(n.path)?.name }),
      ...(notesPageKeepsPath(n.path, base.kind, record, ctx) ? {} : { quiet: true }),
    });
  }
  rows.sort((a, b) => b.mtime - a.mtime);
  kept = { key, rows };
  return rows;
}

export function useNoteRows() {
  const notes = useApp((s) => s.notes);
  const prefs = usePrefs();
  const books = useNotebooks();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => noteRows(), [notes, prefs, books]);
}

/** The notes a pack's page is made from, newest change first: every note of a kind the pack keeps. */
export function usePackNotes(id: string): NoteMeta[] {
  const notes = useApp((s) => s.notes);
  const { templatesFolder } = usePrefs();
  return useMemo(() => {
    const types = getNoteTypes();
    const mine = new Set(types.filter((t) => t.module === id).map((t) => t.id));
    return mine.size ? notes.filter((n) => mine.has(typeOfNote(n, types, templatesFolder) ?? '')).sort((a, b) => b.mtime - a.mtime) : [];
  }, [notes, id, templatesFolder]);
}

/** Any note's name as it is said, from its title alone. */
export const saidTitle = (title: string, label?: string): string => saidName({ title, label, displayTitle: dailyPageTitle(title) || undefined });

/** A note's name as it is said: a day by its day, a week by its number, never "2026-12-02 tasting" or "No. 10 – 2026-11-14". */
export function saidName(r: { title: string; label?: string; displayTitle?: string }): string {
  const week = /^(\d{4})-W(\d{2})$/.exec(r.title);
  if (week) return `Week ${Number(week[2])}${Number(week[1]) === new Date().getFullYear() ? '' : `, ${week[1]}`}`;
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(r.title);
  if (month) return new Date(Number(month[1]), Number(month[2]) - 1, 1).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
  return r.displayTitle ?? (r.label ?? r.title).replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, '').replace(/(?<=\S)[\s·,–—_-]+(\d{4}-\d{2}-\d{2})$/, (_, iso: string) => `, ${dayWords(iso)}`);
}
