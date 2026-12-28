// Contacts in and out as vCard (3.1 wave C, 9 Dec 2026; ironleaf-wave3.md #24). A .vcf file from a phone, a mail app
// or an address book becomes People notes: one note per person, its name, emails, phones, organisation, role,
// birthday and anniversary as properties, and its notes under About. Someone already in People (the same name, or
// one of the same emails) is never doubled: their page only gains the details it lacked. Versions 2.1, 3.0 and 4.0
// are read (folded lines, quoted-printable, escapes, grouped properties); nothing is sent anywhere.

export interface Contact {
  name: string;
  emails: string[];
  phones: string[];
  org?: string;
  role?: string;
  /** YYYY-MM-DD, or --MM-DD when the year isn't known. */
  birthday?: string;
  anniversary?: string;
  note?: string;
  address?: string;
  website?: string;
}

const unescape = (v: string) => v.replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1');

function decodeQuotedPrintable(v: string): string {
  const bytes: number[] = [];
  const s = v.replace(/=\r?\n/g, '');
  const encoder = new TextEncoder();
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      // A whole character (an emoji is two UTF-16 units; one at a time each came out as U+FFFD).
      const ch = String.fromCodePoint(s.codePointAt(i)!);
      bytes.push(...encoder.encode(ch));
      i += ch.length - 1;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** The lines of a vCard file, unfolded (a line starting with a space or tab carries on the one before; a
 *  quoted-printable line ending in "=" carries on too). */
function unfold(text: string): string[] {
  const raw = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const out: string[] = [];
  for (const line of raw) {
    if (/^[ \t]/.test(line) && out.length) out[out.length - 1] += line.slice(1);
    else if (out.length && /QUOTED-PRINTABLE/i.test(out[out.length - 1].split(':')[0]) && out[out.length - 1].endsWith('=')) out[out.length - 1] = `${out[out.length - 1].slice(0, -1)}${line}`;
    else out.push(line);
  }
  return out;
}

/** The days in a month (29 for February when the year isn't known). */
const daysIn = (month: number, year?: number) => (month === 2 ? (year === undefined || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);

/** A vCard day as YYYY-MM-DD (or --MM-DD with no year). Null: not a day (31 April is none). */
export function vcardDay(v: string): string | null {
  const s = v.trim();
  let m = /^(\d{4})-?(\d{2})-?(\d{2})(?:T.*)?$/.exec(s);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(mo, y) && y > 1800) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }
  m = /^--(\d{2})-?(\d{2})$/.exec(s);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2]) >= 1 && Number(m[2]) <= daysIn(Number(m[1]))) return `--${m[1]}-${m[2]}`;
  return null;
}

/** The most contacts one file brings in (a 5 MB file could hold tens of thousands). */
export const VCARD_MAX = 5000;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Every contact in a .vcf file's text, in order. Cards with no name and no email are left out. */
export function parseVcards(text: string): Contact[] {
  const out: Contact[] = [];
  let cur: (Contact & { n?: string }) | null = null;
  for (const line of unfold(text)) {
    if (/^BEGIN:VCARD$/i.test(line.trim())) {
      cur = { name: '', emails: [], phones: [] };
      continue;
    }
    if (/^END:VCARD$/i.test(line.trim())) {
      if (cur) {
        const name = clean(cur.name || cur.n || cur.org || cur.emails[0]?.split('@')[0] || '');
        if (name && out.length < VCARD_MAX) {
          const { n: _n, ...rest } = cur;
          out.push({ ...rest, name, emails: [...new Set(cur.emails)], phones: [...new Set(cur.phones)] });
        }
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    let value = line.slice(colon + 1);
    const [keyRaw, ...params] = head.split(';');
    const key = keyRaw.replace(/^[^.]+\./, '').toLowerCase();
    if (params.some((p) => /QUOTED-PRINTABLE/i.test(p))) value = decodeQuotedPrintable(value);
    const one = clean(unescape(value));
    switch (key) {
      case 'fn':
        if (one) cur.name = one;
        break;
      case 'n': {
        const [family = '', given = '', middle = '', prefix = '', suffix = ''] = value.split(/(?<!\\);/).map((p) => clean(unescape(p)));
        const n = clean([prefix, given, middle, family, suffix].filter(Boolean).join(' '));
        if (n) cur.n = n;
        break;
      }
      case 'email':
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(one)) cur.emails.push(one.toLowerCase());
        break;
      case 'tel':
        if (one) cur.phones.push(one.replace(/^tel:/i, ''));
        break;
      case 'org': {
        const org = clean(value.split(/(?<!\\);/).map((p) => unescape(p)).filter(Boolean).join(', '));
        if (org) cur.org = org;
        break;
      }
      case 'title':
      case 'role':
        if (one && !cur.role) cur.role = one;
        break;
      case 'bday': {
        const d = vcardDay(one);
        if (d) cur.birthday = d;
        break;
      }
      case 'anniversary':
      case 'x-anniversary':
      case 'x-ms-anniversary':
      case 'x-evolution-anniversary': {
        const d = vcardDay(one);
        if (d) cur.anniversary = d;
        break;
      }
      case 'note':
        if (value.trim()) cur.note = unescape(value).trim().slice(0, 4000);
        break;
      case 'adr': {
        const a = clean(value.split(/(?<!\\);/).map((p) => clean(unescape(p))).filter(Boolean).join(', '));
        if (a && !cur.address) cur.address = a;
        break;
      }
      case 'url':
        if (one && !cur.website) cur.website = one;
        break;
    }
  }
  return out;
}

// ── Into People ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A person already in People, as the import compares against them. */
export interface KnownPerson {
  path: string;
  name: string;
  names?: string[];
  emails: string[];
  props: Record<string, unknown>;
}

export interface ImportPlan {
  /** New People notes to make. */
  make: Contact[];
  /** People already there who gain details they lacked: their page and the properties to add. */
  update: { path: string; name: string; add: Record<string, string> }[];
  /** People already there with nothing new. */
  same: string[];
}

/** A name as two cards for one person share it: accents and case aside, letters and digits of any script (3.1 review:
 *  only a–z counted, so every Japanese, Cyrillic or Arabic name was "" and they all merged into the first). */
const nameKey = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const has = (props: Record<string, unknown>, keys: string[]) => keys.some((k) => props[k] !== undefined && props[k] !== null && String(props[k]).trim() !== '');

/** The properties a contact gives a page (only what it has). */
export function contactProps(c: Contact): Record<string, string> {
  const out: Record<string, string> = {};
  if (c.emails[0]) out.email = c.emails[0];
  if (c.phones[0]) out.phone = c.phones[0];
  if (c.org) out.org = c.org;
  if (c.role) out.role = c.role;
  if (c.birthday) out.birthday = c.birthday;
  if (c.anniversary) out.anniversary = c.anniversary;
  if (c.address) out.address = c.address;
  if (c.website) out.website = c.website;
  return out;
}

const ALSO: Record<string, string[]> = {
  email: ['email', 'e-mail', 'mail'],
  phone: ['phone', 'mobile', 'tel', 'telephone', 'cell'],
  org: ['org', 'organisation', 'organization', 'company', 'employer'],
  role: ['role', 'title', 'job', 'position'],
  birthday: ['birthday', 'born', 'birth date', 'dob', 'bday'],
  anniversary: ['anniversary'],
  address: ['address', 'home address'],
  website: ['website', 'url', 'web'],
};

/** What an import would do: each contact matched to a person by email first, then by name; new ones made, known ones
 *  given only the details they lacked. Two contacts in the file for one person merge into one. */
export function planImport(contacts: readonly Contact[], known: readonly KnownPerson[]): ImportPlan {
  const byEmail = new Map<string, KnownPerson>();
  const byName = new Map<string, KnownPerson>();
  for (const k of known) {
    for (const e of k.emails) byEmail.set(e.toLowerCase(), k);
    for (const n of [k.name, ...(k.names ?? [])]) if (nameKey(n)) byName.set(nameKey(n), k);
  }
  const make = new Map<string, Contact>();
  const update = new Map<string, { path: string; name: string; add: Record<string, string> }>();
  const same = new Set<string>();
  for (const c of contacts) {
    const match = c.emails.map((e) => byEmail.get(e)).find(Boolean) ?? byName.get(nameKey(c.name));
    if (match) {
      // Another card in the file under this name is the same person.
      if (nameKey(c.name)) byName.set(nameKey(c.name), match);
      const add: Record<string, string> = { ...(update.get(match.path)?.add ?? {}) };
      for (const [k, v] of Object.entries(contactProps(c))) if (!has(match.props, ALSO[k] ?? [k]) && !(k in add)) add[k] = v;
      if (Object.keys(add).length) {
        update.set(match.path, { path: match.path, name: match.name, add });
        same.delete(match.name);
      } else if (!update.has(match.path)) same.add(match.name);
      continue;
    }
    const key = nameKey(c.name);
    const twin = (key ? make.get(key) : undefined) ?? [...make.values()].find((m) => m.emails.some((e) => c.emails.includes(e)));
    if (twin) {
      twin.emails = [...new Set([...twin.emails, ...c.emails])];
      twin.phones = [...new Set([...twin.phones, ...c.phones])];
      for (const k of ['org', 'role', 'birthday', 'anniversary', 'note', 'address', 'website'] as const) if (!twin[k] && c[k]) twin[k] = c[k];
      continue;
    }
    make.set(key || `\0${make.size}`, { ...c, emails: [...c.emails], phones: [...c.phones] });
  }
  return { make: [...make.values()], update: [...update.values()], same: [...same] };
}

const yamlText = (v: string) => (/^[\w .,'()&@/-]+$/.test(v) && !/^(true|false|null|yes|no|~|\d+)$/i.test(v.trim()) && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(v) ? v : JSON.stringify(v));

/** A new People note from a contact: its properties, its name, its other emails and phones, and its notes. */
export function contactNoteText(c: Contact): string {
  const front = ['type: person'];
  for (const [k, v] of Object.entries(contactProps(c))) front.push(`${k}: ${yamlText(v)}`);
  const lines = ['---', ...front, '---', `# ${c.name}`, '', '## About', ''];
  const more = [...c.emails.slice(1).map((e) => `- Email: ${e}`), ...c.phones.slice(1).map((p) => `- Phone: ${p}`)];
  if (more.length) lines.push(...more, '');
  if (c.note) lines.push(c.note, '');
  lines.push('', '## Notes', '', '');
  return lines.join('\n');
}

/** What a People note made from a contact keeps in its words, read back for an export: the further emails and phones
 *  under About, and the rest of About as the contact's note (3.1 review: an export dropped them). */
export function pageContact(text: string): { emails: string[]; phones: string[]; note: string } {
  const lines = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+About\s*$/i.test(l));
  const out = { emails: [] as string[], phones: [] as string[], note: '' };
  if (start < 0) return out;
  const rest: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(l)) break;
    const m = /^- (Email|Phone):\s*(.+)$/i.exec(l);
    if (m) (m[1].toLowerCase() === 'email' ? out.emails : out.phones).push(m[2].trim());
    else rest.push(l);
  }
  out.note = rest.join('\n').trim();
  return out;
}

/** A plain sentence for an import plan: "12 new people, 3 get new details, 5 already here." */
export function planWords(plan: ImportPlan): string {
  const parts: string[] = [];
  if (plan.make.length) parts.push(`${plan.make.length} new ${plan.make.length === 1 ? 'person' : 'people'}`);
  if (plan.update.length) parts.push(`${plan.update.length} ${plan.update.length === 1 ? 'gets' : 'get'} new details`);
  if (plan.same.length) parts.push(`${plan.same.length} already here`);
  return parts.length ? `${parts.join(', ')}.` : 'No contacts found in that file.';
}

// ── Out as vCard ─────────────────────────────────────────────────────────────────────────────────────────────────────

const esc = (v: string) => v.replace(/\r\n?/g, '\n').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** People as one .vcf file (version 3.0, which every address book reads). */
export function toVcards(people: readonly Contact[]): string {
  const out: string[] = [];
  for (const p of people) {
    out.push('BEGIN:VCARD', 'VERSION:3.0', `FN:${esc(p.name)}`);
    const parts = p.name.trim().split(/\s+/);
    out.push(`N:${esc(parts.length > 1 ? parts[parts.length - 1] : p.name)};${esc(parts.length > 1 ? parts.slice(0, -1).join(' ') : '')};;;`);
    for (const e of p.emails) out.push(`EMAIL;TYPE=INTERNET:${esc(e)}`);
    for (const t of p.phones) out.push(`TEL:${esc(t)}`);
    if (p.org) out.push(`ORG:${esc(p.org)}`);
    if (p.role) out.push(`TITLE:${esc(p.role)}`);
    if (p.birthday) out.push(`BDAY:${p.birthday}`);
    if (p.anniversary) out.push(`X-ANNIVERSARY:${p.anniversary}`);
    if (p.address) out.push(`ADR:;;${esc(p.address)};;;;`);
    if (p.website) out.push(`URL:${esc(p.website)}`);
    if (p.note) out.push(`NOTE:${esc(p.note)}`);
    out.push('END:VCARD');
  }
  return out.length ? `${out.join('\r\n')}\r\n` : '';
}
