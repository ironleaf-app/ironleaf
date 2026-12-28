// Notes that come again and again under one name: a report a program leaves every morning, a weekly summary, a class's
// notes by the day. Thirty of them in a list are one thing to a reader, so they stand as one: the newest, and how many
// came before it. Only a name that is the same but for its day or its number counts, in one folder, four times or more.

export const RUN_FROM = 4;

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';
const DAY_IN_NAME = new RegExp(`\\b(?:19|20)\\d\\d[-_. ]?(?:0[1-9]|1[0-2])[-_. ]?(?:[0-2]\\d|3[01])\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}(?:\\s+(?:19|20)\\d\\d)?\\b|\\b${MONTH}\\s+(?:19|20)\\d\\d\\b|\\b(?:19|20)\\d\\d-W\\d\\d\\b|\\b(?:19|20)\\d\\d-(?:0[1-9]|1[0-2])\\b`, 'gi');

const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.[a-z0-9]{1,8}$/i, '');

/** What a run is called: its name without the day, or null for a note whose name has none, or is nothing else. */
export function runName(path: string): string | null {
  const name = nameOf(path);
  const bare = name.replace(DAY_IN_NAME, ' ');
  if (bare === name) return null;
  const said = bare.replace(/(?:^|\s)\d{1,2}[ :.]\d\d(?=\s|$)/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s·,;:–—_.-]+|[\s·,;:–—_.-]+$/g, '');
  return /\p{L}{2}/u.test(said) ? said : null;
}
const keyOf = (path: string): string | null => {
  const name = runName(path);
  return name && `${folderOf(path)}\n${name.toLocaleLowerCase('en-AU')}`;
};

/** The runs there are among these notes, by the path of each note in one. */
export function runsOf(paths: readonly string[]): Map<string, string> {
  const by = new Map<string, string[]>();
  for (const path of paths) {
    const key = keyOf(path);
    if (key) (by.get(key) ?? by.set(key, []).get(key)!).push(path);
  }
  const out = new Map<string, string>();
  for (const [key, of] of by) if (of.length >= RUN_FROM) for (const path of of) out.set(path, key);
  return out;
}

export interface Folded<R> {
  row: R;
  /** The run it stands for, and the others of it here, in the order they came. */
  run?: string;
  under?: R[];
}

/** The rows with each run as its first, and the rest of it under that. A run that is open is a row each again. */
export function foldRuns<R extends { path: string }>(rows: readonly R[], runs: ReadonlyMap<string, string>, open: ReadonlySet<string>): Folded<R>[] {
  const out: Folded<R>[] = [];
  const at = new Map<string, Folded<R>>();
  for (const row of rows) {
    const run = runs.get(row.path);
    const first = run ? at.get(run) : undefined;
    if (!run) out.push({ row });
    else if (!first) {
      const made: Folded<R> = { row, run, under: [] };
      at.set(run, made);
      out.push(made);
    } else {
      first.under!.push(row);
      if (open.has(run)) out.push({ row });
    }
  }
  // One on its own under a heading is only itself.
  return out.map((f) => (f.run && !f.under!.length ? { row: f.row } : f));
}
