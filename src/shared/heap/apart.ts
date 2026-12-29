// A heap of words from outside, taken apart into what it holds: what it asks, the days still to come, the amounts, and
// whoever's number or address it brings. Each is one of the lines "Empty your head" puts away, with the sentence it came
// from. Nothing is written from here. Pure; tests/find-more.test.mjs.

import { isoDay } from '../days';
import { daysSaid } from '../carry/written';
import { senderAddress, senderName, splitAddresses } from '../email-file';
import type { HeadContext, HeadItem, HeadPlace } from '../head/sort';
import { whenIn } from '../head/when';
import { dateOf } from '../hub';
import { suggestFiling } from '../inbox';
import { promisesIn } from '../promised';
import { bareWords } from '../plain-text';
import { inWords, upper } from '../noticed/say';
import { joinNames } from '../words';
import { asksIn } from './asks';
import { heapOf, type Heap, type Said } from './what';

export type PieceIs = 'ask' | 'day' | 'amount' | 'who';
export interface Piece {
  id: number;
  is: PieceIs;
  /** As "Empty your head" writes it. */
  item: HeadItem;
  /** The sentence it came from, and who said it. */
  said: string;
  who: string;
  /** Said yes to before anybody looks: a thing to do, or a day to come. */
  on: boolean;
}
export interface Apart {
  is: Heap['is'];
  from: string;
  subject: string;
  pieces: Piece[];
}
export interface ApartOf extends HeadContext {
  me: string | null;
  /** The project of the note it was put in. */
  project?: HeadPlace;
  /** What each person's card says already, addresses and numbers without their gaps. */
  has?: ReadonlyMap<string, string>;
  /** The whole of it stands in a note already, so only what is to be done is worth writing again. */
  kept: boolean;
}

const MONEY = /(?<![\p{L}\d])(?:(?:A|AU|NZ|US)?\$|£|€|AUD\s?|NZD\s?)\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?(?:k|m|million|grand)\b)?(?:\s*(?:\+|plus|inc(?:l|luding)?\.?|ex(?:cl)?\.?)\s*GST)?(?:\s*(?:\/|per |an? |each\b)\s*(?:head|person|hour|hr|day|week|wk|month|mth|year|metre|m2|m|litre|kilo|kg|night|seat|unit|item)?\b)?/giu;
const PHONE = /(?<![\d$.,/-])(?:\+?61[\s-]?|\(?0)\d(?:\)?[\s-]?\d){7,9}(?![\d/-])/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const NAME = /\p{Lu}[\p{L}’'-]+(?:\s+(?:(?:de|van|von|da|di|le)\s+)?\p{Lu}[\p{L}’'-]+){1,3}/gu;
const GONE = /\b(?:since|was|were|had|last|ago|paid on|sent on|dated|invoice date|received|started|began|yesterday)\b/i;
const NO_NAME = /^(?:Kind|Best|Warm|Many|The|Our|Your|This|Phone|Mobile|Email|Tel|Office|Street|Road|Level|Unit|Suite|Box|PO|New|South|North|East|West|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Dear|Hi|Hello|Regards|Thanks|Cheers|Sent)\b/;

const HEADS = {
  what: /^(?:tasks?|actions?|items?|what|jobs?|to ?dos?|descriptions?|steps?|activit(?:y|ies)|details?|things?|names?|products?|works?|line items?|subject|topics?)\b/i,
  who: /^(?:who|owners?|assigned(?: to)?|assignees?|responsible|person|leads?|by whom|whose|allocated to)\b/i,
  when: /^(?:when|due(?: date| by)?|dates?|days?|deadlines?|by|by when|finish|complete by|delivery)\b/i,
  much: /^(?:amounts?|costs?|prices?|totals?|values?|budgets?|quotes?|fees?|\$|sum|cost \$|price \$|line total|subtotal)(?!\p{L})/iu,
  job: /^(?:tasks?|actions?|jobs?|to ?dos?|steps?|action items?)\b/i,
  done: /^(?:status|done|state|complete[d?]?)\b/i,
};
const clean = (s: string): string => bareWords(s).replace(/\s+/g, ' ').trim();
const squeeze = (s: string): string => s.toLowerCase().replace(/[\s()-]+/g, '').replace(/^\+?61/, '0');

/** A sentence in the parts that each hold one of the things looked for: "The set up is Friday and the lunch is Saturday" is
 *  two days. A part with none of its own stays with its neighbour. */
function partsWith(words: string, has: (part: string) => boolean): string[] {
  const out: string[] = [];
  let held = '';
  for (const bit of words.split(/(?<=[\p{L}\d%”"’)])(?:\s*;\s+|,?\s+(?:and|but|plus|then)\s+|,\s+(?=\p{L}))/u)) {
    const at = words.indexOf(bit, held ? words.indexOf(held) + held.length : 0);
    const whole = held ? words.slice(words.indexOf(held), at + bit.length) : bit;
    if (has(bit)) (out.push(whole), (held = ''));
    else if (out.length) out.push(words.slice(words.indexOf(out.at(-1)!), at + bit.length).replace(/^/, (out.pop(), '')));
    else held = whole;
  }
  return out.length ? out : [words];
}
const asLine = (s: string): string => upper(clean(s).replace(/^(?:and|but|plus|then|so)\s+/i, '').replace(/^[\s,;:–—-]+|[\s,;:.–—-]+$/g, ''));

/** What some words hold. `text`: as it was pasted. */
export function takeApart(text: string, ctx: ApartOf, heap = heapOf(text, ctx.today)): Apart {
  const today = isoDay(ctx.today);
  const pieces: Piece[] = [];
  const known = ctx.people.map((p) => p.name);
  const personOf = (name: string): HeadPlace | undefined => { const n = name.toLowerCase(); const of = ctx.people.filter((p) => p.path && (p.name.toLowerCase() === n || p.names.some((x) => x.toLowerCase() === n))); return of.length === 1 ? { path: of[0].path!, name: of[0].name } : undefined; };
  const home = (words: string): HeadPlace | undefined => {
    const t = suggestFiling({ words, text: words, links: [], task: false }, { ...ctx, areas: [] }).find((h) => h.target.kind === 'project')?.target;
    return t?.path ? { path: t.path, name: t.name } : undefined;
  };
  const all = [heap.subject, ...heap.said.filter((s) => !s.foot).map((s) => s.words), ...(heap.table?.rows.map((r) => r.cells.join(' ')) ?? [])].filter(Boolean);
  // A note of a project's own: there. Else what most of it is about, by its subject first.
  const whole = ctx.project ?? (heap.subject ? home(heap.subject) : undefined) ?? home(all.slice(0, 60).join('. '));
  const put = (is: PieceIs, s: Pick<Said, 'line' | 'words' | 'who'>, item: Omit<HeadItem, 'line' | 'text' | 'sure'>, on: boolean) => {
    const project = item.project ?? whole;
    pieces.push({ id: pieces.length, is, said: clean(s.words), who: s.who, on, item: { line: s.line, text: s.words, sure: true, ...item, words: clean(item.words), ...(project && item.kind !== 'about' && { project }) } });
  };

  const used = new Set<Said>();
  const speakers = new Set(heap.said.map((s) => s.who).filter(Boolean));
  const isMe = (n: string) => !!ctx.me && !!n && (n.toLowerCase() === ctx.me.toLowerCase() || n.toLowerCase() === ctx.me.split(' ')[0].toLowerCase() || /^(?:me|you)$/i.test(n));
  for (const a of asksIn(heap.said, { me: ctx.me, known, today, many: heap.is === 'chat' && speakers.size > 2 })) {
    used.add(heap.said.find((s) => s.line === a.line && s.words === a.said)!);
    const person = personOf(a.who);
    put('ask', { line: a.line, words: a.said, who: a.who }, { kind: 'task', words: a.words, project: home(a.words), ...(person && { person }), ...(a.due && { due: a.due < today ? today : a.due }), ...(a.time && { time: a.time }) }, true);
  }
  // What you said you would do yourself, in a chat you were in.
  if (heap.is === 'chat' && ctx.me) for (const s of heap.said.filter((x) => isMe(x.who))) {
    const [p] = promisesIn({ path: 'x', title: 'chat', text: `${ctx.me}: ${s.words}`, day: s.day ?? today, is: 'meeting', people: [...speakers].filter((n) => !isMe(n)) }, { me: ctx.me, known });
    if (p) (used.add(s), put('ask', s, { kind: 'task', words: p.words, ...(p.by && { due: p.by < today ? today : p.by }) }, true));
  }

  const hasSum = (t: string) => t.search(MONEY) >= 0;
  const amounts = (s: Said) => {
    if (hasSum(s.words)) for (const part of partsWith(s.words, hasSum)) if (hasSum(part)) put('amount', s, { kind: 'note', words: asLine(part) }, !ctx.kept);
  };
  const dayIn = (words: string, ref = today): { due: string; time?: string } | null => {
    if (!/\d|day|tomorrow|tonight|week/i.test(words) || GONE.test(words) || /\?["”’)]*$/.test(words)) return null;
    const full = daysSaid(words, ref).find((d) => d.iso >= today)?.iso;
    const said = whenIn(words, dateOf(ref), true);
    const due = full ?? (daysSaid(words, ref).length ? undefined : said.due);
    return due && due >= today && words.split(/\s+/).length > 2 ? { due, ...(said.time && { time: said.time }) } : null;
  };
  for (const s of heap.said) {
    if (used.has(s) || s.foot || isMe(s.who) && heap.is === 'email') continue;
    const at = dayIn(s.words, s.day);
    if (!at) { amounts(s); continue; }
    const each = daysSaid(s.words, s.day ?? today).length > 1 ? partsWith(s.words, (t) => !!dayIn(t, s.day)).flatMap((words) => { const on = dayIn(words, s.day); return on ? [{ words, on }] : []; }) : [];
    if (each.length > 1) for (const { words, on } of each) put('day', s, { kind: 'event', words: asLine(words), ...on }, true);
    else put('day', s, { kind: 'event', words: s.words.replace(/[\s.]+$/, ''), ...at }, true);
  }

  if (heap.table) {
    const { head, rows } = heap.table;
    const col = (re: RegExp, but: number[] = []) => head.findIndex((h, i) => !but.includes(i) && re.test(h.trim()));
    const [who, when, much, done] = [col(HEADS.who), col(HEADS.when), col(HEADS.much), col(HEADS.done)];
    const what = col(HEADS.what, [who, when, much]) >= 0 ? col(HEADS.what, [who, when, much]) : head.findIndex((_, i) => ![who, when, much, done].includes(i));
    const jobs = what >= 0 && (HEADS.job.test(head[what].trim()) || who >= 0);
    for (const r of what < 0 ? [] : rows) {
      const words = clean(r.cells[what]);
      if (!words || /^(?:sub)?totals?\b/i.test(words)) continue;
      const line = { line: r.line, words: r.cells.filter(Boolean).join(', '), who: '' };
      const said = when >= 0 ? r.cells[when] : '';
      const due = said ? daysSaid(said, today)[0]?.iso ?? whenIn(said, ctx.today).due : undefined;
      const owner = who >= 0 ? clean(r.cells[who]) : '';
      const sum = much >= 0 && /\d/.test(r.cells[much]) ? (/[$£€]/.test(r.cells[much]) ? r.cells[much].trim() : `$${r.cells[much].trim()}`) : '';
      if (jobs && !(done >= 0 && /^(?:done|complete[d]?|yes|x|✓|closed|finished)$/i.test(r.cells[done].trim()))) {
        const theirs = owner && !isMe(owner) ? owner : '';
        put('ask', line, { kind: 'task', words, ...(theirs && { owner: theirs }), ...(due && due >= today && { due }) }, true);
      } else if (sum) put('amount', line, { kind: 'note', words: `${words}: ${sum}` }, !ctx.kept);
      else if (due && due >= today) put('day', line, { kind: 'event', words, due }, true);
    }
  }

  // Whoever's address or number it brings, when no card has it yet.
  const seen = new Set<string>();
  const person = (name: string, more: { email?: string; phone?: string }, s: Pick<Said, 'line' | 'words' | 'who'>) => {
    const key = name.toLowerCase();
    if (!name || !name.includes(' ') || seen.has(key) || isMe(name) || NO_NAME.test(name)) return;
    seen.add(key);
    const card = personOf(name);
    const had = card ? ctx.has?.get(card.path) ?? '' : '';
    const fresh = [more.phone, more.email].filter((x): x is string => !!x && !had.includes(squeeze(x)));
    if (!fresh.length || (card && !ctx.has)) return;
    put('who', s, card ? { kind: 'about', words: fresh.join(', '), person: card } : { kind: 'about', words: [name, ...fresh].join(', '), card: { name, ...more } }, !ctx.kept && !card);
  };
  const foot = heap.said.filter((s) => s.foot).map((s) => s.words).join('\n');
  if (heap.is === 'email' && heap.from.includes(' ')) {
    const head = /^\s*from\s*:\s*(.*)$/im.exec(text)?.[1] ?? /^\s*(.{2,60}?<[^<>\s]+@[^<>\s]+>)/m.exec(text)?.[1] ?? '';
    const email = senderAddress(head) || foot.match(EMAIL)?.[0]?.toLowerCase();
    const phone = foot.match(PHONE)?.[0]?.trim();
    if (!email || !/^(?:no-?reply|do-?not-?reply|notifications?|info|hello|admin|support|accounts?|news(?:letter)?)@/i.test(email)) person(senderName(head) || heap.from, { ...(email && { email }), ...(phone && { phone }) }, { line: 0, words: [heap.from, phone, email].filter(Boolean).join(', '), who: heap.from });
  }
  for (const s of heap.said) {
    if (s.foot || !/[@\d]/.test(s.words)) continue;
    for (const a of splitAddresses(s.words).filter((x) => x.name && x.address.includes('@') && x.name.length < 50)) person(clean(a.name), { email: a.address.toLowerCase() }, s);
    const [phones, emails] = [s.words.match(PHONE) ?? [], s.words.match(EMAIL) ?? []];
    const names = [...s.words.matchAll(NAME)].map((m) => m[0]).filter((n) => !NO_NAME.test(n));
    if (names.length === 1 && phones.length + emails.length > 0 && phones.length < 2 && emails.length < 2) person(names[0], { ...(emails[0] && { email: emails[0].toLowerCase() }), ...(phones[0] && { phone: phones[0].trim() }) }, s);
  }
  const order: readonly PieceIs[] = ['ask', 'day', 'amount', 'who'];
  return { is: heap.is, from: heap.from, subject: heap.subject, pieces: pieces.toSorted((a, b) => order.indexOf(a.is) - order.indexOf(b.is) || a.id - b.id) };
}

const NAMES: Record<PieceIs, [one: string, many: string]> = { ask: ['ask', 'asks'], day: ['day', 'days'], amount: ['amount', 'amounts'], who: ['number or address nobody’s page has', 'numbers or addresses nobody’s page has'] };
/** "It holds two days, an ask and three amounts." Nothing when there is too little in it to be worth a word. */
export function holds(a: Apart, what = ({ email: 'This email', chat: 'This chat', table: 'This table', words: 'This' } as const)[a.is]): string {
  const n = (is: PieceIs) => a.pieces.filter((p) => p.is === is).length;
  if (n('ask') + n('day') + n('amount') < 2 && !n('ask')) return '';
  const jobs = a.is === 'table' && n('ask');
  const say = (['ask', 'day', 'amount'] as const).flatMap((is) => (n(is) ? [`${n(is) === 1 ? (is === 'ask' && !jobs ? 'an' : is === 'amount' ? 'an' : 'a') : inWords(n(is))} ${jobs && is === 'ask' ? (n(is) === 1 ? 'job' : 'jobs') : NAMES[is][n(is) === 1 ? 0 : 1]}`] : []));
  return `${upper(what)} holds ${joinNames(say)}.`;
}
