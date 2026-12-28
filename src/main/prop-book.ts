// What the notes' properties hold (src/shared/prop-book.ts), and a property or one of its choices renamed everywhere at
// once: in the notes, the views, the kinds of note and the rules (src/shared/prop-rename.ts). The file is beside the
// notes' other settings (.neuralvault/properties.json), so it travels with them. A rename is one change with one Undo.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { readViewFile, writeViewFile } from '../shared/base-file';
import { readProps } from '../shared/frontmatter';
import { changeEveryType, isModuleKind, readTypes, writeTypes, type TypeContext, type TypeField } from '../shared/note-types';
import { isAppProp, PROPS_FILE, propSaid, readPropBook, renamedIn, sayOf, writePropBook, type PropBook } from '../shared/prop-book';
import { renameChoice, renameChoiceInFields, renameChoiceInRules, renameChoiceInView, renameChoiceInWords, renameInFields, renameInRules, renameInView, renameInWords, renameProp } from '../shared/prop-rename';
import type { RulesFile } from '../shared/rules';
import { viewPropertyName, type ViewDef } from '../shared/views';
import { readTypesFile, writeTypesFile } from './note-types';

const MAX_BYTES = 512 * 1024;
/** What the words before a change are kept for its Undo; past it, the change is undone by its names. */
const MAX_KEPT = 24 * 1024 * 1024;
const low = (s: string) => s.trim().toLowerCase();

export interface PropHost {
  root(): string | null;
  requireCreate(): Promise<void>;
  /** Every note, templates too, with its words. */
  notes(): Iterable<{ path: string; text: string }>;
  /** The files that are views (.view.json and .base). */
  views(): Promise<string[]>;
  readView(rel: string): Promise<string>;
  writeView(rel: string, text: string, was: string): Promise<boolean>;
  readNote(rel: string): Promise<string>;
  /** Written if it still says `was`: false when it changed meanwhile. No rule runs for it and no link is written back. */
  writeNote(rel: string, text: string, was: string): Promise<boolean>;
  rules(): Promise<RulesFile>;
  saveRules(next: Partial<RulesFile>): Promise<unknown>;
  typeContext(): TypeContext;
  changed(paths: string[]): void;
}

export interface PropUses {
  notes: number;
  views: number;
  rules: number;
  /** Notes that have one of the new name already, so theirs stays as it is. */
  both: number;
  /** The app reads this one by name itself, so it can't be renamed in the notes. */
  own?: boolean;
}
export interface PropRenamed extends PropUses {
  /** Notes that changed while it was being done, and were left alone. */
  missed: number;
  undo: string;
}

interface Kept {
  rel: string;
  after: string;
  /** Left out when there was no room for them all. */
  before?: string;
}
interface Done {
  id: string;
  notes: Kept[];
  views: Kept[];
  types: { before: string; after: string } | null;
  rules: { before: RulesFile; after: RulesFile } | null;
  book: { before: string; after: string } | null;
  /** The same change the other way, for a note whose words went on since. */
  back(text: string): string;
}
interface Change {
  note(text: string): { text: string; both?: boolean };
  view(def: ViewDef): ViewDef;
  fields(now: TypeField[]): TypeField[] | null;
  rules(file: RulesFile): RulesFile;
  book(book: PropBook): PropBook;
  back(text: string): string;
}

const fileOf = (root: string) => path.join(root, ...PROPS_FILE.split('/'));

export async function readPropsFile(root: string): Promise<string> {
  try {
    const text = await fsp.readFile(fileOf(root), 'utf8');
    return text.length > MAX_BYTES ? '' : text;
  } catch {
    return '';
  }
}
/** Written whole, through a temporary file, and only what is understood. */
export async function writePropsFile(root: string, text: unknown): Promise<void> {
  if (typeof text !== 'string' || text.length > MAX_BYTES) throw new Error('What the properties hold can’t be saved.');
  const file = fileOf(root);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(temp, writePropBook(readPropBook(text)), 'utf8');
  await fsp.rename(temp, file);
}

export class PropService {
  private last: Done | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly host: PropHost) {}

  /** One change at a time: two at once would each read what the other is about to write. */
  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.catch(() => undefined).then(run);
    this.queue = next;
    return next;
  }
  private root(): string {
    const root = this.host.root();
    if (!root) throw new Error('Open your notes first.');
    return root;
  }

  private propChange(from: string, to: string): Change {
    const over = (text: string, a: string, b: string) => {
      let next = text;
      let both = false;
      try {
        const r = renameProp(text, a, b);
        if (r === 'both') both = true;
        else if (r) next = r.text;
      } catch {
        // Properties that can't be read stay as they are.
      }
      // A note with both keeps both, in its words too.
      return both ? { text, both } : { text: renameInWords(next, a, b) };
    };
    return {
      note: (text) => {
        const r = over(text, from, to);
        // A bill or a vehicle has a page of its own that reads its details by name.
        return !r.both && r.text !== text && isModuleKind(readProps(text).type) ? { text } : r;
      },
      view: (def) => renameInView(def, from, to),
      fields: (now) => renameInFields(now, from, to),
      rules: (file) => renameInRules(file, from, to),
      book: (book) => renamedIn(book, from, to),
      back: (text) => over(text, to, from).text,
    };
  }
  private choiceChange(key: string, from: string, to: string): Change {
    const over = (text: string, a: string, b: string) => {
      let next = text;
      try {
        next = renameChoice(text, key, a, b) ?? text;
      } catch {
        // As above.
      }
      return renameChoiceInWords(next, key, a, b);
    };
    return {
      note: (text) => ({ text: over(text, from, to) }),
      view: (def) => renameChoiceInView(def, key, from, to),
      fields: (now) => renameChoiceInFields(now, key, from, to),
      rules: (file) => renameChoiceInRules(file, key, from, to),
      book: (book) => {
        const said = propSaid(book, key)?.choices;
        if (!said) return book;
        // Two that now say the same are one: the one that was there keeps its colour.
        const there = low(from) !== low(to) && said.some((c) => low(c.name) === low(to));
        return sayOf(book, key, { choices: said.filter((c) => !there || low(c.name) !== low(from)).map((c) => (low(c.name) === low(from) ? { ...c, name: to } : c)) });
      },
      back: (text) => over(text, to, from),
    };
  }

  private names(from: unknown, to: unknown): [string, string] {
    const a = typeof from === 'string' ? from.trim() : '';
    const b = typeof to === 'string' ? viewPropertyName(to) : null;
    if (!a) throw new Error('Choose what to rename.');
    if (!b || isAppProp(b) || /[:#{}[\],&*?|<>=!%@`"]/.test(b)) throw new Error('That name can’t be used. Try another.');
    return [a, b];
  }
  private choice(key: unknown, from: unknown, to: unknown): [string, string, string] {
    const said = [key, from, to].map((v) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim() : ''));
    if (said.some((v) => !v || v.length > 120)) throw new Error('Give it a name first.');
    return said as [string, string, string];
  }

  /** What renaming would touch, said before it is done. Nothing is written. */
  async uses(from: unknown, to: unknown): Promise<PropUses> {
    const key = typeof from === 'string' ? from.trim() : '';
    if (!key) throw new Error('Choose what to rename.');
    if (isAppProp(key) || !viewPropertyName(key)) return { notes: 0, views: 0, rules: 0, both: 0, own: true };
    // Counted with a name nothing can have, until there is one to look for.
    const name = typeof to === 'string' && viewPropertyName(to) ? to.trim() : `${key} \u0001`;
    return this.count(this.propChange(key, name));
  }
  async choiceUses(key: unknown, from: unknown): Promise<PropUses> {
    const [k, a] = this.choice(key, from, 'x');
    return this.count(this.choiceChange(k, a, `${a} \u0001`));
  }
  private async count(change: Change): Promise<PropUses> {
    const uses: PropUses = { notes: 0, views: 0, rules: 0, both: 0 };
    for (const n of this.host.notes()) {
      const r = change.note(n.text);
      if (r.both) uses.both++;
      else if (r.text !== n.text) uses.notes++;
    }
    for (const rel of await this.host.views()) {
      const text = await this.host.readView(rel).catch(() => '');
      if (text && this.viewText(rel, text, change) !== text) uses.views++;
    }
    const rules = await this.host.rules();
    const next = change.rules(rules);
    uses.rules = rules.rules.filter((r, i) => next.rules[i] !== r).length;
    return uses;
  }
  /** A view's file with every view in it changed; the same words when none is. */
  private viewText(rel: string, text: string, change: Change): string {
    let out = text;
    const first = readViewFile(rel, text);
    if (first.problem) return text;
    for (let i = 0; i < Math.max(1, first.views.length); i++) {
      const { def, problem } = readViewFile(rel, out, i);
      const next = problem ? def : change.view(def);
      if (next !== def) out = writeViewFile(rel, out, next, i);
    }
    return out;
  }

  rename(from: unknown, to: unknown): Promise<PropRenamed> {
    const [a, b] = this.names(from, to);
    if (isAppProp(a)) throw new Error(`Ironleaf reads “${a}” by its name, so it stays as it is in the notes.`);
    if (a === b) throw new Error('That is its name already.');
    return this.inTurn(() => this.make(this.propChange(a, b)));
  }
  renameChoice(key: unknown, from: unknown, to: unknown): Promise<PropRenamed> {
    const [k, a, b] = this.choice(key, from, to);
    if (a === b) throw new Error('That is its name already.');
    return this.inTurn(() => this.make(this.choiceChange(k, a, b)));
  }

  private async make(change: Change): Promise<PropRenamed> {
    await this.host.requireCreate();
    const root = this.root();
    const done: Done = { id: Math.random().toString(36).slice(2, 10), notes: [], views: [], types: null, rules: null, book: null, back: change.back };
    const said: PropRenamed = { notes: 0, views: 0, rules: 0, both: 0, missed: 0, undo: done.id };
    let kept = 0;
    // The list first: a note written is a note indexed again.
    const plan = [...this.host.notes()].flatMap((n) => {
      const r = change.note(n.text);
      if (r.both) said.both++;
      return !r.both && r.text !== n.text ? [n.path] : [];
    });
    const paths: string[] = [];
    for (const rel of plan) {
      try {
        const before = await this.host.readNote(rel);
        const { text } = change.note(before);
        if (text === before) continue;
        if (!(await this.host.writeNote(rel, text, before))) {
          said.missed++;
          continue;
        }
        kept += before.length;
        done.notes.push({ rel, after: text, ...(kept < MAX_KEPT ? { before } : {}) });
        paths.push(rel);
      } catch {
        said.missed++;
      }
    }
    said.notes = done.notes.length;
    for (const rel of await this.host.views()) {
      const before = await this.host.readView(rel).catch(() => '');
      const text = before && this.viewText(rel, before, change);
      if (!text || text === before || !(await this.host.writeView(rel, text, before).catch(() => false))) continue;
      done.views.push({ rel, before, after: text });
      paths.push(rel);
    }
    said.views = done.views.length;

    const types = await readTypesFile(root);
    const read = readTypes(types);
    const kinds = changeEveryType(read.config, this.host.typeContext(), change.fields, change.view);
    if (!read.problem && kinds.changed) {
      await writeTypesFile(root, writeTypes(kinds.config));
      done.types = { before: types, after: await readTypesFile(root) };
    }
    const rules = await this.host.rules();
    const next = change.rules(rules);
    if (next !== rules) {
      await this.host.saveRules({ rules: next.rules });
      said.rules = rules.rules.filter((r, i) => next.rules[i] !== r).length;
      done.rules = { before: rules, after: next };
    }
    const book = await readPropsFile(root);
    const now = readPropBook(book);
    const nextBook = change.book(now);
    if (nextBook !== now) {
      await writePropsFile(root, writePropBook(nextBook));
      done.book = { before: book, after: await readPropsFile(root) };
    }
    this.last = done;
    if (paths.length) this.host.changed(paths);
    return said;
  }

  /** The last rename taken back. A note that went on since has only its names put back; a view, a kind or the rules that
   *  did are left as they are now. */
  undo(id: unknown): Promise<{ ok: boolean; notes: number; left: number }> {
    return this.inTurn(async () => {
      const done = this.last;
      if (!done || done.id !== id) return { ok: false, notes: 0, left: 0 };
      await this.host.requireCreate();
      const root = this.root();
      this.last = null;
      let left = 0;
      const paths: string[] = [];
      for (const n of done.notes) {
        try {
          const now = await this.host.readNote(n.rel);
          const text = n.before !== undefined && now === n.after ? n.before : done.back(now);
          if (text !== now && !(await this.host.writeNote(n.rel, text, now))) left++;
          else paths.push(n.rel);
        } catch {
          left++;
        }
      }
      const notes = paths.length;
      for (const v of done.views) {
        const now = await this.host.readView(v.rel).catch(() => '');
        if (now === v.after && (await this.host.writeView(v.rel, v.before!, now).catch(() => false))) paths.push(v.rel);
        else left++;
      }
      if (done.types) {
        if ((await readTypesFile(root)) !== done.types.after) left++;
        else if (done.types.before) await writeTypesFile(root, done.types.before);
        else await fsp.rm(path.join(root, '.neuralvault', 'types.json'), { force: true });
      }
      if (done.rules) {
        const now = await this.host.rules();
        if (JSON.stringify(now.rules) === JSON.stringify(done.rules.after.rules)) await this.host.saveRules({ rules: done.rules.before.rules });
        else left++;
      }
      if (done.book) {
        if ((await readPropsFile(root)) === done.book.after) await writePropsFile(root, done.book.before || writePropBook({}));
        else left++;
      }
      if (paths.length) this.host.changed(paths);
      return { ok: true, notes, left };
    });
  }
}
