// What a form asks, and what the notes say to it: who you are from your own page, and anything a note gives by the same name
// ("Policy number: HX-2231"). Two notes that say different things leave the box empty, with both to choose from. What isn't
// written stays empty.

import { namePartsOf } from '../../form-fill/names';
import { SECRET } from '../../form-fill/fields';
import type { AskedLine, Likely } from '../../answers';
import { likelyFor } from '../../answers';
import type { All, From, SeenNote } from '../types';

export interface FormAsk { key: string; label: string; under: string; options?: { is: string; says: string }[]; most?: number }
export interface FormSaid { value: string; from: From }
export interface FormAnswer { value: string; from?: From; /** Other things the notes say to it. */ or: FormSaid[] }

const words = (s: string): string => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/['’]s\b/g, 's').replace(/e-mail/g, 'email').replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/\b(?:your|the|please|enter|provide|print|applicants?|hirers?|customers?|clients?|members?|persons?|of|in full|own)\b/g, ' ').replace(/\b(?:no|nr|num|#)$/, 'number').replace(/\s+/g, ' ').trim();

/** Somebody else's boxes, by the heading over them or the words beside them. */
const OTHERS = /\b(?:emergency|next of kin|witness|referees?|references?|doctor|gp|partner|spouse|guardian|parent|child|landlord|agent|second|previous|nominee|supervisor|manager|insurer|supplier|vendor|seller|employee \d|person \d|applicant [2-9])\b/i;
const YOU: readonly [string, RegExp][] = [
  ['name', /^(?:contact |full )?(?:full )?name$|^contact person$/],
  ['first', /^(?:first|given|christian) names?$/],
  ['last', /^(?:last|family) name$|^surname$/],
  ['email', /^(?:contact )?email(?: address)?$/],
  ['phone', /^(?:contact |daytime |day |home |work |mobile |cell )?(?:phone|telephone|mobile|tel|ph)(?: phone)?(?: number)?$|^contact (?:phone )?number$/],
  ['address', /^(?:home |street |postal |residential |mailing |current )*address(?: line)?(?: 1)?$/],
  ['suburb', /^(?:suburb|town|city|suburb town|town suburb|city suburb|town city)$/],
  ['state', /^(?:state|state territory)$/],
  ['postcode', /^(?:post ?code|zip)$/],
  ['birthday', /^(?:date birth|dob|d o b|birth date|birthday|date birth dd mm yyyy)$/],
  ['company', /^(?:company|business|organisation|organization|trading)(?: name)?$|^name (?:company|business|organisation|organization)$/],
  ['role', /^(?:position|occupation|job title|role|position held)$/],
  ['today', /^(?:todays date|date today|date application)$/],
];
const PROPS: Record<string, readonly string[]> = {
  email: ['email', 'e-mail'], phone: ['mobile', 'phone', 'telephone'], address: ['address', 'home address', 'postal address'], birthday: ['birthday', 'born', 'date of birth', 'dob'],
  company: ['company', 'organisation', 'organization', 'org', 'business'], role: ['role', 'position', 'job', 'title'],
};
/** Names that a hundred notes use for a hundred things: they say nothing about a form. */
const VAGUE = new Set('name|date|day|time|amount|total|number|type|status|note|notes|details|description|reference|location|place|phone|email|address|company|title|subject|comments|comment|other|quantity|price|cost|from|to|when|where|who|what|why|how|next|owner|contact|signature|people|with|about|yes|important|remember|today|tomorrow|week|month|reason|purpose|size|colour'.split('|'));

const bare = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v) : Array.isArray(v) ? bare(v[0]) : '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\*\*|__|`/g, '').trim();
const fromOf = (n: SeenNote, line?: number, said?: string): From => ({ path: n.path, title: n.title, ...(line !== undefined && { line }), ...(said && { words: said }) });

interface Named extends FormSaid { is: string }
/** Everything a note gives by name: "Policy number: HX-2231", a row of two cells, a property. */
function namedIn(n: SeenNote): Named[] {
  const out: Named[] = [];
  const add = (name: string, value: string, line?: number) => {
    const is = words(name);
    if (is && !VAGUE.has(is) && !SECRET.test(name) && value && value.length <= 120 && !/^(?:tbc|tba|\?+|-+|n\/a|none|unknown|to come)\b/i.test(value) && !/[?]$/.test(value)) out.push({ is, value, from: fromOf(n, line, `${name.trim()}: ${value}`) });
  };
  for (const [k, v] of Object.entries(n.props)) if (typeof v === 'string' || typeof v === 'number') add(k.replace(/_/g, ' '), bare(v));
  let fence = false;
  n.text.split(/\r?\n/).forEach((l, i) => {
    if (/^\s*(?:```|~~~)/.test(l)) fence = !fence;
    if (fence || /^\s*[-*+]\s+\[.\]/.test(l)) return;
    const said = /^\s*(?:[-*+]\s+)?(?:\*\*|__)?(\p{L}[\p{L}\d /&'’()-]{1,44}?)(?:\*\*|__)?\s*:(?:\*\*|__)?\s+(\S.*?)\s*$/u.exec(l);
    const row = /^\s*\|([^|]+)\|([^|]+)\|\s*$/.exec(l);
    if (said && said[1].split(/\s+/).length <= 6) add(said[1], bare(said[2]).replace(/[.;,]$/, ''), i);
    else if (row && !/^[\s:-]+$/.test(row[1])) add(bare(row[1]), bare(row[2]), i);
  });
  return out;
}

const PLACE = /^(.*?),?\s*([\p{Lu}][\p{L}'’ -]*?)[,\s]+(NSW|VIC|QLD|SA|WA|TAS|NT|ACT|New South Wales|Victoria|Queensland|South Australia|Western Australia|Tasmania)[,\s]+(\d{4})$/u;
const day = (v: string): string => v.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$3/$2/$1');

/** `about`: the form's own name and headings, to know which of your notes it is about. */
export function formAnswers(all: All, asked: readonly FormAsk[], about: string): Record<string, FormAnswer> {
  const out: Record<string, FormAnswer> = {};
  const mine = all.me?.toLowerCase();
  const me = mine ? all.notes.find((n) => n.is === 'person' && n.title.toLowerCase() === mine) : undefined;
  const own = me ? namedIn(me) : [];
  const split = asked.some((a) => /^(?:suburb|town|post ?code|city)/i.test(words(a.label)));
  const yours = (is: string): FormSaid | null => {
    const settings: From = { path: '', title: 'Settings' };
    const parts = namePartsOf(all.me ?? '');
    if (is === 'today') return { value: day(all.today), from: { path: '', title: 'today’s date' } };
    if (is === 'name' || is === 'first' || is === 'last') { const v = is === 'name' ? all.me ?? '' : parts[is]; return v ? { value: v, from: me ? fromOf(me) : settings } : null; }
    if (!me) return null;
    if (is === 'suburb' || is === 'state' || is === 'postcode') { const a = yours('whole'); const m = a && PLACE.exec(a.value); return m ? { value: m[is === 'suburb' ? 2 : is === 'state' ? 3 : 4], from: a.from } : null; }
    const keys = PROPS[is === 'whole' ? 'address' : is] ?? [];
    const prop = keys.map((k) => [k, Object.entries(me.props).find(([p]) => p.toLowerCase().replace(/_/g, ' ') === k)?.[1]] as const).find(([, v]) => bare(v));
    const line = own.find((o) => keys.includes(o.is) || (is === 'address' || is === 'whole' ? /address$/.test(o.is) : false));
    const said: FormSaid | null = prop ? { value: bare(prop[1]), from: fromOf(me) } : line ? { value: line.value, from: line.from } : loose(is, me);
    if (!said) return null;
    if (is === 'birthday') return { ...said, value: day(said.value) };
    if (is === 'address' && split) { const m = PLACE.exec(said.value); return m ? { ...said, value: m[1] } : said; }
    return said;
  };
  /** "Phone: 0400 111 222" on your page, which is too plain a name to be looked for anywhere else. */
  const loose = (is: string, n: SeenNote): FormSaid | null => {
    const keys = PROPS[is === 'whole' ? 'address' : is] ?? [];
    const lines = n.text.split(/\r?\n/);
    const at = lines.findIndex((l) => { const m = /^\s*(?:[-*+]\s+)?(?:\*\*)?([\p{L} -]+?)(?:\*\*)?\s*:(?:\*\*)?\s+\S/u.exec(l); return m && keys.includes(m[1].toLowerCase().trim()); });
    return at < 0 ? null : { value: bare(lines[at].replace(/^[^:]*:(?:\*\*)?\s*/, '')), from: fromOf(n, at) };
  };

  let index: Map<string, Named[]> | null = null;
  const named = (is: string): Named[] => {
    if (!index) { index = new Map(); for (const n of all.notes) if (n.is !== 'letter') for (const f of all.kept(n, namedIn, 'named')) index.set(f.is, [...(index.get(f.is) ?? []), f]); }
    return index.get(is) ?? [];
  };
  const form = ` ${words(about)} `;
  const near = new Set(all.notes.filter((n) => { const t = words(n.title); return t.includes(' ') && form.includes(` ${t} `); }).flatMap((n) => [n.path, ...(n.is === 'project' ? all.notes.filter((o) => o.project === n.path).map((o) => o.path) : [])]));

  for (const a of asked) {
    const is = words(a.label);
    if (!is) continue;
    const other = OTHERS.test(a.under) || OTHERS.test(a.label);
    const you = other ? undefined : YOU.find(([, re]) => re.test(is))?.[0];
    let said: FormSaid[] = [];
    if (you) { const y = yours(you); if (y) said = [y]; }
    if (!said.length && !other && !VAGUE.has(is)) {
      const all_ = named(is);
      const best = all_.filter((f) => near.has(f.from.path));
      const seen = new Set<string>();
      said = [...(best.length ? best : all_)].toSorted((x, y) => (x.from.path < y.from.path ? -1 : 1)).filter((f) => { const k = f.value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); return !seen.has(k) && !!seen.add(k); }).map(({ value, from }) => ({ value, from }));
    }
    said = said.flatMap((s) => { const v = fits(s.value, a); return v ? [{ ...s, value: v }] : []; });
    if (said.length) out[a.key] = said.length === 1 ? { ...said[0], or: [] } : { value: '', or: said.slice(0, 6) };
  }
  return out;
}

/** As the box can hold it: one of its choices, and no longer than it takes. Nothing when it can't. */
export function fits(value: string, a: Pick<FormAsk, 'options' | 'most'>): string {
  if (a.options) { const v = value.toLowerCase().trim(); return a.options.find((o) => o.says.toLowerCase().trim() === v || o.is.toLowerCase() === v)?.says ?? ''; }
  if (!a.most || value.length <= a.most) return value;
  const tight = value.replace(/[\s/-]+/g, '');
  return tight.length <= a.most && /^\+?\d+$/.test(tight) ? tight : '';
}

/** For the boxes nothing was found for: the few lines most like each, for an AI to choose from. */
export function formLikely(all: All, asked: readonly FormAsk[], may: (path: string) => boolean): { asked: AskedLine[]; likely: Map<string, Likely[]> } {
  const q = asked.filter((a) => a.label && !OTHERS.test(a.under) && !SECRET.test(a.label)).slice(0, 24).map((a): AskedLine => ({ key: a.key, what: `${a.label}${a.under ? ` (${a.under})` : ''}`, day: '', path: '' }));
  const notes = all.notes.filter((n) => may(n.path)).map((n) => ({ path: n.path, title: n.title, day: n.day, text: n.text, ...(n.is === 'person' && n.title === all.me && { near: true }) }));
  return { asked: q, likely: likelyFor(q, notes, all.known) };
}

export interface FormAbout { asked: FormAsk[]; about: string }
export function readFormAsk(raw: string): FormAbout | null {
  try {
    const o = JSON.parse(raw) as FormAbout;
    return { asked: o.asked.slice(0, 200).map((a) => ({ key: String(a.key), label: String(a.label).slice(0, 120), under: String(a.under ?? '').slice(0, 80), ...(Array.isArray(a.options) && { options: a.options }), ...(typeof a.most === 'number' && { most: a.most }) })), about: String(o.about ?? '') };
  } catch {
    return null;
  }
}
