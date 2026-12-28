// SPDX-License-Identifier: AGPL-3.0-or-later
// Which of a note's recordings was going when some ink was drawn. Every recording has the minute it began in its name.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** When a recording was begun, by its name; null for one given another name. */
export function beganBy(name: string): number | null {
  const meeting = /(\d{4})-(\d\d)-(\d\d) (\d\d)\.(\d\d)(?=[^/]{0,12}$)/.exec(name);
  if (meeting) return new Date(+meeting[1], +meeting[2] - 1, +meeting[3], +meeting[4], +meeting[5]).getTime();
  const voice = /(\d{1,2}) ([a-z]{3}) (\d{4}) (\d{1,2})\.(\d\d)(am|pm)(?=[^/]{0,12}$)/i.exec(name);
  if (!voice) return null;
  const month = MONTHS.indexOf(voice[2].toLowerCase());
  return month < 0 ? null : new Date(+voice[3], month, +voice[1], (+voice[4] % 12) + (/pm/i.test(voice[6]) ? 12 : 0), +voice[5]).getTime();
}

/** The recordings a note names, as it names them. */
export function soundsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\[\[([^\][|#\n]{1,300}\.(?:m4a|weba|webm|mp3|wav|ogg|oga|aac|flac))(?=[\]|#])/gi)) out.add(m[1]);
  return [...out];
}

/** The one that began then, give or take the time it takes to be let have a microphone. */
export function soundOf(names: readonly string[], began: number): string | null {
  let best: { name: string; off: number } | null = null;
  for (const name of names) {
    const at = beganBy(name);
    const off = at === null ? Infinity : Math.abs(at - Math.floor(began / 60_000) * 60_000);
    if (off <= 180_000 && (!best || off < best.off)) best = { name, off };
  }
  return best?.name ?? (names.length === 1 && beganBy(names[0]) === null ? names[0] : null);
}
