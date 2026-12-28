// "18500 + 4200 =" and its answer (10.0): what stands before an = at the end of what is being typed, read as a sum if it is
// one. Prose isn't: "a = b" has nothing to work out, and a word nobody has given a number to makes it no sum at all.
// Pure. Tests: tests/napkin.test.mjs.

import { isWork, namesIn, readSum, usesAbove, work, type Amount, type Asks, type Node } from './expression';
import { sayAmount } from './number-look';
import { newAnswer } from './sums';

export interface Napkin {
  /** Where the sum starts in the words before the caret. */
  from: number;
  /** The answer as it is shown, and what is written when it is taken. */
  text: string;
  write: string;
  /** It uses the note's own numbers, so it keeps itself up to date. */
  works: boolean;
}

const LEAD = /^\s*(?:>\s?)*(?:(?:[-*+]|\d+[.)])\s+)?(?:\[.\]\s+)?(?:#{1,6}\s+)?/;
/** Marks that end what went before: a sum doesn't reach back over them. */
const BREAKS = /[;:|"“”!?]|\.\s|,\s(?=\p{L})/gu;

/** The sum a line ends in, just before its =, and the answer. `asks` knows the numbers of the note. */
export function napkin(before: string, asks: Asks, now: Date = new Date()): Napkin | null {
  if (!/=\s?$/.test(before)) return null;
  const end = before.lastIndexOf('=');
  if (/[=<>!:+\-*/]$/.test(before.slice(0, end))) return null;
  const near = Math.max(0, end - 120);
  const words = before.slice(near, end);
  let start = near === 0 ? LEAD.exec(words)![0].length : 0;
  for (const m of words.matchAll(BREAKS)) if (m.index >= start) start = m.index + m[0].length;
  // The longest run of words that is a sum, from the left.
  for (const m of words.matchAll(/(?<![\p{L}\p{N}.,_'’$£€¥/-])(?:\p{L}|\[\[|[$£€¥(.\d]|[-−](?=[\d$£€¥(]))/gu)) {
    if (m.index < start) continue;
    // What stands before it would have been part of it: half a sum has the wrong answer.
    if (/[+*/^×÷%−-]\s*$/.test(words.slice(start, m.index))) return null;
    const said = words.slice(m.index).trim();
    let tree: Node;
    let a: Amount;
    try {
      tree = readSum(said, { now });
      if (!isWork(tree)) continue;
      a = work(tree, asks);
    } catch {
      continue;
    }
    const works = !a.day && (namesIn(tree).length > 0 || usesAbove(tree));
    const text = sayAmount(a, now);
    return { from: near + m.index, text, write: works ? newAnswer(a, said) : text, works };
  }
  return null;
}
