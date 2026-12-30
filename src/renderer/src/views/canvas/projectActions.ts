import { useEffect, useMemo, useState } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import type { VaultRecord } from '../../../../shared/records';
import { openPath } from '../../state/actions';
import { openRecordPage } from '../../state/openRef';
import { useApp } from '../../state/store';

type ActionRows = ReadonlyMap<string, VaultRecord[] | null>;
const EMPTY: ActionRows = new Map();

/** The same open project actions the project and the records views use, including work filed in meetings. */
export function useProjectActionRows(paths: string[]): ActionRows {
  const revision = useApp((state) => state.revision);
  const root = useApp((state) => state.vault?.path);
  const key = JSON.stringify([...new Set(paths.filter((path) => !isPrivatePath(path)))]);
  const projects = useMemo(() => JSON.parse(key) as string[], [key]);
  const [result, setResult] = useState<{ root: typeof root; rows: ActionRows }>({ root, rows: EMPTY });
  useEffect(() => {
    if (!projects.length) return;
    let active = true;
    void Promise.all(projects.map(async (path) => {
      const data = await window.nv.records.attention(path).catch(() => null);
      if (!data) return [path, null] as const;
      const rows = [...data.mine, ...data.waiting, ...data.unassigned];
      rows.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title));
      return [path, rows] as const;
    })).then((entries) => {
      if (active) setResult({ root, rows: new Map(entries) });
    });
    return () => { active = false; };
  }, [projects, revision, root]);
  return root === result.root && projects.length ? result.rows : EMPTY;
}

/** A dashboard action opens its editable project row or cites the line in its source note. */
export function openDashboardAction(action: VaultRecord, where: 'current' | 'beside'): void {
  if (action.item || action.line === undefined) return openRecordPage(action, where);
  openPath(action.path, { where, line: action.line, mode: 'reading', reuse: true });
}
