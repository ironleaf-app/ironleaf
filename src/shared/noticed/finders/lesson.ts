// The lesson at the right moment: "Order the glass first" written down at the end of one project comes back when the next
// one reaches the glass. In its own words, with where it came from, and only while there is still time to use it.

import { addDays } from '../../hub';
import { bareWords, plainText } from '../../plain-text';
import { frontEnd, sectionsOf } from '../../work-meetings';
import { isDoing, rareIn, thingsIn } from '../alike';
import { quote } from '../say';
import type { All, Finder, Noticed, SeenJob, SeenNote } from '../types';

export interface Lesson {
  line: number;
  words: string;
}
const HEAD = /^(?:\d+[.)]?\s*)?(?:(?:the\s+)?lessons?(?:\s+(?:learn(?:ed|t)|from\b.*|for next time))?|what (?:we|i)(?:['’]ve| have)? learn(?:ed|t)\b.*|(?:what )?(?:we|i)(?:['’]d| would) do differently\b.*|(?:for )?next time|do differently(?: next time)?|(?:keep|remember) for next time)\s*:?$/i;
/** Next time you meet is not next time you do it. */
const MEETS = /^next time (?:we|i|you|they)?\s*(?:meet|talk|speak|see|catch|visit|are in|is in|['’]re in)\b/i;
const OPENS = /^(?:lessons?(?: learn(?:ed|t))?\s*[:–—-]\s*|learn(?:ed|t)\s*:\s*|next time\s*[,:–—-]?\s+)(.+)$/i;
/** Nothing in it yet. */
const EMPTY = /^(?:tbc|tba|none|nothing|n\/?a|to come|todo|\.+|-+)\.?$/i;

/** The lessons somebody wrote down in a note: the lines under a heading that says so, and lines that say so themselves. */
export function lessonsIn(n: Pick<SeenNote, 'text' | 'is'>): Lesson[] {
  if (!/lesson|learn|next time|differently/i.test(n.text)) return [];
  const lines = n.text.split(/\r?\n/);
  const out: Lesson[] = [];
  const put = (line: number, said: string) => {
    const words = plainText(said).replace(/\s*\^[\w-]+$/, '').replace(/[.\s]+$/, '').trim();
    if (words.length < 8 || words.length > 320 || /\?$/.test(words) || EMPTY.test(words) || MEETS.test(words) || out.some((l) => l.line === line)) return;
    out.push({ line, words: words.charAt(0).toLocaleUpperCase('en-AU') + words.slice(1) });
  };
  const from = frontEnd(lines);
  for (const s of sectionsOf(lines, from)) {
    if (!HEAD.test(s.words.replace(/[*_]/g, '').trim())) continue;
    // In a meeting or on somebody's page, "Next time" is what to bring up with them.
    if (/^(?:for )?next time\s*:?$/i.test(s.words.trim()) && (n.is === 'meeting' || n.is === 'person')) continue;
    for (let i = s.start + 1; i < s.end; i++) {
      const l = /^\s{0,3}(?:[-*+]|\d+[.)])\s+(?!\[[^\]]\]\s)(.*)$/.exec(lines[i])?.[1] ?? (/^\s*(?:$|#|\||>|```|[-*+]\s*(?:$|\[)|<!--)|^\s{4,}/.test(lines[i]) ? '' : lines[i]);
      if (l.trim()) put(i, OPENS.exec(l.trim())?.[1] ?? l);
    }
  }
  let fence = false;
  lines.forEach((l, i) => {
    if (i < from) return;
    if (/^\s*(?:```|~~~)/.test(l)) fence = !fence;
    const bare = l.replace(/^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+)?/, '').replace(/\*\*|__/g, '');
    const m = fence || /^\[.\]/.test(bare) || MEETS.test(bare) ? null : OPENS.exec(bare);
    if (m) put(i, m[1]);
  });
  return out;
}

/** Steps somebody could still do otherwise: next in the plan, or due within three weeks. */
function reached(all: All, project: string, soon: string): SeenJob[] {
  const open = all.jobs.filter((j) => j.project === project && !j.done && !j.someday && !j.reminder && !j.repeats).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.path.localeCompare(b.path) || a.line - b.line);
  const dated = open.filter((j) => j.due && j.due <= soon);
  return [...dated, ...open.filter((j) => j.path === project && !j.due).slice(0, dated.length ? 1 : 2)];
}

export const lesson: Finder = {
  id: 'lesson',
  name: 'What you learned last time',
  find(all) {
    const said = all.notes.flatMap((n) => all.kept(n, lessonsIn).map((l) => ({ n, l })));
    if (!said.length) return [];
    const rare = rareIn(all);
    const [week, soon] = [addDays(all.today, 7), addDays(all.today, 21)];
    const out: Noticed[] = [];
    for (const p of all.projects) {
      if (p.over || p.resting) continue;
      const steps = reached(all, p.path, soon);
      if (!steps.length) continue;
      const every = all.jobs.filter((j) => j.project === p.path);
      const found = said.flatMap(({ n, l }) => {
        // Learned here, or by a project still at it: it is in front of them already.
        if (n.project === p.path || n.path === p.path) return [];
        const about = rare.in(l.words);
        const first = thingsIn(l.words)[0];
        const at = steps.flatMap((j) => {
          const both = rare.both(l.words, j.words);
          // One thing is enough when it is what the lesson is about and what the step is about.
          return both.length > 1 || (both.length === 1 && both[0] === first && about.length <= 3 && thingsIn(j.words)[0] === first) ? [{ j, n: both.length }] : [];
        }).sort((a, b) => b.n - a.n || steps.indexOf(a.j) - steps.indexOf(b.j))[0];
        if (!at) return [];
        // The plan does it already: some step says nearly all of it.
        const all_ = thingsIn(l.words);
        if (every.some((j) => { const has = new Set(thingsIn(j.words)); return all_.length > 1 && j.key !== at.j.key && all_.filter((r) => has.has(r)).length >= all_.length * 0.7; })) return [];
        return [{ n, l, j: at.j, by: at.n }];
      }).sort((a, b) => b.by - a.by || b.n.day.localeCompare(a.n.day) || a.n.path.localeCompare(b.n.path) || a.l.line - b.l.line);
      const had = new Set<string>();
      for (const { n, l, j } of found) {
        // The same step is told one thing, and the same lesson once.
        if (had.has(j.key) || had.has(l.words) || had.size >= 6) continue;
        had.add(j.key).add(l.words);
        const from = all.project(n.project)?.name ?? n.title;
        const near = !!j.due && j.due <= week && j.due >= all.today;
        out.push({
          key: `${n.path}\n${l.words}\n${p.path}`,
          words: `You learned this on ${from}: ${quote(l.words, 140)}`,
          say: `${p.name} is coming to ${quote(j.words)}.`,
          here: { words: `You learned this on ${from}: ${quote(l.words, 140)}`, say: `It bears on ${quote(j.words)}.` },
          rank: near ? 0.6 : 0.45,
          on: near ? ['today', 'project', 'note'] : ['project', 'note'],
          about: [...new Set([p.path, j.path])],
          from: [{ path: n.path, line: l.line, title: from, words: l.words }, { path: j.path, line: j.line, title: p.name, words: j.words }],
          acts: [
            ...(isDoing(l.words) ? [{ is: 'task' as const, label: 'Add it as a step', words: bareWords(l.words), project: p.path }] : []),
            { is: 'open', label: 'Open it', path: n.path, line: l.line },
          ],
        });
      }
    }
    return out;
  },
};
