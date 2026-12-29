// The paper a sheet is on (src/shared/life-paper.ts): worked out from where it belongs, put on the page by its name, and
// every place it is chosen from. The colours are one stylesheet, so a page on yellow squared paper is still yellow.

import { useMemo, useSyncExternalStore } from 'react';
import { changeArea } from '../../../../shared/areas';
import { lookAt, ownedPapers, type PaperOwner } from '../../../../shared/life-paper';
import { isChanged, lookNamed, type Look, type LookPrefs } from '../../../../shared/looks';
import { offer } from '../../desk/work/jobs';
import { areaOfPath, areaOfTab, changeAreas, getAreas, useAreas } from '../../state/areas';
import { setProp } from '../../state/savedViews';
import { getState, prefs, showError, useApp, usePrefs } from '../../state/store';
import type { TabState } from '../../state/workspace';

const same = (a: readonly PaperOwner[], b: readonly PaperOwner[]) => a.length === b.length && a.every((x, i) => x.path === b[i].path && x.look === b[i].look && x.dir === b[i].dir);
let from: unknown = null;
let owners: readonly PaperOwner[] = [];
/** The projects with a paper of their own: the same list until one of them changes. */
function ownersOf(notes: ReturnType<typeof getState>['notes']): readonly PaperOwner[] {
  if (from === notes) return owners;
  from = notes;
  const next = ownedPapers(notes);
  return same(owners, next) ? owners : (owners = next);
}
export const useOwners = (): readonly PaperOwner[] => useApp((s) => ownersOf(s.notes));

const worn = (id: string | undefined, p: LookPrefs): Look | null => (id && !(id === p.look && !isChanged(p)) ? lookNamed(id, p.looks) ?? null : null);

/** The look this sheet's page wears, by name; nothing when it is the window's own. */
export function usePaper(tab: TabState): string | undefined {
  const { look, lookChanges, looks } = usePrefs();
  const mine = useOwners();
  const areas = useAreas();
  const says = useApp((s) => (tab.type === 'note' && tab.path ? s.byPath.get(tab.path)?.props?.area : undefined));
  return useMemo(() => {
    const at =
      tab.type === 'area' ? areas?.areas.find((a) => a.id === areaOfTab(tab))?.look
      : tab.type === 'note' && tab.path ? lookAt(tab.path, mine, areaOfPath(tab.path))
      : undefined;
    return worn(at, { look, lookChanges, looks })?.id;
    // `says` is only there to be watched: a note can name its area itself.
  }, [tab.type, tab.path, mine, areas, says, look, lookChanges, looks]);
}

/** Every look some part of life is on, and this PC has. */
export function useWornPapers(): Look[] {
  const { look, lookChanges, looks } = usePrefs();
  const mine = useOwners();
  const areas = useAreas();
  return useMemo(() => {
    const p = { look, lookChanges, looks };
    const ids = new Set([...mine.map((o) => o.look), ...(areas?.areas ?? []).flatMap((a) => a.look ?? [])]);
    return [...ids].toSorted().flatMap((id) => worn(id, p) ?? []);
  }, [mine, areas, look, lookChanges, looks]);
}

// ── Choosing one ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type PartOfLife = { is: 'area'; id: string } | { is: 'project'; path: string };
const nameOf = (of: PartOfLife) => (of.is === 'area' ? getAreas()?.areas.find((a) => a.id === of.id)?.name : getState().byPath.get(of.path)?.title) ?? '';
export const lookOfPart = (of: PartOfLife): string | undefined => (of.is === 'area' ? getAreas()?.areas.find((a) => a.id === of.id)?.look : ownersOf(getState().notes).find((o) => o.path === of.path)?.look);

async function write(of: PartOfLife, look: string | undefined): Promise<void> {
  if (of.is === 'area') await changeAreas((c) => changeArea(c, of.id, { look }));
  else if (!(await setProp(of.path, 'look', look ?? null, { quiet: true }))) throw new Error('That could not be saved, so it is as it was.');
}
export function putOnPaper(of: PartOfLife, look: string | undefined): void {
  const was = lookOfPart(of);
  if (was === look) return;
  const name = nameOf(of);
  write(of, look).then(() => offer(look ? `${name} is on ${lookNamed(look, prefs().looks)?.name ?? 'its own paper'}.` : `${name} looks like the rest of the window.`, () => write(of, was)), showError);
}

let open: PartOfLife | null = null;
const heard = new Set<() => void>();
const set = (next: PartOfLife | null) => ((open = next), heard.forEach((h) => h()));
export const choosePaper = (of: PartOfLife): void => set(of);
export const donePaper = (): void => set(null);
export const useChoosing = (): PartOfLife | null => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => open);
export { nameOf as partName };
