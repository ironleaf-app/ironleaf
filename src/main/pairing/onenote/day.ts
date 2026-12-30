// SPDX-License-Identifier: AGPL-3.0-or-later
// The day under a OneNote page's title, written out in the PC's own language ("Wednesday, 4 March 2026", "4. März 2026",
// "2026年3月4日"). The names of the months come from the PC, so none is listed here.

const two = (n: number) => String(n).padStart(2, '0');
const months = new Map<string, string[][]>();

/** Each month's names in a language: as said alone, inside a date, and short. */
function monthsIn(lang: string): string[][] {
  const had = months.get(lang);
  if (had) return had;
  const names = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(2026, i, 15);
    const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, o).formatToParts(d).find((p) => p.type === 'month')?.value.toLowerCase().replace(/\.$/, '') ?? '';
    return [...new Set([part({ month: 'long' }), part({ day: 'numeric', month: 'long' }), part({ day: 'numeric', month: 'short', year: 'numeric' })])].filter((n) => /\p{L}{3}/u.test(n));
  });
  months.set(lang, names);
  return names;
}

/** YYYY-MM-DD, or null when it isn't a day this can be sure of. */
export function dayIn(text: string, lang = 'en'): string | null {
  const numbers = [...text.matchAll(/\d+/g)].map((m) => m[0]);
  const year = numbers.find((n) => /^(19|20)\d\d$/.test(n));
  if (!year || text.length > 60) return null;
  const others = numbers.filter((n) => n !== year).map(Number);
  const low = text.toLowerCase();
  let best = { month: 0, length: 0 };
  let order: string[] = [];
  for (const l of [lang, 'en-AU']) {
    try {
      monthsIn(l).forEach((names, i) => names.forEach((n) => low.includes(n) && n.length > best.length && (best = { month: i + 1, length: n.length })));
      order = order.length ? order : new Intl.DateTimeFormat(l, { dateStyle: 'short' }).formatToParts(new Date()).map((p) => p.type).filter((t) => t === 'day' || t === 'month');
    } catch {
      // A language this PC doesn't know: English is tried next.
    }
  }
  const [month, day] = best.month ? [best.month, others[0]] : order[0] === 'month' ? [others[0], others[1]] : [others[1], others[0]];
  if (!month || !day || month > 12 || day > new Date(Number(year), month, 0).getDate()) return null;
  return `${year}-${two(month)}-${two(day)}`;
}

/** HH:MM, or null. */
export function timeIn(text: string): string | null {
  const m = /^\D{0,6}(\d{1,2})[:.hH](\d{2})(?::\d{2})?\s*(?:([ap])\.?\s?m\.?|(上午|오전)|(下午|오후))?/i.exec(text.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const late = /p/i.test(m[3] ?? '') || !!m[5] || /^(下午|오후)/.test(text.trim());
  const early = /a/i.test(m[3] ?? '') || !!m[4] || /^(上午|오전)/.test(text.trim());
  const h = Number(m[1]) % 12;
  return `${two(late ? h + 12 : early ? h : Number(m[1]))}:${m[2]}`;
}
