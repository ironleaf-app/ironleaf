// The foot of a column, in words, and the ways a column can be put in order.

import { dayLabel } from '../../../../../shared/days';
import { amountSign, amountText, SUMMARY_WORDS, summarize, summaryText, type Summary, type SummaryKind, type ViewRow } from '../../../../../shared/views';
import { isMoney } from '../../../../../shared/in-common';
import type { MenuItem } from '../../../components/Menu';
import { moneyText } from '../../../views/workspace/recordParts';
import type { Kind } from './book';

/** An amount in the person's own money, no cents where there are none. */
export const inMoney = (n: number): string => moneyText(n).replace(/\.00$/, '');

const SAY: Record<SummaryKind, (v: string) => string> = { count: (v) => `${v} in all`, filled: (v) => `${v} filled in`, empty: (v) => `${v} empty`, unique: (v) => `${v} different`, sum: (v) => v, average: (v) => `average ${v}`, min: (v) => `least ${v}`, max: (v) => `most ${v}`, earliest: (v) => `from ${v}`, latest: (v) => `to ${v}` };

export function totalWords(s: Summary | undefined, how: SummaryKind | undefined, money?: (n: number) => string): string {
  if (!s || !how || s.value === null) return '';
  const sums = how === 'sum' || how === 'average' || how === 'min' || how === 'max';
  return SAY[how](s.day ? dayLabel(new Date(`${String(s.value).slice(0, 10)}T12:00:00`)) : sums && money && typeof s.value === 'number' ? money(s.value) : summaryText(s));
}

/** The foot of a column of notes, its money sign kept. */
export function footOf(rows: readonly ViewRow[], col: string, how: SummaryKind | undefined): string {
  if (!how) return '';
  const sign = amountSign(rows, col);
  return totalWords(summarize(rows, col, how), how, sign ? (n) => amountText(n, sign) : isMoney(col) ? inMoney : undefined);
}

export const totalItems = (choices: SummaryKind[], now: SummaryKind | undefined, set: (how: SummaryKind | null) => void): MenuItem[] => [
  { heading: 'At the foot of this column' },
  { label: 'Nothing', checked: !now, run: () => set(null) },
  ...[...new Set([...choices, ...(now ? [now] : [])])].map((k) => ({ label: SUMMARY_WORDS[k], checked: now === k, run: () => set(k) })),
];

/** "due, soonest first": an order as it is said. */
export function wayWords(kind: Kind, dir: 'asc' | 'desc'): string {
  const [up, down] = kind === 'date' ? ['earliest first', 'latest first'] : kind === 'number' || kind === 'money' ? ['smallest first', 'largest first'] : kind === 'bool' ? ['no first', 'yes first'] : ['A to Z', 'Z to A'];
  return dir === 'asc' ? up : down;
}
