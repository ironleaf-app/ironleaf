// The words read in a picture, and what it is a picture of: a receipt, the label on a thing, or a board of things to do.
// Told from the words alone, on this PC. When it isn't plain, it says so and nothing is offered. Pure; tests/find-more.test.mjs.

import { receiptFromWords } from '../finance';

export type PictureIs = 'receipt' | 'label' | 'list';
export interface PictureFact {
  name: string;
  value: string;
}
export interface PictureSays {
  /** null: not plain. */
  is: PictureIs | null;
  /** Its words, a line for each. */
  text: string;
  who: string;
  total: number | null;
  /** The day printed on it. */
  day: string | null;
  facts: PictureFact[];
}

const PAID = /\b(?:tax invoice|receipt|abn|gst|eftpos|sub\s?-?total|change|visa|mastercard|debit|credit card|cash|tendered|approved|items?|qty)\b/i;
/** It asks to be paid, or says what something would cost: nothing has been spent. */
const OWED = /\b(?:quot(?:e|ation)|estimate|amount (?:due|owing)|balance (?:due|owing)|due (?:date|by)|payment terms|please pay|pay by|remittance|overdue|statement of account|proforma|pro forma)\b/i;
const SUM = /\b(?:total|eftpos|amount paid|visa|mastercard)\b/i;
const CENTS = /\d[\d,]*\.\d{2}\b/;

const FACTS: readonly [RegExp, string][] = [
  [/\b(?:serial|ser)\.?\s*(?:number|num|no|nr|#)?\.?|\bs\/n\b\.?/, 'Serial number'],
  [/\bmodel\s*(?:number|num|no|nr|#)?\.?|\bmod\.\s*(?:no\.?)?/, 'Model'],
  [/\bpart\s*(?:number|num|no|nr|#)\.?|\bp\/n\b\.?/, 'Part number'],
  [/\bbatch\s*(?:number|num|no|nr|#)?\.?/, 'Batch'],
  [/\blot\s*(?:number|num|no|nr|#)\.?/, 'Lot'],
  [/\b(?:expiry(?: date)?|expires|exp\.?(?: date)?|use by|best before)\b/, 'Expires'],
  [/\b(?:date of manufacture|manufactured|mfg\.?(?: date)?|made on|build date)\b/, 'Made'],
  [/\b(?:voltage|volts)\b|\brated voltage\b/, 'Voltage'],
  [/\b(?:rated power|power input|input power|power|wattage)\b/, 'Power'],
  [/\b(?:max(?:imum)?\.? pressure|working pressure|pressure)\b/, 'Pressure'],
  [/\b(?:capacity|swl|safe working load|wll)\b/, 'Capacity'],
  [/\b(?:net weight|gross weight|weight|mass)\b/, 'Weight'],
  [/\b(?:colou?r)\b/, 'Colour'],
];
const NAMES = new RegExp(FACTS.map(([re]) => `(?:${re.source})`).join('|'), 'gi');
const WHICH = new Set(['Serial number', 'Model', 'Part number', 'Batch', 'Lot']);

/** What a label says of the thing it is on: each name it prints, with what stands after it. */
export function labelFacts(lines: readonly string[]): PictureFact[] {
  const out: PictureFact[] = [];
  lines.forEach((line, i) => {
    const at = [...line.matchAll(NAMES)];
    at.forEach((m, k) => {
      const name = FACTS.find(([re]) => new RegExp(`^(?:${re.source})$`, 'i').test(m[0]))?.[1];
      // A name begins what is printed, or stands after another's value. In the middle of a sentence it is only a word.
      const before = line.slice(0, m.index).trim();
      if (!name || out.some((f) => f.name === name) || (before && !k)) return;
      const rest = line.slice(m.index + m[0].length, at[k + 1]?.index).replace(/^[\s:.=#-]+/, '').replace(/[\s|;,]+$/, '');
      // Its value is often printed on the line under it.
      const under = !rest && k === at.length - 1 ? (lines[i + 1] ?? '').trim() : '';
      const value = rest || (under.search(NAMES) < 0 ? under : '');
      // What is on a plate is short, and nearly always has a figure in it.
      if (value && value.length <= 40 && value.split(/\s+/).length <= 5 && (/\d/.test(value) || name === 'Colour' || (name === 'Model' && /^\p{Lu}/u.test(value)))) out.push({ name, value });
    });
  });
  return out;
}

const MARK = /^\s*(?:[-–—•·*»›>▪■□☐○●]+|\[[ xX]?\]|\d{1,2}[.)]|[oO©®¢](?=\s+\p{Lu}))\s+/u;
const HEAD = /^\W*(?:to[\s-]?do(?: list)?|actions?(?: items?)?|jobs?|tasks?|next steps?|this week|today|tomorrow|before (?:we )?open(?:ing)?)\W*$/i;

/** The words as they were on the board: no stray marks from the reading, and a line for each. */
export function boardLines(lines: readonly string[]): string[] {
  return lines.map((l) => l.replace(MARK, '').replace(/\s+/g, ' ').trim()).filter((l) => (l.match(/\p{L}/gu)?.length ?? 0) >= 3);
}
const marked = (lines: readonly string[]): number => lines.filter((l) => MARK.test(l)).length;
/** Whether it is laid out as a list somebody wrote, and not a page of print. */
export function looksListed(lines: readonly string[]): boolean {
  const own = boardLines(lines);
  if (own.length < 2 || own.length > 30) return false;
  const words = own.reduce((n, l) => n + l.split(' ').length, 0) / own.length;
  return words >= 2 && words <= 12 && (marked(lines) >= Math.max(2, own.length * 0.4) || lines.some((l) => HEAD.test(l)));
}

/** A shop's name as a person would write it: printed all in capitals, it is only shouting. */
export const plainName = (s: string): string => (/\p{Ll}/u.test(s) ? s : s.toLowerCase().replace(/(?<![\p{L}'’])\p{L}/gu, (c) => c.toLocaleUpperCase('en-AU')));

export function whatPicture(raw: readonly string[], today: Date): PictureSays {
  const lines = raw.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = lines.join('\n');
  const found = receiptFromWords(text, today);
  // Read on another day it would still say the day printed on it, where one is.
  const day = found && receiptFromWords(text, new Date(today.getTime() - 40 * 86_400_000))?.date === found.date ? found.date : null;
  const facts = labelFacts(lines);
  const paid = !!found && !OWED.test(text) && lines.some((l) => SUM.test(l) && CENTS.test(l)) && lines.filter((l) => PAID.test(l)).length > 1;
  const is = paid ? 'receipt' : facts.length > 1 && facts.some((f) => WHICH.has(f.name)) ? 'label' : looksListed(lines) ? 'list' : null;
  return { is, text, who: found ? plainName(found.merchant) : '', total: found && lines.some((l) => CENTS.test(l)) ? found.total : null, day, facts };
}

/** A page with what a label says on it: under the picture where the page shows it, else at its end with the picture. */
export function withFacts(text: string, picture: string, facts: readonly PictureFact[]): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const rows = facts.filter((f) => f.name.trim() && f.value.trim()).map((f) => `- ${f.name.trim()}: ${f.value.trim()}`);
  if (!rows.length) return text;
  const lines = text.split(/\r?\n/);
  const base = picture.split('/').pop()!;
  const at = lines.findIndex((l) => l.includes('![') && (l.includes(base) || l.includes(encodeURI(base))));
  if (at < 0) return `${text.trimEnd()}${text.trim() ? eol + eol : ''}![[${picture}]]${eol}${eol}${rows.join(eol)}${eol}`;
  const next = lines.slice(at + 1);
  return [...lines.slice(0, at + 1), '', ...rows, ...(next[0]?.trim() ? [''] : []), ...next].join(eol);
}

// ── An AI that can see ──

export const lookSystem = `You are shown one photo a person took: a receipt, the label or plate on a thing, or a whiteboard or paper with things to do. Write down only what can be read in it. Never guess a letter or a figure: leave out what you can't read.
Answer in lines like these and nothing else.
kind: receipt, label, list or other
For a receipt: who: the shop's name. total: the amount paid, as a number. day: the day printed on it as YYYY-MM-DD.
For a label: a line for each thing printed, as fact: name = value.
For a list: a line for each thing written, as line: its words exactly as written, with who and when if they are there.`;

/** What it says is there, held to a shape: a day that is a day, an amount that is one. */
export function readLook(said: string, today: Date): PictureSays | null {
  const all = said.split(/\r?\n/).flatMap((l): [string, string][] => { const m = /^\W*(kind|who|total|day|fact|line)\W*:\s*(.+?)\s*$/i.exec(l); return m ? [[m[1].toLowerCase(), m[2]]] : []; });
  const one = (k: string): string => all.find(([n]) => n === k)?.[1] ?? '';
  const many = (k: string): string[] => all.filter(([n]) => n === k).map(([, v]) => v.replace(/[\r\n|]+/g, ' ').slice(0, 300)).slice(0, 40);
  const kind = /^(receipt|label|list)\b/i.exec(one('kind'))?.[1].toLowerCase() as PictureIs | undefined;
  const total = Number(one('total').replace(/[^\d.]/g, ''));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(one('day')) && !Number.isNaN(Date.parse(one('day'))) && Date.parse(one('day')) < today.getTime() + 2 * 86_400_000 ? one('day') : null;
  const facts = many('fact').flatMap((f) => { const m = /^(.{1,40}?)\s*[=:]\s*(.{1,80})$/.exec(f); return m ? [{ name: m[1], value: m[2] }] : []; });
  const lines = many('line');
  const got: PictureSays = { is: kind ?? null, text: lines.join('\n'), who: one('who').slice(0, 60), total: total > 0 && total < 1e7 ? Math.round(total * 100) / 100 : null, day, facts };
  return (kind === 'receipt' && got.total) || (kind === 'label' && facts.length) || (kind === 'list' && lines.length) ? got : null;
}
