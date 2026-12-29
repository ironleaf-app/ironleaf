// A long note that has become three subjects, said on the note itself. The words decide, never the length alone.

import { subjectsOf } from '../../meets/subjects';
import { inWords, joinNames } from '../say';
import type { Finder } from '../types';

export const subjects: Finder = {
  id: 'subjects',
  name: 'Long notes that have become several subjects',
  find: (all) =>
    all.notes.flatMap((n) => {
      if (n.is !== 'note') return [];
      const split = all.kept(n, (x) => subjectsOf(x.path, x.text, { today: all.today, taken: () => false, projects: 'Projects' })?.subjects ?? null);
      if (!split) return [];
      const names = split.map((s) => s.title);
      const many = inWords(names.length);
      return [{
        key: `${n.path}\n${names.join('\n')}`,
        words: `This note has become ${many} subjects: ${joinNames(names)}.`,
        say: 'They share hardly a word with each other.',
        rank: 0.3,
        on: ['note'] as const,
        about: [n.path],
        from: split.map((s) => ({ path: n.path, line: s.line, title: s.title, words: s.title })),
        acts: [{ is: 'command' as const, label: 'See it divided', command: 'split-note' }],
      }];
    }),
};
