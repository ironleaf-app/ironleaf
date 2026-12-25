// A pack's records as a full table, calendar or chart anyone can change (views/workspace/RecordView.tsx), with those
// changes kept in the vault.

import { useMemo, useState, type ReactNode } from 'react';
import { cleanRecordView, fieldsOf, type FieldInfo, type RecordViewDef } from '../../../../../../shared/record-views';
import type { FieldValue, WsRecord } from '../../../../../../shared/workspace-records';
import { moduleChanged } from '../../../../state/modules';
import { useModuleOptions } from '../../../../state/recordModules';
import { showError, useApp } from '../../../../state/store';
import { workCall } from '../../../../state/workModules';
import { Part, Pick } from '../../../kit/parts';
import { RecordView } from '../../../../views/workspace/RecordView';
import { RecordContext } from '../../../../views/workspace/recordParts';
import { wrote } from './parts';

/** `set`: how a value is written. The work packs all have one job for it, so they leave it out. */
export function Records({ pack, views, records, fields, editable, set = (r, field, value) => workCall(pack, 'set-field', { kind: r.kind, id: r.id, path: r.path ?? null, ref: r.ref ?? null, field, value }), open, remove, counted }: { pack: string; views: { key: string; first: RecordViewDef }[]; records: WsRecord[]; fields?: FieldInfo[]; editable(r: WsRecord): string[]; set?(r: WsRecord, field: string, value: FieldValue): Promise<unknown>; open(r: WsRecord): void; remove?(r: WsRecord): void; counted?(rows: WsRecord[]): number }) {
  const canEdit = useApp((s) => s.canEdit);
  const { options } = useModuleOptions();
  const saved = options?.[pack]?.views ?? {};
  const ctx = useMemo(() => ({ canEdit, fields: fields ?? fieldsOf(records), editable, setField: (r: WsRecord, field: string, value: FieldValue) => wrote(set(r, field, value)), open, ...(remove ? { removeRecord: remove } : {}), plan: () => null, drop: () => undefined, byId: new Map(records.map((r) => [r.id, r])), people: [] }), [records, fields, canEdit]);
  const keep = (key: string, def: RecordViewDef | null) => void window.nv.recmod.setOptions(pack, { views: { [key]: def } as Record<string, unknown> }).then(moduleChanged, showError);
  return (
    <RecordContext.Provider value={ctx}>
      {views.map(({ key, first }) => <RecordView key={key} def={saved[key] ? { ...cleanRecordView(saved[key]), scope: 'vault' } : first} records={records} hideFills counted={counted} onChange={(d) => keep(key, d)} onReset={saved[key] ? () => keep(key, null) : undefined} />)}
    </RecordContext.Provider>
  );
}

const LAYOUTS: Record<string, string> = { table: 'As a table', board: 'As a board', timeline: 'As a timeline', calendar: 'As a calendar', list: 'As a plain list', gallery: 'As pictures', chart: 'As a chart' };

/** A part of a pack shown as its own ruled list, or as one of the full views (`full`, by its place in `made`). */
export function Ways({ name, count, acts, start = -1, made, full, children }: { name: string; count?: number; acts?: ReactNode; start?: number; made: RecordViewDef[]; full(at: number): ReactNode; children: ReactNode }) {
  const [way, setWay] = useState(start);
  const words = (i: number) => (i < 0 ? 'As a list' : (LAYOUTS[made[i].layout] ?? made[i].title ?? 'As a table'));
  return (
    <Part name={name} count={count} acts={<>{acts}<Pick name="Show them" menu={() => [-1, ...made.keys()].map((i) => ({ label: words(i), checked: i === way, run: () => setWay(i) }))}>{words(way)}</Pick></>}>
      {way < 0 ? children : full(way)}
    </Part>
  );
}
