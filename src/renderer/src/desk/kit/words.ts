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

export { briefly, passage } from '../../../../shared/words';
