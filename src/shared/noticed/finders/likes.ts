// How somebody likes things, said in a note that isn't their own: offered to their page, where the next message to them
// will find it. Shown only on their page, a few of the last said.

import { keptLikes, likesIn, sameLike } from '../../theirs/likes';
import { nameInLine } from '../../notes-list';
import { plainDay, midDay } from '../say';
import type { Finder, Noticed } from '../types';

const MOST = 4;

export const likes: Finder = {
  id: 'likes',
  name: 'How somebody likes things',
  find(all) {
    const people = all.notes.filter((n) => n.is === 'person');
    if (!people.length) return [];
    const names = people.map((p) => p.title);
    const known = [...new Set([...names, ...all.known])];
    // Two people with one name are not told apart, so neither is offered anything.
    const pages = new Map(people.filter((p) => names.filter((n) => n.toLowerCase() === p.title.toLowerCase()).length === 1).map((p) => [p.title, p]));
    const as = [...known].sort().join('\n');
    const said = all.notes.flatMap((n) => {
      if (n.is === 'person') return [];
      const got = all.kept(n, () => ({ as: '', of: [] as { who: string; words: string; line: number }[] }));
      // Somebody new to the notes changes whom a first name means, so it is read again then too.
      if (got.as !== as) {
        got.as = as;
        got.of = n.text.split(/\r?\n/).flatMap((raw, line) => { const l = likesIn(raw, { known, me: all.me }); return l ? [{ ...l, line }] : []; });
      }
      return got.of.filter((l) => pages.has(l.who)).map((l) => ({ ...l, n }));
    });
    const out: Noticed[] = [];
    for (const [who, page] of pages) {
      const mine = said.filter((l) => l.who === who).toSorted((a, b) => b.n.day.localeCompare(a.n.day) || a.n.path.localeCompare(b.n.path) || a.line - b.line);
      if (!mine.length) continue;
      const have = [...keptLikes(page.text).map((k) => k.words), ...page.text.split(/\r?\n/).filter((l) => l.trim().length > 8)];
      for (const l of mine) {
        if (have.some((h) => sameLike(h, l.words, who))) continue;
        have.push(l.words);
        out.push({
          key: `${page.path}\n${l.words}`,
          words: l.words.replace(/[.\s]+$/, ''),
          say: `Said in “${nameInLine(l.n.title)}”, ${midDay(plainDay(l.n.day, all.today))}.`,
          rank: 0.3,
          on: ['person'],
          about: [page.path],
          from: [{ path: l.n.path, line: l.line, title: l.n.title, words: l.words }],
          acts: [{ is: 'like', label: 'Keep it on their page', who, words: l.words }],
        });
        if (have.length && out.filter((o) => o.about[0] === page.path).length >= MOST) break;
      }
    }
    return out;
  },
};
