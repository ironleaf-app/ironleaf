// SPDX-License-Identifier: AGPL-3.0-or-later
// The time where somebody is, from what their own note says: a time zone, or a city or a country with only one. Nothing
// is looked up; a place that isn't in this short list says nothing. Pure.

/** Cities by their zone. A name that two well-known places share is left out ("Birmingham", "Perth" is Australia's). */
const CITIES: Record<string, string> = {
  'Australia/Sydney': 'Sydney|Canberra|Newcastle nsw|Wollongong|Byron Bay',
  'Australia/Melbourne': 'Melbourne|Geelong|Ballarat|Bendigo',
  'Australia/Brisbane': 'Brisbane|Gold Coast|Cairns|Townsville|Toowoomba|Sunshine Coast',
  'Australia/Adelaide': 'Adelaide',
  'Australia/Perth': 'Perth|Fremantle',
  'Australia/Hobart': 'Hobart|Launceston',
  'Australia/Darwin': 'Darwin|Alice Springs',
  'Pacific/Auckland': 'Auckland|Tāmaki Makaurau|Wellington|Christchurch|Dunedin|Queenstown|Tauranga|Rotorua',
  'Pacific/Fiji': 'Suva|Nadi',
  'Pacific/Honolulu': 'Honolulu|Hawaii',
  'Asia/Tokyo': 'Tokyo|Osaka|Kyoto|Sapporo|Fukuoka|Yokohama|Nagoya',
  'Asia/Seoul': 'Seoul|Busan',
  'Asia/Shanghai': 'Shanghai|Beijing|Shenzhen|Guangzhou|Chengdu',
  'Asia/Hong_Kong': 'Hong Kong',
  'Asia/Taipei': 'Taipei',
  'Asia/Singapore': 'Singapore',
  'Asia/Kuala_Lumpur': 'Kuala Lumpur|Penang',
  'Asia/Manila': 'Manila|Cebu',
  'Asia/Jakarta': 'Jakarta|Bandung',
  'Asia/Makassar': 'Bali|Denpasar|Ubud',
  'Asia/Bangkok': 'Bangkok|Chiang Mai|Phuket',
  'Asia/Ho_Chi_Minh': 'Ho Chi Minh City|Saigon|Hanoi|Da Nang',
  'Asia/Kolkata': 'Mumbai|Delhi|New Delhi|Bangalore|Bengaluru|Chennai|Hyderabad|Kolkata|Pune',
  'Asia/Colombo': 'Colombo',
  'Asia/Kathmandu': 'Kathmandu',
  'Asia/Karachi': 'Karachi|Lahore|Islamabad',
  'Asia/Dhaka': 'Dhaka',
  'Asia/Dubai': 'Dubai|Abu Dhabi',
  'Asia/Riyadh': 'Riyadh|Jeddah',
  'Asia/Jerusalem': 'Jerusalem|Tel Aviv',
  'Europe/Istanbul': 'Istanbul|Ankara',
  'Africa/Cairo': 'Cairo',
  'Africa/Nairobi': 'Nairobi',
  'Africa/Lagos': 'Lagos',
  'Africa/Johannesburg': 'Johannesburg|Cape Town|Durban',
  'Europe/London': 'London|Edinburgh|Glasgow|Manchester|Bristol|Liverpool|Leeds|Cardiff|Belfast|Brighton',
  'Europe/Dublin': 'Dublin|Galway|Cork',
  'Europe/Lisbon': 'Lisbon|Porto',
  'Europe/Madrid': 'Madrid|Barcelona|Seville|Valencia',
  'Europe/Paris': 'Paris|Lyon|Marseille|Bordeaux|Toulouse',
  'Europe/Brussels': 'Brussels|Antwerp|Ghent',
  'Europe/Amsterdam': 'Amsterdam|Rotterdam|Utrecht|The Hague',
  'Europe/Berlin': 'Berlin|Munich|Hamburg|Frankfurt|Cologne|Leipzig',
  'Europe/Zurich': 'Zurich|Zürich|Geneva|Basel',
  'Europe/Vienna': 'Vienna',
  'Europe/Rome': 'Rome|Milan|Florence|Naples|Venice|Turin|Bologna',
  'Europe/Copenhagen': 'Copenhagen|Aarhus',
  'Europe/Oslo': 'Oslo|Bergen',
  'Europe/Stockholm': 'Stockholm|Gothenburg|Malmö',
  'Europe/Helsinki': 'Helsinki',
  'Europe/Prague': 'Prague',
  'Europe/Warsaw': 'Warsaw|Kraków|Krakow',
  'Europe/Budapest': 'Budapest',
  'Europe/Athens': 'Athens|Thessaloniki',
  'Europe/Bucharest': 'Bucharest',
  'Europe/Kyiv': 'Kyiv|Lviv',
  'Atlantic/Reykjavik': 'Reykjavik|Reykjavík',
  'America/New_York': 'New York|Brooklyn|Boston|Washington dc|Philadelphia|Atlanta|Miami',
  'America/Toronto': 'Toronto|Ottawa|Montreal|Montréal',
  'America/Chicago': 'Chicago|Austin|Dallas|Houston|New Orleans|Minneapolis|Nashville',
  'America/Winnipeg': 'Winnipeg',
  'America/Denver': 'Denver|Boulder|Salt Lake City',
  'America/Edmonton': 'Calgary|Edmonton',
  'America/Phoenix': 'Phoenix|Tucson',
  'America/Los_Angeles': 'Los Angeles|San Francisco|Seattle|San Diego|Oakland|Las Vegas|Portland Oregon',
  'America/Vancouver': 'Vancouver',
  'America/Mexico_City': 'Mexico City|Guadalajara',
  'America/Bogota': 'Bogotá|Bogota|Medellín|Medellin',
  'America/Lima': 'Lima',
  'America/Santiago': 'Santiago',
  'America/Argentina/Buenos_Aires': 'Buenos Aires',
  'America/Sao_Paulo': 'São Paulo|Sao Paulo|Rio de Janeiro',
};
/** Countries where it is one time everywhere. */
const COUNTRIES: Record<string, string> = {
  'Pacific/Auckland': 'New Zealand|Aotearoa|NZ', 'Pacific/Fiji': 'Fiji', 'Asia/Tokyo': 'Japan', 'Asia/Seoul': 'South Korea|Korea', 'Asia/Shanghai': 'China', 'Asia/Taipei': 'Taiwan', 'Asia/Manila': 'Philippines|The Philippines',
  'Asia/Kuala_Lumpur': 'Malaysia', 'Asia/Bangkok': 'Thailand', 'Asia/Ho_Chi_Minh': 'Vietnam', 'Asia/Kolkata': 'India', 'Asia/Colombo': 'Sri Lanka', 'Asia/Kathmandu': 'Nepal', 'Asia/Karachi': 'Pakistan', 'Asia/Dhaka': 'Bangladesh',
  'Asia/Dubai': 'uae|United Arab Emirates', 'Asia/Jerusalem': 'Israel', 'Europe/Istanbul': 'Turkey|Türkiye', 'Africa/Cairo': 'Egypt', 'Africa/Nairobi': 'Kenya', 'Africa/Lagos': 'Nigeria', 'Africa/Johannesburg': 'South Africa',
  'Europe/London': 'UK|United Kingdom|England|Scotland|Wales|Northern Ireland', 'Europe/Dublin': 'Ireland', 'Europe/Paris': 'France', 'Europe/Brussels': 'Belgium', 'Europe/Amsterdam': 'Netherlands|The Netherlands|Holland', 'Europe/Berlin': 'Germany',
  'Europe/Zurich': 'Switzerland', 'Europe/Vienna': 'Austria', 'Europe/Rome': 'Italy', 'Europe/Copenhagen': 'Denmark', 'Europe/Oslo': 'Norway', 'Europe/Stockholm': 'Sweden', 'Europe/Helsinki': 'Finland', 'Europe/Prague': 'Czechia|Czech Republic',
  'Europe/Warsaw': 'Poland', 'Europe/Budapest': 'Hungary', 'Europe/Athens': 'Greece', 'Europe/Bucharest': 'Romania', 'Europe/Kyiv': 'Ukraine', 'Atlantic/Reykjavik': 'Iceland', 'America/Lima': 'Peru', 'America/Bogota': 'Colombia', 'America/Argentina/Buenos_Aires': 'Argentina',
};
const low = (s: string): string => s.normalize('NFC').toLocaleLowerCase('en-AU');
const placesOf = (from: Record<string, string>): Map<string, { zone: string; name: string }> => new Map(Object.entries(from).flatMap(([zone, names]) => names.split('|').map((name) => [low(name), { zone, name }] as const)));
const cities = placesOf(CITIES);
const countries = placesOf(COUNTRIES);

const known = (zone: string): boolean => {
  try {
    return !!new Intl.DateTimeFormat('en-AU', { timeZone: zone });
  } catch {
    return false;
  }
};
/** The last of these places a piece of an address names whole: "12 Quay St, Auckland, New Zealand". */
function within(said: string, places: ReadonlyMap<string, { zone: string; name: string }>): string | null {
  for (const part of said.split(/[,;\n(){}|/]+/).reverse()) {
    // A postcode or a state after the town is still the town.
    const town = low(part).replace(/\b[a-z]{0,2}\d[\da-z-]*\b/g, ' ').replace(/\s+/g, ' ').trim();
    const hit = places.get(low(part.trim())) ?? places.get(town) ?? places.get(town.replace(/\s*\b(?:nsw|vic|qld|act|tas|nt|sa|wa)\b/g, ''));
    if (hit) return hit.zone;
  }
  return null;
}
const text = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : '').replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').trim();

/** The time zone somebody's own details give; null when they give none that is plain. */
export function zoneOf(props: Record<string, unknown> | undefined): string | null {
  const of = new Map(Object.entries(props ?? {}).map(([k, v]) => [k.toLowerCase().replace(/[\s_-]+/g, ''), text(v)]));
  const said = of.get('timezone') || of.get('tz') || of.get('time') || '';
  if (said) {
    if (/^[A-Za-z]+\/[\w/+-]+$/.test(said) && known(said)) return said;
    const at = within(said.replace(/\s+time$/i, ''), cities) ?? within(said.replace(/\s+time$/i, ''), countries);
    if (at) return at;
  }
  const places = ['city', 'town', 'location', 'based', 'basedin', 'livesin', 'address', 'officeaddress', 'workaddress'].flatMap((k) => of.get(k) ?? []);
  for (const p of places) { const at = within(p, cities); if (at) return at; }
  for (const p of [of.get('country') ?? '', ...places]) { const at = within(p, countries); if (at) return at; }
  return null;
}

export interface There {
  iso: string;
  /** 0 Sunday to 6 Saturday. */
  weekday: number;
  minute: number;
}
/** The day and the time somewhere. */
export function there(zone: string, at: Date): There {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at).map((p) => [p.type, p.value]));
  const iso = `${part.year}-${part.month}-${part.day}`;
  return { iso, weekday: new Date(`${iso}T12:00:00Z`).getUTCDay(), minute: Number(part.hour) * 60 + Number(part.minute) };
}
/** The moment it is that time on that day somewhere. */
export function momentThere(zone: string, iso: string, minute: number): Date {
  const want = Date.parse(`${iso}T00:00:00Z`) + minute * 60_000;
  let at = want;
  // Twice: the first guess can land on the other side of a change of clocks.
  for (let i = 0; i < 2; i++) {
    const now = there(zone, new Date(at));
    at += want - (Date.parse(`${now.iso}T00:00:00Z`) + now.minute * 60_000);
  }
  return new Date(at);
}
