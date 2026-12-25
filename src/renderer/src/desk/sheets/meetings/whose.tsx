// Things from meetings counted by whose they are, a line each; one pressed leaves only theirs.

import { useState, type ReactNode } from 'react';
import { Load, type Loaded } from '../../kit/figures';

const same = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.toLowerCase();

/** `figure` isn't there when they are all one person's: it would only say so again. */
export function useWhose<T>(of: readonly T[], load: readonly Loaded[], whose: (t: T) => string | undefined, name: string): { at: string | null; theirs: readonly T[]; figure: ReactNode; all(): void } {
  const [who, setWho] = useState<string | null>(null);
  const at = load.find((x) => who && same(x.id, who))?.id ?? null;
  return {
    at,
    theirs: at ? of.filter((t) => same(whose(t), at)) : of,
    figure: load.length > 1 && <Load name={name} of={load} value={at ?? ''} onPick={(id) => setWho(at === id ? null : id)} />,
    all: () => setWho(null),
  };
}

/** Everyone with some of them, whoever has the most first. */
export function countBy<T>(of: readonly T[], whose: (t: T) => string | undefined): { name: string; n: number }[] {
  const by = new Map<string, { name: string; n: number }>();
  for (const t of of) {
    const name = whose(t)?.trim();
    if (name) by.set(name.toLowerCase(), { name, n: (by.get(name.toLowerCase())?.n ?? 0) + 1 });
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/** A list, and on a wide sheet the figures that narrow it beside it. */
export function Beside({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="pp-meetings">
      <div className="pp-were">{children}</div>
      {side && <div className="pp-open">{side}</div>}
    </div>
  );
}

/** Said above a list that shows only one person's. */
export function Only({ children, all }: { children: ReactNode; all(): void }) {
  return <p className="d-said">{children} <button type="button" className="d-link" onClick={all}>Show everything</button></p>;
}
