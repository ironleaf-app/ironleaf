// How something has been, look by look: a square for each, and how many there were of each kind.

import { type Square, Squares } from '../../kit/figures';

/** `words`: what each kind is called, for one of them and for several. `row`: the squares in one line, not in weeks. */
export function Been({ of, today, name, words, row }: { of: readonly Square[]; today: string; name: string; words: readonly (readonly [Square['is'], string, string])[]; row?: boolean }) {
  return (
    <div className="sy-been">
      <Squares row={row} size={20} today={today} name={name} of={of} />
      <ul>
        {words.map(([is, one, many]) => {
          const n = of.filter((x) => x.is === is).length;
          return n > 0 && <li key={is}><Squares row size={14} today="" name={many} of={[{ iso: '2000-01-01', is, say: many }]} /><b>{n}</b>{n === 1 ? one : many}</li>;
        })}
      </ul>
    </div>
  );
}
