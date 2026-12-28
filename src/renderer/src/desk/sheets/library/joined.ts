// How many links each note has, in and out, worked out once for the notes as they are.

import { useMemo } from 'react';
import { joins } from '../../../../../shared/note-shelf';
import type { NoteMeta } from '../../../../../shared/types';
import { resolveNote } from '../../../lib/resolve';
import { useApp } from '../../../state/store';

type Joined = ReturnType<typeof joins>;
const known = new WeakMap<readonly NoteMeta[], Joined>();

export function useJoined(): Joined {
  const notes = useApp((s) => s.notes);
  return useMemo(() => {
    const had = known.get(notes) ?? joins(notes, resolveNote);
    known.set(notes, had);
    return had;
  }, [notes]);
}
