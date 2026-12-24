// The family's records as the window reads them, and a change to them said and taken back.

import { useEffect, useState } from 'react';
import type { FamilyState } from '../../../../../../main/modules';
import { calendarText } from '../../../../../../shared/family';
import { changeProps } from '../../../../../../shared/frontmatter';
import type { MemoriesModel } from '../../../../../../shared/memories';
import { errorMessage } from '../../../../lib/errors';
import * as A from '../../../../state/actions';
import { docs } from '../../../../state/docs';
import { moduleChanged, openModule, useModuleTick } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { inTurn } from '../self/turns';

export type Memories = MemoriesModel & { folder: string; peopleNames: string[] };
export const F = () => window.nv.modules.family;

export function useFamily(): { state: FamilyState | null; failed: string | null } {
  const tick = useModuleTick();
  const revision = useApp((s) => s.revision);
  const [state, setState] = useState<FamilyState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const read = state !== null;
  useEffect(() => {
    let live = true;
    // After the first read, a run of changes is read once.
    const t = setTimeout(() => void F().state().then((s) => { if (live) { setState(s); setFailed(null); } }, (err) => live && setFailed(errorMessage(err))), read ? 200 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, revision, again]);
  useEffect(() => window.nv.modules.onChanged((m) => m === 'family' && setAgain((x) => x + 1)), []);
  return { state, failed };
}

/** Makes a change; true once it is kept. */
export async function did(change: Promise<unknown>, said?: string, undo?: () => Promise<unknown>): Promise<boolean> {
  try {
    await change;
    moduleChanged();
    if (said) toast(said, undo && { label: 'Undo', run: () => void did(undo()) });
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** A note's facts changed in the note itself: a person's card or a tracker's rewards. */
export const writeFacts = (path: string, change: Parameters<typeof changeProps>[1]): Promise<void> =>
  inTurn(async () => {
    const text = await docs.readThrough(path);
    const next = changeProps(text, change);
    if (next !== text) await docs.writeThrough(path, next, 'family');
  });

export async function openCalendarNote(path: string): Promise<void> {
  try {
    await docs.readThrough(path).catch(() => docs.writeThrough(path, calendarText(), 'family').then(moduleChanged));
    A.openPath(path);
  } catch (err) {
    showError(err);
  }
}

const open = (kind: string) => (key: string) => openModule('family', `${kind}:${encodeURIComponent(key)}`);
export const openMember = open('member');
export const openAlbum = open('album');
export const openPhotosOf = open('person');
export const openCreative = open('creative');
