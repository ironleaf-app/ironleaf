// The notes a view shows, worked out from the index already in memory, so thousands of them draw at once and none is
// read from disk. A value just changed shows straight away and is held until the index has it.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PropValue } from '../../../../../shared/frontmatter';
import { knownViewProps, runView, type KnownProp, type ViewDef, type ViewNote, type ViewRow } from '../../../../../shared/views';
import { setProp, viewExclusions } from '../../../state/savedViews';
import { useApp, usePrefs } from '../../../state/store';

interface Held {
  key: string;
  value: PropValue | null;
  at: number;
}
const laid = (props: Record<string, unknown>, held: Held[]): Record<string, unknown> => {
  const next = { ...props };
  for (const { key, value } of held) {
    const own = Object.keys(next).find((k) => k.toLowerCase() === key.toLowerCase()) ?? key;
    if (value === null) delete next[own];
    else next[own] = value;
  }
  return next;
};

export interface Notes {
  rows: ViewRow[];
  /** What the view would show with no filter on. */
  source: ViewRow[];
  props: KnownProp[];
  known: Map<string, KnownProp>;
  canEdit: boolean;
  write(path: string, key: string, value: PropValue | null): void;
}

export function useNotes(def: ViewDef, where?: string[], only?: (notes: ViewNote[]) => ViewNote[]): Notes {
  const notes = useApp((s) => s.notes) as ViewNote[];
  const byPath = useApp((s) => s.byPath);
  const canEdit = useApp((s) => s.canEdit);
  const { templatesFolder } = usePrefs();
  const [held, setHeld] = useState<ReadonlyMap<string, Held[]>>(new Map());

  useEffect(() => {
    if (!held.size) return;
    const now = Date.now();
    const still = [...held].flatMap(([path, list]) => {
      const props = byPath.get(path)?.props ?? {};
      const left = list.filter((h) => now - h.at < 4000 && JSON.stringify(laid(props, [h])) !== JSON.stringify(props));
      return left.length ? [[path, left] as const] : [];
    });
    setHeld(new Map(still));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the index has moved on
  }, [notes]);

  const live = useMemo(() => {
    const all = held.size ? notes.map((n) => (held.has(n.path) ? { ...n, props: laid(n.props, held.get(n.path)!) } : n)) : notes;
    return only ? only(all) : all;
  }, [notes, held, only]);
  const exclude = useMemo(() => viewExclusions(), [templatesFolder]);
  const rows = useMemo(() => runView(def, live, { exclude, where }), [def, live, exclude, where]);
  const source = useMemo(() => (def.filters.length || def.limit ? runView({ ...def, filters: [], limit: undefined }, live, { exclude, where }) : rows), [def, live, exclude, where, rows]);
  const props = useMemo(() => knownViewProps(def, source), [def, source]);
  const known = useMemo(() => new Map(props.map((p) => [p.key.toLowerCase(), p])), [props]);
  const write = useCallback((path: string, key: string, value: PropValue | null) => {
    if (!canEdit) return;
    setHeld((h) => new Map(h).set(path, [...(h.get(path) ?? []).filter((x) => x.key.toLowerCase() !== key.toLowerCase()), { key, value, at: Date.now() }]));
    void setProp(path, key, value).then((ok) => {
      if (!ok) setHeld((h) => new Map([...h].filter(([p]) => p !== path)));
    });
  }, [canEdit]);
  // The same until something in it changes: the rows on the page are drawn again whenever this is.
  return useMemo(() => ({ rows, source, props, known, canEdit, write }), [rows, source, props, known, canEdit, write]);
}
