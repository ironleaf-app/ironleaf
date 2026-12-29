// A Logseq folder (the version that keeps Markdown files): every page a note, every journal page that day's note, with the
// links between them, the pictures and files they show, and its tasks with their days. The page itself is read and
// written in ./logseq-page.ts, and days in ./logseq-days.ts; this finds the files, says who is who, and says what
// stays behind. Read from the files alone.

import { promises as fsp } from 'node:fs';
import nodePath from 'node:path';
import { readProps, type PropValue } from '../../shared/frontmatter';
import { writePicture } from '../../shared/picture';
import { plural } from '../../shared/words';
import { configWords, logseqDays, type LogseqDays } from './logseq-days';
import { parseLogseq, writeLogseq, type LsBlock } from './logseq-page';
import { blockId, inline, propValue, type Pages } from './outliner';
import { fileSafe, isoDay, linkToken, type SourceFile, type SourceItem, type SourceRead } from './source';

const there = (p: string) => fsp.stat(p).then(() => true, () => false);

/** Whether a folder is a Logseq folder of Markdown files. */
export async function isLogseqGraph(root: string): Promise<boolean> {
  const has = (p: string) => there(nodePath.join(root, p));
  return (await has('logseq/config.edn')) || ((await has('pages')) && (await has('journals')));
}

/** Whether it is the newer version's, whose notes are in one database file. */
export const isLogseqDatabase = (root: string): Promise<boolean> => there(nodePath.join(root, 'db.sqlite'));

/** A page file's name as its page name: "a___b" and "a%2Fb" are the page "a/b". */
export function logseqPageName(file: string): string {
  const s = file.replace(/\.(md|markdown|org)$/i, '').replace(/___/g, '/');
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Every file in the folder, by its path in small letters, so a link written another way still finds it. */
async function filesIn(root: string): Promise<{ all: Map<string, string>; capped: boolean }> {
  const all = new Map<string, string>();
  let capped = false;
  const walk = async (rel: string, depth: number): Promise<void> => {
    if (depth > 8 || all.size > 60_000) {
      capped = true;
      return;
    }
    for (const e of await fsp.readdir(nodePath.join(root, ...rel.split('/').filter(Boolean)), { withFileTypes: true }).catch(() => [])) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      // Its own copies and bin are not pages.
      if (e.name.startsWith('.') || /^logseq\/(bak|version-files)$/i.test(r)) continue;
      if (e.isDirectory()) await walk(r, depth + 1);
      else if (e.isFile()) all.set(r.toLowerCase(), r);
    }
  };
  await walk('', 0);
  return { all, capped };
}

/** "[words](address){:width 480}", brackets in a file's name and spaces in one from assets included. */
const LINK = /(!?)\[([^\]\n]*)\]\(((?:\.{0,2}\/)?assets\/(?:[^()\n]|\([^()\n]*\))+|(?:[^()\s]|\([^()\s]*\))+)\)(\{:[^}\n]*\})?/g;
const SHOWN = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic|ico|mp3|wav|m4a|ogg|opus|flac|aac|mp4|webm|mov|mkv|m4v|ogv)$/i;
const VIDEO = /\{\{\s*(?:video|youtube|vimeo|bilibili|tweet|twitter)\s+([^\s}]+)\s*\}\}/gi;

interface Page {
  rel: string;
  title: string;
  id: string;
  day?: string;
  props: [string, string][];
  extra: Record<string, PropValue>;
  blocks: LsBlock[];
}

export async function readLogseq(root: string): Promise<SourceRead> {
  const config = await fsp.readFile(nodePath.join(root, 'logseq', 'config.edn'), 'utf8').catch(() => '');
  const days = logseqDays(config);
  const inPages = `${(configWords(config, 'pages-directory') ?? 'pages').toLowerCase()}/`;
  const inJournals = `${(configWords(config, 'journals-directory') ?? 'journals').toLowerCase()}/`;
  const { all, capped } = await filesIn(root);
  const pages: Pages = { byName: new Map(), blocks: new Map(), referred: new Set(), day: days.named };
  const read: Page[] = [];
  const drawn = new Set<string>();
  const left = { org: 0, boards: 0, empty: 0, lists: new Set<string>(), lost: 0 };
  for (const [key, rel] of [...all].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const journal = key.startsWith(inJournals);
    if (/^(whiteboards|draws)\//.test(key)) left.boards++;
    if (!journal && !key.startsWith(inPages)) continue;
    if (/\.org$/.test(key)) left.org++;
    if (!/\.(md|markdown)$/.test(key)) continue;
    const text = await fsp.readFile(nodePath.join(root, ...rel.split('/')), 'utf8');
    for (const m of text.matchAll(/\(\(([0-9a-f-]{36})\)\)/gi)) pages.referred.add(m[1]);
    for (const m of text.matchAll(/\{\{embed\s+\(\(([0-9a-f-]{36})\)\)/gi)) drawn.add(m[1]);
    read.push(pageOf(rel, text, journal, days));
  }
  for (const p of read) {
    pages.byName.set(p.title.toLowerCase(), p.id);
    for (const b of p.blocks) if (b.id) pages.blocks.set(b.id, { page: p.id, text: b.lines.filter((l) => l.trim()).join(' ') });
  }
  // Another name a page goes by, unless a page has it as its own.
  for (const p of read) for (const [k, v] of p.props) if (/^alias(es)?$/i.test(k)) for (const a of propValue('alias', v) as string[]) if (!pages.byName.has(a.toLowerCase())) pages.byName.set(a.toLowerCase(), p.id);

  // The page Logseq keeps at its side comes first, then every page by its name, then the days.
  const turn = (p: Page) => (p.day ? 2 : /^contents$/i.test(p.title) ? 0 : 1);
  read.sort((a, b) => turn(a) - turn(b) || a.title.localeCompare(b.title, 'en-AU'));
  const items: SourceItem[] = [];
  const skipped: SourceRead['skipped'] = [];
  for (const p of read) {
    const own: SourceFile[] = [];
    const missing: string[] = [];
    const words = (line: string) => line.split(/(`+[^`\n]+`+)/).map((part, i) => (i % 2 ? part : wordsOf(part))).join('');
    const wordsOf = (line: string): string => {
      const code: string[] = [];
      const keep = (s: string) => `\uE003${code.push(s) - 1}\uE003`;
      let s = line.replace(VIDEO, (_, at: string) => (/^https?:/i.test(at) ? at : /^[\w-]{11}$/.test(at) ? `https://www.youtube.com/watch?v=${at}` : keep(`\`${at}\``)));
      s = s.replace(/\{\{\s*youtube-timestamp\s+(\d+)\s*\}\}/gi, (_, n: string) => clock(Number(n)));
      s = s.replace(/\{\{\s*cloze\s+(.+?)\s*\}\}/gi, (_, t: string) => `==${t.split('\\\\')[0].trim()}==`);
      // Anything else in curly brackets runs only in Logseq: its words stay, as code.
      s = s.replace(/\{\{(?!\s*embed\b)\s*([\w-]+)[^\n]*?\}\}(?!\})/gi, (whole, name: string) => {
        if (/^(query|function|namespace)$/i.test(name)) left.lists.add(p.title);
        return keep(`\`${whole}\``);
      });
      s = s.replace(LINK, (whole, bang: string, label: string, href: string, look: string | undefined) => fileLink(whole, bang, label, href, look));
      s = s.replace(/\^\^([^^\n]+)\^\^/g, '==$1==');
      s = inline(s, pages, { roam: false });
      s = s.replace(/\(\([0-9a-f-]{36}\)\)/gi, () => (left.lost++, '(a line that is gone)'));
      return s.replace(/\uE003(\d+)\uE003/g, (_, n: string) => code[Number(n)]);
    };
    /** Pictures and files come with the page that shows them; one that isn't in the folder is left as words, and said. */
    const fileLink = (whole: string, bang: string, label: string, href: string, look = ''): string => {
      const width = Number(/:width\s+(\d+)/.exec(look)?.[1]) || null;
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return bang && look ? `![${[label, width].filter(Boolean).join('|')}](${href})` : whole;
      let target = href;
      try {
        target = decodeURIComponent(href);
      } catch {
        // as written
      }
      const from = (dir: string, to: string) => nodePath.posix.normalize(nodePath.posix.join(dir, to)).toLowerCase();
      // From the folder's top when written so, else from the page; and "assets" is the one at the top wherever the page is.
      const found = [from('.', target.replace(/^\/+/, '')), from(nodePath.posix.dirname(p.rel), target), from('assets', target.replace(/^.*?assets\//, ''))].map((k) => all.get(k)).find((r) => !!r);
      if (!found) {
        if (/\.[a-z0-9]{1,5}(?:[?#]|$)/i.test(target) && !missing.includes(href)) missing.push(href);
        return label || whole;
      }
      // Logseq writes when a file was added into its name; without that it is the name the person knows it by.
      const f = { key: `logseq/${found.toLowerCase()}`, name: fileSafe(found.split('/').pop()!.replace(/_\d{10,13}_\d+(?=\.\w+$)/, ''), 'File'), abs: nodePath.join(root, ...found.split('/')) };
      if (!own.some((x) => x.key === f.key)) own.push(f);
      // A PDF or a spreadsheet is a link in Logseq, whichever way it is written; only what can be seen or played is shown.
      if (!bang || !SHOWN.test(f.name)) return linkToken('file', f.key, label || f.name);
      // "image.png" says nothing about a picture; words somebody wrote do.
      const said = /^(image|img|picture)?(\.\w{2,5})?$/i.test(label.trim()) || /\.\w{2,5}$/.test(label.trim()) ? '' : label;
      return linkToken('embed-file', f.key, writePicture({ words: said, caption: false, place: null, width, height: null }));
    };
    const area = (b: LsBlock): string | null => {
      if (b.lines[0]?.trim() !== '[:span]') return null;
      const shot = b.id && [...all.values()].find((r) => /^assets\//i.test(r) && r.includes(`_${b.id}_`));
      return shot ? words(`![](../${shot})`) : 'A part marked in the PDF';
    };
    const body = writeLogseq(p.blocks, {
      words,
      area,
      dayLink: (d) => words(`[[${d}]]`),
      mark: (b) => (b.id && pages.referred.has(b.id) ? `^${blockId(b.id)}` : ''),
      drawnElsewhere: (b) => !!b.id && drawn.has(b.id),
    });
    for (const b of p.blocks) if (/^#\+BEGIN_QUERY/i.test(b.lines[0] ?? '')) left.lists.add(p.title);
    const props: Record<string, PropValue> = { ...p.extra };
    for (const [k, v] of p.props) {
      if (/^(title|id|collapsed|file-path|updated-at|filters)$/i.test(k)) continue;
      if (/^created-at$/i.test(k)) {
        if (/^\d{12,13}$/.test(v.trim())) props.created = isoDay(new Date(Number(v)));
        continue;
      }
      props[/^alias$/i.test(k) ? 'aliases' : k] = valueOf(k, v, days, words);
    }
    if (!body && !own.length && !Object.keys(props).some((k) => k !== 'icon')) {
      left.empty++;
      continue;
    }
    if (missing.length) skipped.push({ what: p.title, why: `${missing.length === 1 ? 'a file it links to' : `${missing.length} files it links to`} couldn’t be found (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? `, and ${missing.length - 3} more` : ''})` });
    const names = p.title.split('/');
    const parts = names.map((s) => fileSafe(s));
    // A name a file can't hold ("What next?") stays the page's other name, so it is still found by it.
    const name = names[names.length - 1].trim();
    if (!p.day && name !== parts[parts.length - 1]) props.aliases = [...new Set([name, ...(Array.isArray(props.aliases) ? props.aliases : [])])];
    items.push({ id: p.id, title: p.day ?? parts[parts.length - 1], folder: p.day ? '' : parts.slice(0, -1).join('/'), props, body, files: own, ...(p.day ? { day: p.day } : {}) });
  }
  const say = (n: number, one: string, why: string, many?: string) => n && skipped.push({ what: plural(n, one, many), why });
  say(left.empty, 'empty page', 'nothing was written on them');
  say(left.org, 'Org page', 'only Markdown pages come in');
  say(left.boards, 'whiteboard or drawing', 'Ironleaf can’t open these', 'whiteboards and drawings');
  say(left.lost, 'link to a line', 'the line isn’t in the folder any more', 'links to lines');
  if (left.lists.size) skipped.push({ what: 'Live lists (queries)', why: `they only run in Logseq, so each is kept as code, on ${[...left.lists].slice(0, 3).map((t) => `“${t}”`).join(', ')}${left.lists.size > 3 ? ` and ${left.lists.size - 3} more` : ''}` });
  if (capped) skipped.push({ what: 'Some files deep in the folder', why: 'only the first levels were looked at' });
  return { kind: 'logseq', name: nodePath.basename(root), items, views: [], skipped };
}

/** 95 as "1:35". */
function clock(n: number): string {
  const [h, m, s] = [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
}

/** A page property: a day as a day, several links as a list, the rest as it is written. */
function valueOf(key: string, raw: string, days: LogseqDays, words: (line: string) => string): PropValue {
  const t = raw.trim();
  const day = /^\[\[([^\]]+)\]\]$/.exec(t);
  const iso = day && days.named(day[1]);
  if (iso) return iso;
  if (/^(tags|alias|aliases)$/i.test(key)) return propValue(key, raw);
  if (/^\[\[[^\]]+\]\](\s*,\s*\[\[[^\]]+\]\])+$/.test(t)) return t.match(/\[\[[^\]]+\]\]/g)!.map(words);
  // What a page is ("person", "meeting") is a plain word here, never a link to a page about the word.
  if (/^type$/i.test(key)) return t.replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/^#/, '');
  const v = propValue(key, raw);
  return typeof v === 'string' ? words(v.replace(/^"(.*)"$/, '$1')) : v;
}

function pageOf(rel: string, raw: string, journal: boolean, days: LogseqDays): Page {
  const file = rel.split('/').pop()!;
  // A Markdown file from somewhere else may start with its properties between two lines of dashes.
  const front = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(raw);
  const { props, blocks } = parseLogseq(front ? raw.slice(front[0].length) : raw);
  const day = journal ? (days.filed(file.replace(/\.(md|markdown)$/i, '')) ?? undefined) : undefined;
  // What was marked in a PDF is on a page named for the file and when it was added.
  const marked = /^hls__(.+?)(?:_\d{9,}_\d+)?$/.exec(file.replace(/\.(md|markdown)$/i, ''));
  const title = day ?? (/^contents\.\w+$/i.test(file) ? 'Contents' : null) ?? (props.find(([k]) => /^title$/i.test(k))?.[1]?.trim() || (marked ? `${marked[1].replace(/_/g, ' ').replace(/^\p{Ll}/u, (c) => c.toUpperCase())} highlights` : logseqPageName(file)));
  for (const b of blocks) {
    const at = b.props.find(([k]) => k === 'hl-page')?.[1];
    if (at && b.lines[0] && b.lines[0].trim() !== '[:span]') b.lines[b.lines.length - 1] += ` (page ${at})`;
  }
  return { rel, title, id: `page:${title.toLowerCase()}`, ...(day ? { day } : {}), props, extra: front ? readProps(front[0]) : {}, blocks };
}
