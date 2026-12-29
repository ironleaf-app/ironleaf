// The meeting that needn't happen: everything on its agenda is settled in the notes already, and what goes out in its place.

import { keyOf } from '../../again/runs';
import { decisionsIn } from '../../decided';
import { addDays } from '../../hub';
import { findQuestions } from '../../questions';
import { minutesIn } from '../../meets/agenda-clock';
import { allSettled, decidedAs, insteadLetter, type Settling } from '../../meets/needless';
import { itself } from '../../meets/stopped';
import { plainText } from '../../plain-text';
import { agendaOf } from '../../work-meetings';
import { joinNames, onDay, plural, quote } from '../say';
import type { Finder, Noticed, SeenNote } from '../types';

const seriesOf = (n: SeenNote): string => String(n.props.series ?? '').replace(/^\[\[|\]\]$/g, '').split('|')[0].split('/').pop()!.toLowerCase();
const runOf = (n: SeenNote): string | null => { const s = seriesOf(n); return s ? `series ${s}` : keyOf({ path: n.path, title: n.title, day: n.day })?.key ?? null; };

export const needless: Finder = {
  id: 'needless',
  name: 'Meetings with nothing left to talk about',
  find(all) {
    const out: Noticed[] = [];
    const soon = addDays(all.today, 7);
    const meetings = all.notes.filter((n) => n.is === 'meeting');
    // Not a word found all over the notes, looked for only once something is close to being settled.
    const known = new Map<string, boolean>();
    const rare = (root: string): boolean => {
      let is = known.get(root);
      if (is === undefined) {
        const has = new RegExp(`(?<!\\p{L})${root.replace(/[^\p{L}\p{N}]/gu, '.')}`, 'iu');
        known.set(root, (is = all.notes.filter((n) => has.test(n.text)).length <= Math.max(12, all.notes.length * 0.2)));
      }
      return is;
    };
    for (const m of meetings) {
      if (m.day < all.today || m.day > soon) continue;
      const agenda = agendaOf(m.text).filter((a) => a.text.trim());
      // Begun already: something is ticked, or was decided in it.
      if (agenda.length < 2 || agenda.some((a) => a.done) || decisionsIn({ path: m.path, title: m.title, text: m.text, day: m.day, with: m.people }).length) continue;
      const run = runOf(m);
      const before = run === null ? undefined : meetings.filter((x) => x.path !== m.path && x.day < m.day && runOf(x) === run).sort((a, b) => b.day.localeCompare(a.day))[0];
      const since = before?.day ?? addDays(all.today, -45);
      const with_ = new Set(m.people.map((p) => p.toLowerCase()));
      const ours = (n: SeenNote) => n.path !== m.path && n.day <= all.today && n.day >= since && ((m.project !== null && n.project === m.project) || (run !== null && n.is === 'meeting' && runOf(n) === run) || (m.project === null && n.people.some((p) => with_.has(p.toLowerCase()))));
      const near = all.notes.filter((n) => n.is === 'project' ? n.path === m.project : ours(n));
      const settling: Settling[] = [];
      const open: { what: string; day: string }[] = [];
      for (const n of near) {
        // A project's own page is about no one day: only what is dated there counts, through its jobs.
        if (n.is !== 'project') settling.push(...all.kept(n, (x) => decisionsIn({ path: x.path, title: x.title, text: x.text, day: x.day, with: x.people })).map(decidedAs));
        for (const q of findQuestions(n.text)) {
          if (q.answered && q.answer && n.is !== 'project') settling.push({ words: q.answer, asked: q.what, is: 'answered', path: n.path, line: q.line, title: n.title, day: n.day, with: n.people });
          else if (!q.answered) open.push({ what: q.what, day: n.is === 'project' ? n.changed : n.day });
        }
      }
      for (const f of all.finished) {
        if (f.iso.slice(0, 10) < since || f.iso.slice(0, 10) > all.today) continue;
        const n = all.note(f.path);
        if (!n || (m.project !== null ? (f.project ?? n.project) !== m.project : !ours(n))) continue;
        const job = all.jobs.find((j) => j.path === f.path && j.done && plainText(j.text).includes(plainText(f.words).slice(0, 40)));
        settling.push({ words: plainText(f.words), is: 'done', path: f.path, ...(job && { line: job.line }), title: n.title, day: f.iso.slice(0, 10), with: job?.who ? [job.who] : [] });
      }
      if (!settling.length) continue;
      const settled = allSettled(agenda.map((a) => itself(minutesIn(plainText(a.text)).words)), settling, open, [...new Set([...all.known, ...m.people])], rare);
      if (!settled) continue;
      const on = onDay(m.day, all.today);
      const name = keyOf({ path: m.path, title: m.title, day: m.day })?.name ?? m.title;
      const others = m.people.filter((p) => p.toLowerCase() !== all.me?.toLowerCase());
      const letter = insteadLetter({ name, on, people: others, settled });
      const how = settled.length < agenda.length ? 'Everything on its agenda but the usual is' : settled.length === 2 ? 'Both things on its agenda are' : 'Everything on its agenda is';
      out.push({
        key: `${m.path}\n${settled.map((s) => s.item).join('\n')}`,
        words: `${quote(name)} ${on} may not need to happen`,
        say: `${how} settled in the notes already.`,
        rank: m.day <= addDays(all.today, 1) ? 0.72 : 0.55,
        on: ['meeting', 'today'],
        about: [m.path],
        from: [{ path: m.path, title: m.title }, ...settled.map(({ by }) => ({ path: by.path, line: by.line, title: by.title, words: by.words, day: by.day }))],
        acts: [
          { is: 'slip', label: 'See what settled it', slip: 'needless', with: { path: m.path, name, people: others, settled, letter } },
          { is: 'letter', label: others.length ? `Write to ${others.length > 2 ? plural(others.length, 'person', 'people') : joinNames(others)}` : 'Write to everyone', of: letter },
        ],
      });
    }
    return out;
  },
};
