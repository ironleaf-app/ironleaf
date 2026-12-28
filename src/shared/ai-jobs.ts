// What a job left out of what it gave to a model, and how the window says so beside the answer.

export interface LeftOut {
  /** Notes and files closed to AI, each a path from the top of the vault. */
  closed: string[];
  /** Ones only a model on the person's own computer may read, when the model that answered isn't on it. */
  elsewhere: string[];
  /** How many things that look like passwords, keys or card numbers were taken out of the rest. */
  secrets: number;
  /** The line for the person. */
  words: string;
}

/** How a prompt puts in words that came from notes: in the fence for the model that will answer (src/main/ai/jobs.ts). */
export interface Wrap {
  fence(words: string, o: { from: string }): string;
  /** A name, on one line of the prompt's own. */
  name(words: string): string;
}

const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const count = (n: number) => COUNTS[n] ?? String(n);
const isNote = (p: string) => /\.md$/i.test(p);

/** "note", "file", or "thing" for some of each. */
export const thingsAre = (paths: string[]): 'note' | 'file' | 'thing' => (paths.every(isNote) ? 'note' : paths.some(isNote) ? 'thing' : 'file');

export function leftOut(closed: string[], elsewhere: string[], secrets: number): LeftOut | undefined {
  const were = (paths: string[]) => `${count(paths.length)} ${thingsAre(paths)}${paths.length === 1 ? ' was' : 's were'} left out`;
  const words: string[] = [];
  if (closed.length) words.push(`${were(closed)}: ${closed.length === 1 ? 'it is' : 'they are'} closed to AI.`);
  if (elsewhere.length) words.push(`${were(elsewhere)}: only a model on your own computer may read ${elsewhere.length === 1 ? 'it' : 'them'}.`);
  if (secrets) words.push(secrets === 1 ? 'One thing that looks like a password was left out.' : `${count(secrets)} things that look like passwords were left out.`);
  return words.length ? { closed, elsewhere, secrets, words: words.join(' ') } : undefined;
}

/** The same for a job that asked more than once (a long transcript in parts). */
export function allLeft(...parts: (LeftOut | undefined)[]): LeftOut | undefined {
  const got = parts.filter((p): p is LeftOut => !!p);
  const each = (of: (p: LeftOut) => string[]) => [...new Set(got.flatMap(of))];
  return leftOut(each((p) => p.closed), each((p) => p.elsewhere), got.reduce((n, p) => n + p.secrets, 0));
}
