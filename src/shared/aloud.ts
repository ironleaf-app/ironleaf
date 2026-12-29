// Words as somebody would say them: days, times, money and numbers in full, with no marks, addresses or signs left in for a
// voice to trip on. Pure.

import { dateOf, daysApart, isIsoDay } from './hub';
import { plainText } from './plain-text';

const ONES = ['nought', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** "forty-two", "one thousand two hundred and fifty". */
export function numberAloud(n: number): string {
  if (n < 0) return `minus ${numberAloud(-n)}`;
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${numberAloud(n % 100)}` : ''}`;
  if (n < 1_000_000) return `${numberAloud(Math.floor(n / 1000))} thousand${n % 1000 ? `${n % 1000 < 100 ? ' and' : ''} ${numberAloud(n % 1000)}` : ''}`;
  return n.toLocaleString('en-AU');
}
const ODD: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
/** "first", "twenty-second". */
export const placeAloud = (n: number): string => numberAloud(n).replace(/(\w+)$/, (w) => ODD[w] ?? (w.endsWith('y') ? `${w.slice(0, -1)}ieth` : `${w}th`));
/** "nineteen ninety-eight", "two thousand and seven", "twenty twenty-six". */
export const yearAloud = (y: number): string => (y % 1000 < 10 ? numberAloud(y) : `${numberAloud(Math.floor(y / 100))} ${y % 100 ? (y % 100 < 10 ? `oh ${ONES[y % 100]}` : numberAloud(y % 100)) : 'hundred'}`);

/** "nine in the morning", "half past two in the afternoon", "noon". */
export function timeAloud(min: number): string {
  if (min === 720) return 'noon';
  const part = min < 720 ? 'in the morning' : min < 1020 ? 'in the afternoon' : min < 1260 ? 'in the evening' : 'at night';
  const [h, m] = [Math.floor(min / 60), min % 60];
  const hour = (x: number) => ONES[x % 12 || 12];
  const at = m === 0 ? hour(h) : m === 15 ? `a quarter past ${hour(h)}` : m === 30 ? `half past ${hour(h)}` : m === 45 ? `a quarter to ${hour(h + 1)}` : m % 5 ? `${hour(h)} ${m < 10 ? `oh ${ONES[m]}` : numberAloud(m)}` : m < 30 ? `${numberAloud(m)} past ${hour(h)}` : `${numberAloud(60 - m)} to ${hour(h + 1)}`;
  return `${at} ${part}`;
}
/** "the seventh of January", with its year when that isn't this one. */
export function fullDayAloud(iso: string, today: string): string {
  const d = dateOf(iso);
  const year = iso.slice(0, 4) !== today.slice(0, 4) && Math.abs(daysApart(iso, today)) > 180 ? ` ${yearAloud(d.getFullYear())}` : '';
  return `the ${placeAloud(d.getDate())} of ${d.toLocaleDateString('en-AU', { month: 'long' })}${year}`;
}
const weekday = (iso: string): string => dateOf(iso).toLocaleDateString('en-AU', { weekday: 'long' });
/** "today", "tomorrow", "on Thursday", "on Thursday the seventh of January". */
export function dayAloud(iso: string, today: string): string {
  const n = daysApart(today, iso);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return Math.abs(n) < 7 ? `on ${weekday(iso)}` : Math.abs(n) < 60 ? `on ${weekday(iso)} ${fullDayAloud(iso, today)}` : `on ${fullDayAloud(iso, today)}`;
}

const UNITS: Record<string, [string, string]> = { kg: ['kilo', 'kilos'], g: ['gram', 'grams'], km: ['kilometre', 'kilometres'], m: ['metre', 'metres'], mm: ['millimetre', 'millimetres'], cm: ['centimetre', 'centimetres'], l: ['litre', 'litres'], ml: ['millilitre', 'millilitres'], h: ['hour', 'hours'], hr: ['hour', 'hours'], hrs: ['hour', 'hours'], min: ['minute', 'minutes'], mins: ['minute', 'minutes'], wk: ['week', 'weeks'], wks: ['week', 'weeks'], sqm: ['square metre', 'square metres'] };
const MONTHS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (w: string) => MONTH.find((m) => m.toLowerCase().startsWith(w.slice(0, 3).toLowerCase()))!;
const amount = (s: string): string => {
  const [whole, part] = s.replace(/,/g, '').split('.');
  return part && Number(part) ? `${numberAloud(Number(whole))} point ${[...part].map((d) => (d === '0' ? 'oh' : ONES[Number(d)])).join(' ')}` : numberAloud(Number(whole));
};

/** Somebody's own words, as they are said. */
export function aloud(words: string, today: string): string {
  const day = (iso: string) => fullDayAloud(iso, today);
  return plainText(words)
    .replace(/https?:\/\/\S+|\b[\w.+-]+@[\w-]+\.[\w.]+/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, '')
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (all, iso: string) => (isIsoDay(iso) ? day(iso) : all))
    .replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS})\\b\\.?(?:,? (\\d{4}))?`, 'gi'), (all, d: string, m: string, y?: string) => (Number(d) && Number(d) < 32 ? `the ${placeAloud(Number(d))} of ${monthOf(m)}${y ? ` ${yearAloud(Number(y))}` : ''}` : all))
    .replace(/\b(\d{1,2})[:.](\d{2}) ?([ap])\.?m\b\.?|\b(\d{1,2}) ?([ap])\.?m\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi, (all, h, m, ap, h2, ap2, h3, m3) => {
      const half = String(ap ?? ap2 ?? '').toLowerCase();
      const hour = Number(h ?? h2 ?? h3);
      if (half && (hour < 1 || hour > 12)) return all;
      return timeAloud((half ? (hour % 12) + (half === 'p' ? 12 : 0) : hour) * 60 + Number(m ?? m3 ?? 0));
    })
    .replace(/\$\s?(\d[\d,]*)(?:\.(\d{2}))?(?:\s?([km])\b)?/gi, (_, d: string, c?: string, k?: string) => { const n = Number(d.replace(/,/g, '')); return `${numberAloud(n)}${k ? (k.toLowerCase() === 'k' ? ' thousand' : ' million') : ''} dollar${n === 1 && !k ? '' : 's'}${c && Number(c) ? ` ${numberAloud(Number(c))}` : ''}`; })
    .replace(/\b(\d+(?:\.\d+)?)\s?%/g, (_, n: string) => `${amount(n)} per cent`)
    .replace(/\b(\d+) ?[-–] ?(\d+)\b(?![-–]\d)/g, (all, a: string, b: string) => (a.length < 5 && b.length < 5 && !/^0/.test(a + b) ? `${a} to ${b}` : all))
    .replace(/\b(\d[\d,]*(?:\.\d+)?) ?(kg|km|mm|cm|ml|sqm|hrs?|mins?|wks?|g|m|l|h)\b/gi, (_, n: string, u: string) => `${amount(n)} ${UNITS[u.toLowerCase()][n === '1' ? 0 : 1]}`)
    .replace(/(?<![\w.,-])(\d{1,3}(?:,\d{3})+|\d{1,4})(\.\d+)?(?![\w-]|[.,]\d)/g, (all, n: string, p = '') => (/^0\d/.test(n) ? all : /^(?:19|20)\d\d$/.test(n) && !p ? yearAloud(Number(n)) : amount(n + p)))
    .replace(/\s&\s|\s\+\s/g, ' and ').replace(/\s@\s?/g, ' at ').replace(/\bw\/ ?(?=\w)/gi, 'with ').replace(/\be\.g\.,?/gi, 'for example').replace(/\bi\.e\.,?/gi, 'that is').replace(/\betc\.?/gi, 'and so on')
    .replace(/\s[–—-]\s/g, ', ').replace(/\s*[([{]\s*/g, ', ').replace(/\s*[)\]}]\s*([.,;:!?])?/g, (_, s?: string) => (s ? s : ', ')).replace(/(\p{L})\/(\p{L})/gu, '$1 or $2')
    .replace(/[#*_~|<>^=\\]+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').replace(/,(?:\s*,)+/g, ',').replace(/\s+/g, ' ').replace(/[\s,;:]+$/, '').trim();
}
