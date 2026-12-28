// SPDX-License-Identifier: AGPL-3.0-or-later
// What an AI is asked about how a page is arranged, and what is taken from its answer. It answers with steps, the same
// ones a person takes by hand: move this, call that something else, make this list a table, write this part again. The
// steps are carried out here, on the words as they are written, so nothing passes through the AI that it wasn't asked to
// change. A number the page doesn't hold is left out. Pure.

import { daysWithin, strangers } from '../facts-said';
import { jsonIn, known, numbersIn } from '../press/ask';
import { READY_PARTS } from './catalog';
import { bitsOf, wordsOfPile, type BitsAs, type Pile } from './bits';
import { based, boldHeads, draftText, take, type Around, type Draft, type Step } from './draft';
import { lookOver } from './look';
import { holds, partLines } from './page';
import { saidStep } from './said';
import { turnsOf, type Shape } from './turn';
import { WHOLES } from './whole';

/** How a day is written on a task, for the AI to write one the same way. */
const DAY_AS = '2027-02-03';

export const mouldSystem = (): string => `You rearrange somebody's page. The page is made of parts; each has an id, a heading and what is under it, and every sentence, point and table on it has a number like [12]. You say what to do as a list of steps, and software carries them out on the words as they are written. You never copy words you were not asked to change: you name them by number.

You answer with one JSON object and nothing else:
{"say": "one plain sentence to the person about what you did", "steps": [ ... ]}

The steps, done in order:
- {"op":"sort","into":[{"title":"What we need","take":[3,4,9]},{"title":"To do","take":[12,13],"as":"tasks"}]}   puts numbered words under headings, in the order you give them, wherever on the page they stand now. "as" makes them a list: "bullets", "tasks" (tick-boxes) or "steps" (numbered); leave it out to keep them as they are. A heading the page already has can be named, and what is there stays. Only one "sort", and it comes first.
- {"op":"move","id":"cost","before":"plan"}   before null puts it last
- {"op":"rename","id":"cost","title":"What it costs"}
- {"op":"turn","id":"cost","to":"table"}   only a shape listed for that part
- {"op":"new","title":"Heading","text":"Markdown under it","before":"cost","instead":[5,6,7]}   words you were asked to write. before "first" puts it at the start, null at the end. "instead" names the numbered words it says again, which come off the page so that nothing is there twice; [] when it says none again
- {"op":"write","id":"cost","text":"the Markdown that goes under this heading instead"}
- {"op":"add","part":"risks","before":null}   an EMPTY ready part for the person to fill in, only when they ask for one: ${READY_PARTS.map((p) => p.id).join(', ')}
- {"op":"under","id":"cost"}   makes it a smaller section inside the part before it
- {"op":"apart","id":"cost"}   makes its smaller sections parts of their own
- {"op":"join","id":"cost-2","to":"cost"}   puts what is under one heading at the end of another part
- {"op":"heads","id":"top"}   makes lines in bold that stand in for headings real ones; only when the page has such lines
- {"op":"tidy","id":"cost","what":"long"}   breaks a very long paragraph into short ones, not a word changed; "blank" takes out empty points
- {"op":"own","id":"cost","project":false}   makes it a note of its own (or a project), with a link left behind
- {"op":"drop","id":"cost"}   takes it off the page, into the bin
- {"op":"whole","to":"project"}   sets the whole page out as one of: ${WHOLES.map((w) => `${w.id} (${w.say.toLowerCase()})`).join('; ')}
After "sort" and "new", a part's id is its heading.

What people ask for, and what does it:
- "Make sense of this", "tidy this up", "sort this out", "more cohesive", "fix the headings", on a page whose words are in one lump: one "sort". (A page that already has a heading for each thing needs no steps.) Put together what is about the same thing, wherever it was, under 3 to 7 short plain headings that say what is there ("What it costs", "Still to decide"), in the order a reader needs it. Take every number. Things to be done go in the last heading, as tasks.
- "A checklist", "steps to follow": "sort" what is done in order as "tasks" or "steps", a heading for each stretch of the work; what explains or warns stays as it is under its own heading.
- "Turn it into a project" (or a plan, a report, a decision, meeting notes): first "sort" its words under the headings such a page has (for a project: Summary, What’s next, Key dates, Budget, People, Risks and issues, Decisions), using only the headings there are words for, then "whole". When its headings already say that, "whole" alone.
- "Shorter", "write this up", "make it read well": a "new" for each heading the finished page should have (for an incident: Summary, What happened, Why, What’s next), written in full sentences from what the page says, each with "instead" naming every number it covers, so that all the old words are covered. Keep every time, name and figure. What happened in order stays in one piece, as a table of times. To shorten one part, "write" it.
- "Pull out the tasks": "new" with the title What’s next and one line a task, such as "- [ ] Book the inspection — Tom 📅 ${DAY_AS}": who, then the day, each left off when the page does not say it. A tick-box is something to do, never a remark or an explanation.
- "Compare", "one table": "new" with a Markdown table made from what the page says, a row for each thing, short words in the cells, an empty cell where the page does not say, and "instead" naming every line whose facts are all in the table.
- "Make X its own note", when X is not a part yet: "sort" those numbers under a heading, then "own" with that heading.

Rules, checked by software:
- Use "sort", "move" and "turn" before writing. When you do write, keep every fact, name, date, link, tick-box and number that was there unless they asked for less.
- Never add a number, name, date or fact that is not on the page, and never decide something the page leaves open. Where something is not known, leave it out or leave its cell empty.
- Never "drop" a part unless the person asked for things to be taken away.
- Do what was asked and no more. If the page already is what they ask for, answer with no steps and say so.
How to write: the page's own language and spelling, plain words, short sentences, no slogans, no exclamation marks. "say" tells only what your steps do.`;

const cut = (s: string, most: number): string => (s.length > most ? `${s.slice(0, most)}\n(${s.length - most} more characters)` : s);
/** The page as the AI reads it: each part with the id it is spoken of by, and the shapes it can take. */
export function pageOutline(d: Draft): string {
  const { page } = d;
  const each = Math.max(700, Math.floor(80_000 / Math.max(1, page.parts.length + 1)));
  const shapes = (lines: readonly string[]) => turnsOf(lines).map((t) => t.to).join(', ');
  const bits = bitsOf(page);
  const own = (part: string) => cut(bits.filter((b) => b.part === part).map((b) => `[${b.n}] ${b.lines.join('\n')}`).join('\n'), each);
  const top = own('top');
  const seen = lookOver(page).slice(0, 12);
  return [
    `The page: ${d.title}`,
    page.front.filter((l) => /^[\w-]+:/.test(l)).length ? `Its properties: ${page.front.filter((l) => /^[\w-]+:/.test(l)).join('; ').slice(0, 600)}` : '',
    top ? `\n[id top] (before the first heading; it can be written again, turned or sorted, not moved or renamed)\n${top}` : '',
    ...page.parts.map((p) => `\n[id ${p.id}] ${p.title} (${holds(p.body)}${shapes(p.body) ? `; can be turned into: ${shapes(p.body)}` : ''})\n${own(p.id)}`),
    seen.length ? `\nA look over it found: ${seen.map((f) => f.say).join('; ')}. Put these right only when that is what is asked for.` : '',
  ].filter(Boolean).join('\n');
}
export const mouldAsk = (words: string): string => `The person asks: ${words.trim().slice(0, 2000)}`;

export interface Told {
  draft: Draft;
  say: string;
  /** The steps that were taken. */
  steps: Step[];
  /** How many could not be, or said something the page doesn't. */
  dropped: number;
  /** Why not, for the one who gave them. */
  why: string[];
}

/** The answer carried out on the page. Null when it can't be read. `asked`: the person's words, whose numbers are theirs
 *  to use; null when what is written has already been answered for elsewhere (the assistant's own rules). */
export function readSteps(text: string, was: Draft, on: Around, asked: string | null = ''): Told | null {
  const a = jsonIn(text);
  if (!a || !Array.isArray(a.steps)) return null;
  const pool = [...numbersIn(`${draftText(was)}\n${asked}\n${on.today}`), ...daysWithin(draftText(was))];
  const lines = draftText(was).split('\n').length;
  // Counting what is there is not a new fact; anything else it says in figures has to be on the page.
  const held = `${draftText(was)}\n${was.title}\n${asked}`;
  const fair = (s: string) => asked === null || (!strangers(s, held).length && numbersIn(s.replace(/^\s*\d+[.)]\s/gm, '')).every((n) => known(n, pool) || (Number.isInteger(n) && n <= Math.min(12, lines))));
  const text0 = draftText(was);
  const numbered = bitsOf(was.page);
  const count = numbered.length;
  /** Where "first" was when it was first said, so three things put first stand in the order they were given. */
  let front: string | null | undefined;
  const instead = (r: Record<string, unknown>): string[] => wordsOfPile(numbered, (Array.isArray(r.instead) ? r.instead : []).map(Number));
  let draft = was;
  const why: string[] = [];
  const steps: Step[] = [];
  const idOf = (v: unknown): string | null => {
    const s = String(v ?? '').trim();
    if (s === 'top' || draft.page.parts.some((p) => p.id === s)) return s;
    return draft.page.parts.find((p) => p.title.toLowerCase() === s.toLowerCase())?.id ?? null;
  };
  const bodyOf = (id: string) => (id === 'top' ? draft.page.top : draft.page.parts.find((p) => p.id === id)?.body ?? []);
  const strange = (s: string) => [...strangers(s, held), ...new Set(numbersIn(s.replace(/^\s*\d+[.)]\s/gm, '')).filter((n) => !fair(String(n))))].join(', ');
  // Sorting speaks of the page as it was numbered, so it is done before anything moves.
  const given = (a.steps.slice(0, 60) as unknown[]).map((raw) => (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>);
  const inOrder = [...given.filter((r) => r.op === 'sort').slice(0, 1), ...given.filter((r) => r.op !== 'sort')];
  for (const r of inOrder) {
    const id = idOf(r.id);
    const first = r.before === 'first' || r.before === 'top';
    if (first && (front === undefined || (front !== null && !draft.page.parts.some((p) => p.id === front)))) front = draft.page.parts[0]?.id ?? null;
    const before = first ? (front ?? null) : r.before === null || r.before === undefined ? null : idOf(r.before);
    // The numbers it was given to speak of the words by are not part of what it writes.
    const say = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]*(?<![\]\w!])\[(\d{1,4})\](?![(\[:])/g, (m, n: string) => (Number(n) <= count && !text0.includes(`[${n}]`) ? '' : m)).slice(0, most) : '');
    const op = String(r.op);
    const no = (words: string): null => (why.push(`${op}: ${words}`), null);
    const step = ((): Step | null => {
      if ('id' in r && !id) return no(`there is no part "${String(r.id).slice(0, 60)}"; the parts are ${draft.page.parts.map((p) => p.id).join(', ') || 'none, the page has no headings: use "sort" to give it some'}`);
      if (id === 'top' && ['move', 'rename', 'under', 'apart', 'join', 'own', 'drop'].includes(op)) return no('what stands before the first heading can’t be moved or named; "sort" its numbers under a heading first');
      switch (op) {
        case 'sort': {
          const into = (Array.isArray(r.into) ? r.into : []).flatMap((p: unknown): Pile[] => {
            const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
            const title = say(o.title, 120).trim();
            const nums = (Array.isArray(o.take) ? o.take : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
            const as = ['bullets', 'tasks', 'steps'].includes(String(o.as)) ? (o.as as BitsAs) : undefined;
            return title && nums.length && fair(title) ? [{ title, take: nums, ...(as ? { as } : {}) }] : [];
          });
          return into.length ? { op: 'sort', into } : no('give headings, each with the numbers that go under it');
        }
        case 'move': return id ? { op: 'move', id, before } : null;
        case 'rename': return id && fair(say(r.title, 120)) ? { op: 'rename', id, title: say(r.title, 120).replace(/^#+\s*/, '') } : no(`the page doesn’t hold ${strange(say(r.title, 120))}`);
        case 'turn': return id ? (turnsOf(bodyOf(id)).some((t) => t.to === r.to) ? { op: 'turn', id, to: String(r.to) as Shape } : no(`"${id}" can only be turned into ${turnsOf(bodyOf(id)).map((t) => t.to).join(', ') || 'nothing else'}`)) : null;
        case 'add': return { op: 'add', part: String(r.part), before };
        case 'new': return fair(`${say(r.title, 120)}\n${say(r.text, 20_000)}`) ? { op: 'new', title: say(r.title, 120).replace(/^#+\s*/, ''), text: say(r.text, 20_000), before, ...(instead(r).length ? { instead: instead(r) } : {}) } : no(`the page doesn’t hold ${strange(`${say(r.title, 120)}\n${say(r.text, 20_000)}`)}; use only its own facts`);
        case 'write': {
          const text = say(r.text, 40_000);
          if (!id || !text.trim()) return no('give the words');
          return fair(text) ? { op: 'write', id, text: text.replace(new RegExp(`^\\s*#{1,6}\\s+${(draft.page.parts.find((p) => p.id === id)?.title ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n`), '') } : no(`the page doesn’t hold ${strange(text)}; use only its own facts`);
        }
        case 'under': return id ? { op: 'under', id } : null;
        case 'apart': return id ? { op: 'apart', id } : null;
        case 'join': {
          const to = idOf(r.to);
          return id && to ? { op: 'join', id, to } : no(`there is no part "${String(r.to).slice(0, 60)}"`);
        }
        case 'heads': return id ? (boldHeads(bodyOf(id)).length ? { op: 'heads', id } : no(`"${id}" has no lines in bold to make headings of; "sort" its numbers under headings instead`)) : null;
        case 'tidy': return id ? { op: 'tidy', id, what: r.what === 'blank' ? 'blank' : 'long' } : null;
        case 'own': return id ? { op: 'own', id, project: r.project === true } : null;
        case 'drop': return id ? { op: 'drop', id } : null;
        case 'whole': return { op: 'whole', to: String(r.to) };
        default: return no('there is no such step');
      }
    })();
    if (!step) continue;
    const next = take(draft, step, on);
    if (!next) no(op === 'tidy' ? `nothing in "${id}" is that long; "sort" gives a page headings` : op === 'sort' ? 'none of those numbers are on the page' : 'it would change nothing here');
    else {
      steps.push(based(draft, step));
      draft = next;
    }
  }
  const dropped = why.length;
  const names = new Map([...was.page.parts, ...draft.page.parts].map((p) => [p.id, p.title]));
  const did = steps.map((s) => saidStep(s, (id) => names.get(id) ?? (id === 'top' ? 'the opening' : id)));
  // What it says it did is taken only when all of it was done; else what was is said here.
  const its = typeof a.say === 'string' ? a.say.replace(/\s*[\u2014\u2013]\s*(?=\D)/g, ', ').replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  const own = did.length ? `${did.slice(0, 4).join('; ').replace(/^./u, (c) => c.toLocaleUpperCase())}${did.length > 4 ? `; and ${did.length - 4} more` : ''}.` : 'What it wanted to do couldn’t be done on this page, so nothing was changed.';
  return { draft, say: dropped ? own : its, steps, dropped, why };
}

/** Asked, and asked once more when some of the answer couldn't be done, with why. The better of the two answers, or null
 *  when neither can be read. */
export async function askSteps<T extends { text: string }>(turn: (more: string) => Promise<T>, was: Draft, on: Around, asked: string): Promise<(T & { told: Told }) | null> {
  const first = await turn('');
  const a = readSteps(first.text, was, on, asked);
  if (a && !a.dropped) return { ...first, told: a };
  const second = await turn(a ? `\n\nYou answered this before, and these steps couldn’t be taken:\n${a.why.slice(0, 8).map((w) => `- ${w}`).join('\n')}\nNothing has been changed yet. Give the whole answer again, doing what was asked another way where you have to.` : '\n\nYour last answer could not be used. Answer with the JSON object only: no words before or after it.');
  const b = readSteps(second.text, was, on, asked);
  if (!a || !b) return a ? { ...first, told: a } : b ? { ...second, told: b } : null;
  const good = (t: Told) => (t.steps.length ? 100 : t.dropped ? 0 : 50) - t.dropped;
  return good(b) >= good(a) ? { ...second, told: b } : { ...first, told: a };
}

/** A part as it reads to somebody, for a list of what changed. */
export const partText = (d: Draft, id: string): string => {
  const p = d.page.parts.find((x) => x.id === id);
  return p ? partLines(p).join('\n').trim() : '';
};
