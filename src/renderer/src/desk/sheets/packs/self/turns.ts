// Changes to notes, one at a time: a second made right behind the first (a name typed, then its box pressed) waits for
// it and builds on it, so neither is refused or lost.

import { workCall, workDid } from '../../../../state/workModules';

let last: Promise<unknown> = Promise.resolve();
export function inTurn<T>(change: () => Promise<T>): Promise<T> {
  const made = last.then(change);
  last = made.catch(() => undefined);
  return made;
}

const given = new WeakMap<object, string>();
/** A change to one row of a note's table, found by the name the row has by the time it lands. */
export const changeRow = (pack: string, job: string, path: string, row: { row: number; title: string }, values?: Record<string, unknown>, words?: string) =>
  inTurn(() =>
    workDid(
      workCall<unknown>(pack, job, path, row.row, given.get(row) ?? row.title, ...(values ? [values] : [])).then((said) => {
        if (typeof values?.title === 'string') given.set(row, values.title);
        return said ?? true;
      }),
      words,
    ),
  );
