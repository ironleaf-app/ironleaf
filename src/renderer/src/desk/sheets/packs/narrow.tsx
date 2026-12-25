// The numbers at the top of a pack's page: each counts a group of what is under it, and a press shows only those.

import { useState, type ReactNode } from 'react';
import type { Sum } from '../../kit/figures';
import { Numbers } from '../../kit/pack';

export interface Kind<T> {
  id: string;
  label: string;
  /** Said when there is one of them. */
  one?: string;
  tone?: 'late' | 'soon';
  /** A small figure in its number. */
  draw?: ReactNode;
  /** Not a number at the top: a line of another figure, pressed there. */
  aside?: boolean;
  is(x: T): boolean;
}
export const count = <T,>(of: readonly Kind<T>[], all: readonly T[]): (Sum<string> | false)[] =>
  of.filter((k) => !k.aside).map((k) => {
    const n = all.filter((x) => k.is(x)).length;
    return n > 0 && { id: k.id, n, label: n === 1 ? (k.one ?? k.label) : k.label, tone: k.tone, draw: k.draw };
  });

/** Those numbers, and what is left when one is pressed. `pick` presses one from elsewhere on the page. */
export function useNarrow<T>(kinds: readonly Kind<T>[], all: readonly T[], name = 'How they stand'): { numbers: ReactNode; of: T[]; on: string; pick(id: string): void } {
  const [which, setWhich] = useState('');
  const at = kinds.find((k) => k.id === which && all.some((x) => k.is(x)));
  const pick = (id: string) => setWhich(id === which ? '' : id);
  return {
    pick,
    of: at ? all.filter((x) => at.is(x)) : [...all],
    on: at?.id ?? '',
    numbers: <Numbers name={name} value={at?.id} onChange={pick} of={count(kinds, all)} />,
  };
}
