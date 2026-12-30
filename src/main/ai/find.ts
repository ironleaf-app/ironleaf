// Finding the words that answer a question. One way for the chat, the Search page's answers and every tool that looks
// through the notes: the notes that match by words, by meaning, by name and by link are cut into passages, and the best
// passages come back with their note, their heading and their lines, so an answer can point at the exact place.
//
// Nothing is sent anywhere to find them. The index handed in is already the caller's own view of the notes (its privacy
// levels, private notes and left-out folders), so nothing it may not read can turn up here.

import { bestLines, lineScore, meaningWords } from '../../shared/meaning';
import { chunkNote, quoteOf, terms, type Chunk } from '../../shared/notebook';
import type { NoteMeta } from '../../shared/types';
import { frontMatterRange } from '../../shared/frontmatter';
import type { VaultIndex } from '../indexer';

/** The parts of the index finding needs. */
export type Findable = Pick<VaultIndex, 'allMeta' | 'backlinks' | 'content' | 'get' | 'isExcluded' | 'isQuiet' | 'isTemplate' | 'outgoing' | 'retrieve' | 'search' | 'searchAsync'>;

/** A piece of a note that bears on the question, and where it is. */
export interface Passage {
  path: string;
  title: string;
  heading?: string;
  /** Its first and last lines in the note, from 0. */
  line: number;
  endLine: number;
  text: string;
  /** The note was last changed then. */
  changed?: number;
  /** The note open beside the question. */
  open?: true;
  score: number;
}

export interface Found {
  passages: Passage[];
  /** Few of the question's words are in what was found: worth another look before saying the notes don't have it. */
  thin: boolean;
  /** Of those notes, the ones the question calls by name, the plainest first. */
  named: string[];
}

export interface FindRequest {
  index: Findable;
  question: string;
  /** The question before it, for a short follow-up ("and the other one?"). */
  previous?: string;
  /** The note open beside the question, with its words as they are now when they aren't saved yet. */
  open?: { path: string; text?: string };
  /** Only the open note, or only notes under this folder (or this one note). */
  within?: string;
  passages?: number;
  chars?: number;
  /** Folders kept out of view are looked in too (the person named one). */
  quiet?: boolean;
  now?: Date;
}

const PASSAGES = 10;
const CHARS = 14_000;
/** Notes looked at closely: enough that a right one ranked low still gets its chance. */
const NOTES = 36;
/** A note this short goes whole. */
const WHOLE = 1_400;
const PER_NOTE = 3;
/** A note asked about by its name goes whole up to this long; a longer one gives more of itself than the others do. */
const NAMED_WHOLE = 5_000;
const PER_NAMED = 8;

/** Words of a question that say how it is asked, not what about. */
const ASKING = new Set(
  terms(
    'tell show give find list look know need want say said think note notes write wrote written about summary summarise summarize explain describe remind please help thing things stuff something anything everything one ones get got going go make made way ways lot does did done today yesterday tomorrow tonight week weeks month months last next monday tuesday wednesday thursday friday saturday sunday lately recently recent latest',
  ),
);

const DAY = 86_400_000;
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** The stretch of days a question is about ("last week", "yesterday", "lately"), when it says one. */
export function daysMeant(question: string, now: Date): { from: number; to: number } | null {
  const q = question.toLowerCase();
  const today = startOf(now);
  const monday = today - ((now.getDay() + 6) % 7) * DAY;
  // A day by its name: the last one gone, or the next with "next", "on Friday's" being read as the nearest.
  const named = /\b(?:(next|this|last|on)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.exec(q);
  if (named) {
    const want = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(named[2]);
    const past = named[1] === 'last' || /\b(?:did|was|were|wrote|said|happened|had|went|met|talked|decided|agreed)\b/.test(q);
    const gap = past ? -(((now.getDay() - want + 6) % 7) + 1) : (want - now.getDay() + 7) % 7;
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + gap).getTime();
    return { from: day, to: day + DAY };
  }
  if (/\btomorrow\b/.test(q)) return { from: today + DAY, to: today + 2 * DAY };
  if (/\bnext week\b/.test(q)) return { from: monday + 7 * DAY, to: monday + 14 * DAY };
  if (/\byesterday\b/.test(q)) return { from: today - DAY, to: today };
  if (/\b(?:today|this (?:morning|afternoon)|tonight)\b/.test(q)) return { from: today, to: today + DAY };
  if (/\blast week\b/.test(q)) return { from: monday - 7 * DAY, to: monday };
  if (/\bthis week\b/.test(q)) return { from: monday, to: monday + 7 * DAY };
  if (/\blast month\b/.test(q)) return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), to: new Date(now.getFullYear(), now.getMonth(), 1).getTime() };
  if (/\bthis month\b/.test(q)) return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: today + DAY };
  if (/\b(?:lately|recently|recent|latest|newest)\b/.test(q)) return { from: today - 21 * DAY, to: today + DAY };
  return null;
}

/** The day a note is about: the date in its name or its properties, else when it was last changed. */
function dayOf(meta: NoteMeta): number | undefined {
  const named = /(\d{4})-(\d{2})-(\d{2})/.exec(String(meta.props?.date ?? '')) ?? /(\d{4})-(\d{2})-(\d{2})/.exec(meta.path);
  if (named) return new Date(Number(named[1]), Number(named[2]) - 1, Number(named[3])).getTime();
  return meta.mtime;
}

/** The parts of a project's page that say how it is going. */
const STANDING = /\b(?:status|updates?|risks?|summary|progress|health)\b/i;

/** Whether two passages say the same thing: nearly all the words of each are in the other. */
function sameWords(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): boolean {
  if (Math.min(a.size, b.size) < Math.max(a.size, b.size) * 0.85) return false;
  let both = 0;
  for (const w of a.keys()) if (b.has(w)) both++;
  return both / (a.size + b.size - both) >= 0.85;
}

/** A note's properties as a passage of their own ("status: active", "due: …"): often the very answer. */
function propsChunk(path: string, title: string, text: string): Chunk | null {
  const fm = frontMatterRange(text);
  if (!fm) return null;
  const body = text
    .slice(0, fm.to)
    .replace(/^---\r?\n/, '')
    .replace(/\r?\n(?:---|\.\.\.)[ \t]*\r?\n?$/, '')
    .trim();
  if (!body) return null;
  return { key: `${path}#props`, path, title, kind: 'note', heading: 'Properties', line: 1, endLine: body.split('\n').length, text: body.slice(0, 900) };
}

/** Whether two words are the same one, give or take an ending ("roast" and "roaster" are not). */
const inWords = (words: ReadonlySet<string>, w: string) => words.has(w) || (w.length > 5 && [...words].some((x) => x.length > 5 && (x.startsWith(w) || w.startsWith(x)) && Math.abs(x.length - w.length) <= 2));

/**
 * The passages that bear on a question, best note first and each note's own in the order they are written.
 */
export async function findPassages(req: FindRequest): Promise<Found> {
  const { index } = req;
  const now = req.now ?? new Date();
  const limit = req.passages ?? PASSAGES;
  const room = req.chars ?? CHARS;
  const asked = [...new Set(terms(req.question))];
  let wanted = asked.filter((w) => !ASKING.has(w));
  // A short follow-up leans on the question before it.
  if (req.previous && wanted.length < 3) wanted = [...new Set([...wanted, ...terms(req.previous).filter((w) => !ASKING.has(w))])];
  if (!wanted.length) wanted = asked;
  const inside = (p: string) => !req.within || p === req.within || p.startsWith(`${req.within.replace(/\/+$/, '')}/`);
  const templates = !!req.within || /\btemplates?\b/i.test(req.question);
  const may = (p: string) => inside(p) && !index.isExcluded(p) && (req.quiet || !!req.within || !index.isQuiet(p)) && (templates || !index.isTemplate(p));

  // Each way of looking gives an order of notes; a note high in several of them comes out on top.
  const score = new Map<string, number>();
  const rank = (paths: Iterable<string>, weight: number) => {
    let at = 0;
    const seen = new Set<string>();
    for (const p of paths) {
      if (seen.has(p) || !may(p)) continue;
      seen.add(p);
      score.set(p, (score.get(p) ?? 0) + weight / (6 + at++));
    }
  };
  const meaning = new Set<string>();
  const words = req.question.trim();
  if (wanted.length || words) {
    try {
      const hits = await index.searchAsync(words, 24, 1);
      for (const h of hits) if (h.meaning) meaning.add(h.path);
      rank(hits.map((h) => h.path), 1.6);
    } catch {
      // The words alone still find it below.
    }
  }
  if (wanted.length) {
    rank(index.retrieve(wanted.join(' '), 40, 120_000).map((c) => c.path), 1.4);
    try {
      rank(index.search(wanted.slice(0, 12).join(' OR '), 40, 1).map((h) => h.path), 1);
    } catch {
      // A word the search language reads as something else.
    }
  }

  const metas = index.allMeta().filter((m) => may(m.path));
  // The notes it calls by name ("the Harbour Street planning meeting"), a day in the name aside: most of the name's
  // words are in the question, and there are at least two of them.
  const called = new Map<string, number>();
  if (wanted.length) {
    // By name: the title, other names, the folder. A rare word in a name says more than a common one.
    const names = metas.map((m) => ({ m, words: new Set(terms(`${m.title} ${m.label ?? ''} ${(m.aliases ?? []).join(' ')}`)), folder: new Set(terms(m.path.split('/').slice(0, -1).join(' '))) }));
    const common = new Map(wanted.map((w) => [w, names.reduce((n, x) => n + (inWords(x.words, w) ? 1 : 0), 0)]));
    const named = names
      .map(({ m, words: own, folder }) => {
        let s = 0;
        for (const w of wanted) {
          const rare = 1 / Math.log2(3 + (common.get(w) ?? 0));
          if (inWords(own, w)) s += rare;
          else if (folder.has(w)) s += rare * 0.35;
        }
        // Every word of its name asked for: this is the note meant.
        if (own.size && [...own].every((w) => wanted.some((x) => x === w))) s += 1;
        const name = [...own].filter((w) => !/^\d+$/.test(w));
        const said = name.filter((w) => asked.includes(w)).length;
        // A project is often called by the first words of its name ("the Roaster service project").
        const enough = String(m.props?.type ?? '').toLowerCase() === 'project' && /\bprojects?\b/i.test(req.question) ? 0.6 : 0.75;
        if (said >= 2 && said / name.length >= enough) called.set(m.path, said + said / name.length);
        return { path: m.path, s };
      })
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.path.localeCompare(b.path));
    rank(named.slice(0, 40).map((x) => x.path), 1.7);
  }

  // The days it asks about bring the notes of those days up.
  const days = daysMeant(req.question, now);
  const ofDay: string[] = [];
  if (days) {
    const then = metas
      .map((m) => ({ path: m.path, day: dayOf(m) }))
      .filter((x) => x.day !== undefined && x.day >= days.from && x.day < days.to)
      .sort((a, b) => b.day! - a.day! || a.path.localeCompare(b.path));
    // The kind of note it asks for, when it says one ("what meetings do I have next week").
    const kinds = new Set(wanted.map((w) => w.replace(/s$/, '')));
    const ofKind = (p: string) => kinds.has(String(index.get(p)?.props?.type ?? '').toLowerCase()) || terms(p.split('/').slice(0, -1).join(' ')).some((w) => kinds.has(w.replace(/s$/, '')));
    const right = then.filter((x) => ofKind(x.path));
    rank([...right, ...then.filter((x) => !right.includes(x))].slice(0, 30).map((x) => x.path), wanted.length > 2 ? 0.9 : 2.2);
    // Asked about a day and little else ("what happened yesterday"): that day's own page and meetings are the answer.
    if (days.to - days.from <= DAY && wanted.length <= 2) for (const x of then) if (/\d{4}-\d{2}-\d{2}/.test(x.path) && ofDay.length < 4) ofDay.push(x.path);
  }

  // What the two best notes link to, and what links to them, often holds the rest of the answer.
  const best = [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [path] of best.slice(0, 2)) {
    const near = [...index.outgoing(path).map((l) => l.resolved), ...index.backlinks(path).map((b) => b.source)].filter((p): p is string => !!p && p !== path);
    rank(near.slice(0, 20), 0.3);
  }
  const openPath = req.open && may(req.open.path) ? req.open.path : undefined;
  const notes = [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, NOTES);
  if (openPath && !notes.some(([p]) => p === openPath)) notes.push([openPath, 0]);
  // Of a meeting held again and again, the last one held; one still to come is only its agenda.
  const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const held = (m: NoteMeta | null | undefined): number => {
    const day = (m && dayOf(m)) || 0;
    return day < tonight ? day : -day;
  };
  const named = new Set([...called].filter(([p]) => notes.some(([x]) => x === p)).sort((a, b) => b[1] - a[1] || held(index.get(b[0])) - held(index.get(a[0])) || (score.get(b[0]) ?? 0) - (score.get(a[0]) ?? 0)).slice(0, 2).map(([p]) => p));
  // Asked which projects are in trouble: the notes of those that are.
  const trouble = /\bprojects?\b/i.test(req.question) && /\b(?:at risk|off track|behind|in trouble|slipping|struggling|stuck|worr(?:y|ied))\b/i.test(req.question);
  const poorly = trouble ? metas.filter((m) => String(m.props?.type ?? '').toLowerCase() === 'project' && /^(?:at risk|off track)$/i.test(String(m.props?.health ?? '')) && !/^(?:done|finished|archived|cancelled)$/i.test(String(m.props?.status ?? ''))).map((m) => m.path).slice(0, 5) : [];
  for (const p of poorly) if (!notes.some(([x]) => x === p)) notes.push([p, 0]);
  const meant = new Set([...named, ...ofDay, ...poorly]);
  // Asked how a project is going, or for a part of its page by name ("the risks on the refit"): the project it is, by the
  // words of its name.
  const howItIs = /\b(?:up to|status|progress|how(?:['’]s| is| are)|going|holding|held up|latest|update on|where (?:is|are|do))\b/i.test(req.question);
  let going: string | undefined;
  let most = 1;
  for (const [p] of notes) {
    const meta = index.get(p);
    if (!meta || String(meta.props?.type ?? '').toLowerCase() !== 'project') continue;
    const own = new Set(terms(meta.title));
    const said = asked.filter((w) => own.has(w)).length;
    if (said > most) [going, most] = [p, said];
  }
  const itsName = new Set(terms(going ? (index.get(going)?.title ?? '') : ''));
  const partAsked = (heading = ''): boolean => (howItIs && STANDING.test(heading)) || terms(heading).some((w) => asked.includes(w) && !itsName.has(w));
  if (!notes.length) return { passages: [], thin: true, named: [] };


  // The notes cut into passages, each weighed by the words asked for, the rarer the better.
  const top = Math.max(...notes.map(([, s]) => s), 0.0001);
  const bag = meaningWords(words);
  const pieces: { chunk: Chunk; meta?: NoteMeta; note: number; whole: boolean; words: Map<string, number>; length: number; name: Set<string> }[] = [];
  for (const [path, s] of notes) {
    const text = (path === openPath ? req.open?.text : undefined) ?? index.content(path);
    if (!text?.trim()) continue;
    const meta = index.get(path);
    const title = meta?.title ?? path.split('/').pop()!.replace(/\.md$/i, '');
    const name = new Set(terms(title));
    const short = text.length <= (meant.has(path) ? NAMED_WHOLE : WHOLE);
    const props = short ? null : propsChunk(path, title, text);
    const chunks: Chunk[] = short ? [{ key: `${path}#0`, path, title, kind: 'note', line: 0, endLine: text.split('\n').length - 1, text: text.trim() }] : [...(props ? [props] : []), ...chunkNote(path, title, text)];
    for (const chunk of chunks) {
      const list = terms(`${chunk.text} ${chunk.heading ?? ''}`);
      const count = new Map<string, number>();
      for (const w of list) count.set(w, (count.get(w) ?? 0) + 1);
      pieces.push({ chunk, meta, note: s / top, whole: short, words: count, length: list.length, name });
    }
  }
  if (!pieces.length) return { passages: [], thin: true, named: [] };
  const usual = pieces.reduce((n, p) => n + p.length, 0) / pieces.length || 1;
  const rarity = new Map(
    wanted.map((w) => {
      const n = pieces.reduce((c, p) => c + (p.words.has(w) ? 1 : 0), 0);
      return [w, Math.log(1 + (pieces.length - n + 0.5) / (n + 0.5))];
    }),
  );
  const full = [...rarity.values()].reduce((a, b) => a + b, 0) || 1;
  const weighed = pieces
    .map((p, at) => {
      let s = 0;
      for (const w of wanted) {
        const f = p.words.get(w) ?? 0;
        const weight = rarity.get(w)!;
        if (f) s += (weight * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * p.length) / usual));
        // In the note's name counts for each of its passages, a little.
        else if (inWords(p.name, w)) s += weight * 0.45;
      }
      // Several of its words in one short line say more than the same words here and there, or in a table's long row.
      let line = 0;
      for (const l of p.chunk.text.split('\n')) {
        const own = new Set(terms(l));
        const here = wanted.filter((w) => own.has(w));
        if (here.length < 2) continue;
        line = Math.max(line, here.reduce((n, w) => n + rarity.get(w)!, 0) * Math.min(1, 14 / own.size));
      }
      const close = meaning.has(p.chunk.path) ? lineScore(p.chunk.text, bag) : 0;
      return { ...p, at, s: (s / full) * 0.62 + (line / full) * 0.45 + p.note * 0.5 + Math.min(1, close / 4) * 0.25 + (p.chunk.path === openPath ? 0.12 : 0) + (meant.has(p.chunk.path) ? (p.whole ? 0.8 : 0.25) : 0) };
    })
    .sort((a, b) => b.s - a.s || a.at - b.at);

  // A meeting held every fortnight carries the same words from note to note. They are said once, by the newest, so the
  // copies don't take the places of whatever else there is.
  const once: typeof weighed = [];
  const copies = new Set<number>();
  for (const [i, p] of weighed.entries()) {
    if (copies.has(p.at)) continue;
    const same = i < 80 && p.length >= 8 && !meant.has(p.chunk.path) ? weighed.slice(i + 1, i + 120).filter((x) => x.chunk.path !== p.chunk.path && !meant.has(x.chunk.path) && !copies.has(x.at) && sameWords(p.words, x.words)) : [];
    for (const x of same) copies.add(x.at);
    once.push({ ...same.reduce((a, b) => (held(b.meta) > held(a.meta) ? b : a), p), s: p.s });
  }

  // Taken best first, a few from each note, within the room there is.
  const taken = new Map<string, typeof weighed>();
  let used = 0;
  let count = 0;
  // The parts of its page that were asked for go along whatever else does, on top of the rest.
  const standing = meant.has(going ?? '') ? [] : weighed.filter((p) => p.chunk.path === going && partAsked(p.chunk.heading)).sort((a, b) => a.chunk.text.length - b.chunk.text.length).slice(0, 6);
  let spare = 5_200;
  for (const p of standing) {
    if (p.chunk.text.length > spare) continue;
    spare -= p.chunk.text.length;
    taken.set(p.chunk.path, [...(taken.get(p.chunk.path) ?? []), p]);
  }
  const extra = taken.get(going ?? '')?.length ?? 0;
  for (const p of once) {
    if (count >= limit) break;
    const mine = taken.get(p.chunk.path) ?? [];
    if (mine.some((x) => x.at === p.at)) continue;
    if (mine.length - (p.chunk.path === going ? extra : 0) >= (meant.has(p.chunk.path) ? PER_NAMED : PER_NOTE) || used + p.chunk.text.length > room) continue;
    // Far behind the best: it only fills room.
    if (count >= 3 && p.s < once[0].s * 0.3) break;
    taken.set(p.chunk.path, [...mine, p]);
    used += p.chunk.text.length;
    count++;
  }

  const passages: Passage[] = [];
  for (const list of taken.values()) {
    for (const p of list.sort((a, b) => (a.chunk.line ?? 0) - (b.chunk.line ?? 0))) {
      const c = p.chunk;
      const last = passages[passages.length - 1];
      const heading = c.heading && c.heading !== 'Properties' ? c.heading : undefined;
      // Two that follow on from each other read as one.
      if (last && last.path === c.path && last.heading === heading && (c.line ?? 0) - last.endLine <= 2 && c.line! > last.endLine) {
        last.text = `${last.text}\n\n${c.text}`;
        last.endLine = c.endLine ?? last.endLine;
        continue;
      }
      passages.push({ path: c.path, title: c.title, ...(heading ? { heading } : {}), line: c.line ?? 0, endLine: c.endLine ?? c.line ?? 0, text: c.text, ...(p.meta?.mtime ? { changed: p.meta.mtime } : {}), ...(c.path === openPath ? { open: true as const } : {}), score: p.s });
    }
  }
  const has = new Set(passages.flatMap((p) => terms(`${p.title} ${p.heading ?? ''} ${p.text}`)));
  const covered = wanted.filter((w) => inWords(has, w)).length / (wanted.length || 1);
  return { passages, named: [...named], thin: !passages.length || (covered < 0.5 && !passages.some((p) => meaning.has(p.path))) };
}

/** Properties that file a note away and say nothing about what is in it. */
const FILING = /^\s*(?:type|tags?|alias(?:es)?|created|updated|modified|id|cssclass(?:es)?|label|project|people|attendees|with|area|client|parent|source|url|page|made[ -]?by)\s*:/i;

/**
 * Where in a note a sentence came from: the line whose words are closest to it, with a few words of it to show. For an
 * answer that names a note it read whole.
 */
export function placeOf(text: string, sentence: string): { line: number; quote: string } | null {
  const wanted = new Set(terms(sentence));
  if (!wanted.size) return null;
  const fm = frontMatterRange(text);
  const skip = fm ? text.slice(0, fm.to).split('\n').length - 1 : 0;
  const lines = text.split('\n');
  let best: { line: number; s: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim() || /^\s*(?:```|~~~|---\s*$)/.test(lines[i])) continue;
    if (i < skip && FILING.test(lines[i])) continue;
    const own = terms(lines[i]);
    if (!own.length) continue;
    const shared = new Set(own.filter((w) => wanted.has(w))).size;
    if (!shared) continue;
    // Shared words, a long line not winning by its length alone; a property only when it plainly matches.
    const s = shared / Math.sqrt(Math.max(4, own.length)) - (i < skip ? 0.2 : 0);
    if (!best || s > best.s) best = { line: i, s };
  }
  if (!best || best.s < 0.45) {
    const near = bestLines(text, meaningWords(sentence), 1)[0];
    return near ? { line: near.line, quote: plainQuote(near.text) } : null;
  }
  return { line: best.line, quote: plainQuote(lines[best.line]) };
}

/** A few words of a line as a person reads it: no list marks, links as their words. */
export function plainQuote(line: string, words = 18): string {
  const plain = line
    .replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX/-]\]\s+)?/, '')
    .replace(/^\s*(?:#{1,6}|>)\s*(?:\[![\w-]+\][+-]?\s*)?/, '')
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|==|~~|`)/g, '')
    .replace(/^\s*\|/, '')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/,\s*$/, '');
  return quoteOf(plain, words);
}
