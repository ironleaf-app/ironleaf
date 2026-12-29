// Who hasn't been asked: a plan says the finance team, the landlord's company or the bookkeeper has a part in it, and nobody
// from there is in one note about it. Only for teams, companies and roles the people's own notes name.

import { addDays } from '../../hub';
import { firstName } from '../../letters';
import { bareWords } from '../../plain-text';
import { unmarked } from '../../step-marks';
import { frontEnd, sectionsOf } from '../../work-meetings';
import { goneFrom } from '../gone';
import { quote } from '../say';
import type { All, Finder, Noticed, SeenNote, SeenProject } from '../types';

interface Group { is: 'team' | 'org' | 'role'; /** As it is said in a sentence. */ name: string; people: SeenNote[]; at: RegExp }
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/^\[\[|\]\]$/g, '').split('|').pop()!.trim() : '');
const safe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/** Roles that say nothing of who to ask. */
const ANY_ROLE = /^(?:manager|owner|director|staff|member|partner|client|customer|supplier|friend|neighbour|contact|lead|head|assistant|contractor|consultant|colleague|boss|volunteer|crew|team|guest|new .*)$/i;

function groups(all: All): Group[] {
  const gone = goneFrom(all);
  const by = new Map<string, Group>();
  const put = (is: Group['is'], key: string, name: string, at: RegExp, n: SeenNote) => { const g = by.get(`${is} ${key}`) ?? { is, name, at, people: [] }; g.people.push(n); by.set(`${is} ${key}`, g); };
  for (const n of all.notes) {
    if (n.is !== 'person' || n.title.toLowerCase() === all.me?.toLowerCase() || gone.has(n.title)) continue;
    const role = text(n.props.role).split(/\s*[,;(/]\s*/)[0].toLowerCase();
    // "Finance" for a role is where they work; "Accountant" is who they are.
    const isWho = WHO.test(role);
    const team = (text(n.props.team ?? n.props.department) || (!isWho && role.split(' ').length < 3 ? text(n.props.role).split(/\s*[,;(/]\s*/)[0] : '')).replace(/^the\s+|\s+(?:team|department|dept)$/gi, '');
    if (team.length > 2 && team.length < 40) {
      const t = safe(team);
      // "Finance" alone is a word like any other; "the finance team", "with finance" and "Finance signs it off" are people.
      put('team', team.toLowerCase(), `the ${/^\p{Lu}\p{Lu}/u.test(team) ? team : team.toLowerCase()} team`, new RegExp(`(?<!\\p{L})(?:${t}\\s+(?:team|department|dept|people)|(?:with|from|by|past|through)\\s+(?:the\\s+)?${t}(?=\\s*(?:$|[.,;:)]|and\\b|first\\b|before\\b|by\\b|on\\b))|${t}\\s+(?:signs?|approves?|has to|have to|needs? to|must|will|want|wants|pays?|checks?|agrees?|decides?))(?!\\p{L})`, 'iu'), n);
    }
    const org = text(n.props.org ?? n.props.organisation ?? n.props.organization ?? n.props.company).replace(/\s*\([^)]*\)?\s*$/, '').replace(/\s+(?:pty\s+)?(?:ltd|limited|inc|llc|gmbh)\.?$/i, '').trim();
    if (org.length > 3 && /^\p{Lu}/u.test(org) && (org.includes(' ') || org.length > 5)) put('org', org.toLowerCase(), org, new RegExp(`(?<![\\p{L}\\p{N}])${safe(org)}(?![\\p{L}\\p{N}])`, 'u'), n);
    if (isWho && role.length > 3 && role.split(' ').length <= 3 && !ANY_ROLE.test(role)) put('role', role, `the ${role}`, new RegExp(`(?<!\\p{L})(?:the|our)\\s+${safe(role)}(?!\\p{L})(?!\\s+(?:chair|desk|room|job|role|course|page))`, 'iu'), n);
  }
  return [...by.values()].filter((g) => g.is !== 'role' || g.people.length < 3);
}
/** Words for a person who does something. */
const WHO = /(?:er|or|ist|ant|ent|ian|ect|eer|ier|man|woman|person|smith|wright|cook|chef|clerk|nurse|pilot|coach|judge|vet|rep)$/i;
const LEAVE = /^(?:\d+[.)]?\s*)?(?:updates?|history|log|decisions?|documents?|files|people|contacts?|who|notes?|links?|done|background|lessons?\b.*|what we learned)\b/i;
/** It is about to be asked, so nobody needs telling. */
const ASKING = /\b(?:ask|asked|call|ring|rang|phone|email|emailed|meet|met|talk|spoke|speak|chat|check with|run it past|invite|invited|introduce|tell|write to|wrote to|hear from|heard from|chase|chased|quote from|thank)\b/i;

/** The lines of a plan that are still ahead: not what is done, what was decided or who is in it. */
function ahead(n: SeenNote): { line: number; words: string }[] {
  const lines = n.text.split(/\r?\n/);
  const from = frontEnd(lines);
  const skip = sectionsOf(lines, from).filter((s) => LEAVE.test(s.words.trim()));
  return lines.flatMap((l, line) => (line < from || !l.trim() || /^\s*(?:#|[-*+]\s+\[[xX-]\]|```|<!--|\|)/.test(l) || l.length > 500 || skip.some((s) => line > s.start && line < s.end) ? [] : [{ line, words: bareWords(unmarked(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''))) }]));
}

function isIn(n: SeenNote, p: SeenProject, all: All): boolean {
  const name = n.title;
  const first = firstName(name);
  const alone = all.known.filter((k) => firstName(k) === first).length < 2;
  const says = new RegExp(`(?<!\\p{L})(?:${safe(name)}${alone && first.length > 2 ? `|${safe(first)}` : ''})(?!\\p{L})`, 'u');
  if (says.test(p.text) || n.text.includes(p.name)) return true;
  return all.jobs.some((j) => j.project === p.path && (j.who === name || j.waitsFor === name || says.test(j.words))) || all.notes.some((x) => (x.project === p.path || ((x.is === 'meeting' || x.is === 'letter') && x.text.includes(p.name))) && (x.people.includes(name) || says.test(x.text)));
}

export const notAsked: Finder = {
  id: 'not-asked',
  name: 'Who hasn’t been asked yet',
  find(all) {
    const known = groups(all);
    if (!known.length) return [];
    const week = addDays(all.today, 7);
    return all.projects.flatMap((p): Noticed[] => {
      if (p.over || p.resting) return [];
      const lines = all.kept(all.note(p.path)!, ahead);
      const found = known.flatMap((g) => { const at = lines.filter((l) => g.at.test(l.words)); return at.length && !at.some((l) => ASKING.test(l.words)) && !g.people.some((n) => isIn(n, p, all)) ? [{ g, at: at[0], all: at }] : []; });
      return found.slice(0, 2).map(({ g, at, all: every }): Noticed => {
        // Whoever there has been heard from last is the likeliest to know.
        const last = (n: SeenNote) => all.notes.reduce((d, x) => ((x.is === 'meeting' || x.is === 'letter') && x.day <= all.today && x.day > d && x.people.includes(n.title) ? x.day : d), '');
        const who = g.people.map((n) => ({ n, day: last(n) })).sort((a, b) => b.day.localeCompare(a.day) || a.n.title.localeCompare(b.n.title))[0].n;
        const first = firstName(who.title);
        const job = all.jobs.find((j) => j.path === p.path && every.some((l) => l.line === j.line) && !j.done);
        const near = !!job?.due && job.due <= week;
        const one = g.people.length === 1;
        return {
          key: `${p.path}\n${g.is}\n${g.name}`,
          words: g.is === 'role' && one ? `${p.name} counts on ${g.name}, and ${who.title} isn’t in it yet` : `${p.name} counts on ${g.name}, and nobody from there is in it yet`,
          say: `The plan says ${quote(at.words, 110)}.${g.is === 'role' && one ? '' : ` ${who.title} is ${one ? 'who you know' : 'the likeliest to ask'} there.`}`,
          here: { words: g.is === 'role' && one ? `It counts on ${g.name}, and ${who.title} isn’t in it yet` : `It counts on ${g.name}, and nobody from there is in it yet` },
          rank: near ? 0.6 : 0.45,
          on: near ? ['today', 'project'] : ['project'],
          about: [p.path, who.path],
          from: [{ path: p.path, line: at.line, title: p.name, words: at.words }, { path: who.path, title: who.title }],
          acts: [
            { is: 'letter', once: true, label: `Write to ${first}`, of: { who: who.title, subject: p.name, words: `Hi ${first},\n\nWe’re planning ${p.name}, and one part of it needs ${g.is === 'role' ? 'you' : g.name}: ${quote(at.words, 220)}.\n\nCould I take you through it before it goes any further?\n` } },
            { is: 'task', label: `Add “Ask ${first}”`, words: `Ask ${who.title} about ${quote(at.words, 80)}`, project: p.path },
          ],
        };
      });
    });
  },
};
