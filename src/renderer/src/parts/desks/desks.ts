// Each project's desk, watched as it is worked at and offered when the project is opened again after a while away. It is
// read off the sheets themselves, a moment after something is pressed, typed or turned to; nothing is asked of anyone.

import { useSyncExternalStore } from 'react';
import { projectDirs } from '../../../../shared/areas';
import { awayFrom, deskFrom, lainNow, TOGETHER, type Desks, type Lain, type ProjectDesk } from '../../../../shared/desks';
import { isPrivatePath } from '../../../../shared/private';
import type { KeptSheet } from '../../../../shared/put-down';
import { offer } from '../../desk/work/jobs';
import { getWorkspace } from '../../state/layout';
import { onNoteMoved } from '../../state/noteEvents';
import { getState } from '../../state/store';
import * as W from '../../state/workspace';
import { bringBack, keptSheet, lay } from '../trial/putDown';

const SOON = 900;
/** Written down this long after the last thing done, and at once when the window is left. */
const LATER = 4000;

let kept: Desks = {};
const now = new Map<string, Lain[]>();
/** What was there when it was come back to: held while the project is open, whatever is opened since. */
const offered = new Map<string, ProjectDesk>();
let version = 0;
const heard = new Set<() => void>();
const tell = () => (version++, heard.forEach((h) => h()));

let ofNotes: unknown = null;
let dirs: [string, string][] = [];
/** The project a page belongs to: its own note, or what lies in the folder that is its alone. */
function projectOf(path: string | undefined): string | undefined {
  if (!path || isPrivatePath(path)) return undefined;
  const { notes } = getState();
  if (ofNotes !== notes) {
    ofNotes = notes;
    dirs = [...projectDirs(notes)].toSorted((a, b) => b[1].length - a[1].length);
  }
  return dirs.find(([project]) => project === path)?.[0] ?? dirs.find(([, dir]) => path.startsWith(`${dir}/`))?.[0];
}

const openTabs = (): W.TabState[] => W.groups(getWorkspace().root).flatMap((g) => g.tabs).filter((t) => t.type !== 'empty' && !isPrivatePath(t.path));
/** The project a sheet is part of: by its page, or by the page it was opened from. */
function owner(t: W.TabState, all: readonly W.TabState[], deep = 0): string | undefined {
  const own = projectOf(t.path);
  if (own || deep > 4 || !t.path) return own;
  const from = t.from ? all.find((x) => x.id === t.from) : undefined;
  return from && owner(from, all, deep + 1);
}

const unsaved = new Set<string>();
function look(): void {
  const all = openTabs();
  const by = new Map<string, KeptSheet[]>();
  for (const t of all) {
    const p = owner(t, all);
    if (p) by.set(p, [...(by.get(p) ?? []), keptSheet(t)]);
  }
  const at = Date.now();
  let told = false;
  for (const [project, sheets] of by) {
    const was = now.get(project);
    if (!was || at - Math.max(...was.map((l) => l.seen)) > TOGETHER) {
      // Come back to.
      const left = kept[project];
      if (left && awayFrom(left, sheets, there).length) (offered.set(project, left), (told = true));
    }
    const next = lainNow(was ?? [], sheets, at);
    now.set(project, next);
    const desk = deskFrom(next, project, W.activeTab(getWorkspace()).id);
    if (!desk) continue;
    const { [project]: had } = kept;
    kept = { ...kept, [project]: desk };
    if (!had || JSON.stringify(had.sheets) !== JSON.stringify(desk.sheets) || Date.parse(desk.at) - Date.parse(had.at) > 60_000) unsaved.add(project);
  }
  for (const project of offered.keys()) if (!by.has(project)) (offered.delete(project), (told = true));
  if (told) tell();
}
const there = (s: KeptSheet) => s.type !== 'note' || (!!s.path && getState().byPath.has(s.path));

function save(): void {
  for (const project of unsaved) void window.nv.desks.keep(project, kept[project] ?? null).catch(() => undefined);
  unsaved.clear();
}

/** Watches from now on. Returns how to stop. */
export function watchDesks(): () => void {
  let soon: ReturnType<typeof setTimeout> | undefined;
  let later: ReturnType<typeof setTimeout> | undefined;
  let ready = false;
  const read = () => window.nv.desks.all().then((all) => { kept = all; ready = true; now.clear(); offered.clear(); look(); tell(); }, () => undefined);
  const did = () => {
    soon ??= setTimeout(() => {
      soon = undefined;
      if (!ready) return;
      look();
      clearTimeout(later);
      later = setTimeout(save, LATER);
    }, SOON);
  };
  const left = () => { if (ready) (look(), save()); };
  const stop = new AbortController();
  for (const kind of ['pointerup', 'keyup', 'wheel']) window.addEventListener(kind, did, { passive: true, capture: true, signal: stop.signal });
  window.addEventListener('blur', left, { signal: stop.signal });
  window.addEventListener('pagehide', left, { signal: stop.signal });
  const other = window.nv.on.vaultOpened(() => { ready = false; kept = {}; unsaved.clear(); void read(); });
  const moved = onNoteMoved((from, to) => { save(); void window.nv.desks.moved(from, to).then(read, () => undefined); });
  void read();
  return () => { stop.abort(); clearTimeout(soon); clearTimeout(later); other?.(); moved(); };
}

/** The desk to come back to on this project's page; nothing when all of it is open. */
export function useLeft(project: string): { desk: ProjectDesk; away: KeptSheet[] } | null {
  useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => version);
  const desk = offered.get(project);
  if (!desk) return null;
  const away = awayFrom(desk, openTabs(), there);
  return away.length ? { desk, away } : null;
}

export function layOut(project: string, desk: ProjectDesk, away: readonly KeptSheet[]): void {
  offered.delete(project);
  const was = W.activeGroup(getWorkspace());
  const { tabs, front } = bringBack(away, desk.front);
  const at = was.tabs.findIndex((t) => t.id === was.active) + 1;
  lay([...was.tabs.slice(0, at), ...tabs, ...was.tabs.slice(at)], front ?? was.active);
  tell();
  offer('Your desk is as you left it.', async () => lay(was.tabs, was.active));
}
export const leaveIt = (project: string): void => (offered.delete(project), tell());
