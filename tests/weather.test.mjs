// node --test tests/weather.test.mjs — steps that wait for weather: what is asked of the forecast and that nothing is
// until it is turned on, which jobs are outside, which days suit, and what is said. Every forecast here is made up: the
// real one is never asked.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';
import { iso, library } from './noticed-kit.mjs';

const W = await load('src/shared/weather.ts');
const HOUR = 3_600_000;
const FINE = { rain: 0, wind: 14, max: 22, min: 12 };
/** Ten days from today, fine but for what is said of some. */
const days = (but = {}) => Array.from({ length: 10 }, (_, i) => ({ day: iso(i), ...FINE, ...but[i] }));
/** One step of a forecast in the shape MET Norway gives: metres a second, and rain for the hour or the six hours after it. */
const step = (at, { warm = 20, wind = 3, one, six } = {}) => ({
  time: new Date(at).toISOString().replace('.000', ''),
  data: { instant: { details: { air_pressure_at_sea_level: 1013, air_temperature: warm, relative_humidity: 80, wind_from_direction: 340, wind_speed: wind } },
    ...(one !== undefined && { next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: one } } }), ...(six !== undefined && { next_6_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: six } } }) },
});
const answer = (steps) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [153.46, -30.12, 8] }, properties: { meta: { updated_at: '2026-03-02T01:15:59Z', units: { wind_speed: 'm/s', precipitation_amount: 'mm' } }, timeseries: steps } });
/** The same days, hour by hour from midnight: rain at noon, warmest at two, coldest at four. */
const hourly = (of) => answer(of.flatMap((d) => { const at = new Date(`${d.day}T00:00:00`).getTime(); return Array.from({ length: 24 }, (_, h) => step(at + h * HOUR, { one: h === 12 ? d.rain : 0, wind: d.wind / 3.6, warm: h === 14 ? d.max : h === 4 ? d.min : (d.max + d.min) / 2 })); }));
const BAY = { name: 'Corella Bay, New South Wales, Australia', lat: -30.123456, lon: 153.456789 };
const NEAR = { ...BAY, lat: -30.12, lon: 153.46 };
const town = (name, address, more = {}) => ({ place_id: 1, licence: 'Data © OpenStreetMap contributors', lat: String(BAY.lat), lon: String(BAY.lon), category: 'boundary', type: 'administrative', place_rank: 16, addresstype: 'town', name, display_name: name, address, ...more });
const BAYS = [town('Corella Bay', { town: 'Corella Bay', state: 'New South Wales', country: 'Australia', country_code: 'au' })];
/** The far end, made up: what it was asked, and what it says. `heads` and `status` are what comes with it. */
const far = (of, { towns = BAYS, status = 200, heads = {} } = {}) => {
  const asked = [];
  const f = { asked, status, heads, of: (who) => asked.filter((a) => a.url.startsWith(who)) };
  f.fetch = async (url, init) => {
    asked.push({ url, init, at: performance.now() });
    if (url.startsWith(W.WEATHER_PLACES)) return new Response(JSON.stringify(towns));
    const said = typeof of === 'function' ? await of(url) : of;
    return f.status === 200 ? new Response(JSON.stringify(hourly(said)), { headers: f.heads }) : new Response(f.status === 304 ? null : 'no', { status: f.status, headers: f.heads });
  };
  return f;
};
/** Long enough for what was begun to be asked, answered and kept. */
const settled = () => new Promise((r) => setTimeout(r, 150));
const yard = (more = '') => ({ 'Projects/Yard/Yard.md': `---\ntype: project\nstatus: active\n---\n# Yard\n\n${more}` });
/** A library with the weather on and the bay chosen, its forecast come. */
const withSky = async (notes, f) => {
  const l = await library(notes, { host: { fetch: f.fetch } });
  await l.call('weather:on', true);
  await l.call('weather:here', BAY);
  await l.found('weather');
  await settled();
  return l;
};
/** The clock moved on, for whoever reads it. */
const later = (t, ms) => t.mock.timers.enable({ apis: ['Date'], now: Date.now() + ms });

test('nothing is asked of anybody until it is turned on, a town chosen and an outside job coming up; then only the town goes', async () => {
  const f = far(days({ 2: { rain: 14 } }));
  const l = await library(yard('- [ ] Order the paint\n'), { host: { fetch: f.fetch } });
  try {
    assert.deepEqual(await l.found('weather'), []);
    await assert.rejects(l.call('weather:find', 'Corella Bay'), /Turn on/);
    await l.call('weather:here', BAY);
    await l.found('weather');
    assert.deepEqual(await l.call('weather:view'), { on: false, place: BAY.name, at: null, trouble: null, places: true });
    await l.call('weather:on', true);
    await l.found('weather');
    l.put('Projects/Yard/Yard.md', yard(`- [ ] Paint the fence 📅 ${iso(20)}\n- [ ] Paint the kitchen 📅 ${iso(2)}\n- [x] Paint the gate 📅 ${iso(2)}\n`)['Projects/Yard/Yard.md'], iso(0));
    await l.found('weather');
    await settled();
    assert.equal(f.asked.length, 0, 'no outside job in the coming days needs one');

    l.put('Projects/Yard/Yard.md', yard(`- [ ] Paint the fence 📅 ${iso(2)}\n`)['Projects/Yard/Yard.md'], iso(1));
    await l.found('weather');
    await settled();
    assert.equal(f.asked.length, 1);
    assert.deepEqual(await l.call('weather:find', '  Corella   Bay '), [NEAR]);
    assert.deepEqual(await l.call('weather:find', 'corella bay'), [NEAR]);
    for (let i = 0; i < 4; i++) await l.found('weather');
    await settled();
    assert.equal(f.asked.length, 2, 'one forecast does for hours, and a town found is remembered');
    const [sky, where] = f.asked.map((a) => new URL(a.url));
    assert.equal(sky.href, 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=-30.12&lon=153.46', 'two decimals, and no more');
    assert.equal(`${where.origin}${where.pathname}`, 'https://nominatim.openstreetmap.org/search');
    assert.deepEqual(Object.fromEntries(where.searchParams), { q: 'Corella Bay', format: 'jsonv2', addressdetails: '1', limit: '8' });
    for (const a of f.asked) {
      assert.ok(!/fence|yard|paint/i.test(a.url), 'nothing of the notes');
      assert.equal(a.init.body, undefined);
      assert.deepEqual(a.init.headers, { Accept: 'application/json', 'Accept-Language': 'en', 'User-Agent': 'Ironleaf/10.9.8 ironleaf.kaitiaki-it.com' });
    }

    assert.equal((await l.found('weather')).length, 1);
    await l.call('weather:on', false);
    assert.deepEqual(await l.found('weather'), [], 'off, it says nothing');
    await l.call('weather:on', true);
    assert.equal((await l.found('weather')).length, 1);
    await settled();
    assert.equal(f.asked.length, 2, 'off and on again is no reason to ask again');
  } finally { l.close(); }
});

test('a forecast that doesn’t come, or isn’t one, is nothing at all', async (t) => {
  let words = null;
  let tries = 0;
  const l = await library(yard(`- [ ] Paint the fence 📅 ${iso(2)}\n`), { host: { fetch: async () => { tries++; if (words === null) throw new Error('no line'); return new Response(words); } } });
  try {
    await l.call('weather:on', true);
    await l.call('weather:here', BAY);
    assert.ok(!(await l.call('noticed:all')).some((n) => n.by === 'weather'));
    await settled();
    assert.deepEqual(l.log.splice(0), ['Weather: Error: no line']);
    const v = await l.call('weather:view');
    assert.deepEqual([v.at, v.trouble], [null, 'MET Norway couldn’t be reached. It will be asked again later.']);
    await l.found('weather');
    await settled();
    assert.equal(tries, 1, 'left alone for a while');
    await assert.rejects(l.call('weather:find', 'Gannet Point'), /OpenStreetMap couldn’t be reached/);
    l.log.length = 0;
    for (words of ['<html>', '{}', '[]']) {
      later(t, HOUR);
      await l.found('weather');
      await settled();
      t.mock.timers.reset();
      assert.match((await l.call('weather:view')).trouble, /not a forecast|no days/);
      await l.call('weather:on', true);
    }
  } finally { l.close(); }
  for (const v of [null, 'x', [], { properties: null }, { properties: { timeseries: 'x' } }, answer([{ time: 'soon', data: {} }, { data: null }, 7])]) assert.deepEqual([W.readDays(v), W.readPlaces(v)], [[], []]);
});

test('MET Norway’s rules: never again before it says, nor within three hours, then only if there is a newer one', async (t) => {
  const soon = () => ({ Expires: new Date(Date.now() + HOUR / 2).toUTCString(), Date: new Date().toUTCString(), 'Last-Modified': 'Mon, 02 Mar 2026 03:45:08 GMT' });
  const f = far(days({ 2: { rain: 14 } }), { heads: soon() });
  const l = await withSky(yard(`- [ ] Paint the fence 📅 ${iso(2)}\n`), f);
  const look = async (ms) => { later(t, ms); await l.found('weather'); await settled(); const v = { ...(await l.call('weather:view')), said: (await l.found('weather')).length }; await settled(); t.mock.timers.reset(); return v; };
  try {
    const first = (await l.call('weather:view')).at;
    assert.equal(f.asked.length, 1);
    await look(2.9 * HOUR);
    assert.equal(f.asked.length, 1, 'it held for half an hour, and three are waited');
    f.status = 304;
    f.heads = { Expires: new Date(Date.now() + 9 * HOUR).toUTCString(), Date: new Date(Date.now() + 3.5 * HOUR).toUTCString() };
    const v = await look(3.5 * HOUR);
    assert.equal(f.asked.length, 2);
    assert.equal(f.asked[0].init.headers['If-Modified-Since'], undefined);
    assert.equal(f.asked[1].init.headers['If-Modified-Since'], 'Mon, 02 Mar 2026 03:45:08 GMT');
    assert.ok(v.at > first && !v.trouble, 'nothing newer: the one it has is still the newest');
    assert.equal(v.said, 1);
    await look(8.9 * HOUR);
    assert.equal(f.asked.length, 2, 'this one holds for five and a half');
    f.status = 200;
    f.heads = soon();
    await look(9.5 * HOUR);
    assert.equal(f.asked.length, 3);
    assert.equal(f.asked[2].init.headers['If-Modified-Since'], 'Mon, 02 Mar 2026 03:45:08 GMT');
  } finally { l.close(); }
});

for (const no of [403, 429]) test(`told no with a ${no}, it is left alone for a day, by the town or any other`, async (t) => {
  const f = far(days({ 2: { rain: 14 } }), { status: no });
  const l = await library(yard(`- [ ] Paint the fence 📅 ${iso(2)}\n`), { host: { fetch: f.fetch } });
  const look = async () => { await l.call('noticed:all'); await settled(); };
  try {
    await l.call('weather:on', true);
    await l.call('weather:here', BAY);
    await look();
    assert.match((await l.call('weather:view')).trouble, /asked again tomorrow/);
    f.status = 200;
    await l.call('weather:on', true);
    await l.call('weather:here', { name: 'Gannet Point', lat: -20, lon: 148 });
    await look();
    later(t, 23 * HOUR);
    await look();
    assert.equal(f.asked.length, 1);
    t.mock.timers.reset();
    later(t, 24.5 * HOUR);
    await look();
    assert.equal(f.asked.length, 2);
    assert.equal((await l.call('weather:view')).trouble, null);
  } finally { l.close(); }
});

test('towns are asked for one at a time, a second apart, and not at all once the release list says to stop', async () => {
  const f = far(days());
  let may = true;
  const l = await library(yard(), { host: { fetch: f.fetch, mayFindPlaces: async () => may } });
  try {
    await l.call('weather:on', true);
    await Promise.all([l.call('weather:find', 'Corella Bay'), l.call('weather:find', 'Gannet Point')]);
    assert.equal(f.asked.length, 2);
    assert.ok(f.asked[1].at - f.asked[0].at >= 990, `${f.asked[1].at - f.asked[0].at} ms`);
    may = false;
    assert.equal((await l.call('weather:view')).places, false);
    await assert.rejects(l.call('weather:find', 'Tern Creek'), /isn’t looking up towns/);
    assert.equal(f.asked.length, 2);
    // A position typed by hand needs nobody.
    const v = await l.call('weather:here', W.readSpot('-30.1234', '153.4567'));
    assert.deepEqual([v.place, v.places], ['30.12 south, 153.46 east', false]);
  } finally { l.close(); }
});

test('the towns found: only places, each told from the others of its name', () => {
  const inn = (state, county) => ({ town: 'Corella', ...(county && { county }), state, country: 'Australia' });
  const names = (...of) => W.readPlaces(of).map((p) => p.name);
  assert.deepEqual(names(town('Corella', inn('Queensland')), town('Corella', { city: 'Corella', country: 'Singapore' }, { category: 'place', type: 'city', addresstype: 'city' }), town('Corella', { state: 'Corella', country: 'Spain' }, { addresstype: 'state' }), town('Corella', inn('Victoria'), { category: 'railway', type: 'station', addresstype: 'railway' }), town('Corella Shire', inn('Victoria'), { addresstype: 'county' })),
    ['Corella, Queensland, Australia', 'Corella, Singapore']);
  assert.deepEqual(names(town('Corella', inn('Queensland', 'Tern Shire')), town('Corella', inn('Queensland', 'Gannet Shire')), town('Corella', inn('Queensland', 'Gannet Shire'))), ['Corella, Tern Shire, Queensland, Australia', 'Corella, Gannet Shire, Queensland, Australia']);
  assert.deepEqual(names(town('<b>Corella</b>', inn('Queensland')), town('Nowhere', inn('Queensland'), { lat: '200' }), town('Nowhere', inn('Queensland'), { lon: 'east' })), ['b Corella /b, Queensland, Australia']);
  assert.deepEqual(W.readPlaces([town('Corella', inn('Queensland'), { lat: '-41.2887953', lon: '174.7772114' })]).map((p) => [p.lat, p.lon]), [[-41.29, 174.78]]);
});

test('a position typed by hand, however a map writes it', () => {
  const is = (lat, lon) => { const p = W.readSpot(lat, lon); return p && [p.lat, p.lon]; };
  for (const [lat, lon] of [['-30.12', '153.46'], ['−30.1234', ' 153.4567 '], ['30.12 S', '153.46 E'], ['30.12° S', '153.46° E'], ['-30,12', '153,46'], ['-30.12, 153.46', ''], ['-30.12,153.46', ''], ['30.12° S 153.46° E', '']]) assert.deepEqual(is(lat, lon), [-30.12, 153.46], `${lat} | ${lon}`);
  for (const [lat, lon] of [['', ''], ['-30.12', ''], ['91', '10'], ['10', '181'], ['Corella', 'Bay'], ['153.46 E', '30.12 S'], ['1e2', '3']]) assert.equal(is(lat, lon), null, `${lat} | ${lon}`);
  assert.equal(W.readSpot('30.12 N', '153.46 W').name, '30.12 north, 153.46 west');
  assert.deepEqual([W.placeSaid('30.12 south, 153.46 east'), W.placeSaid(BAY.name), W.placeSaid('1770, Queensland, Australia')], ['the position you gave', 'Corella Bay', '1770']);
});

/** By the clock of another place. */
const inZone = (zone, fn) => { const was = process.env.TZ; process.env.TZ = zone; try { return fn(); } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; } };
const utc = (s) => Date.parse(`${s}:00Z`);

test('rain is added up by the local day, each hour once, where the hours give way to six at a time', () => inZone('Australia/Brisbane', () => {
  // Ten hours ahead. By the hour to 6 am UTC, with the six hours ahead said beside each; then six at a time.
  const steps = [];
  for (let at = utc('2026-03-01T14:00'); at < utc('2026-03-03T06:00'); at += HOUR) steps.push(step(at, { one: 0.5, six: 3 }));
  for (let at = utc('2026-03-03T06:00'); at < utc('2026-03-05T06:00'); at += 6 * HOUR) steps.push(step(at, { six: 6 }));
  steps.push(step(utc('2026-03-05T06:00')));
  const got = W.readDays(answer(steps));
  // The third is 16 hours by the hour, then 8 of an hour's millimetre each; the stretch over midnight is shared.
  assert.deepEqual(got.map((d) => [d.day, d.rain, !!d.part]), [['2026-03-02', 12, false], ['2026-03-03', 16, false], ['2026-03-04', 24, false]]);
  assert.deepEqual(W.readDays(answer(steps.toReversed())), got, 'in whatever order');
}));

test('a half-hour zone, and the days the clocks change, are whole days too', () => {
  const run = (zone, from, to, every) => inZone(zone, () => { const steps = []; for (let at = utc(from); at < utc(to); at += every * HOUR) steps.push(step(at, every === 1 ? { one: 1 } : { six: 6 })); return W.readDays(answer(steps)).map((d) => [d.day, d.rain, !!d.part]); });
  // Clocks go back on 5 April 2026 (25 hours) and forward on 4 October 2026 (23).
  for (const every of [1, 6]) {
    assert.deepEqual(run('Australia/Melbourne', '2026-04-03T12:00', '2026-04-06T18:00', every), [['2026-04-04', 24, false], ['2026-04-05', 25, false], ['2026-04-06', 24, false]].slice(0), `back, by ${every}`);
    assert.deepEqual(run('Australia/Melbourne', '2026-10-02T12:00', '2026-10-05T18:00', every), [['2026-10-03', 24, false], ['2026-10-04', 23, false], ['2026-10-05', 24, false]], `forward, by ${every}`);
  }
  assert.deepEqual(run('Australia/Darwin', '2026-03-01T12:00', '2026-03-03T18:00', 1), [['2026-03-02', 24, false], ['2026-03-03', 24, false]]);
});

test('a day the forecast only partly covers is not judged; today is what is left of it', () => inZone('Australia/Brisbane', () => {
  const steps = [];
  for (let at = utc('2026-03-01T23:00'); at < utc('2026-03-03T10:00'); at += HOUR) steps.push(step(at, { one: 1 }));
  assert.deepEqual(W.readDays(answer(steps)).map((d) => [d.day, d.rain, !!d.part]), [['2026-03-02', 15, true]], 'the third stops at eight in the evening');
  assert.equal(W.against('paint', W.readDays(answer(steps)), '2026-03-02'), '15 mm of rain still to come');
  assert.equal(W.against('paint', W.readDays(answer(steps)), '2026-03-03'), null);
  // An hour missing in the middle, and a day begun after the working day was over.
  assert.deepEqual(W.readDays(answer(steps.filter((_, i) => i !== 5))), []);
  assert.deepEqual(W.readDays(answer(steps.filter((s) => s.time >= '2026-03-02T08' && s.time < '2026-03-02T15'))), []);
  // Fine that day, with nothing known of the one after: not a day to paint, but one to dig.
  const of = [{ day: '2026-03-02', ...FINE, rain: 9 }, { day: '2026-03-03', ...FINE }];
  assert.equal(W.nearestDay('paint', of, '2026-03-02', '2026-03-02', null), null);
  assert.equal(W.nearestDay('dig', of, '2026-03-02', '2026-03-02', null)?.day, '2026-03-03');
}));

test('wind is in kilometres an hour, the strongest while people are at work', () => inZone('Australia/Brisbane', () => {
  const blow = { 3: 20, 7: 5, 13: 10, 17: 6, 18: 25 };
  const [d] = W.readDays(answer(Array.from({ length: 24 }, (_, h) => step(utc('2026-03-01T14:00') + h * HOUR, { one: 0, wind: blow[h] ?? 1 }))));
  assert.equal(Math.round(d.wind * 10) / 10, 36, '10 metres a second at one in the afternoon');
  assert.equal(W.against('roof', [d], d.day), 'wind of about 35 km/h');
  assert.equal(W.against('dig', [d], d.day), '');
}));

test('the town changed while a forecast is on its way: the old town’s is never kept for the new one', async () => {
  let free;
  const slow = new Promise((r) => (free = r));
  const f = far(async (url) => { if (url.includes('-30.12')) { await slow; return days({ 2: { rain: 40 } }); } return days(); });
  const l = await library(yard(`- [ ] Paint the fence 📅 ${iso(2)}\n`), { host: { fetch: f.fetch } });
  try {
    await l.call('weather:on', true);
    await l.call('weather:here', BAY);
    await l.found('weather');
    await settled();
    await l.call('weather:here', { name: 'Gannet Point', lat: -20, lon: 148 });
    free();
    await settled();
    assert.deepEqual(await l.found('weather'), []);
    await settled();
    assert.deepEqual(await l.found('weather'), []);
    assert.equal((await l.call('weather:view')).place, 'Gannet Point');
  } finally { l.close(); }
});

test('which jobs are outside, by their own words', () => {
  const is = (kind, ...said) => { for (const s of said) assert.equal(W.outsideKind(s, `- [ ] ${s}`), kind, s); };
  is('paint', 'Paint the fence', 'Sand and paint the weatherboards', 'Varnish the bench seats', 'Repaint the boat shed', 'Oil the deck');
  is('pour', 'Pour the slab', 'Form and pour the footings', 'Lay the path by the shed');
  is('roof', 'Clear the gutters', 'Fix the roof over the store', 'Take down the scaffold', 'Fit the skylight');
  is('dig', 'Dig the trench for the drain', 'Dig holes for the fence posts', 'Excavate the pond', 'Backfill behind the wall');
  is('plant', 'Plant the lemon trees', 'Plant out tomatoes', 'Mow the lawn', 'Prune the hedge', 'Lay the turf');
  is(null, 'Paint the kitchen', 'Paint the ceiling', 'Paint a sign for the garden', 'Choose the fence paint', 'Order concrete for the slab', 'Pour the wine', 'Lay out the path of the walk', 'Fix the roof rack', 'Dig out the receipts', 'Dig into the numbers',
    'Plant room inspection', 'Plant hire quote', 'Plant operators’ meeting', 'Plant the idea with Tom', 'Prune the mailing list', 'Get a quote to paint the fence', 'Install the solar panels quote', 'Roof inspection booked', 'Call about the gutters', 'Prime the pump', 'Paint samples for the deck');
  assert.equal(W.outsideKind('Set up the stalls', '- [ ] Set up the stalls #outside'), 'outside');
  assert.equal(W.outsideKind('Paint the trellis', '- [ ] Paint the trellis #outside'), 'paint');
  assert.equal(W.outsideKind('Set up the stalls', '- [ ] Set up the stalls #outsiders'), null);
});

test('a day suits by what the job needs', () => {
  const why = (kind, but, next) => W.against(kind, days({ 3: but, ...(next && { 4: next }) }), iso(3));
  assert.equal(why('paint', {}), '');
  assert.equal(why('paint', { rain: 14.2 }), '14 mm of rain');
  assert.equal(why('paint', { rain: 0.8 }), '', 'hardly any');
  assert.equal(why('paint', {}, { rain: 9.46 }), '9.5 mm of rain the day after, before it is dry');
  assert.equal(why('roof', { wind: 41.6 }), 'wind of about 40 km/h');
  assert.equal(why('dig', { wind: 41.6 }), '');
  assert.equal(why('dig', { rain: 3 }), '');
  assert.equal(why('pour', { max: 38.4 }), 'about 38 degrees');
  assert.equal(why('pour', { min: 1 }), 'a low of about 1 degree');
  assert.equal(why('plant', { rain: 6 }), '', 'a little rain is good for it');
  assert.equal(W.against('paint', days(), iso(30)), null, 'past the forecast');
  assert.equal(W.dayWeather({ day: iso(3), ...FINE, wind: 4 }), 'dry, about 22 degrees, hardly any wind');
});

test('several on a wet day move together to the nearest that suits, and stay as written otherwise', async () => {
  const f = far(days({ 2: { rain: 14 }, 3: { rain: 6 } }));
  const l = await withSky({
    ...yard(`- [ ] Paint the fence #home 📅 ${iso(2)} 09:00 ^f1\n- [ ] Pour the slab ⏳ ${iso(2)} 📅 ${iso(8)}\n- [ ] Order the gate 📅 ${iso(2)}\n- [x] Paint the gate 📅 ${iso(2)}\n- [ ] Mow the lawn 🔁 every week 📅 ${iso(2)}\n- [ ] Paint the deck 📅 ${iso(4)}\n`),
    'Projects/Later/Later.md': `---\ntype: project\nstatus: paused\n---\n# Later\n\n- [ ] Paint the shed 📅 ${iso(2)}\n`,
  }, f);
  try {
    const [n, ...more] = await l.found('weather');
    assert.equal(more.length, 0);
    assert.match(n.words, /^Two outside jobs are .+, with 14 mm of rain$/);
    assert.match(n.say, /“Paint the fence” and “Pour the slab”\..+suits both: dry, about 22 degrees, wind of about 15 km\/h\. Forecast from MET Norway for Corella Bay\.$/);
    const [put] = n.acts;
    assert.match(put.label, /^Move both$/);
    assert.deepEqual(put.changes.map((c) => c.next), [`- [ ] Paint the fence #home 📅 ${iso(4)} 09:00 ^f1`, `- [ ] Pour the slab ⏳ ${iso(4)} 📅 ${iso(8)}`]);
    assert.deepEqual(n.from.map((x) => x.line), [6, 7]);
  } finally { l.close(); }
});

test('never past the day it is due, before what it waits for, or a day earlier than it can start', async () => {
  const f = far(days({ 3: { rain: 20 }, 4: { rain: 20 } }));
  const at = async (line, front = 'status: active') => {
    const l = await withSky({ 'People/Dale Harbour.md': '---\ntype: person\n---\n# Dale Harbour\n', 'Projects/Yard/Yard.md': `---\ntype: project\n${front}\n---\n# Yard\n\n- [ ] Order the paint 🆔 tins\n${line}\n` }, f);
    try { return (await l.found('weather'))[0]; } finally { l.close(); }
  };
  const to = (n) => n.acts.find((a) => a.is === 'put')?.changes[0].next.match(/\d{4}-\d\d-\d\d/)[0];
  assert.equal(to(await at(`- [ ] Dig the trench 📅 ${iso(3)}`)), iso(2));
  assert.equal(to(await at(`- [ ] Dig the trench ⛔ tins 📅 ${iso(3)}`)), iso(5));
  assert.equal(to(await at(`- [ ] Dig the trench 🛫 ${iso(3)} 📅 ${iso(3)}`).then((n) => ({ acts: n.acts.map((a) => ({ ...a, changes: a.changes?.map((c) => ({ next: c.next.split('📅')[1] })) })) }))), iso(5));
  const stuck = await at(`- [ ] Dig the trench ⛔ tins 📅 ${iso(3)}`, `status: active\ndue: ${iso(4)}`);
  assert.equal(to(stuck), undefined);
  assert.match(stuck.say, /^No day before it is due suits it better\./);
  assert.deepEqual(stuck.acts.map((a) => a.is), ['not']);
  const his = await at(`- [ ] Dig the trench — Dale Harbour 📅 ${iso(3)}`);
  assert.match(his.say, /Dale Harbour would have to be told\./);
});
