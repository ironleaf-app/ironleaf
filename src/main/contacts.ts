// Keep in touch and contacts in, on the main side (3.1 wave C, 9 Dec 2026; src/shared/keep-in-touch.ts and
// src/shared/vcard.ts say what they do). Today asks who is due a contact and whose birthday or anniversary is near; a
// person page sets how often; "In touch today" writes the page's `last contact`; a .vcf file read by the window comes
// here as text, is matched against People and becomes notes, or adds the details a page lacked. Every write goes
// through the app's own note write (indexed, shown in open tabs, kept in file recovery).

import { changeProps } from '../shared/frontmatter';
import { isoOf } from '../shared/hub';
import { CADENCE_KEYS, cadenceOf, cadenceWords, datesAhead, dueToTouch, type KeepInTouchView, type TouchPerson } from '../shared/keep-in-touch';
import { personCards } from '../shared/people';
import type { RecordModel } from '../shared/records';
import { contactNoteText, pageContact, parseVcards, planImport, planWords, toVcards, type Contact, type KnownPerson } from '../shared/vcard';
import type { VaultIndex } from './indexer';

export interface ContactsDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  index: VaultIndex;
  records(): RecordModel;
  /** Writes a note as every save does (a new one is made). */
  writeNote(rel: string, text: string): Promise<void>;
  /** A free note path in a folder for a name. */
  freeName(folder: string, base: string): Promise<string>;
  requireCreate(): Promise<void>;
  /** Asks for a contacts file and gives its text (null: none chosen). */
  pickVcf?(): Promise<string | null>;
  /** Asks where to keep a contacts file and writes it (null: not saved). */
  saveVcf?(text: string): Promise<string | null>;
  now?(): number;
}


const MAX_FILE = 5 * 1024 * 1024;

export function registerContacts(deps: ContactsDeps) {
  const { index } = deps;
  const today = () => isoOf(deps.now ? deps.now() : Date.now());
  const propsOf = (p: string) => index.get(p)?.props;

  /** People with pages, as the keep-in-touch and import read them. */
  function people() {
    const model = deps.records();
    return personCards(model, propsOf).filter((c) => c.type === 'person' && c.page && c.path);
  }

  /** The day a note naming someone is about: the day in its name, else its date: property. */
  const noteDay = (path: string): string | undefined => {
    const name = path.split('/').pop() ?? '';
    const m = /(\d{4}-\d{2}-\d{2})/.exec(name);
    if (m) return m[1];
    const d = index.get(path)?.props?.date;
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
    if (d instanceof Date && !Number.isNaN(d.getTime())) return isoOf(d);
    return undefined;
  };

  function keepInTouch(): KeepInTouchView {
    const cards = people();
    const list: TouchPerson[] = cards.map((c) => ({
      id: c.id,
      name: c.name,
      path: c.path,
      props: propsOf(c.path!) ?? {},
      ...(c.lastContact ? { lastContact: c.lastContact } : {}),
      notes: c.notes.filter((n) => n.path).map((n) => ({ title: n.title, path: n.path, ...(noteDay(n.path!) ? { date: noteDay(n.path!) } : {}) })),
      ...(c.nextMeeting ? { nextMeeting: c.nextMeeting } : {}),
    }));
    const watched = list.filter((p) => cadenceOf(p.props)).length;
    return { due: dueToTouch(list, today()), dates: datesAhead(list, today(), 14), watched };
  }

  async function setProps(path: string, mutate: (doc: Parameters<Parameters<typeof changeProps>[1]>[0]) => void) {
    await deps.requireCreate();
    const content = index.content(path);
    if (content === undefined) throw new Error('That page isn’t in your notes any more.');
    const next = changeProps(content, mutate);
    if (next !== content) await deps.writeNote(path, next);
  }

  deps.handle('people:keep-in-touch', () => keepInTouch());

  /** A person's own page, or a refusal: these two calls write to person pages only (3.1 review). */
  const personPage = (path: unknown): string => {
    if (typeof path !== 'string' || !people().some((c) => c.path === path)) throw new Error('That isn’t a person’s page.');
    return path;
  };

  /** How often to be in touch with someone (days), or off (null). */
  deps.handle('people:set-cadence', async (path: unknown, days: unknown) => {
    const page = personPage(path);
    const n = typeof days === 'number' && Number.isFinite(days) && days > 0 ? Math.round(days) : null;
    await setProps(page, (doc) => {
      for (const k of CADENCE_KEYS) doc.delete(k);
      if (n) doc.set('keep in touch', cadenceWords(n));
    });
    return n ? cadenceWords(n) : null;
  });

  /** In touch today: the page's last contact set to today. */
  deps.handle('people:touched', async (path: unknown) => {
    const page = personPage(path);
    const day = today();
    await setProps(page, (doc) => {
      for (const k of ['last contact', 'last_contact', 'lastcontact', 'last-contact']) if (k !== 'last contact') doc.delete(k);
      doc.set('last contact', day);
    });
    return day;
  });

  function known(): KnownPerson[] {
    return people().map((c) => {
      const props = propsOf(c.path!) ?? {};
      const emails = [c.email, props.email, props['e-mail']].flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v): v is string => typeof v === 'string' && v.includes('@')).map((e) => e.trim().toLowerCase());
      return { path: c.path!, name: c.name, names: c.names, emails, props };
    });
  }

  /** The folder People notes live in: where most person pages are, else People. */
  function peopleFolder(): string {
    const count = new Map<string, number>();
    for (const c of people()) {
      const dir = c.path!.split('/').slice(0, -1).join('/');
      count.set(dir, (count.get(dir) ?? 0) + 1);
    }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'People';
  }

  const readFile = (text: unknown): Contact[] => {
    if (typeof text !== 'string') throw new Error('That file couldn’t be read.');
    if (text.length > MAX_FILE) throw new Error('That file is too big to be a contacts file.');
    if (!/BEGIN:VCARD/i.test(text)) throw new Error('That isn’t a contacts (.vcf) file.');
    return parseVcards(text);
  };

  deps.handle('people:import-preview', (text: unknown) => {
    const plan = planImport(readFile(text), known());
    return { words: planWords(plan), make: plan.make.map((c) => c.name), update: plan.update.map((u) => ({ name: u.name, add: Object.keys(u.add) })), same: plan.same.length, folder: peopleFolder() };
  });

  deps.handle('people:import', async (text: unknown) => {
    await deps.requireCreate();
    const plan = planImport(readFile(text), known());
    const folder = peopleFolder();
    const made: string[] = [];
    for (const c of plan.make.slice(0, 2000)) {
      const rel = await deps.freeName(folder, c.name);
      await deps.writeNote(rel, contactNoteText(c));
      made.push(rel);
    }
    const updated: string[] = [];
    for (const u of plan.update.slice(0, 2000)) {
      await setProps(u.path, (doc) => {
        for (const [k, v] of Object.entries(u.add)) doc.set(k, v);
      });
      updated.push(u.path);
    }
    return { made, updated, words: `${made.length ? `Added ${made.length} ${made.length === 1 ? 'person' : 'people'}` : 'No new people'}${updated.length ? `, filled in ${updated.length}` : ''}.` };
  });

  deps.handle('people:pick-vcf', async () => (deps.pickVcf ? deps.pickVcf() : null));

  /** People as one .vcf file, saved where the person says. */
  deps.handle('people:export-vcf', async () => {
    const { text, count } = exportText();
    if (!count) return { count: 0, path: null };
    const path = deps.saveVcf ? await deps.saveVcf(text) : null;
    return { count, path };
  });

  function exportText(): { text: string; count: number } {
    const out: Contact[] = known().map((k) => {
      const p = k.props;
      const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : v instanceof Date ? isoOf(v) : undefined);
      const birthday = s(p.birthday ?? p.born);
      const anniversary = s(p.anniversary);
      // The page's own words too: further emails and phones, and its About as the note (an export once dropped them).
      const page = pageContact(index.content(k.path) ?? '');
      return {
        name: k.name,
        emails: [...new Set([...k.emails, ...page.emails.map((e) => e.toLowerCase())])],
        phones: [...new Set([s(p.phone), s(p.mobile), ...page.phones].filter((v): v is string => !!v))],
        ...(page.note ? { note: page.note } : {}),
        ...(s(p.org) ? { org: s(p.org) } : {}),
        ...(s(p.role) ? { role: s(p.role) } : {}),
        ...(birthday && /^(\d{4}|-)-?\d{2}-\d{2}$/.test(birthday) ? { birthday } : {}),
        ...(anniversary && /^(\d{4}|-)-?\d{2}-\d{2}$/.test(anniversary) ? { anniversary } : {}),
      };
    });
    return { text: toVcards(out), count: out.length };
  }

  return { keepInTouch, exportText };
}
