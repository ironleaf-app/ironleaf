// Days and lists of things as a meeting's sentences say them, and its note as it is read.

const noon = (iso: string) => new Date(`${iso}T12:00:00`);
const long = (iso: string, year?: boolean) => noon(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });

/** How many days from `today` a day is (earlier: less than nothing). */
export const daysOff = (iso: string, today: string): number => Math.round((noon(iso).getTime() - noon(today).getTime()) / 86_400_000);

/** "Today", "Yesterday", "Tuesday 22 December", with its year once that isn't plain. */
export function dayWords(iso: string, today: string): string {
  const off = daysOff(iso, today);
  if (off === 0) return 'Today';
  if (off === 1) return 'Tomorrow';
  if (off === -1) return 'Yesterday';
  return long(iso, Math.abs(off) > 300);
}

/** The same day in a narrow column: "Today", "Tue 22 Dec". */
export function shortDay(iso: string, today: string): string {
  const words = dayWords(iso, today);
  return words.includes(' ') ? noon(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', ...(/\d{4}$/.test(words) ? { year: 'numeric' } : {}) }).replace(',', '') : words;
}
/** A day in the middle of a sentence. */
export const midDay = (words: string): string => words.replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLocaleLowerCase('en-AU'));

/** A dated note's name without its day; a day's own note by its day. */
export const bare = (title: string): string => (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(title) ? long(title) : title.replace(/^\d{4}-\d{2}-\d{2}[ _-]+/, ''));

/** "a", "a and b", "a, b and c". */
export const listWords = (of: readonly string[]): string => (of.length < 2 ? of.join('') : `${of.slice(0, -1).join(', ')} and ${of[of.length - 1]}`);

/** A meeting's note for reading: what was said (the page lists it below) and, once it is written up, an agenda with
 *  nothing in it are left out. Every other line stays where it was, as ticks and links count on. */
export function asRead(text: string): string {
  const lines = text.split('\n');
  const written = lines.some((l) => /^##\s+(summary|decisions|actions)\b/i.test(l));
  const empty = (at: number) => {
    const end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
    return lines.slice(at + 1, end < 0 ? undefined : end).every((l) => /^\s*([-*+]\s*(\[\s?\])?\s*)?$/.test(l));
  };
  let out = false;
  return lines
    .map((l, i) => {
      if (/^##\s/.test(l)) out = /^##\s+transcript\s*$/i.test(l) || (written && /^##\s+(agenda|notes)\s*$/i.test(l) && empty(i));
      return out ? '' : l;
    })
    .join('\n');
}
