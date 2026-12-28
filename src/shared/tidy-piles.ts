// What the weekly look over the notes found, as it is read: the same missing name linked from six notes is one thing to
// put right, not six. Everything that says how many wait counts these.

import type { TidyItem, TidyKind } from './weekly-tidy';

export interface TidyPile<T extends TidyItem = TidyItem> {
  id: string;
  kind: TidyKind;
  /** One for each note it is in. */
  lines: T[];
  /** For a link: the name it leads to, as it is written. */
  target?: string;
}

const linkOf = ({ action: a }: TidyItem): string | undefined => (a.op === 'unlink' ? a.target : a.op === 'relink' ? a.from : undefined);

/** `apart` keeps lines that share a name from standing together: those done from those left as they were. */
export function tidyPiles<T extends TidyItem>(lines: readonly T[], apart: (l: T) => string = () => ''): TidyPile<T>[] {
  const out = new Map<string, TidyPile<T>>();
  for (const l of lines) {
    const link = linkOf(l);
    const name = link?.split('#')[0].trim() || link;
    const key = name === undefined ? l.id : `${name.toLocaleLowerCase('en-AU')}\n${l.action.op === 'relink' ? l.action.to : ''}\n${apart(l)}`;
    const pile = out.get(key);
    if (pile) pile.lines.push(l);
    else out.set(key, { id: l.id, kind: l.kind, lines: [l], ...(name !== undefined && { target: name }) });
  }
  // The name most notes are waiting on comes first.
  return [...out.values()].sort((a, b) => (a.target !== undefined && b.target !== undefined ? b.lines.length - a.lines.length : 0));
}
