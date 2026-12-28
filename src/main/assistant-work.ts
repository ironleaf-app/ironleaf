// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ASSISTANT_FOLDER, OLD_ASSISTANT_TAIL, assistantTail, buildWork, fitPath, levelAbove, mergeUpdates, safeName, type Layout, type WorkNote,
} from '../shared/assistant-work';
import type {
  AssistantBring, AssistantBrought, AssistantLook, AssistantRemembered, AssistantUndone, AssistantWorkApi, FoundAssistant,
  WorkItem, WorkPlace,
} from '../shared/assistant-work-types';
import { inboxLines } from '../shared/inbox';
import { isPrivatePath } from '../shared/private';
import { isLevel, type Level } from '../shared/sensitivity';
import * as source from './assistant-source';

type Awaitable<T> = T | Promise<T>;
export interface AssistantWorkHost {
  dataDir: string;
  library(): Awaitable<string | null>;
  /** The open projects' pages. */
  projects(): Awaitable<{ path: string; name: string }[]>;
  /** The vault's folders. */
  folders(): Awaitable<string[]>;
  /** Every file in the vault, by path. */
  files(): Awaitable<string[]>;
  exists(rel: string): Awaitable<boolean>;
  readText(rel: string): Awaitable<string | null>;
  writeText(rel: string, text: string): Awaitable<unknown>;
  writeFile(rel: string, bytes: Buffer): Awaitable<unknown>;
  /** Files written: the app's own list brought up to date, once. */
  done?(): Awaitable<unknown>;
  /** A note or file to another folder, the links to it brought along. */
  move(from: string, to: string): Awaitable<unknown>;
  /** The empty folders inside this one taken away. */
  tidy(folder: string): Awaitable<unknown>;
  /** A file or a whole folder to the Bin. */
  toBin(rel: string): Awaitable<unknown>;
  /** Every file under a folder, by vault path. */
  filesUnder(folder: string): Awaitable<string[]>;
  readInbox(): Awaitable<string | null>;
  writeInbox(text: string): Awaitable<unknown>;
  /** How private a folder is now: its own default or the nearest above it; 'open' with none. '' is the vault's top. */
  folderLevel(rel: string): Awaitable<Level>;
  /** The level set on this folder or file itself, if any. */
  ownLevel(kind: 'folder' | 'file', rel: string): Awaitable<Level | null>;
  /** null takes the folder's or file's own level away. */
  setFolderLevel(rel: string, level: Level | null): Awaitable<unknown>;
  setFileLevel(rel: string, level: Level | null): Awaitable<unknown>;
}

interface Owned { origin: string; hash: string; content: string }
/** Something written (over `previous`, when it was here already) or moved here from `moved`. */
interface Change { rel: string; after: Owned; previous?: { words: string; owned: Owned }; moved?: string }
interface BringLog {
  result: AssistantBrought;
  changes: Change[];
  lines: string[];
  inboxTail?: { hash: string; start: number };
  /** Levels set, with what was there before, so undo takes them away again. */
  levels?: { kind: 'folder' | 'file'; rel: string; previous: Level | null }[];
}
interface VaultLedger {
  owned: Record<string, Owned>;
  inbox: string[];
  last: BringLog | null;
  remembered?: AssistantRemembered;
}
interface KeptLook {
  preview: AssistantLook;
  work: ReturnType<typeof buildWork>;
  /** The notes and tables, read when looking. Other files are read when they are brought in. */
  bytes: Map<string, Buffer>;
  vault: string;
  where: source.Where;
  layout: Layout;
}
const hash = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
const life = 30 * 60_000;
const empty = (): VaultLedger => ({ owned: {}, inbox: [], last: null });
const stale = 'Look for assistant work again before bringing it in.';
const linesOf = (text: string) => text.split(/\r?\n/);
const isNote = (rel: string) => rel.toLowerCase().endsWith('.md');
const folderOf = (rel: string) => rel.split('/').slice(0, -1).join('/');
const baseOf = (rel: string) => rel.split('/').at(-1)!;
/** A project's page in a folder of its own name. */
const ownFolder = (rel: string) => baseOf(folderOf(rel)) === baseOf(rel).replace(/\.md$/i, '');
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** What an earlier version remembered, as this one keeps it. */
const remembering = (kept: AssistantRemembered | undefined): AssistantRemembered | undefined => kept && {
  assistant: kept.assistant, known: knownFirst(kept.assistant, kept.known), places: kept.places ?? {},
  levels: kept.places ? kept.levels ?? {} : {}, skipped: kept.skipped ?? [], asks: kept.asks ?? true,
};
/** One per name: an assistant reached another way under the same name is the same assistant. */
const knownFirst = (one: FoundAssistant, known: FoundAssistant[] = []) =>
  [one, ...known.filter(other => other.name.toLowerCase() !== one.name.toLowerCase())].slice(0, 8);
/** A file not read when looking is known by its size and time; a note or table by its words. */
const contentOf = (note: WorkNote) => hash(note.words ?? 'listed:' + (note.size ?? 0) + ':' + Math.round(note.when));
/** A note's properties swapped for new ones, its words left as they are. */
const frontBlock = /^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n(?:\r?\n)?/;
const withFront = (text: string, front: string) => (frontBlock.test(text) ? text.replace(frontBlock, front) : text);
const inOrAt = (inner: string, outer: string) => {
  const [a, b] = process.platform === 'win32' ? [inner.toLowerCase(), outer.toLowerCase()] : [inner, outer];
  return a === b || a.startsWith(b.endsWith(path.sep) ? b : b + path.sep);
};

/** A path as the disk spells it, through its nearest folder that exists (the rest kept as given). */
async function diskPath(p: string): Promise<string> {
  const tail: string[] = [];
  let at = path.resolve(p);
  for (;;) {
    const real = await realpath(at).catch(() => null);
    if (real) return path.join(real, ...tail.reverse());
    const up = path.dirname(at);
    if (up === at) return path.resolve(p);
    tail.push(path.basename(at));
    at = up;
  }
}

/** What the window sent, checked: where it is and the person's name for it. */
export function checkAssistant(input: unknown): FoundAssistant {
  const one = (input ?? {}) as Partial<FoundAssistant>;
  if (typeof one !== 'object' || !['this-pc', 'folder', 'ssh'].includes(one.from as string)) throw new Error('Choose where your assistant keeps its work.');
  const address = typeof one.address === 'string' ? one.address.trim().slice(0, 1000) : '';
  // An earlier version only read Hermes's folder on the other computer.
  const folder = one.from !== 'ssh' ? undefined : one.folder === undefined ? '~/.hermes' : typeof one.folder === 'string' ? one.folder.trim() : '';
  const name = Array.from(String(one.name ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, 40).join('').trim();
  if (!name) throw new Error('Give your assistant a name.');
  if (one.from === 'folder' && !address) throw new Error('Choose the folder your assistant writes to.');
  if (one.from === 'ssh' && !address) throw new Error('Enter the computer as name@computer, or a name from your SSH settings.');
  if (one.from === 'ssh' && !folder) throw new Error('Enter the folder on that computer.');
  return { from: one.from!, address, ...(folder !== undefined ? { folder } : {}), name };
}

export class AssistantWork implements Omit<AssistantWorkApi, 'pickFolder'> {
  private kept?: KeptLook;
  private expiry?: ReturnType<typeof setTimeout>;
  private looking = 0;
  private busy = false;

  constructor(private readonly host: AssistantWorkHost) {}

  private async vault(): Promise<string> {
    const vault = await this.host.library();
    if (!vault || !path.isAbsolute(vault)) throw new Error('Open a vault first.');
    return path.resolve(vault);
  }

  private async ledger(vault: string) {
    const file = path.join(this.host.dataDir, 'assistant-work.json');
    const all: Record<string, VaultLedger> = JSON.parse(await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '{}';
      throw error;
    }));
    const key = hash(process.platform === 'win32' ? vault.toLowerCase() : vault);
    const state = all[key] ?? empty();
    return {
      state,
      save: async () => {
        all[key] = state;
        await mkdir(this.host.dataDir, { recursive: true });
        const temp = file + '.tmp';
        await writeFile(temp, JSON.stringify(all), { mode: 0o600 });
        await rename(temp, file);
      },
    };
  }

  private async actual(vault: string, rel: string): Promise<string | Buffer | null> {
    if (!await this.host.exists(rel)) return null;
    if (isNote(rel)) {
      const words = await this.host.readText(rel);
      if (words !== null) return words;
      if (!await this.host.exists(rel)) return null;
      throw new Error('Could not read an existing assistant note.');
    }
    return readFile(path.join(vault, rel));
  }

  private async exclusive<T>(run: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error('Wait for the current assistant import to finish.');
    this.busy = true;
    try { return await run(); } finally { this.busy = false; }
  }

  /** Hermes's folder in this PC's home folder, found by looking at this PC's own files only. */
  async find(): Promise<FoundAssistant[]> {
    const root = await source.findLocal().catch(() => null);
    return root ? [{ from: 'folder', address: root, name: 'Hermes' }] : [];
  }

  sshHosts(): Promise<string[]> {
    return source.sshHostsHere();
  }

  async look(input: FoundAssistant, days: number): Promise<AssistantLook> {
    const assistant = checkAssistant(input);
    const generation = ++this.looking;
    clearTimeout(this.expiry);
    this.kept = undefined;
    const vault = await this.vault();
    const since = Number.isFinite(days) && days > 0 ? Date.now() - days * 86_400_000 : -Infinity;
    const at: source.Where = { from: assistant.from, address: assistant.address, folder: assistant.folder };
    const name = assistant.name;
    const folder = ASSISTANT_FOLDER + '/' + safeName(name);
    const [listing, places, files, { state }, looseLevel] = await Promise.all([
      source.list(at, since), this.places(), this.host.files(), this.ledger(vault), this.host.folderLevel(folder),
    ]);
    // Both sides as the disk spells them: Windows can name one folder two ways (short 8.3 names, junctions).
    const vaultReal = await diskPath(vault);
    if (listing.root && [vault, vaultReal].some((v) => inOrAt(listing.root, v) || inOrAt(v, listing.root))) {
      throw new Error('That folder is your vault, or holds it. Choose the folder your assistant writes to.');
    }
    // Only the notes and tables are read now; the other files when they are brought in.
    const paths = listing.entries.filter(entry => source.textKinds.test(entry.path)).map(entry => entry.path);
    const bytes = await source.read(at, listing.layout, paths, listing.entries.reduce((sum, entry) => sum + (source.textKinds.test(entry.path) ? entry.size : 0), 0));
    const work = buildWork(listing.entries.flatMap(entry => {
      if (!source.textKinds.test(entry.path)) return [{ ...entry, hash: 'listed:' + entry.path }];
      const data = bytes.get(entry.path);
      return data ? [{ ...entry, hash: hash(data), text: data.toString('utf8') }] : [];
    }), places, since, listing.workPaths, listing.layout);
    const remembered = remembering(state.remembered);
    const where = this.locator(vault, state, files, name);
    const before = new Set(Object.values(state.owned).map(owned => owned.origin));
    const items: WorkItem[] = [];
    for (const note of work.notes) {
      const id = folder + '/' + note.path;
      const now = await where(id, contentOf(note));
      let current = !!now?.current;
      // An Updates note is up to date when it has every entry, however it was edited and however far back this look is.
      if (now && note.kind === 'updates') {
        const actual = await this.actual(vault, now.rel);
        current = typeof actual === 'string' && !mergeUpdates(actual, note.entries ?? []).added;
      }
      items.push({
        id, group: note.group, kind: note.kind, name: note.name, when: note.when,
        size: note.source ? bytes.get(note.source)?.length ?? note.size ?? 0 : Buffer.byteLength(note.words ?? ''),
        words: (note.words ?? '').slice(0, 8000), state: !now ? (before.has(id) ? 'removed' : 'new') : current ? 'here' : 'changed', at: now?.rel ?? '',
        unchecked: !!note.unchecked,
      });
    }
    // Where the person put the last ones is the best guess of all; then what was chosen the last time.
    const known = new Set(places.map(place => place.path));
    for (const group of work.groups) {
      const used = new Map<string, number>();
      for (const item of items) {
        if (item.group !== group.id || !item.at || item.at.startsWith(ASSISTANT_FOLDER + '/')) continue;
        used.set(folderOf(item.at), (used.get(folderOf(item.at)) ?? 0) + 1);
      }
      const moved = [...used].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
      const before = remembered?.places[group.id];
      group.place = before && known.has(before) ? before : moved || (before === '' ? '' : group.place);
      group.suggested = [...new Set([moved, ...group.suggested])].filter(Boolean);
    }
    const asks: AssistantLook['asks'] = {};
    for (const { group } of await this.waiting(work, state, name)) asks[group] = (asks[group] ?? 0) + 1;
    const preview: AssistantLook = {
      lookId: randomUUID(), assistant, areas: work.areas, groups: work.groups, items, places, looseLevel, asks,
      skipped: { silent: work.silent, secretFiles: listing.secretFiles, tooBig: listing.tooBig + paths.length - bytes.size, tooMany: listing.tooMany,
        already: items.filter(item => item.state === 'here').length, otherKinds: listing.otherKinds },
      unchecked: work.unchecked,
    };
    if (generation !== this.looking) throw new Error(stale);
    this.kept = { preview, work, bytes, vault, where: at, layout: listing.layout };
    this.expiry = setTimeout(() => { this.kept = undefined; }, life);
    this.expiry.unref();
    // Found once, remembered: nobody types a computer's address twice.
    if (!this.busy) {
      const { state: now, save } = await this.ledger(vault);
      const kept = remembering(now.remembered);
      now.remembered = { places: {}, levels: {}, skipped: [], asks: true, ...kept, assistant: preview.assistant, known: knownFirst(preview.assistant, kept?.known) };
      await save();
    }
    return preview;
  }

  /** The folders things can go in: not the private ones, and not where things wait to be sorted. */
  private async places(): Promise<WorkPlace[]> {
    const [folders, projects] = await Promise.all([this.host.folders(), this.host.projects()]);
    const own = new Set(projects.filter(project => ownFolder(project.path)).map(project => folderOf(project.path)));
    const usable = folders.filter(rel => !isPrivatePath(rel) && !rel.split('/').some(part => part.startsWith('.')) && rel.split('/')[0] !== ASSISTANT_FOLDER);
    return Promise.all(usable.map(async rel => ({ path: rel, project: own.has(rel), level: await this.host.folderLevel(rel) })));
  }

  /** Where something brought in before is now, found by its name when the person has put it in another folder. */
  private locator(vault: string, state: VaultLedger, files: string[], name: string) {
    const byOrigin = new Map<string, [string, Owned][]>();
    for (const entry of Object.entries(state.owned)) byOrigin.set(entry[1].origin, [...byOrigin.get(entry[1].origin) ?? [], entry]);
    const byName = new Map<string, string[]>();
    for (const rel of files) byName.set(baseOf(rel).toLowerCase(), [...byName.get(baseOf(rel).toLowerCase()) ?? [], rel]);
    return async (origin: string, content: string) => {
      let found: { rel: string; from: string; record: Owned; untouched: boolean; current: boolean } | undefined;
      const take = (rel: string, from: string, record: Owned, actual: string | Buffer) => {
        const one = { rel, from, record, untouched: hash(actual) === record.hash, current: record.content === content };
        if (!found || one.current && !found.current || one.current === found.current && one.untouched && !found.untouched) found = one;
      };
      const records = byOrigin.get(origin) ?? [];
      for (const [rel, record] of records) {
        const actual = await this.actual(vault, rel);
        if (actual !== null) take(rel, rel, record, actual);
      }
      if (found) return found;
      for (const [rel, record] of records) {
        for (const there of byName.get(baseOf(rel).toLowerCase()) ?? []) {
          if (Object.hasOwn(state.owned, there)) continue;
          const actual = await this.actual(vault, there);
          if (actual === null) continue;
          if (hash(actual) === record.hash || typeof actual === 'string' && actual.slice(0, 1000).split(/\r?\n/).includes('from: ' + JSON.stringify(name))) take(there, rel, record, actual);
        }
      }
      return found;
    };
  }

  /** The questions and asks not in the Inbox yet, 20 at most. */
  private async waiting(work: KeptLook['work'], state: VaultLedger, name: string): Promise<{ group: string; line: string }[]> {
    const seen = new Set([...linesOf(await this.host.readInbox() ?? ''), ...state.inbox]);
    const out: { group: string; line: string }[] = [];
    for (const { group, words } of work.requests) {
      const line = '- [ ] ' + words + assistantTail(name);
      // Put in by the first test version, with its own ending.
      if (seen.has(line) || seen.has('- [ ] ' + words + OLD_ASSISTANT_TAIL)) continue;
      seen.add(line);
      out.push({ group, line });
      if (out.length === 20) break;
    }
    return out;
  }

  /** A folder as the person chose or typed it, its existing parts spelled as they are. */
  private folder(chosen: string, places: WorkPlace[]): string {
    const spelled = new Map(places.map(place => [place.path.toLowerCase(), place.path]));
    let out = '';
    for (const part of chosen.split('/').map(one => one.trim()).filter(Boolean)) {
      const next = (out && out + '/') + part;
      const here = spelled.get(next.toLowerCase());
      if (!here && (part.startsWith('.') || safeName(part) !== part)) throw new Error('That folder name can’t be used: ' + part);
      out = here ?? next;
    }
    if (isPrivatePath(out)) throw new Error('Private notes can’t be used for this.');
    return out;
  }

  async bring(choice: AssistantBring): Promise<AssistantBrought> {
    return this.exclusive(async () => {
      const vault = await this.vault();
      const kept = this.kept;
      if (!kept || kept.vault !== vault || kept.preview.lookId !== choice.lookId) throw new Error(stale);
      const { preview, work } = kept;
      const groups = new Set(preview.groups.map(group => group.id));
      const ids = new Set(preview.items.map(item => item.id));
      if (Object.entries(choice.items).some(([id, place]) => !ids.has(id) || typeof place !== 'string')
        || Object.entries(choice.levels).some(([id, level]) => !groups.has(id) || !isLevel(level))
        || Object.values(choice.remember.places).some(place => typeof place !== 'string')) throw new Error(stale);
      const [places, projects, files, { state, save }] = await Promise.all([this.places(), this.host.projects(), this.host.files(), this.ledger(vault)]);
      const homes = new Map([...new Set(Object.values(choice.items))].map(place => [place, this.folder(place, places)]));
      const name = preview.assistant.name;
      const folder = ASSISTANT_FOLDER + '/' + safeName(name);
      const chosen = work.notes.filter(note => Object.hasOwn(choice.items, folder + '/' + note.path));
      // The files that weren't read when looking are read now, only the ones ticked.
      const unread = chosen.flatMap(note => (note.source && !kept.bytes.has(note.source) ? [note.source] : []));
      if (unread.length > source.maxBring) throw new Error(`That is more than ${source.maxBring} files at once. Bring in some, then the rest.`);
      const bytes = new Map([...kept.bytes, ...(unread.length ? await source.read(kept.where, kept.layout, unread, chosen.reduce((sum, note) => sum + (note.source && !kept.bytes.has(note.source) ? note.size ?? 0 : 0), 0)) : [])]);
      const result: AssistantBrought = { notes: 0, files: 0, moved: 0, asks: 0, secrets: 0, at: Date.now(), places: [] };
      const log: BringLog = { result, changes: [], lines: [], levels: [] };
      const groupName = new Map(preview.groups.map(group => [group.id, group.name]));
      const where = this.locator(vault, state, files, name);
      const went = new Map<string, number>();
      const raised = new Set<string>();
      /** A level set only where it is stricter than what is there now: an import never makes anything less private. */
      const raise = async (kind: 'folder' | 'file', rel: string, level: Level) => {
        if (raised.has(kind + ':' + rel)) return;
        raised.add(kind + ':' + rel);
        const previous = await this.host.ownLevel(kind, rel);
        const now = kind === 'folder' ? await this.host.folderLevel(rel) : previous ?? await this.host.folderLevel(folderOf(rel));
        const want = levelAbove(level, now);
        if (!want) return;
        log.levels!.push({ kind, rel, previous });
        if (kind === 'folder') await this.host.setFolderLevel(rel, want);
        else await this.host.setFileLevel(rel, want);
      };
      try {
        for (const note of chosen) {
          const origin = folder + '/' + note.path;
          if (note.source && !bytes.has(note.source)) continue;
          const home = homes.get(choice.items[origin])!;
          const level = Object.hasOwn(choice.levels, note.group) ? choice.levels[note.group] : 'work';
          const words: string | Buffer = note.source ? bytes.get(note.source)! : note.words ?? '';
          const content = contentOf(note);
          const project = projects.find(one => home && ownFolder(one.path) && (home + '/').startsWith(folderOf(one.path) + '/'));
          // "Updates" says whose only while it is in that project's folder.
          const target = home ? fitPath(home + '/' + (note.kind === 'updates' ? safeName(groupName.get(note.group) + ' updates') + '.md' : baseOf(note.path))) : origin;
          const now = await where(origin, content);
          // Kept by an earlier version by its bytes, not by its size and time.
          if (now && !now.current && note.source && now.record.content === hash(words)) {
            now.record = { ...now.record, content };
            now.current = true;
            state.owned[now.from] = now.record;
          }
          const moving = !!now && !!home && !same(folderOf(now.rel), home);
          const landing = moving ? home : now ? folderOf(now.rel) : folderOf(target);
          // In Assistant work the group's own folder carries its level; elsewhere the person's folder already has one.
          const groupFolder = folder + '/' + note.folder;
          if ((landing + '/').startsWith(groupFolder + '/')) await raise('folder', groupFolder, level);
          const own = note.source ? null : levelAbove(level, await this.host.folderLevel(landing));
          // type: note, so a report about a meeting is never taken for the meeting itself on Today.
          const front = '---\n' + 'type: note\n' + (project ? 'project: ' + JSON.stringify('[[' + baseOf(folderOf(project.path)) + ']]') + '\n' : '')
            + (own ? 'sensitivity: ' + own + '\n' : '') + 'from: ' + JSON.stringify(name) + '\n---\n\n';
          const body = note.source ? words : front + words + '\n';
          let rel = now?.rel ?? '';
          let wrote = false;
          if (now) {
            const untouched = now.untouched;
            if (moving) {
              const to = await this.free(target, ' (2)');
              await this.host.move(rel, to);
              const actual = await this.actual(vault, to);
              if (actual === null) throw new Error('A note could not be moved. Try again.');
              if (untouched) now.record = { ...now.record, hash: hash(actual) };
              delete state.owned[now.from];
              state.owned[to] = now.record;
              log.changes.push({ rel: to, moved: rel, after: now.record });
              result.moved++;
              rel = to;
            } else if (now.from !== rel) {
              // The person moved it: followed from here on.
              delete state.owned[now.from];
              state.owned[rel] = now.record;
            }
            if (note.kind === 'updates') {
              // Only the entries it doesn't have yet, whatever the person wrote in it and however far back this look was.
              const actual = await this.actual(vault, rel) as string;
              const merged = mergeUpdates(actual, note.entries ?? []);
              const next = untouched && moving ? withFront(merged.text, front) : merged.text;
              if (next !== actual) {
                const after: Owned = { origin, hash: hash(next), content };
                await this.host.writeText(rel, next);
                state.owned[rel] = after;
                log.changes.push({ rel, after, previous: { words: actual, owned: now.record } });
                wrote = merged.added > 0;
              }
            } else if (!now.current || moving && untouched && !note.source) {
              if (untouched && !note.source) {
                const actual = await this.actual(vault, rel) as string;
                if (actual !== body) {
                  const next: Owned = { origin, hash: hash(body), content };
                  const previous = { words: actual, owned: now.record };
                  await this.host.writeText(rel, body as string);
                  state.owned[rel] = next;
                  log.changes.push({ rel, after: next, previous });
                  wrote = !now.current;
                }
              } else if (!now.current) {
                rel = await this.store(origin, await this.free(rel, ' (newer)'), body, content, state, log);
                wrote = true;
              }
            }
          } else {
            rel = await this.store(origin, await this.free(target, ' (2)'), body, content, state, log);
            wrote = true;
          }
          if (wrote) {
            if (note.source) result.files++;
            else result.notes++;
            result.secrets += note.secrets;
          }
          if (wrote || log.changes.at(-1)?.rel === rel) {
            went.set(folderOf(rel), (went.get(folderOf(rel)) ?? 0) + 1);
            if (note.source && !(folderOf(rel) + '/').startsWith(groupFolder + '/')) await raise('file', rel, level);
          }
        }
        const brought = new Set(preview.items.filter(item => Object.hasOwn(choice.items, item.id)).map(item => item.group));
        const newLines = choice.asks ? (await this.waiting(work, state, name)).filter(ask => brought.has(ask.group)).map(ask => ask.line) : [];
        if (newLines.length) {
          const inbox = await this.host.readInbox() ?? '';
          const newline = inbox.includes('\r\n') ? '\r\n' : '\n';
          const before = inbox + (inbox && !inbox.endsWith('\n') ? newline : '');
          const tail = newLines.join(newline) + newline;
          const visible = inboxLines(before + tail).some(item => item.text === newLines[0].slice(2));
          const after = before + (visible ? '' : '## Assistant work' + newline + newline) + tail;
          await this.host.writeInbox(after);
          log.inboxTail = { hash: hash(after), start: inbox.length };
          log.lines = newLines;
          state.inbox.push(...newLines);
          result.asks = newLines.length;
        }
      } finally {
        result.places = [...went].map(([rel, count]) => ({ path: rel, count })).sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
        const before = remembering(state.remembered);
        state.remembered = {
          assistant: preview.assistant, known: knownFirst(preview.assistant, before?.known),
          places: { ...before?.places, ...Object.fromEntries(Object.entries(choice.remember.places).filter(([id]) => groups.has(id))) },
          levels: { ...before?.levels, ...choice.levels },
          skipped: [...new Set([...(before?.skipped ?? []).filter(id => !groups.has(id)), ...choice.remember.skipped.filter(id => groups.has(id))])],
          asks: !!choice.asks,
        };
        if (log.changes.length || log.lines.length || log.levels!.length) state.last = log;
        await save();
        if (result.moved) await this.host.tidy(ASSISTANT_FOLDER);
        if (result.files || result.moved) await this.host.done?.();
      }
      return result;
    });
  }

  /** The path itself, or the first with a number no file has. */
  private async free(rel: string, suffix: ' (2)' | ' (newer)'): Promise<string> {
    let out = rel;
    for (let n = 2; await this.host.exists(out); n++) {
      const words = suffix === ' (2)' ? ' (' + n + ')' : n === 2 ? suffix : ' (newer ' + (n - 1) + ')';
      out = rel.replace(/(\.[^./]+)$/, words + '$1');
    }
    return out;
  }

  private async store(origin: string, rel: string, body: string | Buffer, content: string, state: VaultLedger, log: BringLog): Promise<string> {
    if (isNote(rel)) await this.host.writeText(rel, body.toString());
    else await this.host.writeFile(rel, Buffer.isBuffer(body) ? body : Buffer.from(body));
    const after: Owned = { origin, hash: hash(body), content };
    state.owned[rel] = after;
    log.changes.push({ rel, after });
    return rel;
  }

  /** The files to the Bin, a whole folder at a time where nothing else is in it. */
  private async binTree(folder: string, all: string[], going: Set<string>): Promise<void> {
    const inside = all.filter(rel => rel.startsWith(folder + '/'));
    if (inside.every(rel => going.has(rel))) {
      await this.host.toBin(folder);
      return;
    }
    const next = new Set(inside.map(rel => folder + '/' + rel.slice(folder.length + 1).split('/')[0]));
    for (const rel of next) {
      if (going.has(rel)) await this.host.toBin(rel);
      else if (inside.some(one => one.startsWith(rel + '/') && going.has(one))) await this.binTree(rel, all, going);
    }
  }

  async status() {
    const { state } = await this.ledger(await this.vault());
    const last = state.last && { ...state.last.result, moved: state.last.result.moved ?? 0, places: state.last.result.places ?? [] };
    return { last, canUndo: !!state.last, remembered: remembering(state.remembered) ?? null };
  }

  async undo(): Promise<AssistantUndone> {
    return this.exclusive(async () => {
      const vault = await this.vault();
      const { state, save } = await this.ledger(vault);
      const log = state.last;
      const result = { removed: 0, kept: 0 };
      if (!log) return result;
      try {
        const going = new Set<string>();
        const stays = new Set<string>();
        // The last thing done is the first taken back: a note's words, then its place.
        for (const change of [...log.changes].reverse()) {
          const actual = await this.actual(vault, change.rel);
          if (actual === null) delete state.owned[change.rel];
          else if (change.moved !== undefined) {
            if (stays.has(change.rel)) continue;
            if (await this.host.exists(change.moved)) result.kept++;
            else {
              await this.host.move(change.rel, change.moved);
              state.owned[change.moved] = state.owned[change.rel] ?? change.after;
              delete state.owned[change.rel];
              result.removed++;
            }
          } else if (hash(actual) !== change.after.hash) {
            result.kept++;
            stays.add(change.rel);
          } else if (change.previous) {
            await this.host.writeText(change.rel, change.previous.words);
            state.owned[change.rel] = change.previous.owned;
            if (!log.changes.some(other => other.rel === change.rel && other.moved !== undefined)) result.removed++;
          } else going.add(change.rel);
        }
        // Inside Assistant work a whole folder goes at once; in the person's own folders, only what was brought in.
        const own = new Set([...going].filter(rel => rel.startsWith(ASSISTANT_FOLDER + '/')).map(rel => rel.split('/').slice(0, 2).join('/')));
        for (const root of own) await this.binTree(root, await this.host.filesUnder(root), going);
        for (const rel of going) if (!rel.startsWith(ASSISTANT_FOLDER + '/')) await this.host.toBin(rel);
        for (const rel of going) delete state.owned[rel];
        result.removed += going.size;
        log.changes = [];
        // The levels it set go too, where what they were set on has gone; on something kept they stay, never lowered.
        for (const { kind, rel, previous } of [...log.levels ?? []].reverse()) {
          const gone = kind === 'file' ? !await this.host.exists(rel)
            : !(await Promise.resolve().then(() => this.host.filesUnder(rel)).catch(() => [])).length;
          if (!gone) continue;
          if (kind === 'folder') await this.host.setFolderLevel(rel, previous);
          else await this.host.setFileLevel(rel, previous);
        }
        log.levels = [];
        if (log.lines.length) {
          const inbox = await this.host.readInbox() ?? '';
          const removed = new Set<string>();
          if (log.inboxTail?.hash === hash(inbox)) {
            await this.host.writeInbox(inbox.slice(0, log.inboxTail.start));
            for (const line of log.lines) removed.add(line);
          } else {
            const lines = inbox.match(/[^\n]+(?:\n|$)|\n/g) ?? [];
            for (const line of log.lines) {
              const index = lines.findLastIndex(part => part.replace(/\r?\n$/, '') === line);
              if (index < 0) result.kept++;
              else {
                lines.splice(index, 1);
                removed.add(line);
              }
            }
            if (removed.size) await this.host.writeInbox(lines.join(''));
          }
          result.removed += removed.size;
          state.inbox = state.inbox.filter(line => !removed.has(line));
        }
        state.last = null;
      } finally {
        await save();
      }
      return result;
    });
  }
}
