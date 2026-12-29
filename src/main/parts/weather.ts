// The forecast for outside jobs: off until somebody turns it on and chooses their town. A town's name goes to OpenStreetMap
// when Find it is pressed. The town's position goes to MET Norway, and only while an outside job is coming up. Both have
// rules for how they may be asked, kept here: by name, seldom, never again before an answer is old, and a day's rest when
// they say no. What came is kept on this PC.

import path from 'node:path';
import { daysUrl, placesUrl, readDays, readPlace, readPlaces, townAsked, type DayWeather, type Forecast, type Place } from '../../shared/weather';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

const HOUR = 3_600_000;
const FRESH = 3 * HOUR;
/** Up to this much later, by chance, so that PCs that asked together don't ask together again. */
const APART = HOUR / 3;
/** After one that failed, after being told no, and how old a forecast may be and still be gone by. */
const REST = HOUR / 2;
const DAY = 24 * HOUR;
const OLD = 30 * HOUR;
const MOST = 400_000;

interface Got {
  /** The address it came from, when it was last known to be the newest, and when it may be asked for again. */
  of: string;
  at: number;
  next: number;
  modified: string;
  days: DayWeather[];
}
interface Kept {
  on: boolean;
  place: Place | null;
  /** By town, so that going back to one asks nothing. */
  got: Got[];
  found: { q: string; at: number; places: Place[] }[];
  /** Not asked before then: each says no for itself. */
  stop: { days: number; places: number };
}
export interface WeatherPart {
  /** The forecast to go by, or null: turned off, no town, or none lately. Asks nothing. */
  now(): Promise<Forecast | null>;
  /** An outside job is coming up: a forecast that is missing or old is asked for, if it may be. */
  need(): Promise<void>;
}

const list = <T>(v: unknown, ok: (o: T) => boolean): T[] => (Array.isArray(v) ? v.filter((x): x is T => !!x && typeof x === 'object' && ok(x as T)) : []);
const time = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function registerWeather(handle: PartHandle, host: PartHost): WeatherPart {
  const kept = new KeptFile<Kept>(() => path.join(host.dataDir, 'weather.json'), (v) => {
    const o = (v && typeof v === 'object' ? v : {}) as Partial<Kept>;
    return {
      on: o.on === true, place: readPlace(o.place),
      got: list<Got>(o.got, (g) => typeof g.of === 'string' && typeof g.at === 'number' && typeof g.next === 'number' && Array.isArray(g.days)),
      found: list<Kept['found'][number]>(o.found, (f) => typeof f.q === 'string' && Array.isArray(f.places) && Date.now() - time(f.at) < 30 * DAY),
      stop: { days: time(o.stop?.days), places: time(o.stop?.places) },
    };
  });
  const gotFor = (s: Kept): Got | undefined => (s.place ? s.got.find((g) => g.of === daysUrl(s.place!)) : undefined);
  const mayFind = async (): Promise<boolean> => (await host.mayFindPlaces?.()) ?? true;

  async function ask(url: string, who: 'days' | 'places', since = ''): Promise<Response> {
    const name = who === 'days' ? 'MET Norway' : 'OpenStreetMap';
    if (!host.fetch) throw new Error(`${name} can’t be asked here.`);
    // Both ask an app to say its name and website. Nothing says who this is or what kind of PC.
    const headers = { Accept: 'application/json', 'Accept-Language': 'en', 'User-Agent': `Ironleaf/${host.version} ironleaf.kaitiaki-it.com`, ...(since && { 'If-Modified-Since': since }) };
    const res = await host.fetch(url, { headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12_000) }).catch((e: unknown) => {
      host.log(`Weather: ${String(e)}`);
      throw new Error(`${name} couldn’t be reached.`);
    });
    if (res.status === 403 || res.status === 429) {
      host.log(`Weather: ${name} answered ${res.status}`);
      await kept.change((s) => ({ ...s, stop: { ...s.stop, [who]: Date.now() + DAY } }));
      throw new Error(RESTS[who]);
    }
    if (!res.ok && res.status !== 304) throw new Error(`${name} had no answer just now.`);
    return res;
  }
  const RESTS = { days: 'MET Norway isn’t giving Ironleaf forecasts just now. It will be asked again tomorrow.', places: 'OpenStreetMap isn’t looking up towns for Ironleaf just now.' };
  async function json(res: Response, wrong: string): Promise<unknown> {
    const text = await res.text();
    try {
      if (text.length < MOST) return JSON.parse(text);
    } catch {
      // Said below.
    }
    throw new Error(wrong);
  }

  /** The last that failed, and what is said of it. */
  let failed: { of: string; at: number; why: string } | null = null;
  const running = new Map<string, Promise<void>>();
  const need = async (): Promise<void> => {
    const s = await kept.read();
    if (!s.on || !s.place || Date.now() < s.stop.days) return;
    const [of, got] = [daysUrl(s.place), gotFor(s)];
    // One from later than now was kept by a clock that has since been put right.
    if (got && Date.now() < got.next && got.at <= Date.now() + HOUR) return;
    if (failed?.of === of && Date.now() - failed.at < REST) return;
    let job = running.get(of);
    if (!job) running.set(of, (job = read(of, got).finally(() => running.delete(of))));
    await job;
  };
  async function read(of: string, had: Got | undefined): Promise<void> {
    try {
      const res = await ask(of, 'days', had?.modified);
      const days = res.status === 304 && had ? had.days : readDays(await json(res, 'MET Norway’s answer was not a forecast.'));
      if (!days.length) throw new Error('MET Norway’s answer had no days in it.');
      const at = Date.now();
      // How long it holds is told by their clock, not this one.
      const holds = Date.parse(res.headers.get('expires') ?? '') - (Date.parse(res.headers.get('date') ?? '') || at);
      const got: Got = { of, at, next: at + Math.max(FRESH, holds || 0) + Math.round(Math.random() * APART), modified: res.headers.get('last-modified') ?? had?.modified ?? '', days };
      await kept.change((s) => ({ ...s, got: [got, ...s.got.filter((g) => g.of !== of)].slice(0, 4) }));
      failed = null;
    } catch (e) {
      failed = { of, at: Date.now(), why: e instanceof Error ? e.message : String(e) };
    }
    host.send('weather:changed');
  }

  const view = async () => {
    const s = await kept.read();
    const of = s.place && daysUrl(s.place);
    const trouble = Date.now() < s.stop.days ? RESTS.days : failed && failed.of === of ? `${failed.why} It will be asked again later.` : null;
    return { on: s.on, place: s.place?.name ?? null, at: gotFor(s)?.at ?? null, trouble, places: Date.now() >= s.stop.places && (await mayFind()) };
  };
  handle('weather:view', view);
  handle('weather:on', async (on) => {
    failed = null;
    await kept.change((s) => ({ ...s, on: on === true }));
    host.send('weather:changed');
    return view();
  });
  // One town at a time, a second apart.
  let turn: Promise<unknown> = Promise.resolve();
  let last = -Infinity;
  handle('weather:find', (town): Promise<Place[]> => {
    const q = townAsked(String(town ?? ''));
    const run = turn.then(async () => {
      const s = await kept.read();
      if (!s.on) throw new Error('Turn on the weather first.');
      if (q.length < 2) return [];
      const was = s.found.find((f) => f.q === q.toLowerCase());
      if (was) return was.places;
      if (Date.now() < s.stop.places || !(await mayFind())) throw new Error(RESTS.places);
      await new Promise((r) => setTimeout(r, Math.max(0, last + 1000 - performance.now())));
      const places = await ask(placesUrl(q), 'places').then((res) => json(res, 'OpenStreetMap’s answer was not a list of towns.')).finally(() => (last = performance.now())).then(readPlaces);
      await kept.change((k) => ({ ...k, found: [{ q: q.toLowerCase(), at: Date.now(), places }, ...k.found.filter((f) => f.q !== q.toLowerCase())].slice(0, 20) }));
      return places;
    });
    turn = run.catch(() => undefined);
    return run;
  });
  handle('weather:here', async (given) => {
    const place = readPlace(given);
    if (!place) throw new Error('That isn’t a place.');
    failed = null;
    await kept.change((s) => ({ ...s, place }));
    host.send('weather:changed');
    return view();
  });

  return {
    need,
    async now() {
      const s = await kept.read();
      const got = s.on ? gotFor(s) : undefined;
      return got && Date.now() - got.at < OLD ? { place: s.place!.name, at: String(got.at), days: got.days } : null;
    },
  };
}
