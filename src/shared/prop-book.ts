// What a property holds, for every note at once (9.0): one of a few choices with a colour each, a person, a file, a web
// address, a phone number. Kept in one small file beside the notes (.neuralvault/properties.json), so a choice has the same
// colour in every table, on every board and on the note itself. The notes hold only plain words: without this file, or in
// another app, "status: Draft" is still "status: Draft".

/** One value as plain words: a phone number a file read as a number is still what was typed. */
const propValueText = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

export const PROPS_FILE = '.neuralvault/properties.json';

/** The highlighter's own colours, so each is drawn to suit day and night (--hi-* in tokens.css). */
export const CHOICE_COLOURS = ['grey', 'yellow', 'orange', 'pink', 'purple', 'blue', 'green'] as const;
export type ChoiceColour = (typeof CHOICE_COLOURS)[number];
export const CHOICE_COLOUR_WORDS: Record<ChoiceColour, string> = { grey: 'Grey', yellow: 'Yellow', orange: 'Orange', pink: 'Pink', purple: 'Purple', blue: 'Blue', green: 'Green' };

export const PROP_SORTS = ['text', 'number', 'date', 'checkbox', 'choice', 'choices', 'person', 'relation', 'file', 'url', 'email', 'phone'] as const;
export type PropSort = (typeof PROP_SORTS)[number];

export interface Choice {
  name: string;
  colour: ChoiceColour;
}
export interface PropSaid {
  /** As it is written in the notes. */
  key: string;
  kind?: PropSort;
  choices?: Choice[];
}
/** By the property's name in small letters. */
export type PropBook = Readonly<Record<string, PropSaid>>;

export const MAX_CHOICES = 60;
const MAX_PROPS = 400;
const low = (s: string) => s.trim().toLowerCase();

/** Details the app reads by name on its own pages: a project's owner, a task's day, who was at a meeting. Renaming one in
 *  the notes would empty those pages, so only a heading over it can be changed. */
const READ_BY_NAME = new Set('type tags tag aliases alias title cover icon status due done date start started end time project owner people attendees present absent also mentioned email phone company organisation organization client area health progress priority labels parent folder repository updated created modified made_from font'.split(' ').concat(['text size', 'paper', 'paper top', 'paper bottom']));
export const isAppProp = (key: string): boolean => READ_BY_NAME.has(low(key));
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max) : '');
const isColour = (v: unknown): v is ChoiceColour => (CHOICE_COLOURS as readonly unknown[]).includes(v);
const unsafe = (key: string) => /^(?:__proto__|constructor|prototype)$/i.test(key);

function cleanChoices(raw: unknown): Choice[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: Choice[] = [];
  for (const one of raw) {
    const o = (one && typeof one === 'object' ? one : { name: one }) as Record<string, unknown>;
    const name = words(o.name, 80);
    if (!name || seen.has(low(name)) || out.length >= MAX_CHOICES) continue;
    seen.add(low(name));
    out.push({ name, colour: isColour(o.colour) ? o.colour : colourFor(name) });
  }
  return out;
}

export function readPropBook(text: string): PropBook {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  const list = (raw as { properties?: unknown } | null)?.properties;
  const out: Record<string, PropSaid> = {};
  for (const one of Array.isArray(list) ? list.slice(0, MAX_PROPS) : []) {
    const o = (one && typeof one === 'object' ? one : {}) as Record<string, unknown>;
    const key = words(o.name, 120);
    if (!key || unsafe(key)) continue;
    const kind = (PROP_SORTS as readonly unknown[]).includes(o.holds) ? (o.holds as PropSort) : undefined;
    const choices = cleanChoices(o.choices);
    if (kind || choices?.length) out[low(key)] = { key, ...(kind ? { kind } : {}), ...(choices?.length ? { choices } : {}) };
  }
  return out;
}

export function writePropBook(book: PropBook): string {
  return `${JSON.stringify({ version: 1, properties: Object.values(book).map((p) => ({ name: p.key, ...(p.kind ? { holds: p.kind } : {}), ...(p.choices?.length ? { choices: p.choices } : {}) })) }, null, '\t')}\n`;
}

export const propSaid = (book: PropBook, key: string): PropSaid | undefined => book[low(key)];

/** The book with something new said about one property. Nothing left to say takes it out. */
export function sayOf(book: PropBook, key: string, patch: Partial<Omit<PropSaid, 'key'>>): PropBook {
  if (!key.trim() || unsafe(key.trim())) return book;
  const { [low(key)]: was, ...rest } = book;
  const next: PropSaid = { ...(was ?? { key: key.trim() }), ...patch };
  if (patch.choices) next.choices = cleanChoices(patch.choices);
  if (!next.kind) delete next.kind;
  if (!next.choices?.length) delete next.choices;
  return next.kind || next.choices ? { ...rest, [low(key)]: next } : rest;
}

/** The same book after a property took another name. */
export function renamedIn(book: PropBook, from: string, to: string): PropBook {
  const { [low(from)]: was, ...rest } = book;
  return was ? { ...rest, [low(to)]: { ...rest[low(to)], ...was, key: to.trim() } } : book;
}

// ── Colours nobody has chosen ──

const MEANT: [ChoiceColour, RegExp][] = [
  ['green', /^(?:done|complete|completed|approved|active|paid|shipped|resolved|passed|ready|on track|yes|won|finished|published|live|good|low|up|online|running|healthy)$/],
  ['blue', /^(?:in progress|doing|review|in review|working|open|planned|scheduled|reading|new|sent|exploring)$/],
  ['yellow', /^(?:waiting|pending|on hold|paused|due soon|todo|to do|to read|to send|medium|maybe|trial)$/],
  ['pink', /^(?:blocked|overdue|late|failed|urgent|cancelled|canceled|rejected|high|at risk|off track|no|lost|down|offline|broken|expired|missed)$/],
  ['grey', /^(?:draft|backlog|none|parked|archived|closed|someday|unknown|n\/a)$/],
];
/** The rest take one by their letters, so a word has the same colour wherever it is written. */
const OTHERS: ChoiceColour[] = ['blue', 'orange', 'purple', 'green', 'yellow', 'pink'];

export function colourFor(name: string): ChoiceColour {
  const said = low(name);
  const meant = MEANT.find(([, is]) => is.test(said));
  if (meant) return meant[0];
  let n = 0;
  for (const c of said) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  return OTHERS[n % OTHERS.length];
}

export function colourOf(book: PropBook, key: string, value: string): ChoiceColour {
  return propSaid(book, key)?.choices?.find((c) => low(c.name) === low(value))?.colour ?? colourFor(value);
}

/** What is offered in a cell: what was set down, in its order, then what the notes already say. */
export function choicesFor(book: PropBook, key: string, used: readonly string[], usual: readonly string[] = []): Choice[] {
  const set = propSaid(book, key)?.choices ?? usual.map((name) => ({ name, colour: colourFor(name) }));
  const seen = new Set(set.map((c) => low(c.name)));
  const rest = used.filter((name) => name.trim() && !seen.has(low(name)) && seen.add(low(name)));
  return [...set, ...rest.map((name) => ({ name, colour: colourFor(name) }))].slice(0, MAX_CHOICES);
}

// ── Ways to reach someone or something ──

/** Where a web address goes: only the web, and "example.com" as people write it. */
export function webOf(value: unknown): string | null {
  const s = propValueText(value);
  const full = /^https?:\/\//i.test(s) ? s : /^(?:www\.)?[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.[a-z]{2,}(?:[/?#]\S*)?$/iu.test(s) ? `https://${s}` : '';
  try {
    const url = new URL(full);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
/** "example.com/menu", as short as it can be said. */
export const webWords = (value: unknown): string => propValueText(value).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[?#].*$/, '').replace(/\/$/, '');
export const mailOf = (value: unknown): string | null => {
  const s = propValueText(value).replace(/^mailto:/i, '');
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(s) ? s : null;
};
/** The digits a phone dials; null when it is not a number to ring. */
export const phoneOf = (value: unknown): string | null => {
  const s = propValueText(value).replace(/^tel:/i, '');
  const digits = s.replace(/[^\d+]/g, '');
  return /^\+?\d{5,15}$/.test(digits) && !/[a-z]{3}/i.test(s.replace(/\b(?:ext|x)\b.*$/i, '')) ? digits : null;
};
