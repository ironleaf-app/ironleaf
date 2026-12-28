// The small model of a connection, for side jobs: a title, a file's summary, a property filled in. It is always one the
// person has on that same connection, so what it reads goes nowhere they didn't choose.

import type { Connection } from './connections';
import { rowOf, serviceOf, tableNow } from './facts';
import { knownModel } from './pi-model';

/** What each service calls its small models, the smallest kind first. The ones made for speech, pictures or code are left out. */
const KINDS: Record<string, RegExp[]> = {
  anthropic: [/^claude-haiku-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/],
  openai: [/^gpt-(\d+)(?:\.(\d+))?o?-(?:luna|mini|nano)(?:-\d{4}-\d\d-\d\d)?$/],
  google: [/^gemini-(?:(\d+)(?:\.(\d+))?-)?flash-lite(?:-latest|-preview[\d-]*)?$/, /^gemini-(?:(\d+)(?:\.(\d+))?-)?flash(?:-latest|-preview[\d-]*)?$/],
};

/**
 * The small model that goes with `chosen`, or null when none the person has would do: the newest of the smallest kind, and
 * never one that costs as much as the chosen one. With nothing chosen, the one this connection would use.
 */
export function smallOf(conn: Connection, chosen?: string): string | null {
  const table = tableNow(conn);
  // A dated name, or a gateway's own, goes by the model it stands for.
  const plain = (id: string): string => rowOf(table, id)?.row.id ?? id.replace(/^models\//, '');
  const price = (id: string): number | undefined => {
    const { priced, model } = knownModel(conn, id, table);
    return priced ? model.cost.input + model.cost.output : undefined;
  };
  const most = chosen === undefined ? undefined : price(chosen);
  for (const kind of KINDS[serviceOf(conn)?.name ?? ''] ?? []) {
    // The chosen one is as small as these already.
    if (chosen !== undefined && kind.test(plain(chosen))) return null;
    const [best] = conn.models
      .flatMap(({ id }) => {
        const found = kind.exec(plain(id));
        const cost = price(id) ?? 0;
        if (!found || (most !== undefined && cost >= most)) return [];
        // One known only as the latest has no number, and nothing is newer.
        return [{ id, version: found[1] ? Number(found[1]) * 100 + Number(found[2] ?? 0) : Infinity, cost }];
      })
      // Two of the same version: the dearer is the more capable, and still the cheaper one to ask.
      .sort((a, b) => b.version - a.version || b.cost - a.cost);
    if (best) return best.id;
  }
  return null;
}
