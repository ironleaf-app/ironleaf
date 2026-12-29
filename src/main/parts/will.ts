// A will for your notes (src/shared/will.ts): who gets what is kept on this PC, and one press writes one person's file,
// sealed with words of its own. The words stay here only in this PC's protected store, so the file can be sealed again
// with the same ones; a PC without such a store shows them once and keeps nothing.

import { createCipheriv, pbkdf2, randomBytes } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { isoOf } from '../../shared/hub';
import { frontOf } from '../../shared/page-back';
import { cleanFileName } from '../../shared/paths';
import { isPrivatePath } from '../../shared/private';
import { cleanPerson, cleanWill, getsBy, HOW_MANY_WORDS, MOST_ALL, MOST_FILE, movedWill, plainWords, wordsFrom, type Will, type WillPart, type WillPerson, type WillStands } from '../../shared/will';
import { WILL_ROUNDS, willPage, type WillInside } from '../../shared/will-page';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

const pack = promisify(gzip);
const stretch = promisify(pbkdf2);
const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', weba: 'audio/webm', flac: 'audio/flac',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', pdf: 'application/pdf',
};
const typeOf = (rel: string) => TYPES[path.extname(rel).slice(1).toLowerCase()] ?? 'application/octet-stream';

export interface Sealed { file: string; words: string; kept: boolean; notes: number; files: number; left: string[] }

/** What is inside, sealed: the letter and notes first, then every file's bytes, so nothing is written out twice. */
export async function sealWill(inside: WillInside, bytes: readonly Buffer[], words: string, rounds = WILL_ROUNDS): Promise<{ salt: string; iv: string; sealed: Buffer }> {
  const head = Buffer.from(JSON.stringify(inside));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(head.length);
  const packed = await pack(Buffer.concat([size, head, ...bytes]));
  const [salt, iv] = [randomBytes(16), randomBytes(12)];
  const key = await stretch(plainWords(words), salt, rounds, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  return { salt: salt.toString('base64'), iv: iv.toString('base64'), sealed: Buffer.concat([c.update(packed), c.final(), c.getAuthTag()]) };
}

/** Who has a sealed copy, and how it stands: for what is noticed. */
export const willsOf = new WeakMap<PartHost, () => Promise<{ id: string; name: string; day: string; changed: number }[]>>();

export function registerWill(handle: PartHandle, host: PartHost): void {
  const { index } = host;
  const at = (name: string) => path.join(host.dataDir, 'will', `${host.libraryKey()}${name}.json`);
  const will = new KeptFile<Will>(() => at(''), cleanWill);
  const words = new KeptFile<Record<string, string>>(() => at('.words'), (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter((x): x is [string, string] => typeof x[1] === 'string')));
  const told = () => host.send('will:changed');

  const wordsOf = async (id: string): Promise<string | null> => {
    const sealed = (await words.read())[id];
    if (!sealed) return null;
    return host.protect.open(Buffer.from(sealed, 'base64')).catch(() => null);
  };
  /** Everything there is to give, and who gets each. */
  const givers = async () => {
    const notes = index.allMeta();
    const { of: areas, places } = await host.areas();
    const gets = getsBy(notes, areas, places);
    const files = index.otherFiles();
    return (of: readonly WillPart[]) => {
      const mine = notes.filter((n) => gets(of, n));
      const theirs = new Set(files.filter((f) => gets(of, { path: f })));
      // What a note shows goes with it, wherever it is kept.
      for (const n of mine) for (const l of n.links) { const f = index.resolveFile(l.target, n.path); if (f && !isPrivatePath(f)) theirs.add(f); }
      return { notes: mine.toSorted((a, b) => a.path.localeCompare(b.path)), files: [...theirs].toSorted() };
    };
  };

  willsOf.set(host, async () => {
    const people = (await will.read()).people.filter((p) => p.sealed);
    if (!people.length) return [];
    const of = await givers();
    return people.map((p) => { const at = Date.parse(p.sealed!.at); return { id: p.id, name: p.name, day: isoOf(at), changed: of(p.gets).notes.filter((n) => n.mtime > at).length }; });
  });

  handle('will:read', async (): Promise<WillStands> => {
    const [w, kept, of, keeps] = [await will.read(), await words.read(), await givers(), await host.protect.ready()];
    return {
      from: w.from || (host.me() ?? ''), keeps,
      people: w.people.map((p) => {
        const has = of(p.gets);
        const since = p.sealed ? Date.parse(p.sealed.at) : 0;
        return { ...p, words: keeps && !!kept[p.id], now: { notes: has.notes.length, files: has.files.length, changed: since ? has.notes.filter((n) => n.mtime > since).length : 0 } };
      }),
    };
  });
  /** How much each choice would give, for the slip they are chosen on. */
  handle('will:count', async (gets) => {
    const person = cleanPerson({ id: 'x', name: 'x', gets });
    const has = (await givers())(person?.gets ?? []);
    return { notes: has.notes.length, files: has.files.length };
  });
  handle('will:from', async (name) => { await will.change((w) => cleanWill({ ...w, from: name })); told(); });
  handle('will:save', async (raw) => {
    const p = cleanPerson(raw);
    if (!p) throw new Error('Say who it is for first.');
    await will.change((w) => {
      const had = w.people.find((x) => x.id === p.id);
      // When it was sealed is said by the sealing alone.
      const next: WillPerson = { ...p, ...(had?.sealed ? { sealed: had.sealed } : {}) };
      return cleanWill({ ...w, people: had ? w.people.map((x) => (x.id === p.id ? next : x)) : [...w.people, next] });
    });
    told();
  });
  /** Taken off in this session, so Undo has them whole, words and all. */
  const off = new Map<string, { person: WillPerson; at: number; words?: string }>();
  handle('will:off', async (id) => {
    const key = String(id);
    const people = (await will.read()).people;
    const i = people.findIndex((p) => p.id === key);
    if (i < 0) return;
    off.set(key, { person: people[i], at: i, words: (await words.read())[key] });
    await will.change((w) => ({ ...w, people: w.people.filter((p) => p.id !== key) }));
    await words.change(({ [key]: _, ...rest }) => rest);
    told();
  });
  handle('will:back', async (id) => {
    const was = off.get(String(id));
    if (!was) return;
    off.delete(was.person.id);
    await will.change((w) => (w.people.some((p) => p.id === was.person.id) ? w : { ...w, people: w.people.toSpliced(was.at, 0, was.person) }));
    if (was.words) await words.change((all) => ({ ...all, [was.person.id]: was.words! }));
    told();
  });
  handle('will:words', (id) => wordsOf(String(id)));
  handle('will:moved', async (from, to) => void (await will.change((w) => movedWill(w, String(from), String(to)))));

  handle('will:seal', async (id): Promise<Sealed | null> => {
    const root = host.root();
    const w = await will.read();
    const p = w.people.find((x) => x.id === id);
    if (!root || !p) return null;
    const has = (await givers())(p.gets);
    if (!has.notes.length && !has.files.length && !p.letter.trim()) throw new Error(`There is nothing in it for ${p.name} yet: choose what they get, or write them a letter.`);
    const to = await host.saveDialog({ title: `Seal it for ${p.name}`, defaultPath: `${cleanFileName(`For ${p.name}`, 'For you')}.html`, filters: [{ name: 'Sealed notes', extensions: ['html'] }] });
    if (to.canceled || !to.filePath) return null;
    const file = /\.html?$/i.test(to.filePath) ? to.filePath : `${to.filePath}.html`;
    if (file.startsWith(root + path.sep)) throw new Error('Keep it outside your notes: a USB stick, or wherever you keep papers that matter.');

    const notes: WillInside['notes'] = [];
    for (const n of has.notes) notes.push({ path: n.path, title: n.title, text: index.content(n.path) ?? frontOf(await fsp.readFile(path.join(root, n.path), 'utf8').catch(() => '')) });
    const [files, bytes, left]: [WillInside['files'], Buffer[], string[]] = [[], [], []];
    let all = 0;
    for (const rel of has.files) {
      const size = (await fsp.stat(path.join(root, rel)).catch(() => null))?.size;
      if (size === undefined) continue;
      if (size > MOST_FILE || all + size > MOST_ALL) { left.push(path.posix.basename(rel)); continue; }
      const read = await fsp.readFile(path.join(root, rel)).catch(() => null);
      if (!read) continue;
      // The back of a page is for whoever wrote it, and goes to nobody.
      const data = /\.md$/i.test(rel) ? Buffer.from(frontOf(read.toString('utf8'))) : read;
      files.push({ path: rel, type: typeOf(rel), at: all, size: data.length });
      bytes.push(data);
      all += data.length;
    }
    const said = (await wordsOf(p.id)) ?? wordsFrom(randomBytes(HOW_MANY_WORDS * 2));
    const now = new Date();
    const sealed = await sealWill({ letter: p.letter, notes, files, left }, bytes, said);
    const day = now.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
    const [head, foot] = willPage({ to: p.name, from: w.from || (host.me() ?? ''), day, words: HOW_MANY_WORDS, salt: sealed.salt, iv: sealed.iv, rounds: WILL_ROUNDS });
    // Written whole beside it first: a full disk never leaves half a file where a good one was.
    const part = `${file}.part`;
    try {
      const out = await fsp.open(part, 'w');
      try {
        await out.write(head);
        // In threes of bytes, so the pieces join into one.
        for (let i = 0; i < sealed.sealed.length; i += 3 << 20) await out.write(sealed.sealed.subarray(i, i + (3 << 20)).toString('base64'));
        await out.write(foot);
        await out.sync();
      } finally {
        await out.close();
      }
      await fsp.rename(part, file);
    } catch (err) {
      await fsp.rm(part, { force: true }).catch(() => undefined);
      throw new Error(`It couldn’t be written there. ${(err as NodeJS.ErrnoException).code === 'ENOSPC' ? 'There isn’t room.' : 'Choose another place.'}`);
    }
    const kept = await host.protect.ready() && (await host.protect.seal(said).then((b) => words.change((v) => ({ ...v, [p.id]: b.toString('base64') })).then(() => true), () => false));
    await will.change((v) => ({ ...v, people: v.people.map((x) => (x.id === p.id ? { ...x, sealed: { at: now.toISOString(), notes: notes.length, files: files.length, file: path.basename(file), left: left.length } } : x)) }));
    told();
    return { file, words: said, kept, notes: notes.length, files: files.length, left };
  });
}
