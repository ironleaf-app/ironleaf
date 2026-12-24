// A full table or board of a pack's records, with the changes the person makes to it kept in the vault.

import { useMemo } from 'react';
import { cleanRecordView, fieldsOf, type RecordViewDef } from '../../../../../../shared/record-views';
import type { WsRecord } from '../../../../../../shared/workspace-records';
import { useApp } from '../../../../state/store';
import { useWorkOptions, workCall, workDid } from '../../../../state/workModules';
import { RecordView } from '../../../../views/workspace/RecordView';
import { RecordContext, type RecordCtx } from '../../../../views/workspace/recordParts';

export function Records({ module, name, first, records, editable, open, remove }: { module: string; name: string; first: RecordViewDef; records: WsRecord[]; editable: Record<string, string[]>; open(r: WsRecord): void; remove?(r: WsRecord): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const { options, save } = useWorkOptions(module);
  const kept = options?.[module]?.views?.[name];
  const def: RecordViewDef = kept ? { ...cleanRecordView(kept), scope: 'vault' } : first;
  const keep = (next: RecordViewDef | null) => void save({ views: { [name]: next } as Record<string, unknown> });
  const ctx = useMemo<RecordCtx>(
    () => ({
      canEdit,
      fields: fieldsOf(records),
      editable: (r) => editable[r.kind] ?? [],
      // The engine answers null when it has nothing to say: it is written all the same.
      setField: async (r, field, value) => (await workDid(workCall<string | null>(module, 'set-field', { kind: r.kind, id: r.id, path: r.path ?? null, ref: r.ref ?? null, field, value }).then((said) => ({ said })), (x) => x.said ?? '')) !== null,
      open,
      removeRecord: remove,
      plan: () => null,
      drop: () => undefined,
      byId: new Map(records.map((r) => [r.id, r])),
      people: [],
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [records, canEdit, module],
  );
  return (
    <RecordContext.Provider value={ctx}>
      <RecordView def={def} records={records} titled={false} onChange={keep} onReset={kept ? () => keep(null) : undefined} />
    </RecordContext.Provider>
  );
}
