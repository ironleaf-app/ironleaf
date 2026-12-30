// The words a person reads or hears, counted once (3 Nov 2026, fourth-round G5-G7: "Saved 1 lines", "Remove all 1",
// "1 captures ticked" — three bare plurals in three rooms). One helper for every count, so singular and plural can
// never drift apart again: "1 entry" / "2 entries", never "1 entries". Pure: the window and the shared words use it
// as it is. Plain Australian English, no em dashes.

/** A count with its noun: "1 item", "2 items", "1 entry", "2 entries". The one plural rule everywhere. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Names joined as a person lists them (8 Nov 2026, calm list: folded rows name every target): "Fileshare",
 *  "Fileshare and Mediabox", "Fileshare, Mediabox, Plover and Juniper". Empty stays empty. */
export function joinNames(names: readonly string[]): string {
  const list = names.filter((n) => n && n.trim());
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** A long line as a name in a drawing: as many of its thoughts as fit, without the day it opens with, addresses or marks. Whatever
 *  shows it says the whole line when it is pointed at. */
export function briefly(words: string, most = 56): string {
  const line = words.replace(/https?:\/\/[^\s”’)]+/g, '').replace(/[`*]|\[\[|\]\]/g, '').replace(/^(?:\d{4}-\d{2}-\d{2}|\d{1,2} \p{L}{3,9}\.?(?: \d{4})?)(?:,? \d{1,2}[:.]\d{2}(?: ?[ap]m)?)?\s*[:–—-]\s*/u, '').replace(/\s+/g, ' ').trim() || words;
  const tail = (s: string) => s.replace(/(?:[\s,;:.(–—-]|\b(?:the|a|an|and|or|of|to|in|on|for|from|with|by|at|see|copy|which|that)\b)+$/i, '') || s;
  if (line.length <= most) return /https?:/.test(words) ? tail(line) : line;
  const whole = (s: string) => s.split('(').length === s.split(')').length;
  const stop = [...line.matchAll(/[.;:,](?=\s)| [(–—]| which /g)].map((m) => m.index).findLast((at) => at >= 10 && at <= most && whole(line.slice(0, at)));
  const gap = line.lastIndexOf(' ', most);
  const cut = line.slice(0, stop ?? (gap > (most < 40 ? 0 : 10) ? gap : most));
  return tail(cut);
}

/** Prose with a limit: the sentences that fit, whole; only a first sentence longer than that ends at one of its own thoughts. */
export function passage(words: string, most = 260): string {
  if (words.length <= most) return words;
  const ends = [...words.slice(0, most + 1).matchAll(/[.!?][”"')\]]*(?=\s)/g)].map((m) => m.index + m[0].length);
  const at = ends.findLast((n) => n >= most * 0.3 && !/(?:^|[\s(])(?:\p{L}|Mr|Ms|Dr|St|No|vs|etc|approx|e\.g|i\.e)\.$/u.test(words.slice(0, n)));
  return at ? words.slice(0, at) : briefly(words, most);
}

/** What one Undo of an import did: what went, and what was put back. */
export function takenBack(notes: number, files: number, restored: number): string {
  const bit = (n: number, one: string) => `${n.toLocaleString('en-AU')} ${n === 1 ? one : `${one}s`}`;
  const went = joinNames([notes ? bit(notes, 'note') : '', files ? bit(files, 'file') : ''].filter(Boolean));
  const back = restored ? `${bit(restored, 'note')} ${restored === 1 ? 'is as it was' : 'are as they were'} before.` : '';
  return [went ? `Took back ${went}, now in Recently deleted.` : '', back].filter(Boolean).join(' ') || 'There was nothing left to take back.';
}
