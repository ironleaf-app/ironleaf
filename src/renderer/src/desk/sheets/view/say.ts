// What a chart says, in one sentence: which one leads, or how it moved. It is the chart's title.

import { many } from '../today/say';

/** How many there are, as it reads in a sentence. */
export const howMany = (n: number, start?: boolean): string => (n > 999 ? n.toLocaleString('en-AU') : many(n, start));

export interface Said {
  points: { label: string; value: number }[];
  /** Days or months in order. */
  time?: boolean;
  /** They run on past today (what is due, by month): the last of them is the furthest off, not the latest news. */
  ahead?: boolean;
  /** Averages do not add up to a whole. */
  avg?: boolean;
  fmt(n: number): string;
  /** What is counted ("notes"), or the field that is added up ("cost"). */
  of: string;
  count: boolean;
}

/** Inside a sentence a label starts small, unless it is a name or letters (Packaging stays, "Open" does not). */
const small = (label: string) => (/^(No|Yes|Open|Done|Closed|Late|Overdue|Today|This|Next|Later|In|On|Not|Waiting|Active|Planned|High|Medium|Low|Draft|To)\b/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label);

/** Days ("5 Dec") come and go; months ("Dec 26") are a run. */
const byDay = (points: { label: string }[]) => /^\d/.test(points[0].label);

/** The one that matters: the latest of a run of months, else the one that leads alone (-1 when none does). */
export function keyOf(points: { label: string; value: number }[], time?: boolean): number {
  if (points.length < 2 || (time && !byDay(points))) return points.length - 1;
  const top = Math.max(...points.map((p) => p.value));
  const at = points.findIndex((p) => p.value === top);
  return points.filter((p) => p.value === top).length > 1 ? -1 : at;
}

export function sayChart({ points, time, ahead, avg, fmt, of, count }: Said): string {
  if (!points.length) return 'Nothing to chart yet';
  const total = points.reduce((n, p) => n + p.value, 0);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const last = points[points.length - 1];
  const said = (n: number) => `${fmt(n)}${count ? ` ${n === 1 ? of.replace(/s$/, '') : of}` : ''}`;
  if (points.length === 1) return !count ? `${cap(of)}: ${fmt(last.value)}, all in ${last.label}` : total === 1 ? `Only one: ${last.label}` : `All ${said(total)} are in one: ${last.label}`;
  const at = keyOf(points, time);
  if (time && byDay(points)) return at < 0 ? `Never more than ${said(Math.max(...points.map((p) => p.value)))} in a day` : `${avg ? 'Highest' : 'Most'} on ${points[at].label}: ${said(points[at].value)}`;
  if (time && ahead) {
    const top = Math.max(...points.map((p) => p.value));
    const fullest = points.filter((p) => p.value === top);
    return fullest.length > 1 ? `Never more than ${said(top)} in a month` : `${avg ? 'Highest' : 'Most'} in ${fullest[0].label}: ${said(top)}`;
  }
  if (time) {
    const first = points[0];
    const way = last.value > first.value ? 'up from' : last.value < first.value ? 'down from' : 'the same as';
    return `${said(last.value)} in ${last.label}, ${way} ${last.value === first.value ? '' : `${fmt(first.value)} `}in ${first.label}`;
  }
  if (at < 0) {
    const top = Math.max(...points.map((p) => p.value));
    const level = points.filter((p) => p.value === top);
    return level.length === points.length ? `All level at ${fmt(top)}${avg ? '' : ' each'}` : `${level.slice(0, -1).map((p) => p.label).join(', ')} and ${level[level.length - 1].label} lead with ${fmt(top)} each`;
  }
  const top = points[at];
  if (avg) return `Highest for ${small(top.label)}: ${fmt(top.value)} on average`;
  if (/^No /.test(top.label) && count) return `${top.value * 2 > total ? 'Most' : `${fmt(top.value)} of ${fmt(total)}`} have ${small(top.label)}${top.value * 2 > total ? `: ${fmt(top.value)} of ${fmt(total)}` : ''}`;
  if (count) return top.value * 2 > total ? `Most are ${small(top.label)}: ${fmt(top.value)} of ${fmt(total)}` : `${top.label} leads with ${fmt(top.value)} of ${fmt(total)}`;
  return top.value * 2 > total ? `${top.label} is most of it: ${fmt(top.value)} of ${fmt(total)}` : `${top.label} is the most: ${fmt(top.value)} of ${fmt(total)}`;
}
