// SPDX-License-Identifier: AGPL-3.0-or-later
// Whom some words name, of the people the notes know: by their whole name, by a link, or by a first name only one of
// them has. Pure.

/** First names that are words too: at the start of a sentence they say nothing about who. */
const WORDS_TOO = new Set('will mark may june april grace bill sue pat rob drew art frank hope joy faith rose dawn eve nick chase miles summer rich max guy dale glen heath cliff reed lane dean earl penny ruby pearl olive ivy holly iris violet lily basil jack bob peg skip sunny tab van wade ward chip chuck buck clay flora gene hunter marina mason parker sage sandy scout sky trip tucker'.split(' '));
const CHAR = /[\p{L}\p{N}]/u;

function at(words: string, name: string): number {
  for (let i = words.indexOf(name); i >= 0; i = words.indexOf(name, i + 1)) if (!CHAR.test(words[i - 1] ?? ' ') && !CHAR.test(words[i + name.length] ?? ' ')) return i;
  return -1;
}
const opens = (words: string, i: number): boolean => !words.slice(0, i).trim() || /[.!?:]\s*$/.test(words.slice(0, i));

/** Whom a thing to do is for, when its words say so: "Send Dana the drawings", "Quote for Ola", "Tom's flight". Not
 *  somebody it only mentions ("Read the note from Ola"). */
const GIVES = /^(?:send|give|get|show|email|write|bring|return|pay|answer|forward|post|deliver|drop|hand|lend|invoice|quote|update|brief|reply to|write to|help|sort|make|find|book|order|print|fix)\s+$/i;
export function isFor(words: string, known: readonly string[], me?: string | null): string | null {
  const said = words.replace(/\[\[(?:([^\]|]+)\|)?([^\]]+)\]\]/g, (_, page?: string, shown?: string) => (page ? page.split('/').pop()! : shown!));
  for (const who of namedIn(said, known, me)) {
    const first = who.split(/\s+/)[0];
    const i = at(said, who) >= 0 ? at(said, who) : at(said, first);
    const end = i + (said.startsWith(who, i) ? who.length : first.length);
    if (i >= 0 && (GIVES.test(said.slice(0, i)) || /(?<!\p{L})(?:to|for)\s+$/iu.test(said.slice(0, i)) || /^['’]s\s/.test(said.slice(end)))) return who;
  }
  return null;
}

export function namedIn(words: string, known: readonly string[], me?: string | null): string[] {
  const said = words.replace(/\[\[(?:([^\]|]+)\|)?([^\]]+)\]\]/g, (_, page?: string, shown?: string) => (page ? page.split('/').pop()! : shown!));
  const mine = me?.trim().toLowerCase();
  const found = new Map<string, number>();
  const firsts = new Map<string, Set<string>>();
  for (const k of known) {
    const name = k.trim();
    if (!name || name.toLowerCase() === mine) continue;
    const first = name.split(/\s+/)[0];
    firsts.set(first, (firsts.get(first) ?? new Set()).add(name));
    if (!name.includes(' ')) continue;
    const i = at(said, name);
    if (i >= 0) found.set(name, i);
  }
  for (const [first, names] of firsts) {
    // One person written both ways ("Dana", "Dana Reyes") is one person.
    const whole = [...names].filter((n) => n.includes(' '));
    const who = whole.length ? whole : [...names];
    if (first.length < 2 || who.length !== 1 || found.has(who[0]) || !/^\p{Lu}/u.test(first)) continue;
    const i = at(said, first);
    if (i < 0 || (WORDS_TOO.has(first.toLowerCase()) && opens(said, i))) continue;
    // "Dana Whitlock" is somebody else.
    if (/^\s+\p{Lu}\p{Ll}/u.test(said.slice(i + first.length)) && !who[0].startsWith(said.slice(i).split(/\s+/).slice(0, 2).join(' '))) continue;
    found.set(who[0], i);
  }
  return [...found].sort((a, b) => a[1] - b[1]).map(([n]) => n);
}
