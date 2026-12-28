// A note sent as one file and taken back in pencil: the side of it that reads and writes files. What was sent is kept in
// Ironleaf's own folder on this PC (sends/), so an answer can be matched to the words it was asked in. A file that comes
// back is read here as text; it is never opened, run or drawn. Nothing is sent from here.

import { app, clipboard, ClipboardItem, shell } from 'electron';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isPrivatePath } from '../../shared/private';
import { MOST_FILE, readAnswers, WHY, type Answers } from '../../shared/send-answers';
import { cleanName, oneLine } from '../../shared/send-safe';
import type { SendMade, SendRecord, SendTaken, ToSend } from '../../shared/send-say';
import { writeFileAtomic } from '../save-guard';
import { cleanName as fileName } from '../vault-files';
import type { PartHandle, PartHost } from './host';

const ID = /^[a-z0-9]{20,40}$/;
/** After this long nobody is coming back with an answer. */
const KEEP_DAYS = 400;
const MOST_PEOPLE = 200;

const text = (v: unknown, most: number): string => (typeof v === 'string' ? v.slice(0, most) : '');

export function registerSend(handle: PartHandle, host: PartHost): void {
  let known: { key: string; sends: Map<string, SendRecord> } | null = null;

  const dir = (): string => path.join(host.dataDir, 'sends', host.libraryKey());
  const fileOf = (id: string): string => path.join(dir(), `${id}.json`);

  async function all(): Promise<Map<string, SendRecord>> {
    const key = host.libraryKey();
    if (known?.key === key) return known.sends;
    const sends = new Map<string, SendRecord>();
    const old = Date.now() - KEEP_DAYS * 86_400_000;
    for (const name of await fsp.readdir(dir()).catch(() => [] as string[])) {
      if (!name.endsWith('.json')) continue;
      const r = await fsp.readFile(path.join(dir(), name), 'utf8').then((s) => JSON.parse(s) as SendRecord).catch(() => null);
      if (r?.v !== 1 || !ID.test(r.id) || !Array.isArray(r.people) || !Array.isArray(r.back)) continue;
      if (Date.parse(r.sent) < old) await fsp.rm(path.join(dir(), name), { force: true }).catch(() => undefined);
      else sends.set(r.id, r);
    }
    known = { key, sends };
    return sends;
  }

  async function keep(r: SendRecord): Promise<void> {
    (await all()).set(r.id, r);
    await fsp.mkdir(dir(), { recursive: true });
    await writeFileAtomic(fileOf(r.id), JSON.stringify(r));
    host.send('send:changed', r);
  }

  async function one(id: unknown): Promise<SendRecord> {
    const r = (await all()).get(text(id, 40));
    if (!r) throw new Error('That isn’t kept on this PC any more.');
    return r;
  }

  /** Where the note is now: where it was, or the only note of its name. */
  function found(r: SendRecord): string | null {
    if (host.index.has(r.note)) return r.note;
    const at = host.index.resolve(path.posix.basename(r.note, '.md'));
    return at && path.posix.basename(at) === path.posix.basename(r.note) ? at : null;
  }

  async function freeFile(folder: string, name: string): Promise<string> {
    for (let n = 1; ; n++) {
      const at = path.join(folder, `${name}${n > 1 ? ` ${n}` : ''}.html`);
      if (!(await fsp.stat(at).catch(() => null))) return at;
    }
  }

  /** Where the files go: one is saved by name, several go in a folder. */
  async function placesFor(names: string[]): Promise<string[] | null> {
    const test = app.isPackaged ? '' : process.env.NV_TEST_EXPORT_DIR;
    if (!test && names.length === 1) {
      const to = await host.saveDialog({ title: 'Save the file to send', defaultPath: path.join(app.getPath('documents'), `${names[0]}.html`), filters: [{ name: 'Web page', extensions: ['html'] }] });
      return to.canceled || !to.filePath ? null : [/\.html?$/i.test(to.filePath) ? to.filePath : `${to.filePath}.html`];
    }
    const picked = test ? { canceled: false, filePaths: [test] } : await host.openDialog({ title: `A folder for the ${names.length} files`, defaultPath: app.getPath('documents'), buttonLabel: 'Save them here', properties: ['openDirectory', 'createDirectory'] });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const out: string[] = [];
    for (const n of names) {
      const at = await freeFile(picked.filePaths[0], n);
      out.push(out.includes(at) ? path.join(picked.filePaths[0], `${n} (${out.length + 1}).html`) : at);
    }
    return out;
  }

  handle('send:list', async (): Promise<SendRecord[]> => {
    if (!host.root()) return [];
    const list = [...(await all()).values()];
    for (const r of list) {
      const at = found(r);
      if (at && at !== r.note) await keep({ ...r, note: at });
    }
    return [...(await all()).values()];
  });

  handle('send:make', async (raw): Promise<SendMade | null> => {
    const { record: r, pages } = raw as ToSend;
    if (!r || r.v !== 1 || !ID.test(r.id) || !Array.isArray(pages) || !pages.length || pages.length > MOST_PEOPLE || pages.length !== r.people.length) throw new Error('There is nothing to send.');
    if (isPrivatePath(r.note)) throw new Error('A private note’s words stay in it, so it can’t be sent.');
    if (!pages.every((p) => typeof p === 'string' && p.startsWith('<!doctype html>')) || !r.people.every((p) => ID.test(p.id))) throw new Error('There is nothing to send.');
    const names = r.people.map((p) => fileName(p.file, 'Note').replace(/[. ]+$/, '') || 'Note');
    const files = await placesFor(names);
    if (!files) return null;
    await fsp.mkdir(path.dirname(files[0]), { recursive: true });
    for (let i = 0; i < files.length; i++) await writeFileAtomic(files[i], pages[i]);
    const made: SendRecord = { ...r, people: r.people.map((p, i) => ({ ...p, file: files[i] })), back: [] };
    await keep(made);
    return { record: made, copies: canCopy(files.length) };
  });

  handle('send:take', async (from, dropped): Promise<SendTaken | null> => {
    // Dropped straight out of an e-mail, it has no place on this PC, only its words.
    if (typeof dropped === 'string') return dropped.length > MOST_FILE ? { kind: 'no', why: 'big', words: WHY.big } : taken(dropped);
    let file = text(from, 4000);
    if (!file) {
      const picked = await host.openDialog({ title: 'Open an answer that came back', defaultPath: app.getPath('downloads'), buttonLabel: 'Open it', filters: [{ name: 'Web page', extensions: ['html', 'htm'] }], properties: ['openFile'] });
      if (picked.canceled || !picked.filePaths[0]) return null;
      [file] = picked.filePaths;
    }
    const stat = await fsp.stat(file).catch(() => null);
    if (!stat?.isFile()) throw new Error('That file isn’t there any more.');
    if (stat.size > MOST_FILE) return { kind: 'no', why: 'big', words: WHY.big };
    return taken(await fsp.readFile(file, 'utf8'));
  });

  async function taken(words: string): Promise<SendTaken> {
    const read = readAnswers(words);
    if (!read.ok) return { kind: 'no', why: read.why, words: WHY[read.why] };
    const { answers, there } = read;
    const r = [...(await all()).values()].find((s) => s.people.some((p) => p.id === answers.id));
    if (!r) return { kind: 'stranger', answers, there };
    const person = r.people.find((p) => p.id === answers.id)!;
    // Whose file it is was settled when it was made; only a file for anybody says its own name.
    const name = person.name || cleanName(answers.name, host.me() ?? '');
    const before = r.back.find((b) => b.person === person.id && b.name === name);
    const back = { person: person.id, name, got: new Date().toISOString(), answers, settled: before?.settled.filter((k) => saidIn(before.answers, k) === saidIn(answers, k)) ?? [] };
    const at = found(r);
    const next: SendRecord = { ...r, note: at ?? r.note, back: [...r.back.filter((b) => b !== before), back] };
    await keep(next);
    return { kind: 'known', record: next, name, again: !!before, missing: !at };
  }

  handle('send:settle', async (id, person, name, keys, on) => {
    const r = await one(id);
    const which = (Array.isArray(keys) ? keys : []).filter((k): k is string => typeof k === 'string').slice(0, 10_000);
    await keep({ ...r, back: r.back.map((b) => (b.person === person && b.name === name ? { ...b, settled: on ? [...new Set([...b.settled, ...which])] : b.settled.filter((k) => !which.includes(k)) } : b)) });
  });

  handle('send:stop', async (id, on) => {
    const { stopped: _was, ...r } = await one(id);
    await keep(on ? { ...r, stopped: new Date().toISOString() } : r);
  });

  handle('send:moved', async (from, to) => {
    const [a, b] = [text(from, 2000), text(to, 2000)];
    if (!a || !b || !host.root()) return;
    for (const r of [...(await all()).values()]) {
      if (r.note !== a && !r.note.startsWith(`${a}/`)) continue;
      const at = b + r.note.slice(a.length);
      if (!isPrivatePath(at)) await keep({ ...r, note: at });
      else {
        // Made private: the words it was sent with aren't left lying about unlocked.
        (await all()).delete(r.id);
        await fsp.rm(fileOf(r.id), { force: true });
      }
    }
  });

  /** The note was deleted: its words as they were sent, as a note again, so the answers have somewhere to go. */
  handle('send:bring-back', async (id) => {
    const r = await one(id);
    const at = found(r) ?? (await host.freePath('', oneLine(r.title, 80) || 'Note'));
    if (!host.index.has(at)) await host.write(at, r.text);
    await keep({ ...r, note: at });
    return at;
  });

  handle('send:show', async (id) => {
    const { people } = await one(id);
    for (const { file } of people) if (await fsp.stat(file).catch(() => null)) return shell.showItemInFolder(file);
    throw new Error('The file isn’t where it was saved any more.');
  });

  handle('send:copy', async (id) => {
    const files = (await one(id)).people.map((p) => p.file);
    for (const f of files) if (!(await fsp.stat(f).catch(() => null))) throw new Error('The file isn’t where it was saved any more.');
    await putFiles(files);
  });
}

/** What an answer said where a settled pencil was, so one they have changed since is shown again. */
function saidIn(a: Answers, settled: string): string {
  const key = settled.replace(/^\+/, '');
  if (/^r\d/.test(key)) return JSON.stringify(a.gaps);
  return JSON.stringify(a.gaps[key] ?? a.ticks[key] ?? a.words[key.replace(/^w|-\d+$/g, '')] ?? a.remarks[key.replace(/^say-/, '')] ?? null);
}

/** Windows takes one file this way; Linux desktops and the Mac take several. */
const canCopy = (n: number): boolean => n === 1 || process.platform !== 'win32';

/** The files themselves on the clipboard, in the form each system's file windows and mail apps read. */
async function putFiles(files: string[]): Promise<void> {
  const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const [format, data] =
    process.platform === 'win32' ? ['FileNameW', Buffer.from(`${files[0]}\0`, 'utf16le')]
    : process.platform === 'darwin' ? ['NSFilenamesPboardType', `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><array>${files.map((f) => `<string>${xml(f)}</string>`).join('')}</array></plist>`]
    : ['x-special/gnome-copied-files', `copy\n${files.map((f) => pathToFileURL(f).href).join('\n')}`];
  await clipboard.write([new ClipboardItem({ [`electron application/osclipboard;format="${format}"`]: new Blob([data]) })]);
}
