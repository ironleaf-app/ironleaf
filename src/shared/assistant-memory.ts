// What the assistant knows about the person: things they stated and how they like things, kept across chats in
// Ironleaf's own data, never the notes. The model decides what is lasting and says which fact a new one replaces; nothing
// here guesses, so two things that sound alike never push each other out. A fact is kept at once only when it is in the
// person's own words. One the model read in a note, a file or a page waits for their yes: whoever wrote that isn't them.
// Pure: src/main/assistant-memory.ts keeps the file, and the chat's tools call it.

import { ownWords } from './own-words';

/** One thing they stated: its words, and the day they said it (YYYY-MM-DD). */
export interface AssistantFact {
  fact: string;
  updated: string;
}

export interface AssistantMemory {
  facts: AssistantFact[];
}

/** One change to what is remembered, to show in the answer that made it, with Undo. */
export interface MemoryChange {
  id: string;
  at: number;
  /** For the person: "Remembered: Prefers oat milk in coffee." */
  words: string;
  added?: AssistantFact;
  /** What went, and where in the list it stood. */
  removed?: (AssistantFact & { place: number })[];
  undone?: true;
}

export interface RememberOptions {
  /** The fact it corrects, word for word as it is kept. */
  replaces?: string;
  /** What the person typed in this chat, a message each, and nothing else: no attached file, no note, no page. (A note
   *  quoted in a message is told apart here.) */
  said?: string | readonly string[];
  /** They were asked about this one and said yes. */
  agreed?: boolean;
}

/** What came of being asked to remember or forget something. */
export interface Remembered {
  kept: boolean;
  /** For the model. */
  words: string;
  /** Not kept: it isn't in the person's own words, so it waits for their yes. Ask, then call again with `agreed`. */
  waits?: true;
  /** For the answer. Absent when nothing changed. */
  change?: MemoryChange;
}

/** What the chat's tools reach (src/main/assistant-memory.ts). */
export interface MemoryHost {
  facts(): AssistantFact[];
  remember(fact: string, o?: RememberOptions): Remembered;
  forget(topic: string): Remembered & { forgot: string[] };
  /** A change taken back, by its id: the Undo of the answer that made it. */
  undo(id: string): { ok: boolean; words: string };
}

/** Settings' list of what is remembered, and what changed lately, newest first. */
export interface MemoryView {
  facts: AssistantFact[];
  changes: MemoryChange[];
}

/** How many facts are kept: past this the model is asked what to forget, so nothing is ever dropped silently. */
export const MEMORY_CAP = 30;
/** A fact's longest line: longer is trimmed at a word, never refused. */
const FACT_CHARS = 200;

/** The same words whatever their case, spacing and closing marks. What is inside a word counts: 1.5 isn't 15. */
const norm = (s: string) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/(?<![\p{L}\p{N}])[^\p{L}\p{N}\s]+|[^\p{L}\p{N}\s]+(?![\p{L}\p{N}])/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
const tokensOf = (text: string): string[] => String(text ?? '').normalize('NFKC').match(/[\p{L}\p{N}](?:[\p{L}\p{N}'’@._%+/:-]*[\p{L}\p{N}])?/gu) ?? [];
const bare = (w: string) => w.replace(/['’]s$/i, '').replace(/['’]/g, '').toLowerCase();
const wordsOf = (s: string) => tokensOf(s).map(bare).filter((w) => w.length > 2);

/** A fact's words as kept: one line, capped, ending with a stop. */
function tidyFact(fact: string): string {
  let f = String(fact ?? '').replace(/\s+/g, ' ').trim();
  if (f.length > FACT_CHARS) f = `${f.slice(0, FACT_CHARS).replace(/\s+\S*$/, '')}…`;
  if (f && !/[.!?…]$/.test(f)) f += '.';
  return f;
}

/** Words a model puts around a fact to make a sentence of it. They say nothing the person didn't. */
const PHRASING = new Set(
  `a an the this that these those it its they them their theirs he she his her him person user someone who which what
  is are was were be been being am has have had do does did dont doesnt didnt isnt arent wasnt wont cant shouldnt
  prefer prefers preferred like likes love loves enjoy enjoys dislike dislikes hate hates want wants wanted need needs
  use uses used work works live lives run runs own owns keep keeps call called name named names go goes known
  always never usually often sometimes only instead rather than also and or but not no with without for from of on in at to
  by as about into when if so should would can`.split(/\s+/),
);
/** A message longer than anyone types may hold something pasted in, and that isn't in their own words. */
const TYPED_MOST = 1_000;

const stem = (w: string) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w.replace(/s$/, ''));
/** A plain number, a time or an amount: "10", "10am", "9:30", "2.5kg". */
const AMOUNT = /^\d[\d:.,]*(?:am|pm|st|nd|rd|th|%|k|kg|g|km|m|cm|mm|ml|l|h)?$/;

/**
 * Whether a fact is something the person said: every name, number and address in it is in what they typed, and so is
 * every other word that carries meaning. A fact put together from a note has something in it that they didn't say, and
 * words quoted in their message are the note's.
 */
export function saidByThem(fact: string, said: string | readonly string[] | undefined): boolean {
  const typed = (typeof said === 'string' ? [said] : (said ?? [])).filter((m) => m.length <= TYPED_MOST).flatMap((m) => tokensOf(ownWords(m)));
  if (!typed.length) return false;
  const whole = new Set(typed.map(bare));
  const stems = new Set([...whole].flatMap((w) => [w, ...w.split(/[^\p{L}\p{N}]+/u)].map(stem)));
  const digits = new Set(typed.flatMap((w) => w.match(/\d+/g) ?? []));
  let meant = 0;
  for (const [i, token] of tokensOf(fact).entries()) {
    const w = bare(token);
    if (whole.has(w)) {
      if (!PHRASING.has(w)) meant++;
      continue;
    }
    // An address, a code or a number is theirs whole or not at all ("10" and "10am" are the same time).
    if (/[@/\d]|\p{L}\.\p{L}/u.test(w)) {
      if (!AMOUNT.test(w) || !(w.match(/\d+/g) ?? []).every((d) => digits.has(d))) return false;
    } else if (!w.split(/[^\p{L}\p{N}]+/u).every((x) => stems.has(stem(x)) || (PHRASING.has(x) && !(i > 0 && /^\p{Lu}/u.test(token))))) return false;
    else if (PHRASING.has(w)) continue;
    meant++;
  }
  return meant > 0;
}

/** What a change does to the memory; `change` is absent when nothing did. */
type Changed = { mem: AssistantMemory; kept: boolean; words: string; change?: Pick<MemoryChange, 'words' | 'added' | 'removed'> };

/**
 * Keeps a stated fact. Said again: kept once. `replaces` names the one it corrects, and only that one goes; one that isn't
 * there is said, never guessed at. Full: refused with the oldest named, so the person chooses what goes.
 */
export function rememberFact(mem: AssistantMemory, fact: string, today: string, replaces?: string): Changed {
  const tidy = tidyFact(fact);
  if (!tidy) return { mem, kept: false, words: 'There was nothing to keep there.' };
  if (/\?\s*$/.test(String(fact ?? '').trim())) return { mem, kept: false, words: 'That is a question, not something to keep: answer it instead.' };
  const facts = mem.facts.filter((f) => f.fact.trim());
  const key = norm(tidy);
  const place = replaces?.trim() ? facts.findIndex((f) => norm(f.fact) === norm(replaces)) : -1;
  if (replaces?.trim() && place < 0) return { mem: { facts }, kept: false, words: `Nothing kept says “${replaces.trim()}”, so nothing was changed. ${facts.length ? `What is kept:\n${facts.map((f) => `- ${f.fact}`).join('\n')}\nCall remember again with the one it replaces, word for word, or without one.` : 'Call remember again without a fact to replace.'}` };
  const added = { fact: tidy, updated: today };
  if (place >= 0 && norm(facts[place].fact) !== key) {
    const old = facts[place];
    const rest = facts.filter((f, i) => i !== place && norm(f.fact) !== key);
    return { mem: { facts: [...rest, added] }, kept: true, words: `Kept: ${tidy} It replaced: ${old.fact}`, change: { words: `Remembered: ${tidy} It replaced: ${old.fact}`, added, removed: [{ ...old, place }] } };
  }
  if (facts.some((f) => norm(f.fact) === key)) return { mem: { facts }, kept: true, words: 'I already know that.' };
  if (facts.length >= MEMORY_CAP) return { mem: { facts }, kept: false, words: `I’m keeping ${MEMORY_CAP} things already. The oldest is “${facts[0].fact}”. Ask me to forget something first, then I’ll keep this.` };
  return { mem: { facts: [...facts, added] }, kept: true, words: `Kept: ${tidy}`, change: { words: `Remembered: ${tidy}`, added } };
}

/** Drops every fact the topic's words all appear in, and says what went. */
export function forgetFact(mem: AssistantMemory, topic: string): Changed & { forgot: string[] } {
  const facts = mem.facts.filter((f) => f.fact.trim());
  const want = wordsOf(topic);
  if (!want.length) return { mem: { facts }, kept: false, forgot: [], words: 'There’s nothing like that kept.' };
  const hit = (f: string) => {
    const has = new Set(wordsOf(f));
    return want.every((w) => has.has(w));
  };
  const removed = facts.flatMap((f, place) => (hit(f.fact) ? [{ ...f, place }] : []));
  if (!removed.length) return { mem: { facts }, kept: false, forgot: [], words: 'There’s nothing like that kept.' };
  const forgot = removed.map((f) => f.fact);
  return { mem: { facts: facts.filter((f) => !hit(f.fact)) }, kept: false, forgot, words: `Forgot: ${forgot.join('; ')}`, change: { words: `Forgot: ${forgot.join(' ')}`, removed } };
}

/** A change taken back: what it kept goes, unless it has been replaced since, and what it dropped returns to its place. */
export function undoMemory(mem: AssistantMemory, change: Pick<MemoryChange, 'added' | 'removed'>): { mem: AssistantMemory; ok: boolean; words: string } {
  let facts = [...mem.facts];
  const { added, removed = [] } = change;
  if (added && !facts.some((f) => f.fact === added.fact)) return { mem, ok: false, words: `“${added.fact}” has been changed or forgotten since, so there is nothing to undo.` };
  if (added) facts = facts.filter((f) => f.fact !== added.fact);
  for (const { place, ...f } of [...removed].sort((a, b) => a.place - b.place)) if (!facts.some((x) => norm(x.fact) === norm(f.fact))) facts.splice(Math.min(place, facts.length), 0, f);
  return { mem: { facts }, ok: true, words: removed.length ? `Put back: ${removed.map((f) => f.fact).join(' ')}` : `Forgotten: ${added!.fact}` };
}

/** What it knows, as the instructions read it: used naturally in answers, never recited. '' when it knows nothing. */
export function memoryWords(mem: AssistantMemory): string {
  const facts = mem.facts.filter((f) => f.fact.trim());
  if (!facts.length) return '';
  return [`What you already know about them (they told you before, across chats; use it naturally where it helps, never read the list back):`, ...facts.map((f) => `- ${f.fact.trim()}`)].join('\n');
}
