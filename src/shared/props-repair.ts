// Properties that can't be read, put right: words that landed among them go under them, a value cut in two by such words
// is one again, and a value with a sign in it that has a meaning of its own there is put in quotes. Every letter stays in
// the note. An earlier copy of the note says what its properties were, so nothing is guessed. Without one, only what the
// person's other notes bear out is offered: otherwise they mend it by hand.

import { frontMatterRange, propsReadable } from './frontmatter';

export interface PropsRepair {
  /** The note, mended. */
  text: string;
  /** The words that were among the properties, now the first ones under them. '' when none were. */
  moved: string;
}

export interface PropsBook {
  /** Whether other notes have a property of this name, or this value under that name. */
  known(name: string, value?: string): boolean;
  /** The names there are. */
  names(): Iterable<string>;
}

/** What the person's other notes say about which names and values are properties. */
export function propsBook(notes: Iterable<Record<string, unknown>>, linked: (target: string) => boolean = () => false): PropsBook {
  const names = new Map<string, Set<string>>(['type', 'status', 'project', 'people', 'date', 'due', 'tags', 'sensitivity', 'created', 'title', 'aliases'].map((n) => [n, new Set<string>()]));
  for (const props of notes)
    for (const [name, value] of Object.entries(props)) {
      const values = names.get(name.toLowerCase()) ?? new Set<string>();
      names.set(name.toLowerCase(), values);
      for (const v of Array.isArray(value) ? value : [value]) if (v === null || typeof v !== 'object') values.add(String(v ?? '').trim().toLowerCase());
    }
  return {
    names: () => names.keys(),
    known: (name, value) => {
      const values = names.get(name.toLowerCase());
      if (!values || value === undefined) return !!values;
      if (values.has(value.trim().toLowerCase())) return true;
      const link = /^\[\[([^[\]|#]+)(?:[|#][^[\]]*)?\]\]$/.exec(value.trim());
      return !!link && linked(link[1].trim());
    },
  };
}

/** A property as a person or the app names one: a few plain words, then a colon. */
const NAMED = /^([\p{L}\p{N}_][\p{L}\p{N}_-]*(?: [\p{L}\p{N}_-]+){0,2}):(?:[ \t]+(.*))?$/u;
/** What reads as writing and not as a value: bold, code, a heading, a full stop at the end of a sentence. */
const WRITING = /\*\*|`|^#{1,6} |[a-z)\]*”"’][.!?]\*{0,2}$/;
const MOST = 400;

const readable = (lines: string[]): boolean => propsReadable(`---\n${lines.join('\n')}\n---\n`);
/** A value left open: its quote or its brackets are closed on a later line. */
const open = (value: string): boolean => (/^"/.test(value) && !/^"(?:[^"\\]|\\.)*"/.test(value)) || (/^'/.test(value) && !/^'(?:[^']|'')*'/.test(value)) || (/^[[{]/.test(value) && (value.match(/[[{]/g)?.length ?? 0) > (value.match(/[\]}]/g)?.length ?? 0));

/** The line as a property on its own, quoted when that is all it needs; null when it isn't one. */
function mended(line: string): string | null {
  if (readable([line])) return line;
  const m = NAMED.exec(line);
  const value = m?.[2]?.trim();
  if (!m || !value || open(value)) return null;
  const quoted = `${m[1]}: ${JSON.stringify(value)}`;
  return readable([quoted]) ? quoted : null;
}

/** How many lines from here belong to the property over them: what is set in under it, a plain list, a remark. A list or
 *  a remark with an empty line after it is writing that got in. */
function belonging(lines: string[], at: number): number {
  let n = at;
  while (n < lines.length && /^(?:[ \t]+\S|- |#(?!#))/.test(lines[n]) && !WRITING.test(lines[n].replace(/^#/, '').trim())) n++;
  if (n < lines.length && !NAMED.test(lines[n])) while (n > at && !/^[ \t]/.test(lines[n - 1])) n--;
  return n - at;
}

/** The value of a property on its line, without its quotes. */
const bare = (line: string): string => {
  const v = (NAMED.exec(line)?.[2] ?? '').trim();
  return /^(["']).*\1$/.test(v) ? v.slice(1, -1) : v;
};
/** A day, a time, a number, yes or no: a value whatever other notes say. */
const PLAIN = /^(?:\d{4}-\d\d-\d\d(?:[T ][\d:.+Z-]+)?|-?\d+(?:\.\d+)?|true|false)$/;

/** The words that were put in, when the properties are an earlier copy's with one run of words among them. */
function putInto(now: string, was: string): string | null {
  const more = now.length - was.length;
  if (more < 2) return null;
  let head = 0;
  while (head < was.length && now[head] === was[head]) head++;
  let tail = 0;
  while (tail < was.length && now[now.length - 1 - tail] === was[was.length - 1 - tail]) tail++;
  if (head + tail < was.length) return null;
  // The same letters on both sides of the place leave more than one: where a line or a word of the properties ends.
  let best = '';
  let most = -1;
  for (let at = was.length - tail; at <= head; at++) {
    const words = now.slice(at, at + more);
    const edge = (/^\s|^$/.test(was.slice(at)) ? 1 : 0) + (/\s$|^$/.test(was.slice(0, at)) ? 2 : 0) + (words.startsWith('\n') && words.endsWith('\n') ? 8 : 0) + (/^[^\p{Ll}\s]/u.test(words) ? 4 : 0) + (/[.!?)]$/.test(words) ? 1 : 0);
    if (edge > most) [best, most] = [words, edge];
  }
  return /\p{L}{2}|\d/u.test(best) ? best : null;
}

/** `earlier`: copies of the note as it was, newest first. */
export function repairProps(content: string, book: PropsBook, earlier: readonly string[] = []): PropsRepair | null {
  const fm = frontMatterRange(content);
  if (!fm || propsReadable(content)) return null;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const yaml = fm.yaml.replace(/\r\n/g, '\n').replace(/\n$/, '');
  const lines = yaml.split('\n');
  if (lines.length > MOST) return null;
  const body = content.slice(fm.to).replace(/\r\n/g, '\n').replace(/^\n+/, '');
  const made = (props: string, words: string): PropsRepair | null => {
    const moved = words.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
    const text = `---\n${props}\n---\n${moved ? `${moved}\n${body ? '\n' : ''}` : ''}${body}`;
    if (!propsReadable(text) || !frontMatterRange(text)) return null;
    return { text: eol === '\n' ? text : text.replace(/\n/g, eol), moved };
  };

  const quoted = lines.every((l) => !l.trim() || /^[ \t]|^- |^#/.test(l) || NAMED.test(l)) ? worked(lines, book) : null;
  if (quoted && !quoted.words) return made(quoted.props, '');
  for (const copy of earlier) {
    const was = propsReadable(copy) ? frontMatterRange(copy)?.yaml.replace(/\r\n/g, '\n').replace(/\n$/, '') : '';
    const words = was ? putInto(yaml, was) : null;
    // A property set since that copy was kept would go with the words: another copy, or the lines alone, may tell.
    const said = words?.split('\n').filter((l) => l.trim()) ?? [];
    const since = [said[0], said[said.length - 1]].some((l) => l !== undefined && book.known(NAMED.exec(l)?.[1] ?? ''));
    if (was && words !== null && !since) return made(was, words);
  }
  const out = worked(lines, book);
  return out && made(out.props, out.words);
}

/** Worked out from the lines alone. */
function worked(lines: string[], book: PropsBook): { props: string; words: string } | null {

  // Down from the top while each line is a property, or belongs to the one over it.
  const top: string[] = [];
  let i = 0;
  let halved = -1;
  while (i < lines.length) {
    const line = lines[i];
    if (NAMED.test(line) && !WRITING.test(NAMED.exec(line)![2] ?? '')) {
      const own = mended(line);
      if (own !== null) {
        top.push(own);
        i++;
        continue;
      }
      // Its value was cut in two: the rest of it closes what this line opened.
      const value = NAMED.exec(line)![2] ?? '';
      if (open(value)) halved = lines.findIndex((l, k) => k > i + 1 && readable([`${line}${l}`]));
      if (halved > 0) top.push(`${line}${lines[halved]}`);
      break;
    }
    const run = top.length || line.startsWith('#') ? belonging(lines, i) : 0;
    if (!run || !readable([...top, ...lines.slice(i, i + run)])) break;
    top.push(...lines.slice(i, i + run));
    i += run;
  }
  const from = halved > 0 ? i + 1 : i;

  // Up from the end, the same way: what follows the words that got in.
  let j = lines.length;
  let under: string[] = [];
  const tail: string[] = [];
  for (let k = lines.length - 1; k >= (halved > 0 ? halved + 1 : from); k--) {
    const line = lines[k];
    if (/^(?:[ \t]+\S|- )/.test(line) && !WRITING.test(line.trim())) {
      under.unshift(line);
      continue;
    }
    const own = NAMED.test(line) && !WRITING.test(NAMED.exec(line)![2] ?? '') ? mended(line) : null;
    if (own === null || !readable([own, ...under])) break;
    tail.unshift(own, ...under);
    under = [];
    j = k;
  }
  // Everything between them. A value cut in two with more words after its end isn't plain enough to mend.
  if (halved > 0 && j !== halved + 1) return null;
  let between = lines.slice(from, halved > 0 ? halved : j);

  // A name cut in two: its start stands alone on the first line of the words, its end in front of what follows them.
  const name = between[0] ?? '';
  if (halved < 0 && between.length > 2 && /^\p{Ll}[\p{L}_-]*$/u.test(name)) {
    const end = between[between.length - 1];
    if (/^:(?:[ \t]|$)/.test(end)) {
      if (!readable([name + end])) return null;
      tail.unshift(name + end);
      between = between.slice(1, -1);
    } else if (tail.length && /^[\p{Ll}_-]+:/u.test(tail[0]) && readable([name + tail[0]])) {
      tail[0] = name + tail[0];
      between = between.slice(1);
    }
  }

  // Two or more on their own under the words are enough; one on its own could be a line of the writing.
  if (!top.some((l) => NAMED.test(l)) && tail.filter((l) => NAMED.test(l)).length < 2) return null;

  // The end of a value cut in two stands on the last line of them, or in front of the properties that follow.
  const last = top[top.length - 1] ?? '';
  const cut = NAMED.exec(last);
  const rest = between[between.length - 1] ?? '';
  if (halved < 0 && cut && between.length > 1 && rest.trim()) {
    const value = (cut[2] ?? '').trim();
    const whole = `${last.replace(/[ \t]+$/, '')}${value ? '' : ' '}${rest.trimEnd()}`;
    const short = !WRITING.test(rest) && !/^[-*+>|#]|^\d+[.)] /.test(rest) && rest.trim().split(/\s+/).length <= 4 && rest.length <= 80;
    const word = /^\p{L}+$/u.test(value) && /^\p{Ll}+$/u.test(rest) && !!between[between.length - 2].trim();
    const one = !!value && (PLAIN.test(value + rest.trim()) || book.known(cut[1], value + rest.trimEnd()));
    if (((!value && short) || word || one) && readable([...top.slice(0, -1), whole, ...tail])) {
      top[top.length - 1] = whole;
      between = between.slice(0, -1);
    }
  }

  const props = [...top, ...tail];
  if (!readable(props)) return null;
  const words = between.join('\n');
  if (!words.trim()) return halved > 0 || props.join('\n') === lines.join('\n') ? null : { props: props.join('\n'), words: '' };
  return sure(lines, top, between, tail, book) ? { props: props.join('\n'), words } : null;
}

/** Whether every line beside the words is a whole property, and none of the words is a piece of one. */
function sure(lines: string[], top: string[], between: string[], tail: string[], book: PropsBook): boolean {
  const said = between.filter((l) => l.trim());
  const [first, last] = [said[0], said[said.length - 1]];
  const whole = (line: string | undefined): boolean => {
    if (line === undefined || line.startsWith('#')) return true;
    const m = NAMED.exec(line);
    if (!m || !book.known(m[1])) return false;
    const v = bare(line);
    // Quoted as it stood in the note, on a line that isn't two put together, it is whole by its own marks.
    if (/^(["']).*\1$|^\[.*\]$/.test((m[2] ?? '').trim()) && lines.includes(line)) return true;
    // Two pieces put together are one value only when it is one by itself: words between them can look like a link's own label.
    if (!lines.includes(line) && /[#|]/.test(v)) return false;
    return PLAIN.test(v) || book.known(m[1], v);
  };
  if (top.length) {
    const end = top[top.length - 1];
    if (!NAMED.test(end) ? !/^[ \t]*- (?:"[^"]*"|'[^']*'|[^"'[\]{}]*)$/.test(end) || !lines.includes(end) || WRITING.test(end) || !listed(top, book) : !whole(end)) return false;
  }
  if (!whole(tail[0])) return false;
  const started = /^([^:]+):/.exec(first);
  if (started && book.known(started[1])) return false;
  // A name with the words run in between its letters: its start is on the first line of them, its end on the last.
  const ends = [...last.matchAll(/([\p{L}\p{N}_-]*):(?=\s|$)/gu)].map((m) => m[1].toLowerCase());
  if (ends.length) for (const name of book.names()) for (let k = 1; k <= name.length && first.toLowerCase().startsWith(name.slice(0, k)); k++) if (ends.some((e) => e.endsWith(name.slice(k)))) return false;
  if (/^[ \t]+- |^- ["']?\[?\[?$|^["'[\]]/.test(first) || /["'\]]$/.test(last) && !/\[\[[^[\]]+\]\]$/.test(last)) return false;
  // Words run straight into the name of the property that follows them, or into an item of its list.
  if (/\S[ \t]*- ["']?\[\[/.test(last)) return false;
  for (const m of last.matchAll(/([\p{L}\p{N}_-]+):(?=\s|$)/gu)) for (let k = 0; k < m[1].length; k++) if (book.known(m[1].slice(k)) && (k > 0 || (m.index > 0 && !/\s/.test(last[m.index - 1])))) return false;
  return true;
}

/** An item just over the words is the list's own when other notes have it there too. */
function listed(top: string[], book: PropsBook): boolean {
  const name = NAMED.exec(top.findLast((l) => NAMED.test(l)) ?? '')?.[1];
  const item = top[top.length - 1].replace(/^[ \t]*- /, '').trim();
  return !!name && (/^(["']).*\1$/.test(item) || book.known(name, item));
}

/** Stops a change that would leave the properties of a note unreadable when they could be read before it. */
export function keepPropsReadable(before: string, after: string): void {
  if (before && propsReadable(before) && !propsReadable(after))
    throw new Error('That would put words among the properties at the top of the note, so nothing was changed. Put words under the closing --- line, and set properties as properties.');
}
