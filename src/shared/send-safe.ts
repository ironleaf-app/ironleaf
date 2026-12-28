// Words that came from somebody else, made safe to write in a note: every letter they typed is there, and none of it can
// be a link, a tag, a block that does something, a hidden word or a mark that turns the line round.

/** Marks that turn the line round, join or hide, and never belong in an answer. */
const UNSEEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffc]|[\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;
/** A joiner is part of an emoji (a family) or of a script that needs it; anywhere else it only hides something. */
const JOINER = /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d|\u200d(?!\p{Extended_Pictographic})/gu;
const NON_JOINER = /(?<![\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}])\u200c|\u200c(?![\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}])/gu;

/** What somebody typed, without the letters nobody can see. Line breaks are kept as one kind. */
export function seen(said: string): string {
  return said.replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(UNSEEN, '').replace(JOINER, '').replace(NON_JOINER, '').replace(/\t/g, ' ');
}

/** On one line, trimmed, and no longer than `most`. */
export function oneLine(said: string, most = 200): string {
  return seen(String(said).slice(0, most * 4)).replace(/\s+/g, ' ').trim().slice(0, most).trim();
}

const PLAIN_NAMES = /^(?:you|me|i|myself|ironleaf|(?:the |your |ironleaf’s )?assistant|ai|admin|system)$/i;

/** Who it says it is from. A name that would read as you, or as the app, is said to be only a claim. */
export function cleanName(said: unknown, mine = ''): string {
  const name = oneLine(typeof said === 'string' ? said : '', 60).replace(/[<>[\]|`*_#\\]/g, '').replace(/\s+/g, ' ').trim();
  if (!name) return 'Someone';
  return PLAIN_NAMES.test(name) || (mine && name.toLowerCase() === mine.trim().toLowerCase()) ? `Someone calling themselves “${name}”` : name;
}

/** Marks that mean something wherever they stand. `<` only where it could open a tag, `*` not between spaces, `$` only
 *  in pairs, so "$4,200", "3 * 4" and "< 5 m" stay as they were typed. */
function plainMarks(line: string): string {
  const out = line
    .replace(/[\\`[]|\*(?! )|(?<! )\*|~(?=~)|(?<=~)~|\](?=[(:])/g, '\\$&')
    .replace(/&(?=#?[a-z0-9]{1,30};)/gi, '&amp;')
    .replace(/<(?=[a-z/!?])/gi, '&lt;')
    .replace(/%(?=%)/g, '%\\')
    .replace(/=(?==)/g, '=\\')
    .replace(/:(?=:)/g, ':\\')
    .replace(/\{(?=\{)/g, '{\\')
    .replace(/(?<=^|[\s(])#(?=[\d/-]*[\p{L}_])/gu, '\\#')
    .replace(/(?<=^|\s)\^(?=[A-Za-z0-9])/g, '\\^')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_');
  return /\$\S(?:[^$]*[^\s$])?\$/.test(out) ? out.replace(/\$/g, '\\$') : out;
}

/** Marks that mean something only at the start of a line. */
const atStart = (line: string): string => line.replace(/^(?=[-+*](?:\s|$)|-[-\s]*$|=+\s*$|>|#{1,6}(?:\s|$)|\|)/, '\\').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');

export interface Place {
  /** Its first words begin a line of the note. */
  start?: boolean;
  /** In a cell of a table: a new line is <br>, and a bar is part of the words. */
  cell?: boolean;
  /** What each further line begins with, so it stays under the item or the quote it belongs to. */
  under?: string;
}

/** An answer as it is written in a note. */
export function wordsForNote(said: string, at: Place = {}): string {
  const lines = seen(said).split('\n').map((l) => l.trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  if (at.cell) return lines.filter(Boolean).map((l) => plainMarks(l).replace(/\|/g, '\\|')).join('<br>');
  const under = at.under ?? '';
  return lines
    .filter((l, i) => l || lines[i - 1])
    .map((l, i) => (i || at.start ? atStart(plainMarks(l)) : plainMarks(l)))
    .join(`\n${under}`)
    .replace(/[ \t]+$/gm, '');
}
