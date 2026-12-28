// What left the Inbox, how, and where it went: kept in the vault beside its other journals, so the Inbox can say how
// much was put away lately and hand a thing back. Pure: src/main/life.ts reads and writes it.

export const AWAY_FILE = '.neuralvault/inbox-away.json';
const KEPT_DAYS = 84;
const MOST = 2000;

export interface Away {
  /** What it was known by while it waited: a line by its words, a note or a file by its path. */
  id: string;
  at: string;
  how: 'filed' | 'done' | 'deleted';
  words: string;
  /** The name of where it went, and the note there. */
  to?: string;
  path?: string;
  /** What puts a filed thing back. */
  undo?: string;
}

export interface AwayRecord {
  /** From when this is known. */
  since: string;
  away: Away[];
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** The record as it was kept, without anything that isn't in its shape; null when there is none yet. */
export function readAway(raw: string | null): AwayRecord | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as { since?: unknown; away?: unknown };
    if (!text(r.since) || !Array.isArray(r.away)) return null;
    const away = (r.away as Record<string, unknown>[]).flatMap((x): Away[] => {
      const [id, at] = [text(x?.id), text(x?.at)];
      if (!id || !at || Number.isNaN(Date.parse(at)) || (x.how !== 'filed' && x.how !== 'done' && x.how !== 'deleted')) return [];
      const [to, path, undo] = [text(x.to), text(x.path), text(x.undo)];
      return [{ id, at, how: x.how, words: text(x.words) ?? '', ...(to && { to }), ...(path && { path }), ...(undo && { undo }) }];
    });
    return { since: r.since as string, away };
  } catch {
    return null;
  }
}

/** With one more thing gone. It was waiting a moment ago, so if it had left before, it had come back since. */
export function putAway(r: AwayRecord, one: Away): AwayRecord {
  const from = Date.parse(one.at) - KEPT_DAYS * 86400000;
  return { ...r, away: [...r.away.filter((x) => x.id !== one.id && Date.parse(x.at) >= from), { ...one, words: one.words.slice(0, 300) }].slice(-MOST) };
}

/** Newest first, without what is waiting again. */
export function stillAway(r: AwayRecord, waiting: ReadonlySet<string>): Away[] {
  return r.away.filter((x) => !waiting.has(x.id)).sort((a, b) => b.at.localeCompare(a.at));
}
