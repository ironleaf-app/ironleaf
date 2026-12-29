// What the notes hold that a line from somebody's head, or a sentence from an email, may name.

import { useMemo } from 'react';
import { isFinished } from '../../../../../shared/finished';
import type { HeadContext } from '../../../../../shared/head';
import { isPrivatePath } from '../../../../../shared/private';
import { isProjectProps } from '../../../../../shared/project-file';
import type { NoteMeta } from '../../../../../shared/types';
import { today } from '../../../parts/days/known';
import { useApp } from '../../../state/store';
import { isPersonCard } from '../inbox/where';

export function knownIn(notes: readonly NoteMeta[]): HeadContext {
  const seen = notes.filter((n) => !isPrivatePath(n.path));
  const byName = new Map(seen.map((n) => [n.title.toLowerCase(), n.path]));
  return {
    today: new Date(),
    projects: seen.filter((n) => isProjectProps(n.props) && !isFinished(n.props?.status)).map((n) => ({ path: n.path, name: n.label || n.title, people: [] as string[], tags: n.tags, modified: n.mtime })),
    people: seen.filter((n) => isPersonCard(n.props?.type)).map((n) => ({ name: n.title, path: n.path, names: [...n.aliases, ...(n.title.includes(' ') ? [n.title.split(' ')[0]] : [])] })),
    resolve: (t: string) => byName.get(t.toLowerCase()) ?? null,
  };
}

export function useKnown(): HeadContext {
  const notes = useApp((s) => s.notes);
  const now = today();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => knownIn(notes), [notes, now]);
}

/** The live project a note is written in: its own file, or the one whose folder it is in. */
export function projectAt(path: string, { projects }: Pick<HeadContext, 'projects'>): { path: string; name: string } | undefined {
  const folder = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
  const p = projects.find((x) => x.path === path) ?? projects.filter((x) => folder(x.path) && path.startsWith(folder(x.path))).toSorted((a, b) => b.path.length - a.path.length)[0];
  return p && { path: p.path, name: p.name };
}
