// SPDX-License-Identifier: AGPL-3.0-or-later
// How a picture stands in a note (9.0): its width, its side of the page and the words under it, kept where Markdown apps
// already keep a picture's size, after the bar: ![[roaster.jpg|The roaster at first light|caption|center|320]] and
// ![The roaster at first light|caption|center|320](roaster.jpg). Words that aren't one of ours say what the picture is, as
// they always have; "caption" also shows them under it. See docs/FORMAT.md.

export type Place = 'left' | 'center' | 'right' | 'beside-left' | 'beside-right';
export interface PictureLook {
  /** What the picture is, for someone who can't see it. */
  words: string;
  /** Those words also stand under it. */
  caption: boolean;
  place: Place | null;
  width: number | null;
  height: number | null;
}
const PLACES = new Set<string>(['left', 'center', 'right', 'beside-left', 'beside-right']);
export const isBeside = (p: Place | null): boolean => !!p && p.startsWith('beside');
/** How wide a picture beside words is until it is dragged. */
export const BESIDE_WIDTH = 260;

/** The parts after a picture's name ("The roaster|center|320"). */
export function readPicture(text: string): PictureLook {
  const look: PictureLook = { words: '', caption: false, place: null, width: null, height: null };
  const words: string[] = [];
  const parts = text.split('|');
  parts.forEach((raw, i) => {
    const part = raw.replace(/\\$/, '').trim();
    const size = /^(\d{1,5})(?:x(\d{1,5}))?$/.exec(part);
    // A size, a side and "caption" come after the words, so a picture called just "left" or "2024" keeps its name.
    if (size && (i > 0 || parts.length === 1)) [look.width, look.height] = [Number(size[1]), size[2] ? Number(size[2]) : null];
    else if (PLACES.has(part) && (i > 0 || parts.length > 1)) look.place = part as Place;
    else if (part === 'caption' && i > 0) look.caption = true;
    else if (part) words.push(part);
  });
  look.words = words.join(', ');
  return look;
}
/** The same, written: '' when there is nothing to say. */
export function writePicture(look: PictureLook): string {
  const words = look.words.replace(/[|[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const rest = [words && look.caption ? 'caption' : '', look.place ?? '', look.width ? `${Math.round(look.width)}${look.height ? `x${Math.round(look.height)}` : ''}` : ''].filter(Boolean);
  // A side with no words before it keeps an empty first part, so it is never read as the picture's words.
  return words ? [words, ...rest].join('|') : rest.length === 1 && look.width && !look.place ? rest[0] : rest.length ? ['', ...rest].join('|') : '';
}

export interface PictureAt {
  from: number;
  to: number;
  /** [[wiki]] or ![alt](address). */
  wiki: boolean;
  target: string;
  look: PictureLook;
}
/** The pictures written in a line, whatever they point at (a view or a note is written the same way: ask what the file is). */
export function picturesIn(line: string): PictureAt[] {
  const out: PictureAt[] = [];
  for (const m of line.matchAll(/!\[\[([^\]\n|#]+)(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]|!\[((?:\\.|[^\]\\\n])*)\]\((<[^>\n]+>|(?:[^()\s]|\([^()\s]*\))+)(\s+"[^"\n]*")?\)/g)) {
    const wiki = m[1] !== undefined;
    out.push({ from: m.index, to: m.index + m[0].length, wiki, target: wiki ? m[1].replace(/\\$/, '').trim() : m[5].replace(/^<|>$/g, ''), look: readPicture((wiki ? m[3] : m[4]) ?? '') });
  }
  return out;
}
export function pictureText(p: Pick<PictureAt, 'wiki' | 'target' | 'look'>): string {
  const said = writePicture(p.look);
  if (p.wiki) return `![[${p.target}${said ? `|${said}` : ''}]]`;
  return `![${said}](${/\s/.test(p.target) ? `<${p.target}>` : p.target})`;
}
/** Whether a line holds pictures and nothing else. */
export function onlyPictures(line: string, isPicture: (target: string) => boolean): PictureAt[] | null {
  const all = picturesIn(line);
  if (!all.length || !all.every((p) => isPicture(p.target))) return null;
  let rest = line;
  for (const p of [...all].reverse()) rest = rest.slice(0, p.from) + rest.slice(p.to);
  return rest.trim() ? null : all;
}
/** "Roaster (cropped).jpg" → "Roaster.jpg": the picture a changed one was made from. */
export function madeFrom(name: string): string | null {
  const m = /^(.*?)(?: \((?:cropped|marked)\))+( \d+)?(\.[a-z0-9]+)$/i.exec(name);
  return m ? m[1] + m[3] : null;
}
export function madeName(name: string, how: 'cropped' | 'marked', ext: string): string {
  const bare = name.replace(/\.[a-z0-9]+$/i, '').replace(/ \(cropped\)| \(marked\)/g, '').replace(/ \d+$/, (n) => (madeFrom(name) ? '' : n));
  return `${bare}${/\(cropped\)/.test(name) && how === 'marked' ? ' (cropped)' : ''} (${how})${ext}`;
}
