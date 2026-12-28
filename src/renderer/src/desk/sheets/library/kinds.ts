// What the kinds of note are called and drawn as: a day, a doc, and each kind there is.

import { useMemo } from 'react';
import type { IconName } from '../../../components/Icon';
import { useAllNoteTypes } from '../../../state/noteTypes';

export interface Kind {
  one: string;
  many: string;
  icon: IconName;
}
const DAY: Kind = { one: 'Day', many: 'Days', icon: 'calendar' };
const NOTE: Kind = { one: 'Note', many: 'Notes', icon: 'notes' };

export function useKinds(): (id: string) => Kind {
  const types = useAllNoteTypes();
  return useMemo(() => {
    const by = new Map<string, Kind>(types.map((t) => [t.id, { one: t.name, many: t.plural, icon: t.icon }]));
    return (id) => (id === 'daily' ? DAY : (by.get(id) ?? NOTE));
  }, [types]);
}
