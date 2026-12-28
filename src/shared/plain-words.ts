// Finding a thing by saying it plainly: "make text bigger", "centre this", "colour of the words". Small words are left out,
// everyday words stand for the ones on the buttons, and a slip of the finger still finds it. Pure: the bar of tools, Ctrl+K
// and search all ask here.

const SMALL = new Set('a an and at be can do does for from get give go have how i in into is it its me my of on or please put set so some that the them then there these this those to turn up use want what where which with you your make made making change add insert show'.split(' '));

/** Everyday words, and the ones on the buttons that mean them. */
const SAME: Record<string, string[]> = {
  text: ['words'], writing: ['words'], letters: ['font', 'words'], letter: ['font'], typeface: ['font'],
  big: ['bigger', 'size'], bigger: ['size'], larger: ['bigger'], large: ['bigger', 'size'], increase: ['bigger'], enlarge: ['bigger'], huge: ['bigger'],
  small: ['smaller', 'size'], smaller: ['size'], tiny: ['smaller'], shrink: ['smaller'], reduce: ['smaller'],
  color: ['colour'], coloured: ['colour'], colored: ['colour'], colors: ['colour'], colours: ['colour'], red: ['colour'], blue: ['colour'], green: ['colour'],
  center: ['centre'], centered: ['centre'], centred: ['centre'], middle: ['centre'],
  photo: ['picture'], photos: ['picture'], image: ['picture'], images: ['picture'], pic: ['picture'], screenshot: ['picture'],
  grid: ['table'], spreadsheet: ['table'], columns: ['column'], rows: ['row'],
  dots: ['bulleted'], bullet: ['bulleted'], bullets: ['bulleted'], points: ['bulleted'], numbers: ['numbered'], checkbox: ['tick'], checklist: ['tick'], tickbox: ['tick'], todo: ['task', 'tick'],
  thick: ['bold'], dark: ['dark', 'bold'], slanted: ['italic'], url: ['link'], hyperlink: ['link'], website: ['link'],
  marker: ['highlight'], highlite: ['highlight'], hilite: ['highlight'], unformat: ['clear'], remove: ['clear', 'delete'], reset: ['clear'], rid: ['clear', 'delete'], space: ['spacing'], gap: ['spacing'], gaps: ['spacing'],
  hide: ['hide'], undo: ['undo'], back: ['undo', 'back'], bin: ['delete'], print: ['print', 'pdf'], word: ['words', 'word'],
};

export const plain = (s: string): string[] =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How many slips apart two words are (a letter missing, extra, wrong, or two swapped), up to `most`; more than that is `most + 1`. */
export function slips(a: string, b: string, most: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let n = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2] + 1);
      row.push(n);
      if (n < least) least = n;
    }
    if (least > most) return most + 1;
    before = last;
    last = row;
  }
  return Math.min(last[b.length], most + 1);
}

/** The slips a word of this length is allowed: none in a short one, where one letter makes another word. */
export const allowed = (length: number): number => (length < 4 ? 0 : length < 8 ? 1 : 2);

/** How well one asked word fits one said word, 0 to 1. */
function fit(asked: string, said: string): number {
  if (asked === said) return 1;
  if (said.startsWith(asked)) return 0.7 + 0.25 * (asked.length / said.length);
  if (asked.length > 4 && asked.startsWith(said) && said.length > 3) return 0.6;
  if (asked.length > 3 && said.includes(asked)) return 0.4;
  const most = allowed(asked.length);
  if (!most) return 0;
  const n = slips(asked, said.length > asked.length + 1 ? said.slice(0, asked.length) : said, most);
  return n <= most ? 0.5 - 0.12 * n : 0;
}

/** How well typed words fit a name with a slip or two in them ("rosater" for "Roaster service"), 0 to 1: 0 when any of them
 *  fits none of its words. */
export function nearName(typed: string, name: string): number {
  const asked = plain(typed);
  const said = plain(name);
  if (!asked.length || !said.length || !asked.some((w) => w.length > 3)) return 0;
  let sum = 0;
  for (const w of asked) {
    const best = Math.max(...said.map((s) => fit(w, s)));
    if (best <= 0) return 0;
    sum += best;
  }
  return sum / asked.length;
}

export interface Said {
  name: string;
  keywords?: string;
}

/** How well plain words fit a thing's name and its other words: 0 is not at all. Every word that says something has to fit. */
export function saysIt(asked: string, thing: Said): number {
  const all = plain(asked);
  const words = all.filter((w) => !SMALL.has(w));
  const ask = words.length ? words : all;
  if (!ask.length) return 0;
  const name = plain(thing.name);
  const more = plain(thing.keywords ?? '');
  let sum = 0;
  let missed = 0;
  for (const w of ask) {
    let best = 0;
    for (const [i, x] of [w, ...(SAME[w] ?? [])].entries()) {
      const own = i ? 0.85 : 1;
      for (const n of name) best = Math.max(best, own * fit(x, n));
      for (const n of more) best = Math.max(best, 0.8 * own * fit(x, n));
    }
    if (!best) missed++;
    sum += best;
  }
  // One word of several may be beside the point ("make this title red please").
  if (missed && (ask.length < 3 || missed > 1)) return 0;
  const tight = name.length ? Math.min(1, ask.length / name.length) : 0;
  return (sum / ask.length) * (missed ? 0.6 : 1) + 0.08 * tight;
}

/** What fits the words asked, best first. `nearer` lifts the things that belong where the asking is done. */
export function findPlain<T extends Said>(asked: string, things: readonly T[], most = 8, nearer?: (t: T) => boolean): T[] {
  const fits = things.map((t, i) => ({ t, i, n: saysIt(asked, t) })).filter((x) => x.n > 0.3);
  // Beside something that fits well, a half fit is only noise.
  const least = 0.6 * Math.max(0, ...fits.map((x) => x.n));
  return fits
    .filter((x) => x.n >= least)
    .map((x) => (nearer?.(x.t) ? { ...x, n: x.n + 0.15 } : x))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, most)
    .map((x) => x.t);
}
