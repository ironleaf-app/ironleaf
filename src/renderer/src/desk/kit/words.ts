// Words from a note where a page shows them: without the marks they were written with, and short enough for a drawing.

import { Children, cloneElement, Fragment, isValidElement, type ReactNode } from 'react';
import { bareWords } from '../../../../shared/plain-text';
import { daysSaid } from '../words';

/** What a list shows, its words without the marks they were written with and its days as words: plain words and the plain tags round them. Anything
 *  drawn by a part of its own is left to it. */
export function bared(node: ReactNode): ReactNode {
  if (typeof node === 'string') return daysSaid(bareWords(node));
  if (Array.isArray(node)) return node.some((n) => bared(n) !== n) ? Children.map(node, bared) : node;
  if (!isValidElement<{ children?: ReactNode }>(node) || (typeof node.type !== 'string' && node.type !== Fragment)) return node;
  const had = node.props.children;
  const now = bared(had);
  return now === had ? node : cloneElement(node, undefined, now);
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
