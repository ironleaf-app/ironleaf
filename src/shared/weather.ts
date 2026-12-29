// Weather for outside jobs: what is asked of the forecast and how its answer is read, which jobs are done outside, and
// whether a day suits one. All that is ever sent is a town's name, when somebody presses Find it, and the town's position.
// Pure: src/main/parts/weather.ts does the asking.

import { addDays } from './hub';

export interface Place {
  /** "Corella Bay, New South Wales, Australia", or "30.1 south, 153.2 east" for a position typed by hand. */
  name: string;
  lat: number;
  lon: number;
}
export interface DayWeather {
  day: string;
  /** Millimetres. */
  rain: number;
  /** The strongest average wind while people are at work, km/h. Gusts aren't given. */
  wind: number;
  /** Degrees. */
  max: number;
  min: number;
  /** Only what is left of the day: the forecast began part of the way through it. */
  part?: true;
}
export interface Forecast {
  place: string;
  /** When it was read. */
  at: string;
  days: readonly DayWeather[];
}

/** The only two addresses it ever asks, and where what they say comes from. */
export const WEATHER_PLACES = 'https://nominatim.openstreetmap.org/search';
export const WEATHER_DAYS = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
export const WEATHER_FROM = 'https://www.met.no/en';
export const PLACES_FROM = 'https://www.openstreetmap.org/copyright';

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();
export const townAsked = (town: string): string => tidy(town).slice(0, 80);
export function placesUrl(town: string): string {
  const u = new URL(WEATHER_PLACES);
  u.search = new URLSearchParams({ q: townAsked(town), format: 'jsonv2', addressdetails: '1', limit: '8' }).toString();
  return u.href;
}
/** To a hundredth of a degree, about a kilometre: the town, not the street. */
const near = (n: number): number => Math.round(n * 100) / 100 || 0;
export function daysUrl(p: Place): string {
  const u = new URL(WEATHER_DAYS);
  u.search = new URLSearchParams({ lat: String(near(p.lat)), lon: String(near(p.lon)) }).toString();
  return u.href;
}

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown): string => (typeof v === 'string' ? tidy(v.replace(/[\p{C}<>[\]|]/gu, ' ')).slice(0, 60) : '');
const number = (v: unknown, least: number, most: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= least && v <= most ? v : null);

/** A place as it is kept: never closer than its two decimals. */
export function readPlace(v: unknown): Place | null {
  const o = object(v);
  const [lat, lon, name] = [number(o.lat, -90, 90), number(o.lon, -180, 180), typeof o.name === 'string' ? o.name.slice(0, 250).trim() : ''];
  return name && lat !== null && lon !== null ? { name, lat: near(lat), lon: near(lon) } : null;
}

const degrees = (said: string): number | null => {
  const m = tidy(said.replace(/[\u2212\u2013]/g, '-').replace(/°/g, ' ')).match(/^(-?\d{1,3}(?:[.,]\d+)?) ?([nsew])?$/i);
  const n = m && Number(m[1].replace(',', '.'));
  return m?.[2] ? Math.abs(n!) * (/[sw]/i.test(m[2]) ? -1 : 1) : n;
};
/** A position typed by hand, "-41.29" and "174.78", or both in the first box as a map copies them. */
export function readSpot(lat: string, lon: string): Place | null {
  const both = lon.trim() ? null : lat.split(/,\s+|,(?=[^,]*\.)|\s+(?=[-\u2212\d])/).filter((s) => s.trim());
  const [a, b] = both?.length === 2 ? both : [lat, lon];
  if (/[ew]\s*$/i.test(a) || /[ns]\s*$/i.test(b)) return null;
  const [y, x] = [degrees(a), degrees(b)];
  if (y === null || x === null || Math.abs(y) > 90 || Math.abs(x) > 180) return null;
  return { name: `${Math.abs(near(y))} ${y < 0 ? 'south' : 'north'}, ${Math.abs(near(x))} ${x < 0 ? 'west' : 'east'}`, lat: near(y), lon: near(x) };
}
/** What the forecast is said to be for. */
export const placeSaid = (name: string): string => (/^[\d.]+ (?:north|south), /.test(name) ? 'the position you gave' : name.split(',')[0]);

const TOWNS = new Set(['city', 'town', 'village', 'hamlet', 'municipality', 'borough', 'suburb', 'quarter', 'neighbourhood', 'locality', 'isolated_dwelling', 'island']);
/** The towns among what was found, each with its state and country; two still alike have their county said too. */
export function readPlaces(v: unknown): Place[] {
  const all = (Array.isArray(v) ? v : []).slice(0, 8).flatMap((r) => {
    const o = object(r);
    const kind = String(o.addresstype ?? o.type);
    if (!TOWNS.has(kind) || !(o.category === 'place' || (o.category === 'boundary' && o.type === 'administrative'))) return [];
    const of = object(o.address);
    const name = words(o.name) || words(of[kind]);
    const said = (county: string): string => [...new Set([name, county, words(of.state ?? of.province ?? of.region ?? of.territory), words(of.country)].filter(Boolean))].join(', ');
    const [lat, lon] = [o.lat, o.lon].map((n) => (typeof n === 'string' && /^-?\d+(?:\.\d+)?$/.test(n) ? Number(n) : n));
    const place = name && readPlace({ name: said(''), lat, lon });
    return place ? [{ place, closer: said(words(of.county ?? of.state_district ?? of.municipality)) }] : [];
  });
  return all.map(({ place, closer }, i) => (all.some((q, j) => j !== i && q.place.name === place.name) ? { ...place, name: closer } : place))
    .filter((p, i, list) => list.findIndex((q) => q.name === p.name) === i);
}

const HOUR = 3_600_000;
/** People work outside from seven to five. */
const atWork = (d: Date): boolean => { const h = d.getHours() + d.getMinutes() / 60; return h >= 7 && h <= 17; };
/**
 * The days a forecast covers, by this PC's clock. It is given by the hour for two or three days and by six hours after that:
 * each stretch of rain is counted once and shared between the days it falls on. A day it runs out in is no day at all, and
 * the one it begins in is only what is left of it.
 */
export function readDays(v: unknown): DayWeather[] {
  const steps = (Array.isArray(object(object(v).properties).timeseries) ? (object(object(v).properties).timeseries as unknown[]) : []).slice(0, 400).flatMap((e) => {
    const [o, d] = [object(e), object(object(e).data)];
    const at = typeof o.time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?Z$/.test(o.time) ? Date.parse(o.time) : NaN;
    const now = object(object(d.instant).details);
    const rain = (key: string): number | null => number(object(object(d[key]).details).precipitation_amount, 0, 1000);
    return Number.isNaN(at) ? [] : [{ at, warm: number(now.air_temperature, -90, 70), wind: number(now.wind_speed, 0, 140), one: rain('next_1_hours'), six: rain('next_6_hours') }];
  }).sort((a, b) => a.at - b.at);
  const days = new Map<string, { from: number; rain: number; told: number; wind: number[]; warm: number[] }>();
  const dayOf = (at: number) => {
    const d = new Date(at);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // 23 or 25 hours long when the clocks change.
    const [begins, ends] = [0, 1].map((n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime());
    let of = days.get(day);
    if (!of) days.set(day, (of = { from: Math.max(begins, steps[0].at), rain: 0, told: 0, wind: [], warm: [] }));
    return { of, begins, ends };
  };
  let until = -Infinity;
  for (const s of steps) {
    const { of } = dayOf(s.at);
    if (s.warm !== null) of.warm.push(s.warm);
    // Metres a second to kilometres an hour.
    if (s.wind !== null && atWork(new Date(s.at))) of.wind.push(s.wind * 3.6);
    const [rain, hours] = s.one !== null ? [s.one, 1] : [s.six, 6];
    if (rain === null || s.at < until) continue;
    until = s.at + hours * HOUR;
    for (let from = s.at; from < until;) {
      const { of: on, ends } = dayOf(from);
      const to = Math.min(until, ends);
      on.rain += (rain * (to - from)) / (hours * HOUR);
      on.told += to - from;
      from = to;
    }
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).flatMap(([day, d]): DayWeather[] => {
    const { begins, ends } = dayOf(d.from);
    if (d.told < ends - d.from || !d.wind.length || !d.warm.length) return [];
    return [{ day, rain: Math.round(d.rain * 100) / 100, wind: Math.max(...d.wind), max: Math.max(...d.warm), min: Math.min(...d.warm), ...(d.from > begins && { part: true as const }) }];
  });
}

export type Outside = 'paint' | 'pour' | 'roof' | 'dig' | 'plant' | 'outside';
const INSIDE = /\b(?:inside|indoors?|interior|bedroom|bathroom|kitchen|hallway|lounge|laundry|ceiling|office|counter|nails|face|canvas|picture|portrait|poster|sign)\b/i;
const OUTDOORS = /\b(?:outside|outdoors?|exterior|deck(?:ing)?|fences?|gates?|roof|eaves|gutters?|weatherboards?|cladding|fa[cç]ade|shopfront|hull|jetty|pergola|shed|veranda|verandah|porch|garden|yard|bench seats?|slipway|boat)\b/i;
/** Talk about the job, or something else by the same words. */
const ABOUT = /\b(?:quotes?|prices?|pricing|invoices?|drawings?|colours?|samples?|inside|indoors?|operators?|managers?|roof ?(?:racks?|box(?:es)?)|video|game|list|backlog|budget)\b/i;
const FIRST = String.raw`^(?:\p{L}+ and )?`;
const KINDS: readonly [Outside, RegExp][] = [
  ['pour', new RegExp(`${FIRST}(?:pour(?:ing)?|lay(?:ing)?(?! (?:out|off|down)\\b)|screed(?:ing)?)\\b.*\\b(?:concrete|slabs?|footings?|foundations?|ramp|slipway|path|driveway|kerb|asphalt|bitumen)\\b`, 'iu')],
  ['roof', new RegExp(`${FIRST}(?:fix|repair|patch|replace|fit|install|clean|clear|sweep|seal|reseal|tile|re-?tile|paint|strip|put up|take down|put on)\\b.*\\b(?:roof|gutters?|chimney|skylights?|solar panels?|flashing|scaffold(?:ing)?|antenna)\\b`, 'iu')],
  ['paint', new RegExp(`${FIRST}(?:(?:re)?paint|varnish|stain|oil|prime|undercoat|whitewash|seal)(?:ing)?\\b`, 'iu')],
  ['dig', new RegExp(`${FIRST}(?:(?:dig(?:ging)?|excavat(?:e|ing))\\b.*\\b(?:trench(?:es)?|holes?|footings?|foundations?|gardens?|beds?|drains?|posts?|ponds?|pits?|paths?|pools?|soil|stumps?|roots?|ground)|trench(?:ing)?|backfill(?:ing)?)\\b`, 'iu')],
  ['plant', new RegExp(`${FIRST}(?:plant(?:ing)?(?: out)? (?:the |an? |some |more |new |\\d+ |\\p{L}+s\\b|\\p{L}+ and )(?!ideas?\\b|seeds? of\\b)|(?:transplant|sow|mulch|mow)(?:ing)?\\b|prun(?:e|ing)\\b|lay(?:ing)? (?:the )?(?:turf|lawn)\\b)`, 'iu')],
];
/** What kind of outside job a step is, by its words or by #outside on its line. */
export function outsideKind(said: string, line: string): Outside | null {
  const s = said.trim();
  const tagged = /(?:^|\s)#(?:outside|outdoors)\b/i.test(line);
  for (const [kind, re] of KINDS) if (re.test(s)) {
    // Paint and varnish go on most things indoors: the words have to say it is out of doors.
    if (kind === 'paint' && !tagged && (INSIDE.test(s) || !OUTDOORS.test(s))) continue;
    if (!tagged && ABOUT.test(s)) continue;
    return kind;
  }
  return tagged ? 'outside' : null;
}

interface Limits { rain: number; after?: number; wind: number; max: number; min: number }
/**
 * What each needs: at most so much rain that day, and the day after where it has to dry; wind to work in; and warmth.
 * The wind is an average, with gusts above it: a fresh wind is too much on a roof or with a brush, a strong one for most
 * things, and digging only stops near a gale.
 */
const LIMITS: Readonly<Record<Outside, Limits>> = {
  paint: { rain: 1, after: 5, wind: 28, max: 35, min: 5 },
  pour: { rain: 2, after: 8, wind: 38, max: 35, min: 3 },
  roof: { rain: 1, wind: 28, max: 37, min: 1 },
  dig: { rain: 6, wind: 49, max: 38, min: -2 },
  plant: { rain: 12, wind: 38, max: 34, min: 0 },
  outside: { rain: 3, wind: 38, max: 38, min: -2 },
};
const mm = (n: number): string => `${n < 10 ? Math.round(n * 10) / 10 : Math.round(n)} mm of rain`;
const warm = (n: number): string => `about ${Math.round(n)} ${Math.abs(Math.round(n)) === 1 ? 'degree' : 'degrees'}`;
const blows = (n: number): string => (n < 8 ? 'hardly any wind' : `wind of about ${Math.round(n / 5) * 5} km/h`);
/** Why a day doesn't suit, "14 mm of rain", or '' when it does. null: the forecast doesn't reach that day. */
export function against(kind: Outside, days: readonly DayWeather[], day: string): string | null {
  const i = days.findIndex((d) => d.day === day);
  if (i < 0) return null;
  const [d, next, of] = [days[i], days.find((n) => n.day === addDays(day, 1)), LIMITS[kind]];
  if (d.rain > of.rain) return `${mm(d.rain)}${d.part ? ' still to come' : ''}`;
  if (d.wind > of.wind) return blows(d.wind);
  if (d.max > of.max) return warm(d.max);
  if (d.min < of.min) return `a low of ${warm(d.min)}`;
  if (of.after !== undefined && next && next.rain > of.after) return `${mm(next.rain)} the day after, before it is dry`;
  return '';
}
/** The nearest day that suits, the later of two as near: never before `from` or after `to`, nor one whose drying day isn't known. */
export function nearestDay(kind: Outside, days: readonly DayWeather[], day: string, from: string, to: string | null): DayWeather | null {
  const at = days.findIndex((d) => d.day === day);
  return days.map((d, i) => ({ d, far: Math.abs(i - at), later: i > at }))
    .filter(({ d }) => d.day !== day && d.day >= from && (!to || d.day <= to) && against(kind, days, d.day) === ''
      && (LIMITS[kind].after === undefined || days.some((n) => n.day === addDays(d.day, 1))))
    .sort((a, b) => a.far - b.far || Number(b.later) - Number(a.later))[0]?.d ?? null;
}
/** "dry, about 22 degrees, wind of about 15 km/h". */
export const dayWeather = (d: DayWeather): string => `${d.rain < 0.3 ? 'dry' : mm(d.rain)}${d.part ? ' for the rest of the day' : ''}, ${warm(d.max)}, ${blows(d.wind)}`;
