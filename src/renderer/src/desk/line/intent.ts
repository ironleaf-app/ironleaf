// What the line will do with the words in it, worked out as they are typed and said before Enter is pressed. Pure: the
// words, the time and what the vault holds go in; a ranked list of things to do comes out, the likeliest first.

import { parseDue } from '../../../../shared/capture';
import { nearName, saysIt } from '../../../../shared/plain-words';

export interface LineNote {
  path: string;
  title: string;
  /** Other names the note answers to. */
  aliases: readonly string[];
  /** The folder, as people read it ('' for the top). */
  folder: string;
  at: number;
  /** A file that isn't written in (a picture, a PDF): a note or a board by the same name comes first. */
  after?: boolean;
}
export interface LineCommand {
  id: string;
  name: string;
  keys?: string;
  /** Other words it is looked for by. */
  words?: string;
  /** Opens a place the line offers by its own name: listed only after ">". */
  place?: boolean;
}
export interface LinePlace {
  id: string;
  name: string;
  /** What else people call it ("trash" for Recently deleted). */
  aliases?: readonly string[];
  /** A folder of yours, and where it is: it gives way to a page or a note of the same name. */
  folder?: string;
  /** A part of a page, and which page: it gives way to a note found as well by the same words. */
  of?: string;
  /** What else a part is asked for by. Each counts only when it is all that is typed. */
  called?: readonly string[];
}
/** A setting: its name, where it is, and whether its own name has the words typed (or is them). */
export interface LineSetting {
  id: string;
  name: string;
  place: string;
  named: boolean;
  whole: boolean;
}
export interface LineContext {
  notes: readonly LineNote[];
  places: readonly LinePlace[];
  commands: readonly LineCommand[];
  tags: readonly string[];
  /** The settings some words find, best first. */
  settings?(words: string): readonly LineSetting[];
  /** Paths opened lately, newest first. */
  recent: readonly string[];
  now: Date;
  canEdit: boolean;
  /** An assistant is set up. */
  canAsk: boolean;
  /** The conversation is the sheet in front: plain words go to it. */
  talking?: boolean;
}

export type Intent =
  | { kind: 'open'; path: string; title: string; folder: string; at: number }
  /** `folder` and `of` are said beside it: where a folder is, or the page a part is on. */
  | { kind: 'go'; place: string; name: string; folder?: string; of?: string }
  | { kind: 'day'; iso: string; name: string }
  | { kind: 'tag'; tag: string }
  | { kind: 'do'; command: string; name: string; keys?: string }
  | { kind: 'set'; setting: string; name: string; place: string }
  /** `said` is the words as typed, less "remind me to": what is filed, so the date is read once, by the engine. */
  | { kind: 'task'; text: string; said: string; due: string | null; when: string }
  | { kind: 'ask'; text: string }
  | { kind: 'jot'; text: string }
  | { kind: 'find'; text: string }
  | { kind: 'new'; title: string };

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").toLowerCase().trim();
/** A note's file, or the way to it, without the ending every note has. */
const bare = (path: string) => fold(path).replaceAll('\\', '/').replace(/^\/+/, '').replace(/\.(md|markdown)$/, '');
const words = (s: string) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How well typed words match a name: 0 for not at all, 100 for the name itself. */
export function matchName(typed: string, name: string): number {
  const q = fold(typed);
  const n = fold(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.startsWith(q)) return 88 - Math.min(20, (n.length - q.length) / 3);
  const qs = words(typed);
  const ns = words(name);
  if (!qs.length || !ns.length) return 0;
  // Every word typed starts a word of the name; in the name's own order is better.
  let from = 0;
  let inOrder = true;
  let whole = 0;
  for (const w of qs) {
    let at = ns.findIndex((x, i) => i >= from && x.startsWith(w));
    if (at < 0) {
      at = ns.findIndex((x) => x.startsWith(w));
      if (at < 0) return n.includes(q) && q.length > 2 ? 42 : 0;
      inOrder = false;
    }
    if (ns[at] === w) whole++;
    from = at + 1;
  }
  return Math.min(86, 52 + (inOrder ? 12 : 0) + (whole / qs.length) * 12 + (qs.length / ns.length) * 10);
}

/** A command by its name, or by the other words it is looked for with, a little behind: either alone, or a word of each
 *  ("new whiteboard" for "New canvas from a template"). */
const matchCommand = (typed: string, c: LineCommand): number =>
  Math.max(matchName(typed, c.name), c.words ? Math.min(80, Math.max(matchName(typed, c.words), matchName(typed, `${c.name} ${c.words}`)) - 6) : 0);

const ASKS = /^(who|whose|what|when|where|why|how|which|is|are|was|were|did|does|do|can|could|should|would|will|has|have|summari[sz]e|draft|write|rewrite|compare|explain|list|show me|tell me|give me|find me|plan|prepare|suggest)\b/i;
/** What comes before a thing somebody wants done. */
const HOW = /^(?:how (?:do|can|would) (?:i|you|we)|can (?:i|you|we)|where (?:do i|can i|is|are)(?: the)?|i want to|let me)\s+/i;
const TASKS = /^(?:\[ ?\]|[-*] \[ ?\]|todo:?|to-?do:?|task:?|remind me (?:to|about)|remember to|don['’]t forget to|i need to|need to|we need to|must)\s+/i;
const VERBS = /^(call|ring|phone|email|text|message|send|reply|chase|follow up|book|buy|order|pay|invoice|quote|fix|finish|review|check|confirm|cancel|renew|return|collect|pick up|drop off|deliver|post|print|sign|submit|file|update|schedule|arrange|organise|organize|prepare|clean|replace|move|ask)\b/i;

/** "open the reading list", "show my tasks", "go to Meetings": what is named after it is what is looked for. */
const OPENING = /^(?:open|show|go to|goto|take me to|bring up|jump to)\s+(?:me\s+)?(?:(?:the|my|our)\s+)?(?=\S)/i;
export const nameIn = (typed: string): string => typed.replace(OPENING, '');

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayName = (iso: string, now = new Date()): string => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(Number(iso.slice(0, 4)) === now.getFullYear() ? {} : { year: 'numeric' }) });

/** "friday", "3 dec", "tomorrow", "2026-12-24", "today’s note": a day and nothing else. */
export function readDayOnly(text: string, now: Date): string | null {
  const t = text.trim().replace(/(?:['’]s)?\s+(?:daily\s+)?(?:note|page|diary)$/i, '');
  if (!t || t.length > 28 || !/\d|day|today|tonight|tomorrow|yesterday|week|month/i.test(t)) return null;
  // A whole week or month is no one day.
  if (/^(?:(?:this|next|last)\s+)?(?:week|month)$/i.test(t)) return null;
  if (/^yesterday$/i.test(t)) return isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const due = parseDue(`by ${t}`, now) ?? parseDue(t, now);
  if (!due) return null;
  // Nothing left over once the day is taken out.
  return due.rest.replace(/\bby\b/gi, '').trim() === '' || due.rest.trim().toLowerCase() === `by ${t}`.toLowerCase() ? due.iso : null;
}

/** A task starts with a capital, on the row and in the file: not a name that has its own way ("eBay", "dana@…"). */
const begun = (s: string): string => (/^[a-z]+(?=[\s,;:.!?]|$)/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function readTask(text: string, now: Date): Extract<Intent, { kind: 'task' }> {
  const bare = begun(text.replace(TASKS, '').trim());
  const due = parseDue(bare, now);
  const rest = due && due.rest && due.rest !== bare ? due.rest : bare;
  const said = begun(rest);
  return { kind: 'task', text: said, said: bare, due: due?.iso ?? null, when: due ? dayName(due.iso, now) : '' };
}

const MAX_OPEN = 6;

export function readLine(typed: string, ctx: LineContext): Intent[] {
  const text = typed.trim();
  const first = text[0];

  // Nothing typed yet: what was open lately.
  if (!text) {
    const byPath = new Map(ctx.notes.map((n) => [n.path, n]));
    return ctx.recent
      .map((p) => byPath.get(p))
      .filter((n): n is LineNote => !!n)
      .slice(0, 7)
      .map((n) => ({ kind: 'open', path: n.path, title: n.title, folder: n.folder, at: n.at }));
  }

  // A mark in front says what kind of thing is meant.
  if (first === '>' || first === '/') {
    const q = text.slice(1).trim();
    return ctx.commands
      .map((c) => ({ c, s: q ? matchCommand(q, c) : 1 }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.c.name.localeCompare(b.c.name))
      .slice(0, 12)
      .map(({ c }) => ({ kind: 'do', command: c.id, name: c.name, keys: c.keys }));
  }
  if (first === '#') {
    const q = text.slice(1).trim();
    return ctx.tags
      .filter((t) => !q || fold(t).includes(fold(q)))
      .slice(0, 10)
      .map((tag) => ({ kind: 'tag', tag }));
  }
  if (first === '?') return ctx.canAsk ? [{ kind: 'ask', text: text.slice(1).trim() || text }, { kind: 'find', text: text.slice(1).trim() }] : [{ kind: 'find', text: text.slice(1).trim() }];

  const count = words(text).length;
  const lines = text.includes('\n');
  const named = lines ? text : nameIn(text);
  const opening = named !== text;
  const match = (name: string) => Math.max(matchName(text, name), opening ? matchName(named, name) : 0);
  // A title that itself starts with such a word ("Open the cafe") beats the note its other words name.
  const whole = opening ? fold(text) : '';
  // A file by its own name, or by the way to it, as other programs write it: "Kickoff.md", "Work/Kickoff".
  const file = !lines && /\.\w{2,8}$|[/\\]/.test(named) ? bare(named) : '';
  const isFile = (path: string) => (bare(path) === file ? 100 : bare(path).endsWith(`/${file}`) ? 96 : 0);
  const asked = /\?$/.test(text) || (ASKS.test(text) && count >= 3);
  const marked = TASKS.test(text);

  const opens = lines
    ? []
    : ctx.notes
        .map((n) => {
          const name = Math.max(match(n.title), ...n.aliases.map((a) => match(a) - 3), file ? isFile(n.path) : 0);
          const lately = ctx.recent.indexOf(n.path);
          return { n, s: name && name + (lately >= 0 ? Math.max(0, 5 - lately / 2) : 0) - (n.after ? 8 : 0) + (whole && fold(n.title) === whole ? 6 : 0) };
        })
        .filter((x) => x.s >= 42)
        .sort((a, b) => b.s - a.s || b.n.at - a.n.at);
  /** What a place is called besides its name: from the fourth letter, so that a note's first few still find the note. */
  const aliased = (p: LinePlace) => Math.max(0, ...(p.aliases ?? []).map((a) => (text.length > 3 || fold(a) === fold(named) ? match(a) - 3 : 0)));
  /** A part goes by its own name as it is typed, behind a page, or by something it is called, whole ("what's late?"). */
  const bareWords = fold(named).replace(/[\s?!.]+$/, '');
  const ofPage = (p: LinePlace) => {
    const name = match(p.name);
    return name === 100 ? 100 : Math.max(name - 6, (p.called ?? []).some((c) => fold(c) === bareWords) ? 97 : 0);
  };
  const places = lines ? [] : ctx.places.map((p) => ({ p, s: p.of ? ofPage(p) : Math.max(match(p.name) - (p.folder ? 3 : 0), aliased(p)) })).filter((x) => x.s >= 70).sort((a, b) => b.s - a.s);
  // Past six words it is a sentence, unless it is what a command is called.
  const dos = lines ? [] : ctx.commands.filter((c) => !c.place && (count <= 6 || fold(c.name).startsWith(fold(text)))).map((c) => ({ c, s: matchCommand(text, c) })).filter((x) => x.s >= 62).sort((a, b) => b.s - a.s).slice(0, 3);
  const day = lines ? null : readDayOnly(text, ctx.now);
  // "Make text bigger", "how do I centre this": a command by what it does, in anybody's words (9.0).
  if (!lines && !dos.length && count > 1 && count < 9 && !marked && !day)
    dos.push(...ctx.commands.filter((c) => !c.place).map((c) => ({ c, s: saysIt(text.replace(HOW, ''), { name: c.name, keywords: c.words }) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, 3).map(({ c, s }) => ({ c, s: 40 + s * 20 })));
  // A slip of the finger still finds the name, when nothing goes by the letters as they are.
  if (!lines && !opens.length && !places.length && !dos.length && !day && !asked && !marked && text.length > 3 && count < 6) {
    opens.push(...ctx.notes.map((n) => ({ n, s: Math.max(nearName(named, n.title), ...n.aliases.map((a) => nearName(named, a))) })).filter((x) => x.s > 0.3).sort((a, b) => b.s - a.s || b.n.at - a.n.at).slice(0, 4).map(({ n, s }) => ({ n, s: 42 + s * 20 })));
    places.push(...ctx.places.filter((p) => !p.of).map((p) => ({ p, s: Math.max(nearName(named, p.name), ...(p.aliases ?? []).map((a) => nearName(named, a))) })).filter((x) => x.s > 0.3).sort((a, b) => b.s - a.s).slice(0, 2).map(({ p, s }) => ({ p, s: 42 + s * 20 })));
  }
  const sets = lines || asked || marked || count > 5 ? [] : (ctx.settings?.(named) ?? []);

  const task = readTask(text, ctx.now);
  const best = opens[0]?.s ?? 0;
  const soundsLikeTask = marked || (!asked && !day && count >= 2 && best < 80 && (VERBS.test(text) || (!!task.due && count >= 3)));

  const goTo = ({ p }: (typeof places)[number]): Intent => ({ kind: 'go', place: p.id, name: p.name, ...(p.folder ? { folder: p.folder } : {}), ...(p.of ? { of: p.of } : {}) });
  // A folder, or a part of a page, comes after the note or the board that has its name.
  const second = places.slice(0, 3).filter((x) => (x.p.folder || x.p.of) && x.s <= best);
  const firsts = places.slice(0, 3).filter((x) => !second.includes(x));
  const go: Intent[] = firsts.map(goTo);
  const open: Intent[] = opens.slice(0, MAX_OPEN).map(({ n }) => ({ kind: 'open', path: n.path, title: n.title, folder: n.folder, at: n.at }));
  open.splice(1, 0, ...second.map(goTo));
  const run: Intent[] = dos.map(({ c }) => ({ kind: 'do', command: c.id, name: c.name, keys: c.keys }));
  const goDay: Intent[] = day ? [{ kind: 'day', iso: day, name: dayName(day, ctx.now) }] : [];
  const ask: Intent[] = ctx.canAsk ? [{ kind: 'ask', text }] : [];
  const find: Intent[] = [{ kind: 'find', text: named }];
  const add: Intent[] = ctx.canEdit && !day ? [task] : [];
  const jot: Intent[] = ctx.canEdit ? [{ kind: 'jot', text }] : [];
  const make: Intent[] = ctx.canEdit && !lines && !opening && text.length <= 120 && best < 100 ? [{ kind: 'new', title: text.replace(/\.(md|markdown)$/i, '') || text }] : [];

  if (ctx.talking && !marked) return [...ask, ...open.slice(0, 3), ...find, ...add, ...jot];
  if (marked) return [...add, ...jot, ...ask, ...find];
  // A place or a command said by its whole name is what is meant, whatever else it sounds like ("Write as a book",
  // "Plan my day", "Finish the day").
  /** A question that is, word for word, what a page goes by ("Where was I?"). */
  const goesBy = asked && firsts[0]?.p.aliases?.some((name) => fold(name) === bareWords);
  const said = goesBy ? go.slice(0, 1) : (firsts[0]?.s ?? 0) >= (opening ? 84 : firsts[0]?.p.of ? 97 : 100) ? go.slice(0, 1) : dos[0]?.s === 100 ? run.slice(0, 1) : opening && best >= 88 ? open.slice(0, 1) : [];
  // A note's own name, whole, is that note, though it starts as an ask does ("List catch-up", "Plan for June").
  // Three words or more that begin what a command is called are that command so far, though they begin as a question does
  // ("What went well", for "What went well this week").
  const begun = asked && count > 2 && !/\?$/.test(text) && !!dos[0] && fold(dos[0].c.name).startsWith(fold(text));
  const titled = !said.length && !/\?$/.test(text) && !!opens[0] && fold(opens[0].n.title) === fold(text) ? open.slice(0, 1) : !said.length && begun ? run.slice(0, 1) : said;
  if (asked) return [...titled, ...ask, ...run.filter((i) => i !== titled[0]), ...open.slice(0, 4).filter((i) => i !== titled[0]), ...find, ...jot, ...add];
  if (lines) return [...jot, ...ask, ...add];
  // A place or a command said by its whole name beats a note that merely starts with it.
  const sure: Intent[] = [];
  const rest: Intent[] = [];
  for (const [list, score] of [[go, firsts[0]?.s ?? 0], [goDay, day ? 90 : 0], [open, best], [run, dos[0]?.s ?? 0]] as const) {
    if (score >= 86) sure.push(...list);
    else rest.push(...list);
  }
  // A setting by its own name; by the other words for it only when nothing else goes by them, and they are words by now.
  const set: Intent[] = sets.filter((x) => !places.some((p) => !p.p.of && p.p.name === x.name) && (x.named || (named.length > 3 && !(sure.length + rest.length)))).slice(0, 3).map((x) => ({ kind: 'set', setting: x.id, name: x.name, place: x.place }));
  if (sets[0]?.whole && set.length) sure.push(...set.splice(0, 1));
  if (soundsLikeTask) return [...said, ...add, ...[...sure, ...rest].filter((i) => i !== said[0]), ...jot, ...ask, ...find, ...make];
  if (!sure.length && !rest.length && count >= 7) return [...jot, ...ask, ...find, ...add];
  return [...sure, ...rest, ...set, ...find, ...make, ...(count >= 2 ? ask : []), ...(count >= 2 ? jot : []), ...(count >= 2 ? add : [])];
}

/** What Enter does, in the words the line shows. */
export function intentWords(i: Intent): { does: string; what: string; aside?: string } {
  switch (i.kind) {
    case 'open': return { does: 'Open', what: i.title, aside: i.folder };
    case 'go': return { does: 'Go to', what: i.name, aside: i.of ?? i.folder };
    case 'day': return { does: 'Go to', what: i.name };
    case 'tag': return { does: 'Open', what: `#${i.tag}` };
    case 'do': return { does: 'Do', what: i.name, aside: i.keys };
    case 'set': return { does: 'Change', what: i.name, aside: i.place };
    case 'task': return { does: 'Add a task', what: i.text, aside: i.when ? `for ${i.when}` : 'no date' };
    case 'ask': return { does: 'Ask', what: i.text };
    case 'jot': return { does: 'Write in today’s note', what: i.text };
    case 'find': return { does: 'Find every mention of', what: i.text };
    case 'new': return { does: 'Start a note called', what: i.title };
  }
}
