// The two ways the map is coloured: by the area a note is in, or by the kind of thing it is.

import { useMemo } from 'react';
import type { TypeColor } from '../../../../../shared/note-types';
import { kindIdOf } from '../../../../../shared/note-shelf';
import { useAreaItems, useAreas } from '../../../state/areas';
import { useAllNoteTypes } from '../../../state/noteTypes';
import { useNoteRows } from '../../work/notes';
import type { Drawn } from '../../map/draw';
import { useKeptApart } from '../library/apart';
import { useKinds } from '../library/kinds';

export type By = 'area' | 'kind';
export interface Sorting {
  /** The sort a note is of; '' for one in no area. */
  of(n: Drawn): string;
  name(sort: string): string;
  own(sort: string): TypeColor | undefined;
}

export function useSorting(): Record<By, Sorting> {
  const areas = useAreas();
  const items = useAreaItems();
  const listed = useNoteRows();
  const apart = useKeptApart();
  const kinds = useKinds();
  const types = useAllNoteTypes();
  return useMemo(() => {
    const area = new Map(items.map((i) => [i.path, i.area]));
    const known = new Map((areas?.areas ?? []).map((a) => [a.id, a]));
    const kind = new Map([...listed, ...apart].map((r) => [r.path, kindIdOf(r)]));
    const type = new Map(types.map((t) => [t.id, t.color]));
    const others: Record<string, string> = { file: 'Files', missing: 'Not written yet', template: 'Templates' };
    return {
      area: { of: (n) => area.get(n.id) ?? '', name: (id) => known.get(id)?.name ?? 'In no area', own: (id) => known.get(id)?.color },
      kind: { of: (n) => (n.kind === 'file' || n.kind === 'missing' ? n.kind : (kind.get(n.id) ?? 'template')), name: (id) => others[id] ?? kinds(id).many, own: (id) => (id === 'daily' ? undefined : type.get(id)) },
    };
  }, [areas, items, listed, apart, kinds, types]);
}
