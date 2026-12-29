// A note's own words as they are read, not as they are typed: for the lines shown beside a name.

import { wikiWords } from '../../../shared/markdown';
import { unmarked } from '../../../shared/step-marks';

/** A day written in a note, said: "13 Mar 2027". */
export const dayWords = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};

/** Links by their words, a table's row by its cells, and none of the marks or the tags of a web page. */
export const plainLine = (s: string): string =>
  unmarked(/^\s*\|/.test(s) ? s.replace(/\[\[[^\]|]*\|([^\]|]+)\]\]/g, '$1').split('|').map((c) => c.trim()).filter(Boolean).join(', ') : s)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>/gi, '')
    .replace(/!\[\[[^\]|]+\.\w{2,7}(?:[|#][^\]]*)?\]\]/g, '')
    .replace(/!?\[\[([^\]]+)\]\]/g, (_, inner: string) => wikiWords(inner))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[\s>*#+-]*(?:\[[^\]]\]\s+)?/i, '')
    .replace(/[*_`~=]{1,3}/g, '')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (iso) => dayWords(iso))
    .trim();

/** A line of a note with its links left in place: its days said as days, and a dated note called by its name. */
export const dayLine = (s: string): string =>
  s
    .split(/(!?\[\[[^\]\n]+\]\]|!?\[[^[\]\n]*(?:\[[^[\]\n]*){0,8}\]\((?=[^)\s])[^()\s]*(?:\([^()\s]*){0,8}\))/)
    .map((part, i) => (i % 2 ? part.replace(/^(!?\[\[)((?:[^\]|#]*\/)?\d{4}-\d{2}-\d{2}[ _-]+([^\]|#]+))\]\]$/, '$1$2|$3]]') : part.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => dayWords(iso))))
    .join('');

/** Facts as the engine joins them, set apart by commas. */
export const factWords = (s: string): string => s.replace(/\s+[·•]\s+/g, ', ').replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => dayWords(iso));

/** A day somebody wrote as 2027-01-06 in the middle of their words, read as a day. A file's name or an address keeps it. */
export const daysSaid = (s: string): string => s.replace(/(?<![\w\\/.-])\d{4}-\d{2}-\d{2}(?![\w\\/-]|\.\w)/g, (iso) => dayWords(iso));

/** Where something is kept: its folders one inside the other, and any other facts after them. */
export const placeWords = (s: string): string => factWords(s).replace(/(\S)\/(?=\S)/g, '$1 / ');

/** A piece cut from the middle of a page: a link or a table it was cut through reads as words too. */
const mended = (s: string): string => {
  const whole = s.replace(/\[\[(?:[^\]|]*\|)?([^\]|]*)$/, '$1').replace(/^([^\[\]|]*\|)?([^\[\]|]*)\]\]/, '$2');
  return (whole.match(/\s\|/g) ?? []).length < 2 ? whole : whole.replace(/\s*\|(?:[\s:|-]*\|)?\s*/g, ', ').replace(/^[\s,…]+|[\s,]+$/g, '');
};

/** The start of a page run together as one line: its own name, headings' marks and bullets left out. */
export const sayWords = (s: string, name = ''): string => {
  // What a template fills in later is left out, with the word that leads to it.
  const words = mended(s.replace(/(?:\s*[—–-])?(?:\s*\b(?:by|due|on))?\s*\{\{[^}]*(?:\}\}|…?$)/g, '')).replace(/<\/?(?:b|mark)>/g, '').replace(/(^|\s)#{1,6}\s+/g, '$1').replace(/\s+[-*+]\s+(?:\[[^\]]\]\s+)?(?=\S)/gi, ', ').replace(/([.:;,!?…]),\s/g, '$1 ').replace(/(?:[\s,|:]*-+)+[\s,|:]*…$/, '…').trim();
  const said = plainLine(name && words.toLocaleLowerCase('en-AU').startsWith(name.toLocaleLowerCase('en-AU')) ? words.slice(name.length).replace(/^[\s.,:;–-]+/, '') : words);
  return /[\p{L}\p{N}]/u.test(said) ? said : '';
};

export const sentence = (s: string): string => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);

const A_DAY = /\b(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b(?: \d{4}\b)?/g;
/** A day in the middle of a line, "Mon 7 Dec", goes to the next line whole. */
export const wholeDays = (s: string): string => s.replace(A_DAY, (d) => d.replaceAll(' ', '\u00a0'));

/** Words shown as they will read, with a day a line opens with said as a day: "2026-12-02: Trial two" in a list or alone. */
export const linesSaid = (s: string): string => s.replace(/^(\s*(?:[-*+]\s+)?(?:\*\*)?)(\d{4}-\d{2}-\d{2})(?=(?:\*\*)?\s*[:,\u2013\u2014-]|\s)/gm, (_, lead: string, iso: string) => lead + dayWords(iso));
