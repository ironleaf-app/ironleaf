// SPDX-License-Identifier: AGPL-3.0-or-later
// What a cell's words are worth in a workbook: numbers with the format they were written in, days, totals as formulas,
// and names Excel will take. Pure; the workbook itself is made in xlsx.ts.

// ── Words read as values ─────────────────────────────────────────────────────────────────────────────────────────────

export interface CellValue {
  kind: 'number' | 'money' | 'percent' | 'date';
  /** The number the cell holds (a percentage as its fraction), or the day (midnight UTC). */
  value: number | Date;
  /** The Excel number format that shows it as it was written. */
  fmt: string;
  /** Half the smallest step the written form can show (how far a typed total may be from the sum and still agree). */
  slack: number;
}

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_WORD = '(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\\.?,?\\s+';
const MONTH_WORD = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';

const monthOf = (word: string): number => {
  const w = word.toLowerCase().replace(/\.$/, '');
  const i = MONTH_NAMES.indexOf(w.slice(0, 3));
  if (i < 0) return -1;
  // The month's own name or a known short form, never any word that starts the same ("market", "decide").
  const full = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'][i];
  return full.startsWith(w) || (w === 'sept' && i === 8) ? i : -1;
};

const utcDay = (y: number, m: number, d: number): Date | null => {
  if (y < 1900 || y > 9999 || m < 0 || m > 11 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m && t.getUTCDate() === d ? t : null;
};

const DAY_FMT = 'd mmm yyyy';
/** The month's name in full when it was written so. */
const WHOLE_MONTH = /\b(?:january|february|march|april|june|july|august|september|october|november|december)\b/i;

/** A day written one way only: 2026-03-20, 20 Mar 2026, Fri 20 March 2026, March 20, 2026, Mar 2026, or 20/3/2026
 *  when the day is past 12. A day without its year ("Fri 6 Nov") or 3/4/2026 could be two days, so it stays words. */
function readDate(s: string): CellValue | null {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const d = utcDay(+m[1], +m[2] - 1, +m[3]);
    return d ? { kind: 'date', value: d, fmt: DAY_FMT, slack: 0 } : null;
  }
  m = new RegExp(`^(?:${DAY_WORD})?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_WORD},?\\s+(\\d{4})$`, 'i').exec(s);
  if (m) {
    const mo = monthOf(s.replace(new RegExp(`^(?:${DAY_WORD})?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?`, 'i'), '').split(/[\s,]/)[0]);
    const d = mo >= 0 ? utcDay(+m[3], mo, +m[1]) : null;
    return d ? { kind: 'date', value: d, fmt: DAY_FMT, slack: 0 } : null;
  }
  m = new RegExp(`^(?:${DAY_WORD})?${MONTH_WORD}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, 'i').exec(s);
  if (m) {
    const mo = monthOf(s.replace(new RegExp(`^(?:${DAY_WORD})?`, 'i'), '').split(/\s/)[0]);
    const d = mo >= 0 ? utcDay(+m[3], mo, +m[2]) : null;
    return d ? { kind: 'date', value: d, fmt: DAY_FMT, slack: 0 } : null;
  }
  m = new RegExp(`^${MONTH_WORD}\\s+(\\d{4})$`, 'i').exec(s);
  if (m) {
    const mo = monthOf(s.split(/\s/)[0]);
    const d = mo >= 0 ? utcDay(+m[2], mo, 1) : null;
    return d ? { kind: 'date', value: d, fmt: WHOLE_MONTH.test(s) ? 'mmmm yyyy' : 'mmm yyyy', slack: 0 } : null;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    if (a > 12 && b <= 12) {
      const d = utcDay(+m[3], b - 1, a);
      return d ? { kind: 'date', value: d, fmt: DAY_FMT, slack: 0 } : null;
    }
    if (b > 12 && a <= 12) {
      const d = utcDay(+m[3], a - 1, b);
      return d ? { kind: 'date', value: d, fmt: DAY_FMT, slack: 0 } : null;
    }
  }
  return null;
}

const SYMBOLS = ['A$', 'AU$', 'NZ$', 'US$', 'C$', 'CA$', 'S$', 'HK$', 'R$', '$', '£', '€', '¥', '₹', '₩', '₪', '₱', '฿', '₫'];
const CODES = ['AUD', 'NZD', 'USD', 'EUR', 'GBP', 'CAD', 'SGD', 'HKD', 'JPY', 'CHF', 'AED', 'INR', 'ZAR', 'CNY', 'SEK', 'NOK', 'DKK'];
/** Words after a number that are not its unit (a unit is two letters or more: "5 m" could be metres or minutes): they make the words a phrase ("3 to 5", "2 pm", "20 Mar"). */
const NOT_UNITS = /^(to|or|and|of|per|by|x|am|pm|st|nd|rd|th|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)$/i;

/** A format's literal words, quoted. */
const lit = (s: string) => (s ? `"${s.replace(/"/g, '')}"` : '');

/**
 * A cell's words as a value, or null when they are words: a currency ($1,250.50, -$300, ($300), A$42k, €1.2m, 1,200
 * AUD), a percentage (12%, +3.5%), a count or measure (1,284, 3.75, 40k, 22 months) or a day (see readDate). Leading
 * zeros (an id or a phone number), ranges, approximations and anything with more after it stay words.
 */
export function readValue(raw: string): CellValue | null {
  let s = String(raw ?? '').replace(/[   ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 40) return null;
  const date = readDate(s);
  if (date) return date;
  let paren = false;
  if (/^\(.+\)$/.test(s)) {
    paren = true;
    s = s.slice(1, -1).trim();
  }
  let sign = '';
  const takeSign = () => {
    if (sign || !/^[-+]/.test(s)) return;
    sign = s[0];
    s = s.slice(1).trim();
  };
  takeSign();
  let pre = '';
  for (const sym of SYMBOLS) {
    if (s.toUpperCase().startsWith(sym)) {
      pre = s.slice(0, sym.length);
      s = s.slice(sym.length).trim();
      break;
    }
  }
  if (!pre) {
    const code = /^([A-Z]{3})\s?(?=[-+\d.])/.exec(s);
    if (code && CODES.includes(code[1])) {
      pre = `${code[1]} `;
      s = s.slice(code[0].length);
    }
  }
  takeSign();
  const num = /^(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d+))?/.exec(s);
  if (!num || (!num[1] && !num[2])) return null;
  const whole = num[1] ?? '0';
  const frac = num[2] ?? '';
  // An id, a phone number or a postcode: a leading zero keeps its words.
  if (num[1] && /^0\d/.test(whole)) return null;
  if ((whole + frac).replace(/,/g, '').length > 15 || frac.length > 6) return null;
  let rest = s.slice(num[0].length).trim();
  let value = Number(`${whole.replace(/,/g, '')}.${frac || '0'}`);
  const decimals = frac.length;
  const money = !!pre;
  let scale = 1;
  let scaleWords = '';
  let scaleCommas = '';
  const mult = /^(k|thousand|m|mn|million|b|bn|billion)\b/i.exec(rest);
  if (mult) {
    const w = mult[1].toLowerCase();
    // "5m" alone could be metres or minutes; a million needs its currency (or the word).
    const ok = w === 'k' || w === 'thousand' || w === 'million' || w === 'billion' || money;
    if (ok) {
      scale = w === 'k' || w === 'thousand' ? 1e3 : w.startsWith('m') ? 1e6 : 1e9;
      scaleCommas = scale === 1e3 ? ',' : scale === 1e6 ? ',,' : ',,,';
      // The written word, with its space when it had one ("1.2 million").
      scaleWords = /^\s/.test(s.slice(num[0].length)) ? ` ${mult[1]}` : mult[1];
      rest = rest.slice(mult[1].length).trim();
    }
  }
  let percent = false;
  let post = '';
  if (rest === '%') {
    percent = true;
    rest = '';
  } else if (!money && rest) {
    const code = /^([A-Z]{3})$/.exec(rest);
    const sym = SYMBOLS.find((x) => x === rest && x !== '$');
    if (code && CODES.includes(code[1])) post = ` ${code[1]}`;
    else if (sym) post = ` ${sym}`;
    if (post) rest = '';
  }
  if (percent && (money || scale !== 1)) return null;
  // A unit after a count: "22 months", "3 sites", "120 kg" (one or two short words, no digits).
  let unit = '';
  if (rest && !money && !post && !percent) {
    // A unit reads in small letters ("kg", "months") or is a short code ("GB"); "12 Market" is a street, not a count.
    if (!/^(?:\p{Ll}[\p{L}.'/-]{1,13}(?: \p{Ll}[\p{L}.'/-]{0,13})?|\p{Lu}{2,4})$/u.test(rest) || rest.split(' ').some((w) => NOT_UNITS.test(w))) return null;
    unit = ` ${rest}`;
    rest = '';
  }
  if (rest) return null;
  if (sign === '-') value = -value;
  if (paren) value = -Math.abs(value);
  // A number is written as it was: an order's number takes no commas because it had none.
  const plain = !money && !post && scale === 1 && whole.length > 3 && !whole.includes(',');
  const digits = `${plain ? '0' : '#,##0'}${decimals ? `.${'0'.repeat(decimals)}` : ''}`;
  if (percent) {
    const p = decimals ? `0.${'0'.repeat(decimals)}%` : '0%';
    const fmt = sign === '+' ? `+${p};-${p};${p}` : p;
    return { kind: 'percent', value: value / 100, fmt, slack: (0.5 * 10 ** -decimals) / 100 + 1e-12 };
  }
  value *= scale;
  const slack = 0.5 * 10 ** -decimals * scale + 1e-9;
  if (money || post) {
    const prefix = money ? lit(pre) : '';
    const body = `${prefix}${digits}${scaleCommas}${lit(scaleWords)}${lit(post)}`;
    const fmt = paren ? `${body};(${body})` : sign === '+' ? `+${body};-${body};${body}` : body;
    return { kind: 'money', value, fmt, slack };
  }
  // A year written as a number never takes a thousands separator.
  const yearLike = scale === 1 && !decimals && !whole.includes(',') && value >= 1900 && value <= 2100 && !unit;
  const body = yearLike ? '0' : `${digits}${scaleCommas}${lit(scaleWords)}${lit(unit)}`;
  const fmt = sign === '+' ? `+${body};-${body};${body}` : body;
  return { kind: 'number', value, fmt, slack };
}

// ── Sheet names ──────────────────────────────────────────────────────────────────────────────────────────────────────

const MAX_NAME = 31;

/** A heading as a sheet's name: the characters Excel refuses out, at most 31, never blank, never "History". */
export function sheetName(words: string, fallback: string): string {
  let n = String(words ?? '')
    .replace(/[\[\]:*?/\\\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '')
    .trim();
  if (n.length > MAX_NAME) n = n.slice(0, MAX_NAME).replace(/\s+\S*$/, '').trim() || n.slice(0, MAX_NAME).trim();
  n = n.replace(/'+$/, '').trim();
  if (!n) n = fallback;
  if (/^history$/i.test(n)) n = 'History table';
  return n;
}

export function uniqueName(name: string, taken: Set<string>): string {
  let n = name;
  for (let k = 2; taken.has(n.toLowerCase()); k++) {
    const tail = ` (${k})`;
    n = `${name.slice(0, MAX_NAME - tail.length).trim()}${tail}`;
  }
  taken.add(n.toLowerCase());
  return n;
}

/** A sheet named in a formula: quoted, its apostrophes doubled. */
export const sheetRef = (name: string) => `'${name.replace(/'/g, "''")}'`;
/** A link to a sheet's first cell, as a formula Excel and LibreOffice both follow. */
export const linkTo = (name: string, words: string) => `HYPERLINK("#${sheetRef(name).replace(/"/g, '""')}!A1","${words.replace(/"/g, '""')}")`;

export const colLetter = (n: number): string => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

/** Words for a page header or footer: its & codes made literal. */
export const hf = (s: string) => String(s ?? '').replace(/&/g, '&&').replace(/[\r\n]+/g, ' ').slice(0, 80);

export const MAX_CELL = 32_000;

// ── Totals ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A first cell that reads like a total: Total, Totals, Sum, Grand total, Subtotal (Total cost, Total: too). */
export const TOTAL_ROW = /^(?:grand\s+|sub-?\s?)?(?:totals?|sum)\b/i;

interface Planned {
  formula: string;
  /** What the rows add up to, for the note when the typed total differs. */
  sum: number;
  agrees: boolean;
}

/** The formula for one total cell: the rows since the last total, else the totals above, else both; the first whose
 *  sum agrees with the typed total wins. Percentages may also be an average. Null when it is no sum at all. */
export function planTotal(o: { col: string; typed: CellValue; segment: number[]; totals: number[]; valueAt: (row: number) => number | null }): Planned | null {
  const sumOf = (rows: number[]) => rows.reduce((n, r) => n + (o.valueAt(r) ?? 0), 0);
  const numeric = (rows: number[]) => rows.some((r) => o.valueAt(r) !== null);
  const ranges = (rows: number[]): string[] => {
    // Rows as ranges of neighbours: B4:B9, B12.
    const out: string[] = [];
    for (let i = 0; i < rows.length; ) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1] === rows[j] + 1) j++;
      out.push(i === j ? `${o.col}${rows[i]}` : `${o.col}${rows[i]}:${o.col}${rows[j]}`);
      i = j + 1;
    }
    return out;
  };
  const typed = o.typed.value as number;
  const close = (n: number) => Math.abs(n - typed) <= Math.max(o.typed.slack, Math.abs(typed) * 1e-9);
  const tries: { rows: number[]; fn: 'SUM' | 'AVERAGE' }[] = [];
  if (o.segment.length) tries.push({ rows: o.segment, fn: 'SUM' });
  if (o.totals.length) tries.push({ rows: o.totals, fn: 'SUM' });
  if (o.totals.length && o.segment.length) tries.push({ rows: [...o.totals, ...o.segment].sort((a, b) => a - b), fn: 'SUM' });
  if (o.typed.kind === 'percent' && o.segment.length) tries.push({ rows: o.segment, fn: 'AVERAGE' });
  const usable = tries.filter((t) => numeric(t.rows));
  if (!usable.length) return null;
  for (const t of usable) {
    const counted = t.rows.filter((r) => o.valueAt(r) !== null);
    const n = t.fn === 'SUM' ? sumOf(t.rows) : sumOf(t.rows) / counted.length;
    if (close(n)) return { formula: `${t.fn}(${ranges(t.rows).join(',')})`, sum: n, agrees: true };
  }
  // A percentage that is neither a sum nor an average of its rows (a margin, a rate) is the note's own figure.
  if (o.typed.kind === 'percent') return null;
  const first = usable.find((t) => t.fn === 'SUM')!;
  return { formula: `SUM(${ranges(first.rows).join(',')})`, sum: sumOf(first.rows), agrees: false };
}

/** A value shown the way its column writes it, for the cell note ("$12,400", "1,284", "12.5%"). */
export function shownLike(n: number, typed: CellValue, raw: string): string {
  const sym = /^[^\d\s(+-]+/.exec(raw.replace(/^[-+(]/, ''))?.[0] ?? '';
  if (typed.kind === 'percent') return `${(n * 100).toFixed((/\.(\d+)/.exec(raw)?.[1] ?? '').length)}%`;
  const decimals = (/\.(\d+)/.exec(raw)?.[1] ?? '').length;
  const words = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: Math.min(decimals, 2), maximumFractionDigits: Math.max(2, decimals) });
  return `${n < 0 ? '-' : ''}${typed.kind === 'money' ? sym : ''}${words}`;
}
