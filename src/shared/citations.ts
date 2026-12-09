// Citations (3.1 wave A, #22): a note cites a work as [@key] (or [@key, p. 12; @other]), the works come from the
// reference files kept in the notes folder (BibTeX .bib, or CSL JSON as a reference manager exports it), and a
// ```bibliography block lists every work the note cites. Read from the files only, never from the web.

export interface Reference {
  key: string;
  type: string;
  /** "Family, Given" for each author (or editor when there are no authors). */
  authors: string[];
  title: string;
  year: string;
  container: string;
  publisher: string;
  volume: string;
  pages: string;
  doi: string;
  url: string;
  /** The reference file it came from. */
  source?: string;
}

const blank = (key: string, type = 'misc'): Reference => ({ key, type, authors: [], title: '', year: '', container: '', publisher: '', volume: '', pages: '', doi: '', url: '' });

/** BibTeX's braces and a few common escapes taken off a value. */
function bibText(v: string): string {
  return v
    .replace(/\\&/g, '&')
    .replace(/\\%/g, '%')
    .replace(/\\_/g, '_')
    .replace(/~/g, ' ')
    .replace(/\\textendash\s*|--/g, '–')
    .replace(/\\['"`^~]\{?([a-zA-Z])\}?/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Last, First and First Last" → ["Last, First", "Last, First"]. */
function bibNames(v: string): string[] {
  return bibText(v)
    .split(/\s+and\s+/i)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => {
      if (n.includes(',')) return n;
      const parts = n.split(' ');
      if (parts.length < 2) return n;
      return `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(' ')}`;
    });
}

/** The entries of a BibTeX file (comments, strings and preambles skipped). */
export function parseBibtex(text: string, source?: string): Reference[] {
  const out: Reference[] = [];
  let i = 0;
  while ((i = text.indexOf('@', i)) >= 0) {
    const head = /^@(\w+)\s*([{(])/.exec(text.slice(i, i + 60));
    if (!head) {
      i++;
      continue;
    }
    const type = head[1].toLowerCase();
    let j = i + head[0].length;
    let depth = 1;
    let braces = 0;
    const start = j;
    // The entry ends at its own closing mark: braces count for an entry opened with "{", and brackets only outside any
    // braced value for one opened with "(" (3.1 review: "{1) Introduction}" or "{Smile :(}" once ended or swallowed it).
    for (; j < text.length && depth > 0; j++) {
      const c = text[j];
      if (head[2] === '{') {
        if (c === '{') depth++;
        else if (c === '}') depth--;
      } else if (c === '{') braces++;
      else if (c === '}') braces = Math.max(0, braces - 1);
      else if (!braces && c === '(') depth++;
      else if (!braces && c === ')') depth--;
    }
    const body = text.slice(start, j - 1);
    i = j;
    if (type === 'comment' || type === 'string' || type === 'preamble') continue;
    const comma = body.indexOf(',');
    if (comma < 0) continue;
    const ref = blank(body.slice(0, comma).trim(), type);
    if (!ref.key) continue;
    const fields: Record<string, string> = {};
    let k = comma + 1;
    while (k < body.length) {
      const m = /^\s*([\w-]+)\s*=\s*/.exec(body.slice(k));
      if (!m) break;
      k += m[0].length;
      let value = '';
      if (body[k] === '{') {
        let d = 0;
        const s = k;
        for (; k < body.length; k++) {
          if (body[k] === '{') d++;
          else if (body[k] === '}' && --d === 0) break;
        }
        value = body.slice(s + 1, k);
        k++;
      } else if (body[k] === '"') {
        const s = ++k;
        while (k < body.length && !(body[k] === '"' && body[k - 1] !== '\\')) k++;
        value = body.slice(s, k);
        k++;
      } else {
        const m2 = /^[^,]*/.exec(body.slice(k))!;
        value = m2[0].trim();
        k += m2[0].length;
      }
      fields[m[1].toLowerCase()] = value;
      const next = body.indexOf(',', k);
      if (next < 0) break;
      k = next + 1;
    }
    ref.authors = bibNames(fields.author ?? fields.editor ?? '');
    ref.title = bibText(fields.title ?? '');
    ref.year = bibText(fields.year ?? (fields.date ?? '').slice(0, 4));
    ref.container = bibText(fields.journal ?? fields.journaltitle ?? fields.booktitle ?? '');
    ref.publisher = bibText(fields.publisher ?? fields.institution ?? fields.school ?? '');
    ref.volume = bibText(fields.volume ?? '');
    ref.pages = bibText(fields.pages ?? '');
    ref.doi = bibText(fields.doi ?? '');
    ref.url = bibText(fields.url ?? '');
    ref.source = source;
    out.push(ref);
  }
  return out;
}

interface CslName {
  family?: string;
  given?: string;
  literal?: string;
}

/** The entries of a CSL JSON file (an array of items, or { items: [...] }). */
export function parseCslJson(text: string, source?: string): Reference[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const items = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown })?.items) ? (data as { items: unknown[] }).items : [];
  const out: Reference[] = [];
  for (const raw of items as Record<string, unknown>[]) {
    const key = typeof raw?.id === 'string' ? raw.id : typeof raw?.id === 'number' ? String(raw.id) : typeof raw?.['citation-key'] === 'string' ? (raw['citation-key'] as string) : '';
    if (!key) continue;
    const ref = blank(key, typeof raw.type === 'string' ? raw.type : 'misc');
    const names = (Array.isArray(raw.author) ? raw.author : Array.isArray(raw.editor) ? raw.editor : []) as CslName[];
    ref.authors = names.map((n) => n.literal ?? [n.family, n.given].filter(Boolean).join(', ')).filter(Boolean);
    ref.title = typeof raw.title === 'string' ? raw.title : '';
    const parts = (raw.issued as { 'date-parts'?: unknown[][] } | undefined)?.['date-parts']?.[0]?.[0];
    ref.year = parts !== undefined ? String(parts) : '';
    ref.container = typeof raw['container-title'] === 'string' ? (raw['container-title'] as string) : '';
    ref.publisher = typeof raw.publisher === 'string' ? raw.publisher : '';
    ref.volume = raw.volume !== undefined ? String(raw.volume) : '';
    ref.pages = typeof raw.page === 'string' ? raw.page : '';
    ref.doi = typeof raw.DOI === 'string' ? raw.DOI : '';
    ref.url = typeof raw.URL === 'string' ? raw.URL : '';
    ref.source = source;
    out.push(ref);
  }
  return out;
}

/** Every reference in a set of files, by key (the first file to name a key wins). */
export function libraryFrom(files: readonly { rel: string; text: string }[]): Map<string, Reference> {
  const lib = new Map<string, Reference>();
  for (const f of files) {
    const refs = /\.bib$/i.test(f.rel) ? parseBibtex(f.text, f.rel) : parseCslJson(f.text, f.rel);
    for (const r of refs) if (!lib.has(r.key)) lib.set(r.key, r);
  }
  return lib;
}

export interface Cite {
  key: string;
  locator: string;
}

/** A citation as written: [@a] or [@a, p. 4; @b]; never a link's words ("[@alice](https://…)" is a link). */
export const CITATION = /\[(@[\w:.#$%&+?<>~/-]+[^\][\n]*)\](?!\()/g;

/** The works one citation's inside names ("@a, p. 4; @b"), or [] when it isn't a citation. */
export function parseCitation(inner: string): Cite[] {
  const out: Cite[] = [];
  for (const part of inner.split(';')) {
    const m = /^\s*@([\w:.#$%&+?<>~/-]+?)[,.]?(?:\s+|,\s*|$)(.*)$/.exec(part.trim());
    if (!m) return [];
    out.push({ key: m[1], locator: m[2].trim().replace(/^,\s*/, '') });
  }
  return out;
}

/** Every key a text cites, in the order first cited (fenced code left out). */
export function citedKeys(text: string): string[] {
  const keys: string[] = [];
  const plain = text.replace(/```[\s\S]*?```/g, '');
  for (const m of plain.matchAll(CITATION)) for (const c of parseCitation(m[1])) if (!keys.includes(c.key)) keys.push(c.key);
  return keys;
}

const family = (name: string) => name.split(',')[0].trim();

/** The short form in the text: "Smith 2020", "Smith and Lee 2020", "Smith et al. 2020". */
export function shortCite(ref: Reference | undefined, key: string, locator = ''): string {
  if (!ref) return `@${key}`;
  const a = ref.authors.map(family);
  const who = a.length === 0 ? ref.title.split(/\s+/).slice(0, 3).join(' ') || key : a.length === 1 ? a[0] : a.length === 2 ? `${a[0]} and ${a[1]}` : `${a[0]} et al.`;
  return `${who}${ref.year ? ` ${ref.year}` : ''}${locator ? `, ${locator}` : ''}`;
}

/** A name list in a bibliography: "Smith, J., Lee, K. and Brown, A.". */
function nameList(authors: readonly string[]): string {
  const one = (n: string) => {
    const [fam, given = ''] = n.split(',').map((x) => x.trim());
    const initials = given
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((g) => `${g[0]}.`)
      .join(' ');
    return initials ? `${fam}, ${initials}` : fam;
  };
  const names = authors.map(one);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export interface BibParts {
  authors: string;
  year: string;
  title: string;
  /** The journal or book it appeared in (set in italics). */
  container: string;
  rest: string;
  link: string;
}

/** A reference file's link, only when it is a web, mail or DOI address (never javascript:, file: or data:). */
function safeLink(url: string): string {
  const u = (url ?? '').trim();
  if (/^doi:/i.test(u)) return `https://doi.org/${u.slice(4).trim()}`;
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : '';
}

/** One reference in an author–date style, in parts so the page can set the container in italics. */
export function bibParts(ref: Reference): BibParts {
  const rest = [ref.volume && `vol. ${ref.volume}`, ref.pages && `pp. ${ref.pages}`, ref.publisher].filter(Boolean).join(', ');
  return { authors: nameList(ref.authors), year: ref.year || 'n.d.', title: ref.title, container: ref.container, rest, link: ref.doi ? `https://doi.org/${ref.doi.replace(/^https?:\/\/doi\.org\//, '')}` : safeLink(ref.url) };
}

/** One reference as plain words. */
export function bibEntry(ref: Reference): string {
  const p = bibParts(ref);
  return [`${p.authors ? `${p.authors} ` : ''}(${p.year}).`, p.title && `${p.title}.`, p.container && `${p.container}${p.rest ? ',' : '.'}`, p.rest && `${p.rest}.`, p.link].filter(Boolean).join(' ');
}

/** The works a text cites, in bibliography order (by first author, then year), and the keys not found. */
export function bibliography(text: string, lib: ReadonlyMap<string, Reference>): { refs: Reference[]; missing: string[] } {
  const keys = citedKeys(text);
  const refs = keys.map((k) => lib.get(k)).filter((r): r is Reference => !!r);
  refs.sort((a, b) => (family(a.authors[0] ?? a.title) + a.year).localeCompare(family(b.authors[0] ?? b.title) + b.year));
  return { refs, missing: keys.filter((k) => !lib.has(k)) };
}
