// SPDX-License-Identifier: AGPL-3.0-or-later
// What an AI is asked about how a page is arranged, and what is taken from its answer. It answers with steps, the same
// ones a person takes by hand: move this, call that something else, make this list a table, write this part again. The
// steps are carried out here, on the words as they are written, so nothing passes through the AI that it wasn't asked to
// change. A number the page doesn't hold is left out. Pure.

import { jsonIn, known, numbersIn } from '../press/ask';
import { READY_PARTS } from './catalog';
import { based, draftText, take, type Around, type Draft, type Step } from './draft';
import { lookOver } from './look';
import { holds, partLines } from './page';
import { turnsOf, type Shape } from './turn';
import { WHOLES } from './whole';

export const mouldSystem = (): string => `You rearrange somebody's page. The page is made of parts; each has an id, a heading and what is under it. You say what to do as a list of steps, and software carries them out on the words as they are written. You never copy words you were not asked to change.

You answer with one JSON object and nothing else:
{"say": "one plain sentence to the person about what you did", "steps": [ ... ]}

The steps, done in order:
- {"op":"move","id":"cost","before":"plan"}   before null puts it last
- {"op":"rename","id":"cost","title":"What it costs"}
- {"op":"turn","id":"cost","to":"table"}   only a shape listed for that part
- {"op":"add","part":"risks","before":null}   a ready part: ${READY_PARTS.map((p) => p.id).join(', ')}
- {"op":"new","title":"Heading","text":"Markdown under it","before":"cost"}
- {"op":"write","id":"cost","text":"the Markdown that goes under this heading instead"}
- {"op":"under","id":"cost"}   makes it a smaller section inside the part before it
- {"op":"apart","id":"cost"}   makes its smaller sections parts of their own
- {"op":"join","id":"cost-2","to":"cost"}   puts what is under one heading at the end of another part
- {"op":"heads","id":"top"}   makes the bold lines that stand in for headings real ones
- {"op":"tidy","id":"cost","what":"long"}   breaks a very long paragraph into short ones, not a word changed; "blank" takes out empty points
- {"op":"own","id":"cost","project":false}   makes it a note of its own (or a project), with a link left behind
- {"op":"drop","id":"cost"}   takes it off the page, into the bin
- {"op":"whole","to":"project"}   makes the whole page one of: ${WHOLES.map((w) => `${w.id} (${w.say.toLowerCase()})`).join('; ')}

Rules, checked by software:
- Prefer moving, renaming and turning to writing. Use "write" only for words the person asked to be written or changed, and keep every fact, name, date, link, tick-box and number that was there unless they asked for less.
- Never add a number, name, date or fact that is not on the page. Where something is not known, leave it out or put an empty tick-box or table row for it.
- Never "drop" a part unless the person asked for things to be taken away.
- Do what was asked and no more. If the page already is what they ask for, answer with no steps and say so.
How to write: the page's own language and spelling, plain words, short sentences, no slogans, no exclamation marks.`;

const cut = (s: string, most: number): string => (s.length > most ? `${s.slice(0, most)}\n(${s.length - most} more characters)` : s);
/** The page as the AI reads it: each part with the id it is spoken of by, and the shapes it can take. */
export function pageOutline(d: Draft): string {
  const { page } = d;
  const each = Math.max(700, Math.floor(80_000 / Math.max(1, page.parts.length + 1)));
  const shapes = (lines: readonly string[]) => turnsOf(lines).map((t) => t.to).join(', ');
  const top = page.top.join('\n').trim();
  const seen = lookOver(page).slice(0, 12);
  return [
    `The page: ${d.title}`,
    page.front.filter((l) => /^[\w-]+:/.test(l)).length ? `Its properties: ${page.front.filter((l) => /^[\w-]+:/.test(l)).join('; ').slice(0, 600)}` : '',
    top ? `\n[id top] (before the first heading; it can be written again or turned, not moved)\n${cut(top, each)}` : '',
    ...page.parts.map((p) => `\n[id ${p.id}] ${p.title} (${holds(p.body)}${shapes(p.body) ? `; can be turned into: ${shapes(p.body)}` : ''})\n${cut(p.body.join('\n').trim(), each)}`),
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
}

/** The answer carried out on the page. Null when it can't be read. `asked`: the person's words, whose numbers are theirs
 *  to use; null when what is written has already been answered for elsewhere (the assistant's own rules). */
export function readSteps(text: string, was: Draft, on: Around, asked: string | null = ''): Told | null {
  const a = jsonIn(text);
  if (!a || !Array.isArray(a.steps)) return null;
  const pool = numbersIn(`${draftText(was)}\n${asked}\n${on.today}`);
  const lines = draftText(was).split('\n').length;
  // Counting what is there is not a new fact; anything else it says in figures has to be on the page.
  const fair = (s: string) => asked === null || numbersIn(s.replace(/^\s*\d+[.)]\s/gm, '')).every((n) => known(n, pool) || (Number.isInteger(n) && n <= Math.min(12, lines)));
  let draft = was;
  let dropped = 0;
  const steps: Step[] = [];
  const idOf = (v: unknown): string | null => {
    const s = String(v ?? '').trim();
    if (s === 'top' || draft.page.parts.some((p) => p.id === s)) return s;
    return draft.page.parts.find((p) => p.title.toLowerCase() === s.toLowerCase())?.id ?? null;
  };
  for (const raw of a.steps.slice(0, 60) as unknown[]) {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const id = idOf(r.id);
    const before = r.before === null || r.before === undefined ? null : idOf(r.before);
    const say = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\r/g, '').slice(0, most) : '');
    const step = ((): Step | null => {
      switch (r.op) {
        case 'move': return id ? { op: 'move', id, before } : null;
        case 'rename': return id && fair(say(r.title, 120)) ? { op: 'rename', id, title: say(r.title, 120).replace(/^#+\s*/, '') } : null;
        case 'turn': return id ? { op: 'turn', id, to: String(r.to) as Shape } : null;
        case 'add': return { op: 'add', part: String(r.part), before };
        case 'new': return fair(`${say(r.title, 120)} ${say(r.text, 20_000)}`) ? { op: 'new', title: say(r.title, 120).replace(/^#+\s*/, ''), text: say(r.text, 20_000), before } : null;
        case 'write': return id && fair(say(r.text, 40_000)) && say(r.text, 40_000).trim() ? { op: 'write', id, text: say(r.text, 40_000).replace(new RegExp(`^\\s*#{1,6}\\s+${(draft.page.parts.find((p) => p.id === id)?.title ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n`), '') } : null;
        case 'under': return id ? { op: 'under', id } : null;
        case 'apart': return id ? { op: 'apart', id } : null;
        case 'join': {
          const to = idOf(r.to);
          return id && to ? { op: 'join', id, to } : null;
        }
        case 'heads': return id ? { op: 'heads', id } : null;
        case 'tidy': return id ? { op: 'tidy', id, what: r.what === 'blank' ? 'blank' : 'long' } : null;
        case 'own': return id ? { op: 'own', id, project: r.project === true } : null;
        case 'drop': return id ? { op: 'drop', id } : null;
        case 'whole': return { op: 'whole', to: String(r.to) };
        default: return null;
      }
    })();
    const legal = step?.op !== 'turn' || turnsOf(step.id === 'top' ? draft.page.top : draft.page.parts.find((p) => p.id === step.id)?.body ?? []).some((t) => t.to === step.to);
    const next = step && legal ? take(draft, step, on) : null;
    if (!next || !step) dropped++;
    else {
      steps.push(based(draft, step));
      draft = next;
    }
  }
  return { draft, say: typeof a.say === 'string' ? a.say.replace(/\s*[\u2014\u2013]\s*(?=\D)/g, ', ').replace(/\s+/g, ' ').trim().slice(0, 300) : '', steps, dropped };
}

/** A part as it reads to somebody, for a list of what changed. */
export const partText = (d: Draft, id: string): string => {
  const p = d.page.parts.find((x) => x.id === id);
  return p ? partLines(p).join('\n').trim() : '';
};
