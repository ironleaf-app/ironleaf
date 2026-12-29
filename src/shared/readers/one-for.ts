// SPDX-License-Identifier: AGPL-3.0-or-later
// One page made for one reader: the lines of it they need, each as they would read it, in the order they stand. An AI can
// choose and word them; what it words is held to the line it came from, so a figure or a name it adds costs it that line.
// Pure.

import { changeProps, frontMatterRange } from '../frontmatter';
import { findTasks, longDay } from '../hub';
import { frontOf } from '../page-back';
import { cleanFileName } from '../paths';
import { unsaid } from '../stood';
import { itsWords } from '../tasks';

/** A line of the page, or a table, a picture or a block of code, which goes whole or not at all. */
export interface Item {
  n: number;
  /** Where it stands, first line and last. */
  from: number;
  to: number;
  is: 'line' | 'heading' | 'whole';
  /** What it opens with: a bullet, a number, a heading's marks. */
  mark: string;
  /** As its reader would have it: links as their names, a job as a line with its day. */
  words: string;
  /** Deeper is smaller; 0 for anything but a heading. */
  level: number;
}

const FENCE = /^\s*(```|~~~)/;
const OPENS = /^(\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)?)(\[.\]\s+)?/;
const named = (s: string): string => s.replace(/!?\[\[(?:[^\]|]{1,300}\|)?([^\]|]{1,300})\]\]/g, (_, t: string) => t.replace(/^.*\/(?=[^/]+$)/, '').replace(/#.*$/, '')).replace(/%%[^%]*%%|<!--.*?-->|\s\^[\w-]{1,60}\s*$/g, '').replace(/\[\^[\w-]{1,20}\]/g, '').trimEnd();

/** The page in pieces. `today` is for saying a job's day. */
export function itemsOf(page: string, today: string): Item[] {
  const front = frontOf(page);
  const lines = front.split(/\r?\n/);
  const start = (() => { const fm = frontMatterRange(front); return fm ? front.slice(0, fm.to).split('\n').length - 1 : 0; })();
  const tasks = new Map(findTasks(front).map((t) => [t.line, t]));
  const out: Item[] = [];
  const add = (item: Omit<Item, 'n'>): void => void (item.words.trim() && out.push({ n: out.length + 1, ...item }));
  for (let i = start; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim() || /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(l) || /^\[\^[\w-]+\]:/.test(l)) continue;
    const whole = FENCE.exec(l) ? (from: number) => { let j = from + 1; while (j < lines.length && !lines[j].trim().startsWith(FENCE.exec(l)![1])) j++; return Math.min(j, lines.length - 1); }
      : /^\s*\|/.test(l) ? (from: number) => { let j = from; while (j + 1 < lines.length && /^\s*\|/.test(lines[j + 1])) j++; return j; }
        : /^\s*!\[/.test(l) ? (from: number) => from : null;
    if (whole) {
      const to = whole(i);
      add({ from: i, to, is: 'whole', mark: '', words: lines.slice(i, to + 1).join('\n'), level: 0 });
      i = to;
      continue;
    }
    const head = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (head) { add({ from: i, to: i, is: 'heading', mark: `${head[1]} `, words: named(head[2]), level: head[1].length }); continue; }
    const mark = OPENS.exec(l)!;
    const task = mark[2] ? tasks.get(i) : undefined;
    const said = named(mark[2] ? itsWords(l.slice(mark[0].length)) : l.slice(mark[0].length));
    const words = !mark[2] ? said : `${said.replace(/[.\s]+$/, '')}${/\[[xX]\]/.test(mark[2]) ? ' (done)' : task?.due ? `, by ${longDay(task.due, today)}` : ''}`;
    add({ from: i, to: i, is: 'line', mark: mark[1], words, level: 0 });
  }
  return out;
}

export interface Chosen {
  n: number;
  /** As it is to read; without it, as it stands. */
  words?: string;
}

export const wordSystem = `You are given a page and told who is going to read it. Its lines have numbers; a line opening with # is a heading, there only to say what stands under it. Decide line by line whether that reader needs it, and say the ones they need in plain words they would use themselves.
Start with one line, "They need:", saying what this reader has to know, decide or do.
Then go through every number in order, one line each, in one of these two forms:
7| no, and in a few words whose it is instead
7| yes: the line as you would say it to them
It is "no" when it is for somebody else: how the work is done, what is measured or fitted, what it costs the writer, a price somebody else pays, a job somebody else does, what they know already. It is "yes" when it asks something of them, costs them something, changes their day, or says when.
A yes is said shortly and warmly, straight to that reader ("you", never their name), without the trade's words. A job that is somebody else's still says whose it is. For a table, a picture or a drawing write yes: and nothing after it, and it goes in as it is.
Keep every figure, day, name and place a yes line has. Never add one, and never add a reason, a promise, a thanks, or what it means for them, when the line does not say so. What is not done stays not done. Do not join two lines.
Answer with nothing but those lines.`;

/** The lines an answer says nothing of, of those it was asked about: an AI stops short on a long page. */
export function unread(said: string, items: readonly Item[]): Item[] {
  const had = new Set([...said.matchAll(/^\s*(\d{1,4})\s*\|/gm)].map((m) => Number(m[1])));
  return items.filter((i) => i.is !== 'heading' && !OURS.test(i.words) && !had.has(i.n));
}

export function wordAsk(items: readonly Item[], who: { name: string; is?: string; likes?: readonly string[] }, title: string): string {
  const asked = items.filter((i) => !OURS.test(i.words));
  const lines = asked.map((i) => (i.is === 'heading' ? `\n# ${i.words}` : `${i.n}| ${i.is === 'whole' ? `(${/^\s*\|/.test(i.words) ? 'a table' : /^\s*!\[/.test(i.words) ? 'a picture' : 'a drawing or code'}) ${i.words.replace(/\s*\n\s*/g, ' / ').slice(0, 600)}` : i.words}`));
  const numbers = asked.filter((i) => i.is !== 'heading').map((i) => i.n);
  return [`It is for ${who.name}${who.is ? `, ${who.is}` : ''}.`, ...(who.likes?.length ? [`What is known of how they like things: ${who.likes.slice(0, 5).map((l) => l.replace(/[.\s]+$/, '')).join('; ')}.`] : []), `The page is called “${title}”. Its numbers go from ${numbers[0]} to ${numbers.at(-1)}.`, lines.join('\n').trim()].join('\n\n');
}

/** What only the writer's own side should read. An AI has let such a line through, so it is never asked. */
const OURS = /\b(?:our (?:own )?(?:cost|costs|margin|price from)|(?:costs?|charged?|charges) (?:us|me)|margins?|mark-?up|profits?|between (?:us|ourselves)|in confidence|confidential|(?:don['’]t|do not|not to) (?:tell|mention|say|let)|keep (?:this|it) (?:quiet|to ourselves))\b/i;
export const isOurs = (words: string): boolean => OURS.test(words);

const NOT = /\b(?:not|never|no longer|cannot|unable|without|none|nobody|nothing|refuse\w*)\b|n['’]t\b|\bno\b/i;
/** Without what an AI likes to add on the end: ", so please hold off until we tell you", when the line gives no reason. */
const plain = (words: string, was: string): string => {
  const m = /^(.{12,}?)[,;]? (?:so|because|since|as|which means|meaning)\b(?! (?:soon|far|long|well|many|much)\b)/i.exec(words);
  return !m || /\b(?:so|because|since|as|which means|meaning)\b/i.test(was) || unsaid(was, [m[1]]).length ? words : `${m[1].replace(/[.,;\s]+$/, '')}.`;
};
/** What the AI chose, held to the page: a line it gave a figure or a name of its own, or turned round, is said as it stands. */
export function readChosen(said: string, items: readonly Item[], who = '', known: readonly string[] = []): Chosen[] | null {
  const [reader] = who.split(/\s+/);
  // Whose job it is may not go missing: "Mia to empty the cupboards" is not "Please empty the cupboards" to anybody else.
  const others = known.flatMap((k) => k.split(/\s+/)[0]).filter((k) => k.length > 1 && k !== reader);
  const has = (t: string, name: string): boolean => t.split(/[^\p{L}]+/u).includes(name);
  const at = new Map(items.map((i) => [i.n, i]));
  const out = new Map<number, Chosen>();
  for (const m of said.matchAll(/^\s*(\d{1,4})\s*\|[ \t]*(yes|no)\b[ \t]*[:,.;-]?[ \t]*(.*?)\s*$/gim)) {
    const item = at.get(Number(m[1]));
    if (!item || item.is === 'heading' || out.has(item.n) || m[2].toLowerCase() === 'no' || OURS.test(item.words)) continue;
    const words = plain(m[3].replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+]|\d{1,3}[.)])\s+/, '').trim(), item.words);
    const as = item.is === 'whole' || !words || words === item.words || words.length > item.words.length * 2 + 60
      || unsaid(words, [item.words]).length || unsaid(item.words, [words, who]).length || NOT.test(words) !== NOT.test(item.words)
      || others.some((o) => has(item.words, o) && !has(words, o)) ? undefined : words;
    out.set(item.n, { n: item.n, ...(as && { words: /^\p{Lu}/u.test(item.words) ? as[0].toLocaleUpperCase() + as.slice(1) : as }) });
  }
  return out.size ? [...out.values()].toSorted((a, b) => a.n - b.n) : null;
}

/** The page as it would be for them, and where each line of it came from. */
export interface Made {
  name: string;
  text: string;
  /** The words of each line, and those of the line of the page it is. */
  lines: { of: string; mine: string }[];
}
export function makeFor(page: string, title: string, link: string, who: string, chosen: readonly Chosen[], today: string): Made {
  const items = itemsOf(page, today);
  const pick = new Map(chosen.map((c) => [c.n, c]));
  // Its own name is the new page's name.
  const own = items[0]?.level === 1 ? items[0].n : 0;
  const kept = items.filter((i) => (pick.has(i.n) || (i.is === 'heading' && !OURS.test(i.words))) && i.n !== own);
  // A heading with nothing left under it goes too.
  const use = kept.filter((i, x) => i.is !== 'heading' || kept.slice(x + 1).some((j, y, rest) => j.is !== 'heading' && !rest.slice(0, y).some((k) => k.is === 'heading' && k.level <= i.level)));
  const lines: string[] = [];
  let count = 0;
  const from: Made['lines'] = [];
  for (const [x, i] of use.entries()) {
    const before = use[x - 1];
    const listed = (j: Item): boolean => /\S/.test(j.mark) && j.is === 'line';
    // Numbered again, since some may have gone.
    const numbered = /^(\s*)\d+([.)]\s+)$/.exec(i.mark);
    count = numbered ? count + 1 : listed(i) && /^\s/.test(i.mark) ? count : 0;
    if (before && !(listed(before) && listed(i))) lines.push('');
    const mine = pick.get(i.n)?.words ?? i.words;
    lines.push((numbered ? `${numbered[1]}${count}${numbered[2]}` : i.mark) + mine);
    from.push({ of: i.words.replace(/\n/g, ' '), mine: mine.replace(/\n/g, ' ') });
  }
  const props = changeProps('', (doc) => { doc.set('from_page', link); doc.set('for', who); });
  const name = `${title}, for ${who}`;
  return { name: cleanFileName(name, 'Page', 120), text: `${props.trimEnd()}\n\n# ${name}\n\n${lines.join('\n')}\n`, lines: from };
}
