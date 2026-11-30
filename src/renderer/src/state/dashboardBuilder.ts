import { modulesOn, partOn } from '../../../shared/life-modules';
import { isPrivatePath } from '../../../shared/private';
import type { CanvasNode } from '../../../shared/project-canvas';
import { pick } from '../components/Pickers';
import { prompt } from '../components/Dialogs';
import { fuzzyFilter } from '../lib/fuzzy';
import { openPath } from './actions';
import { getState, showError } from './store';

type Source = { kind: 'file' | 'pack' | 'budget' | 'folder' | 'tag'; value: string; label: string; detail: string };

function sources(): Source[] {
  const { settings, files, folders, notes, byPath } = getState();
  const switches = settings?.prefs.modules;
  const packs = modulesOn(switches);
  const items: Source[] = packs.map(p => ({ kind: 'pack', value: p.id, label: p.name, detail: 'Pack overview' }));
  if (packs.some(p => p.id === 'finance') && partOn(switches, 'finance', 'spending')) items.unshift({ kind: 'budget', value: 'finance', label: 'Budgets', detail: 'Monthly spending against each budget' });
  for (const f of files) if (!isPrivatePath(f.rel)) items.push({ kind: 'file', value: f.rel, label: byPath.get(f.rel)?.label || f.rel.split('/').pop()!, detail: f.rel });
  for (const f of folders) if (!isPrivatePath(f)) items.push({ kind: 'folder', value: f, label: f, detail: 'Recently changed notes in this folder' });
  for (const tag of new Set(notes.filter(n => !isPrivatePath(n.path)).flatMap(n => n.tags))) items.push({ kind: 'tag', value: tag, label: '#' + tag, detail: 'Recently changed notes with this tag' });
  return items;
}

async function pickSource(items: Source[], selected: Source[] = []) {
  return pick({ placeholder: 'Find a project, budget, pack, file, folder or tag', footer: selected.length ? 'Selected: ' + selected.map(s => s.label).join(' · ') : undefined, items: query => [
    ...(selected.length && !query ? [{ id: 'done', label: 'Build dashboard (' + selected.length + ')', detail: 'Save and open the dashboard' }, { id: 'remove', label: 'Remove ' + selected[selected.length - 1].label, detail: 'Take back the last selection' }] : []),
    ...fuzzyFilter(items, query, s => s.label + ' ' + s.detail).map(s => ({ id: s.kind + ':' + s.value, label: s.label, detail: s.detail })),
  ] });
}

function card(s: Source, index: number): CanvasNode {
  const box = { id: crypto.randomUUID(), x: index % 2 * 460, y: Math.floor(index / 2) * 350, width: 430, height: 320 };
  return s.kind === 'file' ? { ...box, type: 'file', file: s.value } :
    { ...box, type: 'text', text: s.label, dashboardSource: { kind: s.kind, value: s.value } };
}

export async function pickDashboardCard(): Promise<CanvasNode | null> {
  const choices = sources();
  const id = await pickSource(choices);
  const s = choices.find(s => s.kind + ':' + s.value === id);
  return s ? card(s, 0) : null;
}

export async function buildDashboard(initialFile?: string) {
  try {
    const root = getState().vault?.path;
    if (!root || !getState().canEdit) return;
    let choices = sources();
    const first = choices.find(s => s.kind === 'file' && s.value === initialFile);
    const selected: Source[] = first ? [first] : [];
    choices = choices.filter(s => s !== first);
    while (true) {
      const id = await pickSource(choices, selected);
      if (!id) return;
      if (id === 'done') break;
      if (id === 'remove') {
        const previous = selected.pop();
        if (previous) choices.unshift(previous);
        continue;
      }
      const item = choices.find(s => s.kind + ':' + s.value === id);
      if (!item) return;
      selected.push(item);
      choices = choices.filter(s => s !== item);
    }
    const name = await prompt('Name this dashboard', { value: selected[0].label + ' dashboard', ok: 'Build dashboard' });
    if (!name?.trim() || getState().vault?.path !== root) return;
    const file = await window.nv.files.create('Dashboards', name.trim(), '.canvas', JSON.stringify({ nodes: selected.map(card), edges: [] }, null, 2));
    openPath(file, { where: 'tab' });
  } catch (err) { showError(err); }
}
