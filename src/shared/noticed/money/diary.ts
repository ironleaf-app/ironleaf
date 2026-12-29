// What was done to the house and the cars, told from wherever it was written: a task ticked, a line in a day's note, a
// receipt, a row of a log, and the packs' own records. "Changed the furnace filter, 20x25x1", the day, what it cost, and
// when it comes round where it has kept to a step. A thing still to be done, work somewhere else and a day nobody wrote
// down are left out. Pure.

import { beatOf, beatWords, dayInTitle, stepOn } from '../../again/runs';
import { daysSaid } from '../../carry/written';
import { isIsoDay } from '../../hub';
import { readAppliance, readJob } from '../../house';
import { plainText } from '../../plain-text';
import { roomsOfProject } from '../../room-links';
import { rootsOf } from '../../usual';
import { readVehicle } from '../../vehicles';
import { inWords, money, upper } from '../say';
import type { All, From, SeenNote } from '../types';

export type DiaryOf = 'house' | 'vehicles';
export interface DiaryLine {
  id: string;
  day: string;
  /** "Changed the furnace filter" */
  words: string;
  /** As a task says it: "Change the furnace filter". */
  again: string;
  /** The part's number or its size, as written near it: "20x25x1". */
  part: string;
  /** "$45" */
  cost: string;
  /** Which car. */
  car: string;
  /** Its own record, where it has one: a job that comes round, an appliance, a car. */
  own?: string;
  /** Only on the last time it was done: how often it has come round, and the next. */
  last?: true;
  every?: string;
  next?: string;
  /** It is on your list to do again already. */
  listed?: true;
  /** Its own record says it doesn't come round now. */
  rests?: true;
  from: From;
}
interface Read extends DiaryLine { key: string; group: string; at: DiaryOf | 'either' }

// What is done to a house or a car, and what it is afterwards. The last word is the kind of work: a tap replaced in May and
// changed in June is the same job.
const VERBS: readonly (readonly [string, string, string])[] = [
  ['change', 'changed', 'new'], ['replace', 'replaced', 'new'], ['install', 'installed', 'new'], ['fit', 'fitted', 'new'], ['swap', 'swapped', 'new'], ['refill', 'refilled', 'fill'], ['top up', 'topped up', 'fill'],
  ['clean', 'cleaned', 'clean'], ['clear', 'cleared', 'clean'], ['sweep', 'swept', 'clean'], ['wash', 'washed', 'clean'], ['flush', 'flushed', 'clean'], ['unblock', 'unblocked', 'clean'], ['descale', 'descaled', 'clean'], ['empty', 'emptied', 'clean'], ['pump out', 'pumped out', 'clean'],
  ['fix', 'fixed', 'fix'], ['repair', 'repaired', 'fix'], ['mend', 'mended', 'fix'], ['patch', 'patched', 'fix'], ['tighten', 'tightened', 'fix'], ['adjust', 'adjusted', 'fix'], ['rewire', 'rewired', 'fix'], ['regrout', 'regrouted', 'fix'], ['seal', 'sealed', 'seal'], ['reseal', 'resealed', 'seal'],
  ['service', 'serviced', 'service'], ['test', 'tested', 'test'], ['check', 'checked', 'test'], ['inspect', 'inspected', 'test'], ['bleed', 'bled', 'bleed'], ['grease', 'greased', 'oil'], ['oil', 'oiled', 'oil'], ['lubricate', 'lubricated', 'oil'],
  ['paint', 'painted', 'paint'], ['repaint', 'repainted', 'paint'], ['stain', 'stained', 'paint'], ['varnish', 'varnished', 'paint'], ['sand', 'sanded', 'sand'], ['treat', 'treated', 'treat'], ['prune', 'pruned', 'prune'], ['trim', 'trimmed', 'prune'], ['rotate', 'rotated', 'rotate'], ['align', 'aligned', 'align'], ['renew', 'renewed', 'new'],
];
const BASE = new Map(VERBS.flatMap((v) => [[v[0], v], [v[1], v]]));
const PAST = VERBS.map((v) => v[1]).toSorted((a, b) => b.length - a.length).join('|');
const FIRST = VERBS.map((v) => v[0]).toSorted((a, b) => b.length - a.length).join('|');

// Things only a home has, and things that need a word of home near them.
const HOME = /\b(?:gutters?|downpipes?|(?:smoke|carbon monoxide) (?:alarms?|detectors?)|hot water(?: (?:system|valve|tank|heater|unit))?|water heater|furnace(?: filters?)?|boiler|heat pump|air ?con(?:ditioners?|ditioning)?|aircon|chimney|flue|fireplace|wood ?(?:stove|heater|burner)|thermostat|fridge|freezer|dishwasher|washing machine|dryer|cook ?top|range ?hood|ceiling fans?|toilet|cistern|shower(?: ?head)?|bath(?:room|tub)?|laundry|septic(?: tank)?|water tank|rainwater tank|skylights?|deck(?:ing)?|veranda|front (?:door|gate|fence|steps)|back (?:door|gate|fence|steps)|garage door|fly ?screens?|letter ?box|clothes ?line|lawn ?mower|hedges?|roller blinds?)\b/i;
const MAYBE = /\b(?:filters?|taps?|mixer|sinks?|drains?|pipes?|oven|stove|heaters?|radiators?|extractor(?: fan)?|fans?|roof|fences?|gates?|doors?|locks?|hinges?|windows?|blinds?|curtains?|carpets?|floor(?:boards|s)?|ceilings?|walls?|tiles?|grout|cabinets?|cupboards?|light (?:fitting|switch|bulb)s?|globes?|bulbs?|power ?points?|switchboard|safety switch|solar panels?|inverter|pump|trees?|driveway|paving|doorbell|batter(?:y|ies)|washers?|seals?|switch(?:es)?|shed|kitchen)\b/i;
const AT_HOME = /\b(?:home|house|flat|unit|kitchen|laundry|bathroom|ensuite|bedroom|living room|lounge|hall(?:way)?|garage|shed|garden|back ?yard|front ?yard|upstairs|downstairs|attic|loft|cellar|porch|veranda)\b/i;
const CAR = /\b(?:tyres?|tires?|brake (?:pads?|discs?|fluid|lines?|shoes?)|brakes|wiper(?: blades?|s)|spark plugs?|timing (?:belt|chain)|fan belt|wheel (?:alignment|bearings?|nuts?)|cabin filter|oil filter|fuel filter|engine(?: oil)?|coolant|clutch|exhaust|head ?lights?|tail ?lights?|indicators?|windscreen|gearbox|alternator|transmission(?: fluid)?|number plates?|tow ?bar|shock absorbers?|muffler)\b/i;
const CAR_MAYBE = /\b(?:oil|battery|filters?|air filter|radiator|wheels?|belts?|fuses?|globes?|bulbs?|lights?|mirrors?|locks?|doors?|windows?|seals?)\b/i;
const A_CAR = /\b(?:car|van|ute|wagon|motor ?bike|motorcycle|scooter|trailer|caravan|truck|hatchback|sedan|campervan)\b/i;
/** Somewhere that isn't home. */
const AWAY = /\b(?:caf[eé]s?|coffee|espresso|grinder|shop|roastery|bakery|restaurant|office|town hall|school|church|club(?:house)?|clients?|customers?|tenants?|site|studio|warehouse|boat|yacht|dinghy|marina|jetty|slipway|lighthouse|hotel|library|hospital|workshop|at work)\b/i;
/** Where the part was bought, and a room at home. */
const BOUGHT = /\b(?:from|at)\s+(?:the\s+)?(?:\p{L}+\s+){0,3}(?:shop|store|hardware)\b|\b(?:hardware|bike|paint|tyre) (?:shop|store)\b|\bhome office\b/giu;
const isAway = (s: string): boolean => AWAY.test(s.replace(BOUGHT, ' '));
const AWAY_PATH = /(?:^|\/)(?:work|business|clients?|suppliers?|vendors?|sites?|publications?|reading|recipes?|ideas?|systems[^/]*|meetings?|archive[^/]*\/(?:work|clients?))\//i;
const NOT_DONE = /\?|\b(?:should|could|would|might|may|will|shall|must|can|cannot|if|never|not|want(?:s|ed)?|needs?|needed|remember|please|asked|quoted?|quotes|quoting|going to|plan(?:s|ned|ning)?|ha(?:s|ve|d) to|let[’']s|used to|unless|booked|due|next|always|usually|every|each)\b|n[’']t\b/i;
const CUT = /\s*(?:[.,;:()|“”"]|\s[–—-]\s|\b(?:because|so|then|before|after|today|yesterday|tonight|this|last|for|from|by|since|until|to|using|which|that|who|but|while|when|with|again|finally|properly|myself|himself|herself|ourselves|i|we|he|she|they|cost|costs|took|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|on (?:the )?\d)\b).*$/i;
const AUX = /(?:\s+(?:was|were|is|are|has|have|had|been|being|got|get|now|all|both|finally|just|also|then|and))+\s*$/i;
const ART = /^(?:the|a|an|my|our|your|his|her|their|all|both|some|new|two|three|four)\s+/i;
const MONEY = /(?:(?:A|AU|NZ|US)?\$|£|€)\s?\d+(?:,\d{3})*(?:\.\d{1,2})?/;

const SIZE = /(?<![\w.$/-])\d+(?:\.\d+)?\s?(?:mm|cm|in)?\s?[x×]\s?\d+(?:\.\d+)?(?:\s?(?:mm|cm|in)?\s?[x×]\s?\d+(?:\.\d+)?)?(?:\s?(?:mm|cm|inch(?:es)?|in)\b)?(?![\w/])/i;
const TYRE = /\b\d{3}\/\d{2,3}\s?Z?R\s?\d{2}\b/i;
const SAID_PART = /\b(?:part|model|size|type|code|ref|p\/n|filter)\s*(?:no\.?|number|code)?\s*(?:is|are|:|#)?\s*#?((?=[A-Za-z\d./-]*\d)[A-Za-z\d][A-Za-z\d./-]{1,18}[A-Za-z\d])\b/i;
const CODE = /(?<![\w$#/.-])(?=[A-Z\d-]*\d)(?=[A-Z\d-]*[A-Z])[A-Z\d]+(?:-[A-Z\d]+)*(?![\w/]|-\d|\.\d)/g;
const UNIT = /(?<![\w.$/-])\d+(?:\.\d+)?(?:\/\d+)?\s?(?:mm|cm|inch(?:es)?|litres?|watts?|volts?|amps?|L|W|V|A)\b/;
/** The part or the size a piece of text says, the surest first. `not`: number plates, which look like one. `far`: text that
 *  isn't about the one job, where only a size or what is called a part will do. */
export function partIn(text: string, not: readonly string[] = [], far = false): string {
  const s = plainText(text.replace(/https?:\/\/\S+/g, ' ')).replace(/\d{4}-\d{2}-\d{2}/g, ' ');
  const clear = (x: string | undefined) => (x && !not.some((p) => p === x.replace(/[\s-]/g, '').toLowerCase()) && !/^(?:19|20)\d\d$/.test(x) ? x.trim() : '');
  const codes = [...s.matchAll(CODE)].filter((m) => !/\b(?:order|invoice|quote|job|account|receipt|booking|claim|policy)\s*(?:no\.?|number|#|:)?\s*[`(]?$/i.test(s.slice(0, m.index))).map((m) => m[0]).filter((c) => c.length > 1 && !/^(?:\d{1,2}(?:AM|PM)|W\d{2}|Q[1-4]|\d+K|A[3-5]|\d(?:ST|ND|RD|TH)|\d+KM)$/.test(c) && clear(c));
  return clear(SIZE.exec(s)?.[0]) || clear(TYRE.exec(s)?.[0]) || clear(SAID_PART.exec(s)?.[1]) || (far ? '' : codes[0] || clear(UNIT.exec(s)?.[0]));
}

interface Work { verb: (typeof VERBS)[number]; phrase: string }
/** What it was done to, without where that is. */
const headIn = (s: string): string => s.split(/(?:^|\s+)(?:in|on|at|of|to|under|behind|near|above|beside)\s+/i)[0];
const thingIn = (of: string): boolean => { const s = headIn(of); return HOME.test(s) || MAYBE.test(s) || CAR.test(s) || CAR_MAYBE.test(s) || A_CAR.test(s); };
const tidy = (s: string): string => s.replace(CUT, '').replace(/\s+and\s+(?:it|the rest|\p{L}+ed)\b.*$/iu, '').replace(/\s+(?:and|the|a|in|on|at)$/i, '').trim();
/** The job a sentence says was done: "the plumber changed the tap washer", "gutters cleaned by the neighbour". */
function workIn(s: string, task: boolean): Work | null {
  if (task) {
    // Ticked, it is done in whatever way it was put; "Order the filter" and "Ring about the tap" are other jobs.
    const get = new RegExp(`^(?:get|have|got|had)\\s+(.{3,80}?)\\s+(${PAST})\\b`, 'i').exec(s);
    if (get && thingIn(get[1])) return { verb: BASE.get(get[2].toLowerCase())!, phrase: tidy(get[1]) };
    const m = new RegExp(`^(${FIRST}|${PAST})\\s+(.+)$`, 'i').exec(s);
    if (m) { const phrase = tidy(m[2]); return phrase && thingIn(phrase) ? { verb: BASE.get(m[1].toLowerCase())!, phrase } : null; }
  }
  for (const m of s.matchAll(new RegExp(`(?<![\\p{L}’'-])(${PAST})(?![\\p{L}-])`, 'giu'))) {
    const [before, after] = [s.slice(0, m.index), s.slice(m.index + m[0].length)];
    const verb = BASE.get(m[1].toLowerCase())!;
    // "The painted deck" is only which deck.
    if (/\b(?:the|a|an|my|our|its|freshly|newly|recently|of|be|being)\s+$/i.test(before)) continue;
    const phrase = tidy(after.trim());
    if (!task && phrase && phrase.split(/\s+/).length <= 9 && thingIn(phrase) && !/\b(?:was|were|been|is|are)\s+$/i.test(before)) return { verb, phrase };
    const was = tidy((before.replace(/\s+$/, '').replace(AUX, '').split(/[.,;:()|]\s*|\s[–—-]\s/).at(-1) ?? '').trim());
    if (was && was.split(/\s+/).length <= 7 && thingIn(was) && !/\b(?:he|she|they|we|i|you)$/i.test(was)) return { verb, phrase: was };
  }
  const put = /\bput\s+(?:in\s+)?((?:a|an|some|two|three|four)?\s*new\s+.+)$/i.exec(s);
  if (put) { const phrase = tidy(put[1]); if (phrase && thingIn(phrase)) return { verb: ['put', 'put', 'new'], phrase }; }
  return null;
}
const keyOf = (w: Work): string => rootsOf(headIn(w.phrase.replace(ART, '').replace(/^new\s+/i, ''))).toSorted().join(' ');
const small = (s: string): string => (/^\p{Lu}\p{Ll}/u.test(s) && !/^\p{Lu}\p{Ll}+[’']s\b/u.test(s) && thingIn(s.split(/\s+/)[0]) ? s.charAt(0).toLocaleLowerCase('en-AU') + s.slice(1) : s);
const withThe = (s: string): string => (ART.test(s) || /^(?:\p{Lu}|it\b|\d)/u.test(s) ? s : `the ${s}`);

const plates = (all: All): string[] => all.notes.flatMap((n) => (n.props.type === 'vehicle' && n.props.rego ? [String(n.props.rego).replace(/[\s-]/g, '').toLowerCase()] : []));

function readNote(n: SeenNote, all: All, not: readonly string[]): Read[] {
  const out: Read[] = [];
  const today = all.today;
  const type = String(n.props.type ?? '').toLowerCase();
  const add = (x: Omit<Read, 'id' | 'from'> & { line?: number; said?: string }) => out.push({ id: `${n.path}:${x.line ?? 0}:${out.length}`, day: x.day, words: x.words, again: x.again, part: x.part, cost: x.cost, car: x.car, own: x.own, next: x.next, rests: x.rests, key: x.key, group: x.group, at: x.at, from: { path: n.path, line: x.line, title: n.title, words: x.said, day: x.day } });
  const own = { path: n.path, title: n.title, props: n.props, content: n.text, type };
  const told = (row: string, car: string) => {
    const bare = plainText(row.replace(/https?:\/\/\S+/g, ' ')).replace(/\s+/g, ' ').trim();
    const what = (bare.length > 60 ? tidy(bare) : bare).replace(/[.,;]$/, '') || bare;
    // Its own record is about it whatever it is called.
    const m = new RegExp(`^(${FIRST}|${PAST})\\s+(?!and\\b|,)(.+)$`, 'i').exec(what);
    const w = m ? { verb: BASE.get(m[1].toLowerCase())!, phrase: m[2] } : /^\p{L}+(?:\s+and\b|,)/iu.test(what) ? null : workIn(what, true);
    return w ? { key: keyOf(w), group: w.verb[2], words: `${upper(w.verb[1])} ${withThe(small(w.phrase))}`, again: `${upper(w.verb[0])} ${withThe(small(w.phrase))}` }
      : { key: rootsOf(what).toSorted().join(' '), group: '', words: upper(what), again: car ? `Book ${car} in: ${what.charAt(0).toLocaleLowerCase('en-AU')}${what.slice(1)}` : upper(what) };
  };
  const paid = (c: number | null) => (c ? money(c) : '');
  if (type === 'upkeep') {
    const j = readJob(own, today, 14);
    const body = n.text.replace(/^---[\s\S]*?\n---/, '').replace(/^\s*\|.*$/gm, '');
    for (const r of j.done) if (r.date && r.date <= today) add({ day: r.date, ...told(j.name, ''), part: partIn(r.notes) || partIn(body, not, true), cost: paid(r.cost), car: '', own: n.path, at: 'house', said: r.notes, ...(/Paused|Done/.test(j.state) ? { rests: true as const } : j.nextDue ? { next: j.nextDue } : {}) });
    return out;
  }
  if (type === 'appliance') {
    for (const r of readAppliance(own, today, 60).history) if (r.date && r.date <= today && r.what) { const t = told(r.what, ''); const on = t.words.toLowerCase().includes(n.title.toLowerCase()) ? '' : `, ${n.title.charAt(0).toLocaleLowerCase('en-AU')}${n.title.slice(1)}`; add({ day: r.date, key: `${t.key} ${n.title}`, group: t.group, words: t.words + on, again: t.again + on, part: partIn(`${r.what}. ${r.notes}`), cost: paid(r.cost), car: '', own: n.path, at: 'house', said: r.notes }); }
    return out;
  }
  if (type === 'vehicle') {
    const v = readVehicle(own, today, 30);
    for (const r of v.services) if (r.date && r.date <= today && r.what) add({ day: r.date, ...told(r.what.replace(/\s+see\s+https?:.*$/, ''), v.name), part: partIn(`${r.what}. ${r.notes}`, not), cost: paid(r.cost), car: v.name, own: n.path, at: 'vehicles', said: r.notes });
    return out;
  }
  if (n.is === 'person' || AWAY_PATH.test(n.path) || !new RegExp(`\\b(?:${PAST}|put)\\b|\\[[xX]\\]`, 'i').test(n.text)) return out;
  // A project's notes are the house's only when the project is.
  const project = all.project(n.project);
  const rooms = project ? roomsOfProject(project.props) : [];
  const home = /(?:^|\/)(?:home|house|garden|flat)\//i.test(n.path) || rooms.includes('house') || AT_HOME.test(`${project?.name ?? ''} ${n.title}`);
  const drives = rooms.includes('vehicles') || A_CAR.test(`${project?.name ?? ''} ${n.title}`);
  if (project && !home && !drives) return out;
  const away = isAway(`${project?.name ?? ''} ${n.title}`);
  if (away && !drives) return out;
  if (n.is === 'letter' && !/\b(?:invoice|receipt|service report|job done|completed)\b/i.test(`${n.title} ${n.text.slice(0, 1500)}`)) return out;
  const dated = n.is === 'day' || n.is === 'meeting' || n.is === 'letter' || (typeof n.props.date === 'string' && isIsoDay(n.props.date.slice(0, 10))) || !!dayInTitle(n.title, today);
  const lines = n.text.split(/\r?\n/);
  let [code, front, under, here] = [false, /^---\s*$/.test(lines[0] ?? ''), '', ''];
  lines.forEach((raw, line) => {
    if (front) { if (line && /^---\s*$/.test(raw)) front = false; return; }
    if (/^\s*(?:```|~~~)/.test(raw)) { code = !code; return; }
    if (code || raw.length > 1200) return;
    const h = /^#{1,6}\s+(.*)$/.exec(raw);
    if (h) { under = daysSaid(h[1], n.day)[0]?.iso ?? (/\d/.test(h[1]) ? under : ''); here = h[1]; return; }
    if (/^\s*(?:<!--|\{|!\[|>\s*\[!|[-*+]\s+\[[^xX]\])/.test(raw)) return;
    const task = /^\s*(?:>\s*)*[-*+]\s+\[[xX]\]\s/.test(raw);
    const row = /^\s*\|/.test(raw);
    if (row && /^[\s|:-]+$/.test(raw)) return;
    const ticked = task ? /✅️?\s*(\d{4}-\d{2}-\d{2})/u.exec(raw)?.[1] : undefined;
    const text = plainText((row ? raw.replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, '. ') : raw).replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])?\s*(?:\[[xX]\]\s+)?/, '').replace(/[📅✅⏳🛫➕]️?\s*\d{4}-\d{2}-\d{2}|[🔺⏫🔼🔽⏬]/gu, ' ').replace(/⏱️?\s*[\dhm.]+/gu, ' ')).replace(/\s+/g, ' ').trim();
    const said = text.split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u);
    // What hangs under it is about it.
    const below: string[] = [];
    const deep = /^\s*/.exec(raw)![0].length;
    for (let k = line + 1; k < lines.length && k < line + 6 && /^\s+\S/.test(lines[k]) && /^\s*/.exec(lines[k])![0].length > deep; k++) below.push(lines[k]);
    said.forEach((s, i) => {
      if (s.length < 8 || s.length > 320 || (!task && NOT_DONE.test(s))) return;
      const body = task ? s : s.replace(/^\d{1,2}(?::\d\d)?\s?(?:am|pm)?\s*[:–—-]?\s*/i, '');
      const w = workIn(body.replace(/^(?:\d{4}-\d{2}-\d{2}|(?:\p{L}+\s+)?\d{1,2}\s+\p{L}{3,9}(?:\s+\d{4})?)\s*[:,–—-]?\s+/u, ''), task);
      if (!w) return;
      const around = `${s} ${here}`;
      // Its number plate says which car, not what was done.
      w.phrase = w.phrase.split(/\s+/).filter((x) => !not.includes(x.replace(/-/g, '').toLowerCase())).join(' ');
      const thing = w.phrase;
      const car = CAR.test(thing) || (A_CAR.test(thing) && !/door|roof/i.test(thing)) || (CAR_MAYBE.test(thing) && !HOME.test(thing) && (A_CAR.test(around) || drives));
      const house = !car && (HOME.test(thing) || (MAYBE.test(thing) && (home || AT_HOME.test(around))));
      if ((!car && !house) || (house && (away || isAway(around))) || (car && /\b(?:clients?|customers?)\b/i.test(around))) return;
      const day = ticked ?? daysSaid(row ? text : s, n.day).filter((d) => d.iso <= today).at(-1)?.iso ?? (/\byesterday\b/i.test(s) && dated ? '' : (under || (dated ? n.day : '')));
      if (!day || day > today) return;
      const beside = [row || task ? text : s, ...(said[i + 1] && !workIn(said[i + 1], false) ? [said[i + 1]] : []), ...below];
      const phrase = withThe(small(thing));
      add({ day, words: `${upper(w.verb[1])} ${phrase}`, again: `${upper(w.verb[0])} ${phrase}`, part: beside.map((x) => partIn(x, not)).find(Boolean) ?? '', cost: beside.map((x) => MONEY.exec(x)?.[0] ?? '').find(Boolean) ?? '', car: car ? `?${around}` : '', key: keyOf(w), group: w.verb[2], at: car ? 'vehicles' : 'house', line, said: s });
    });
  });
  return out;
}

const within = (a: string, b: string): boolean => { const [x, y] = [a.split(' '), b.split(' ')]; const [few, many] = x.length < y.length ? [x, y] : [y, x]; return few.every((w) => w && many.includes(w)); };

/** Everything the notes say was done, the latest first. */
export function diaryOf(all: All, of: DiaryOf): DiaryLine[] {
  const not = plates(all);
  const cars = all.notes.filter((n) => String(n.props.type ?? '').toLowerCase() === 'vehicle').map((n) => ({ n, v: readVehicle({ path: n.path, title: n.title, props: n.props, content: n.text, type: 'vehicle' }, all.today, 30) }));
  const which = (said: string): string => {
    const s = said.toLowerCase();
    const named = cars.filter(({ v }) => s.includes(v.name.toLowerCase()) || [v.make, v.model].some((w) => w && w.length > 2 && new RegExp(`\\b${w.toLowerCase().replace(/[^\p{L}\d ]/gu, '.')}\\b`).test(s)));
    if (named.length === 1) return named[0].v.name;
    const kind = A_CAR.exec(s)?.[0];
    const like = kind ? cars.filter(({ v }) => `${v.name} ${v.kind}`.toLowerCase().includes(kind)) : [];
    return like.length === 1 ? like[0].v.name : cars.length === 1 ? cars[0].v.name : '';
  };
  const read = all.notes.flatMap((n) => {
    // Read again when what it hangs on changes too: the day, its project's rooms, a number plate.
    const by = all.kept(n, () => new Map<string, Read[]>());
    const as = `${all.today} ${n.project} ${String(all.project(n.project)?.props.rooms ?? '')} ${not.join(' ')}`;
    if (!by.has(as)) { by.clear(); by.set(as, readNote(n, all, not)); }
    return by.get(as)!;
  }).filter((x) => x.at === of).map((x) => (x.car.startsWith('?') ? { ...x, car: which(x.car.slice(1)) } : x))
    .sort((a, b) => b.day.localeCompare(a.day) || Number(!!b.own) - Number(!!a.own) || a.from.path.localeCompare(b.from.path) || (a.from.line ?? 0) - (b.from.line ?? 0));
  // One job written in two places, a task ticked and a line in the day's note, is one.
  const one: Read[] = [];
  for (const x of read) {
    const same = one.find((o) => o.day === x.day && o.car === x.car && (o.group === x.group || !o.group || !x.group) && within(o.key, x.key));
    if (!same) one.push({ ...x });
    else { same.part ||= x.part; same.cost ||= x.cost; }
  }
  const open = all.jobs.filter((j) => !j.done).map((j) => new Set(rootsOf(j.words)));
  const jobs = new Map<string, Read[]>();
  for (const x of one) { const k = `${x.group} ${x.key} ${x.car}`; jobs.set(k, [...(jobs.get(k) ?? []), x]); }
  for (const list of jobs.values()) {
    const last = list[0];
    for (const x of list.slice(1)) delete x.next;
    last.last = true;
    const roots = rootsOf(last.again);
    if (roots.length > 1 && open.some((o) => roots.every((r) => o.has(r)))) last.listed = true;
    // The part used last time is the one to get, when this time nobody wrote it.
    last.part ||= list.find((x) => x.part)?.part ?? '';
    if (last.next || last.rests) continue;
    const notes = [...new Set(list.map((x) => x.day))].toSorted().map((day) => ({ day }));
    const beat = notes.length > 2 ? beatOf(notes.map((x) => x.day)) : null;
    if (beat && beat.beat !== 'day') { last.every = beat.beat === 'other' && beat.gap > 54 ? `about every ${inWords(Math.round(beat.gap / 30.4))} months` : beatWords({ ...beat, notes }); last.next = stepOn({ ...beat, notes }, last.day); }
  }
  return one.slice(0, 400).map(({ key: _k, group: _g, at: _a, ...x }) => x);
}
