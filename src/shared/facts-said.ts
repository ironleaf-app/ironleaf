// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether words an AI wrote name a day, a month or somebody the note doesn't. Numbers are looked at where they are read
// (press/ask); this is the rest of what can be made up in passing ("On a Tuesday morning"). Pure.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const words = (s: string): string[] => s.normalize('NFKC').match(/[\p{L}\p{N}][\p{L}\p{N}\u2019\u0027-]*/gu) ?? [];
const bare = (w: string): string => w.toLowerCase().replace(/[\u2019\u0027]s?$/, '');

/** Short forms people write, and what they stand for. */
const LONG: Record<string, string[]> = { mt: ['mountain', 'mount'], st: ['street', 'saint'], rd: ['road'], ave: ['avenue'], dept: ['department'], mgr: ['manager'], co: ['company'], uni: ['university'], hosp: ['hospital'], govt: ['government'] };
const dayOf = (l: string): number => DAYS.findIndex((d) => d === l || `${d}s` === l || (l.length >= 3 && l.length <= 5 && d.startsWith(l)));
const monthOf = (l: string): number => MONTHS.findIndex((d) => d === l || (l.length >= 3 && l.length <= 4 && d.startsWith(l)));

/** The days inside "14 to 22 Feb", which a note names without writing each. */
export const daysWithin = (note: string): number[] =>
  [...note.matchAll(/\b(\d{1,2})\s*(?:to|until|-|\u2013)\s*(\d{1,2})\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/gi)].flatMap((m) => {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return b > a && b <= 31 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [];
  });

/** What some words name that the note does not: days, months, and names in the middle of a sentence. */
export function strangers(said: string, note: string): string[] {
  const has = new Set(words(note).flatMap((w) => [bare(w), ...bare(w).split('-'), ...(LONG[bare(w)] ?? [])]));
  const days = new Set([...has].map(dayOf));
  const months = new Set([...has].map(monthOf));
  const known = (w: string): boolean => has.has(w) || (w.length > 4 && [...has].some((h) => h.length > 3 && (h.startsWith(w) || w.startsWith(h))));
  const iso = [...note.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].map((m) => new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const out = new Set<string>();
  for (const w of words(said)) {
    const l = bare(w);
    const capital = /^\p{Lu}/u.test(w);
    const day = capital || DAYS.includes(l) ? dayOf(l) : -1;
    const month = capital ? monthOf(l) : -1;
    // "may" and "march" are words of their own; a name is written with a capital.
    if (day >= 0 && !days.has(day) && !iso.some((d) => d.getDay() === day)) out.add(w);
    if (month >= 0 && !months.has(month) && !iso.some((d) => d.getMonth() === month)) out.add(w);
  }
  // A capital in the middle of a sentence is a name: one the note has to hold, however it is written there.
  for (const line of said.replace(/`[^`]*`/g, ' ').split(/\n|\|/))
    for (const s of line.replace(/^\s*(?:[-*+]|\d+[.)]|#+|>)?\s*(?:\[.\]\s*)?/, '').split(/(?<=[.!?:;\u2014(\u201c"])\s*/))
      for (const [i, m] of [...s.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\u2019\u0027-]*/gu)].entries()) {
        const w = m[0];
        if (i === 0 || !/^\p{Lu}\p{Ll}{2,}/u.test(w) || dayOf(bare(w)) >= 0 || monthOf(bare(w)) >= 0) continue;
        if (!known(bare(w)) && !bare(w).split('-').every(known)) out.add(w);
      }
  return [...out];
}

const OPEN = /\b(?:needs? to decide|to be decided|undecided|(?:not|nothing|none|nobody has) (?:yet )?(?:been )?(?:decided|sure|agreed|settled|chosen)|leaning|still open|can we|should we|(?:he|she|they|\p{Lu}\p{L}+) (?:wants|prefers) [^.\n]{2,60}[,.] ?(?:but )?i (?:want|prefer)|which one)\b|\?\?/iu;
const SETTLED = /^(?:hire|choose|pick|go with|buy|take|select|appoint|approve|accept|sign)\s+(?!(?:between|one|a|an|or|blue or)\b)\p{L}+|\b(?:is|are|looks) (?:clearly )?the (?:best|strongest|right|obvious) (?:choice|pick|option|candidate|one)\b|\b(?:was|were|is|are|has been|have been) (?:agreed|chosen|approved|settled|decided|selected|appointed)\b/iu;
/** Whether some words settle what the note leaves open ("Hire Ana now", when it says they still need to decide). */
export function settles(said: string, note: string): boolean {
  const m = SETTLED.exec(said.trim());
  const picked = /\b(?:recommended|preferred|leading|chosen|winning) (?:choice|option|candidate|quote|one)\b|(?:^|[:,]\s*)recommended\b/i.test(said) && !/recommend|prefer/i.test(note);
  return OPEN.test(note) && (picked || (!!m && !note.toLowerCase().includes(m[0].toLowerCase())));
}
