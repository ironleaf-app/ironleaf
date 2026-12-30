// SPDX-License-Identifier: AGPL-3.0-or-later
// OneNote, from what it saves as "Single File Web Page" (.mht): a page, or a section with every page in it. A folder of
// them is a notebook, each section a folder of notes in the order its pages had. Pages saved as .html come in too. The
// page itself is read in ./page.ts; this finds the files, says who is who, and says what an export leaves behind.

import { promises as fsp } from 'node:fs';
import nodePath from 'node:path';
import type { PropValue } from '../../../shared/frontmatter';
import { isMeetingNote } from '../../../shared/meetings';
import { writePicture } from '../../../shared/picture';
import { joinNames, plural } from '../../../shared/words';
import { bytesHash, fileSafe, linkToken, TOKEN, type SourceFile, type SourceItem, type SourceRead } from '../source';
import { readArchive, wordsOf } from './archive';
import { pagesIn, writePage, writePlaced, type OnePage, type PageHelp } from './page';
import { signIn, type Sign } from './signs';
import { readTree } from './tree';

const PAGE = /\.(mht|mhtml|html?)$/i;
const ARCHIVE = /\.mht(ml)?$/i;
const OWN = /\.(one|onepkg|onetoc2)$/i;
/** More than this in one file is past what can be read at once. */
const MOST = 1024 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/tiff': 'tiff', 'image/x-emf': 'emf', 'image/x-wmf': 'wmf' };

/** What to do with a file only OneNote can open. */
export const OWN_FILE = 'That is OneNote’s own kind of file, which only OneNote can open. In OneNote on Windows choose File, then Export, then Section, and save it as a Single File Web Page (.mht). Then choose that file here.';
export const isOwnFile = (path: string): boolean => OWN.test(path);

const headOf = async (path: string): Promise<string> => {
  const f = await fsp.open(path).catch(() => null);
  if (!f) return '';
  try {
    const { buffer, bytesRead } = await f.read(Buffer.alloc(6000), 0, 6000, 0);
    return buffer.toString('latin1', 0, bytesRead);
  } finally {
    await f.close();
  }
};

/** Whether a file says OneNote wrote it. */
export const isOneNotePage = async (path: string): Promise<boolean> => PAGE.test(path) && /content=(?:3D)?"?(?:OneNote\.File|Microsoft OneNote)/i.test((await headOf(path)).replace(/=\r?\n/g, ''));

interface Section {
  /** Its file, from the folder that was chosen. */
  rel: string;
  folder: string;
  pages: OnePage[];
  /** A picture's bytes and ending, by the name the page has for it. */
  file(src: string): Promise<{ data: Buffer; ext: string } | null>;
}

const nameOf = (src: string): string => {
  const last = src.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';
  try {
    return decodeURIComponent(last).toLowerCase();
  } catch {
    return last.toLowerCase();
  }
};
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

async function readFile(root: string, rel: string): Promise<Omit<Section, 'folder'>> {
  const abs = nodePath.join(root, ...rel.split('/'));
  const name = nodePath.posix.basename(rel).replace(PAGE, '');
  const bytes = await fsp.readFile(abs);
  const parts = ARCHIVE.test(rel) ? readArchive(bytes) : null;
  const page = parts?.find((p) => /^(text\/html|application\/xhtml)/.test(p.type));
  const pages = pagesIn(readTree(page ? wordsOf(page) : parts ? '' : new TextDecoder().decode(bytes)), name);
  if (parts) {
    const by = new Map(parts.filter((p) => p !== page).flatMap((p) => [[nameOf(p.at), p], [`cid:${p.id.toLowerCase()}`, p]] as const));
    return {
      rel,
      pages,
      file: async (src) => {
        const p = by.get(src.trim().toLowerCase()) ?? by.get(nameOf(src));
        return p ? { data: p.data(), ext: EXT[p.type] ?? (/\.(\w{2,5})$/.exec(nameOf(p.at))?.[1] || 'bin') } : null;
      },
    };
  }
  return {
    rel,
    pages,
    // A page saved with its pictures in a folder beside it. Nothing outside the chosen folder is ever read.
    file: async (src) => {
      const inline = /^data:(image\/[\w.+-]+);base64,([\s\S]+)$/i.exec(src);
      if (inline) return { data: Buffer.from(inline[2], 'base64'), ext: EXT[inline[1].toLowerCase()] ?? 'png' };
      if (/^[a-z][\w+.-]*:/i.test(src)) return null;
      let path = src.split(/[?#]/)[0].replace(/\\/g, '/');
      try {
        path = decodeURIComponent(path);
      } catch {
        // as written
      }
      const at = await fsp.realpath(nodePath.join(nodePath.dirname(abs), path)).catch(() => null);
      const within = await fsp.realpath(root);
      if (!at || !at.startsWith(within + nodePath.sep) || !/\.(png|jpe?g|gif|webp|svg|bmp|tiff?|emf|wmf)$/i.test(at)) return null;
      return { data: await fsp.readFile(at), ext: nodePath.extname(at).slice(1).toLowerCase() };
    },
  };
}

async function filesIn(root: string): Promise<{ pages: string[]; own: string[] }> {
  const found = { pages: [] as string[], own: [] as string[] };
  const walk = async (rel: string, depth: number): Promise<void> => {
    const all = await fsp.readdir(nodePath.join(root, rel), { withFileTypes: true }).catch(() => []);
    for (const e of all.sort((a, b) => a.name.localeCompare(b.name, 'en-AU', { numeric: true }))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.name.startsWith('.') || found.pages.length > 5000) continue;
      if (e.isDirectory()) depth < 8 && !/_files$/i.test(e.name) && (await walk(r, depth + 1));
      else if (e.isFile() && PAGE.test(e.name)) found.pages.push(r);
      else if (e.isFile() && OWN.test(e.name) && !/\.onetoc2$/i.test(e.name)) found.own.push(r);
    }
  };
  await walk('', 0);
  return found;
}

/** A page another page links to: OneNote's own address, or the one it gives for a browser. */
function linkedPage(href: string): { title: string; section: string } | null {
  let s = href;
  try {
    s = decodeURIComponent(href);
  } catch {
    // as written
  }
  const own = /^onenote:(?:.*?([^/\\#]+)\.one)?#(?!section-id=)([^&]+)/i.exec(s);
  const web = /[?&]wd=target\((?:[^|)]*?([^/|]+)\.one)?\|[^/|]*\/(.+?)\|[\w-]*\/?\)/i.exec(s);
  const m = own ?? web;
  return m ? { title: m[2].trim().toLowerCase(), section: (m[1] ?? '').toLowerCase() } : null;
}

/** A file or a folder saved from OneNote; null when there is nothing of its kind in it. */
export async function readOneNote(source: string, isFile: boolean): Promise<SourceRead | null> {
  const root = isFile ? nodePath.dirname(source) : source;
  const found = isFile ? { pages: PAGE.test(source) ? [nodePath.basename(source)] : [], own: [] } : await filesIn(source);
  if (!found.pages.length && found.own.length) throw new Error(OWN_FILE);
  if (!found.pages.length) return null;
  const skipped: SourceRead['skipped'] = [];
  const sections: Section[] = [];
  for (const rel of found.pages) {
    const size = (await fsp.stat(nodePath.join(root, ...rel.split('/')))).size;
    if (size > MOST) {
      skipped.push({ what: nodePath.posix.basename(rel), why: 'it is over 1 GB, too big to read at once. Save fewer pages at a time from OneNote' });
      continue;
    }
    const read = await readFile(root, rel);
    const stem = nodePath.posix.basename(rel).replace(PAGE, '');
    // One page saved on its own has its title for a file name; anything else is a section, and gets a folder.
    const alone = read.pages.length === 1 && (read.pages[0].untitled || letters(stem) === letters(read.pages[0].title) || !ARCHIVE.test(rel));
    const dirs = nodePath.posix.dirname(rel).split('/').filter((d) => d && d !== '.');
    sections.push({ ...read, folder: (isFile ? [] : alone ? dirs : [...dirs, stem]).map((d) => fileSafe(d)).join('/') });
  }

  // Who each page is: the section it is in and when it was made, which stay when a title is changed.
  const known: { page: OnePage; section: Section; id: string; stem: string }[] = [];
  const taken = new Set<string>();
  for (const section of sections) for (const page of section.pages) {
    const key = `${section.folder}|${page.day ? `${page.day}T${page.time ?? ''}` : page.title}`.toLowerCase();
    let id = taken.has(key) ? `${key}|${page.title.toLowerCase()}` : key;
    for (let n = 2; taken.has(id); n++) id = `${key}|${page.title.toLowerCase()}|${n}`;
    taken.add(id);
    known.push({ page, section, id, stem: nodePath.posix.basename(section.rel).replace(PAGE, '').toLowerCase() });
  }

  const name = nodePath.basename(source).replace(isFile ? PAGE : /$^/, '');
  const items: SourceItem[] = [];
  const left = { empty: 0, links: 0, lost: 0, attached: [] as { name: string; on: string }[] };
  for (const { page, section, id } of known) {
    const files: SourceFile[] = [];
    // A picture is asked for while the page is being written, so each one it shows is ready first.
    const ready = new Map<string, { data: Buffer; ext: string } | null>();
    const signs = new Map<string, Sign>();
    for (const src of picturesOn(page)) ready.set(src, await section.file(src));
    const help: PageHelp = {
      picture: (src, look) => {
        const f = ready.get(src);
        if (!f?.data.length) {
          if (/^https?:/i.test(src)) return `![${writePicture({ ...look, caption: false, place: null })}](${src.replace(/ /g, '%20')})`;
          left.lost++;
          return null;
        }
        const key = `onenote/${section.folder}/${bytesHash(f.data)}`.toLowerCase();
        if (!files.some((x) => x.key === key)) files.push({ key, name: `${fileSafe(page.title).slice(0, 60).trim()} ${files.length + 1}.${f.ext}`, data: f.data });
        return linkToken('embed-file', key, writePicture({ ...look, height: null, caption: false, place: null }));
      },
      sign: (src) => {
        const had = signs.get(src);
        if (had) return had;
        const f = ready.get(src);
        const sign = f ? signIn(f.data) : 'sign';
        signs.set(src, sign);
        return sign;
      },
      follow: (href, words) => {
        const to = linkedPage(href);
        const named = to ? known.filter((k) => k.page.title.toLowerCase() === to.title) : [];
        const hit = named.find((k) => k.stem === to?.section) ?? named.find((k) => k.section === section) ?? named[0];
        if (hit) return linkToken('note', hit.id, words === hit.page.title ? '' : words);
        if (/^onenote:/i.test(href)) left.links++;
        return null;
      },
      attached: (name) => {
        left.attached.push({ name, on: page.title });
        return `${name} (attached in OneNote)`;
      },
    };
    const body = writePage(page, help);
    // Written a second time for where each part stood: what it leaves out was counted the first time.
    const counted = { ...left, attached: [...left.attached] };
    const laid = writePlaced(page, help);
    Object.assign(left, counted);
    if (!body && page.untitled) {
      left.empty++;
      continue;
    }
    const title = fileSafe(page.title);
    const props: Record<string, PropValue> = {};
    if (title !== page.title) props.aliases = [page.title];
    if (page.day) props.created = page.time ? `${page.day}T${page.time}` : page.day;
    // The day OneNote puts under a title is the day of the meeting, when it is notes from one.
    if (page.day && isMeetingNote(`${name}/${section.folder}/${title}.md`)) props.date = page.day;
    items.push({ id, title, folder: section.folder, props, body: body ? `${body}\n` : '', ...(laid ? { laid } : {}), files });
  }

  const say = (n: number, one: string, why: string, many?: string) => n && skipped.push({ what: plural(n, one, many), why });
  say(left.empty, 'empty page', `nothing was written on ${left.empty === 1 ? 'it' : 'them'}`);
  if (left.attached.length) {
    const on = [...new Set(left.attached.map((a) => a.on))];
    skipped.push({
      what: left.attached.length === 1 ? left.attached[0].name : plural(left.attached.length, 'attached file'),
      why: `OneNote puts only ${left.attached.length === 1 ? 'its name' : 'their names'} in this kind of export. Save ${left.attached.length === 1 ? 'it' : 'them'} from OneNote and add ${left.attached.length === 1 ? 'it' : 'them'} to ${on.length > 4 ? `${joinNames(on.slice(0, 3).map((t) => `“${t}”`)).replace(' and ', ', ')} and ${on.length - 3} more` : joinNames(on.map((t) => `“${t}”`))}`,
    });
  }
  say(left.lost, 'picture', 'not in the export');
  say(left.links, 'link to a page', left.links === 1 ? 'the page isn’t in what you chose, so its words stay without the link' : 'the pages aren’t in what you chose, so their words stay without the links', 'links to pages');
  if (found.own.length) skipped.push({ what: joinNames(found.own.slice(0, 3).map((o) => nodePath.posix.basename(o))) + (found.own.length > 3 ? ` and ${found.own.length - 3} more` : ''), why: 'only OneNote can open its own files. Save each section as a Single File Web Page (.mht) instead' });
  const orders = sections.filter((s) => s.pages.length > 1).map((s) => ({ folder: s.folder, ids: known.filter((k) => k.section === s).map((k) => k.id) }));
  return { kind: 'onenote', name, items, views: [], skipped, orders, notebooks: notebooksIn(items.map((i) => i.folder)) };
}

/** A folder with sections or pages of its own is a notebook. One with only folders in it holds a notebook in each. */
function notebooksIn(folders: string[]): { folder: string; is: boolean }[] {
  const tops = [...new Set(folders.map((f) => f.split('/')[0]))];
  const several = folders.length > 0 && folders.every((f) => f.includes('/'));
  return [{ folder: '', is: !several }, ...(several ? tops.map((folder) => ({ folder, is: true })) : [])];
}

/** Every picture a page asks for, tags and all. */
function picturesOn(page: OnePage): Set<string> {
  const out = new Set<string>();
  const walk = (p: OnePage['part']): void => {
    if (p.tag === 'img' && p.attrs.src) out.add(p.attrs.src);
    p.of.forEach(walk);
  };
  walk(page.part);
  return out;
}

/** A file saved from OneNote as one note, for a folder of all sorts brought in together: each page under its title, with
 *  its pictures in `filesDir` beside it. */
export async function oneNoteAsNote(path: string, filesDir: string): Promise<{ markdown: string; files: { name: string; data: Buffer }[]; skipped: SourceRead['skipped'] }> {
  const read = await readOneNote(path, true);
  const items = read?.items ?? [];
  const files = new Map(items.flatMap((i) => i.files).map((f) => [f.key, { name: f.name, data: f.data ?? Buffer.alloc(0) }]));
  const titles = new Map(items.map((i) => [i.id, i.title]));
  const text = (i: SourceItem) => i.body.replace(TOKEN, (_, kind: string, to: string, label: string) => (kind === 'embed-file' ? `![${label}](${encodeURI(`${filesDir}/${files.get(to)?.name ?? ''}`)})` : items.length > 1 ? `[[#${titles.get(to)}${label ? `|${label}` : ''}]]` : label || titles.get(to) || ''));
  return { markdown: `${items.map((i) => `# ${i.title}\n\n${text(i)}`.trim()).join('\n\n')}\n`, files: [...files.values()], skipped: read?.skipped ?? [] };
}
