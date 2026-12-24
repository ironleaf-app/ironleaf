import { modulesOn, partOn } from '../../../shared/life-modules';
import { isPrivatePath } from '../../../shared/private';
import { isProjectProps } from '../../../shared/project-file';
import { pick } from '../components/Pickers';
import { openDashboards } from './actions';
import { activeTab } from './workspace';
import { getWorkspace } from './layout';
import { moduleOfTab } from './module-tabs';
import { composeDashboard, type DashboardSource } from '../../../shared/dashboard';
import { fuzzyFilter } from '../lib/fuzzy';

import { getState, showError, toast } from './store';
import { docs } from './docs';

export type Source = DashboardSource & { detail: string };

export function dashboardSources(): Source[] {
  const { settings, files, folders, notes, byPath } = getState();
  const switches = settings?.prefs.modules;
  const packs = modulesOn(switches);
  const items: Source[] = packs.map((p) => ({ kind: 'pack', value: p.id, label: p.name, detail: 'Pack overview' }));
  if (packs.some((p) => p.id === 'finance') && partOn(switches, 'finance', 'spending'))
    items.unshift({ kind: 'budget', value: 'finance', label: 'Budgets', detail: 'Monthly spending against each budget' });
  for (const f of files)
    if (!isPrivatePath(f.rel))
      items.push({
        kind: isProjectProps(byPath.get(f.rel)?.props) ? 'project' : 'file',
        value: f.rel,
        label: byPath.get(f.rel)?.label || f.rel.split('/').pop()!,
        detail: f.rel,
      });
  for (const f of folders) if (!isPrivatePath(f)) items.push({ kind: 'folder', value: f, label: f, detail: 'Recently changed notes in this folder' });
  for (const tag of new Set(notes.filter((n) => !isPrivatePath(n.path)).flatMap((n) => n.tags)))
    items.push({ kind: 'tag', value: tag, label: '#' + tag, detail: 'Recently changed notes with this tag' });
  return items;
}

export async function pickDashboardSource() {
  const choices = dashboardSources();
  const id = await pick({
    placeholder: 'Find a project, budget, pack, file, folder or tag',
    items: (query) => fuzzyFilter(choices, query, (s) => s.label + ' ' + s.detail)
      .map((s) => ({ id: s.kind + ':' + s.value, label: s.label, detail: s.detail })),
  });
  const source = choices.find((s) => s.kind + ':' + s.value === id);
  if (!source) return null;
  return composeDashboard([source], 'briefing');
}

/** A dashboard about something, made and opened at once; about nothing in particular, the page they are started from. */
export async function buildDashboard(from?: string): Promise<void> {
  if (!getState().canEdit) return;
  const tab = activeTab(getWorkspace());
  const pack = moduleOfTab(tab);
  const source = from ?? (pack ? 'pack:' + pack : tab.type === 'note' || tab.type === 'view' ? tab.path : undefined);
  if (!source) return openDashboards('tab');
  const { about, start } = await import('../desk/sheets/dashboard/make');
  const { name, board } = about(source);
  await start(name, board);
}

export function offerDashboardUndo(path: string, root: string, before: string, after: string, saved: string, undone: string) {
  toast(saved, { label: 'Undo', run: () => void undo() });
  async function undo() {
    if (getState().vault?.path !== root || !getState().canEdit) return;
    try {
      const current = await docs.readThrough(path);
      if (getState().vault?.path !== root) return;
      if (current !== after) return toast('The dashboard has newer edits. Open Earlier versions to review previous versions.');
      const result = await docs.writeThrough(path, before, 'dashboard-undo');
      if (result?.ok === false) throw new Error('The dashboard changed during Undo.');
      toast(undone);
    } catch (error) {
      showError(error);
    }
  }
}
