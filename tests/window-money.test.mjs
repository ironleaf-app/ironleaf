// node --test tests/window-money.test.mjs — what is noticed about money and facts, in the real window: each one's press and
// its Undo, and a note that changes underneath.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow } from './window-kit.mjs';

/** A forecast made up here, wet in two days: the real one is never asked. */
const sky = [];
const forecast = async (url) => {
  sky.push(url);
  if (url.startsWith('https://nominatim.')) return new Response(JSON.stringify(['New South Wales', 'Tasmania'].map((state, i) => ({ category: 'boundary', type: 'administrative', addresstype: 'town', name: 'Corella Bay', lat: `${-30 - i}.004`, lon: '153.0012', address: { town: 'Corella Bay', state, country: 'Australia' } }))));
  const from = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  return new Response(JSON.stringify({ properties: { timeseries: Array.from({ length: 240 }, (_, h) => ({ time: new Date(from + h * 3_600_000).toISOString().replace('.000', ''), data: { instant: { details: { air_temperature: 20, wind_speed: 4 } }, next_1_hours: { details: { precipitation_amount: h === 60 ? 14 : 0 } } } })) } }));
};

/** News from the main side comes here with its next answer to anything. */
const poke = 'void window.nv.weather.view(), ';
const at = new Date();
const iso = (n) => { const d = new Date(at.getFullYear(), at.getMonth(), at.getDate() + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const long = (n) => { const d = new Date(`${iso(n)}T12:00:00`); return `${d.getDate()} ${d.toLocaleDateString('en-AU', { month: 'long' })} ${d.getFullYear()}`; };
const FRONT = '.d-sheet[data-front]';
const table = (head, rows) => `${[head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`;
const text = (rel) => readFileSync(path.join(w.h.vaultDir, rel), 'utf8');
const front = () => w.ev(`document.querySelector('${FRONT}').innerText`);
let w;
before(async () => {
  w = await openWindow({
    clock: '09:30',
    forecast,
    prefs: { modules: { house: { on: true } } },
    notes: (dir) => {
      const put = (rel, words) => { mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); writeFileSync(path.join(dir, rel), words); };
      put('Home/Meter.md', `# Meter\n\n${table(['Month', 'Power'], [['January', '118'], ['February', '122'], ['March', '1,200'], ['April', '119'], ['May', '121'], ['June', '120']])}`);
      put('Projects/Old kitchen fit-out/Old kitchen fit-out.md', `---\ntype: project\nstatus: done\nstarted: ${iso(-100)}\ndue: ${iso(-60)}\ncost: $9,150\n---\n# Old kitchen fit-out\n\n- [x] Fit the lamps [spent:: 3h] ✅ ${iso(-51)}\n`);
      put('Projects/New kitchen fit-out/New kitchen fit-out.md', '---\ntype: project\nstatus: idea\n---\n# New kitchen fit-out\n\nA kitchen for the surf club.\n');
      put('Projects/New kitchen fit-out/Paint.md', `# Paint\n\n${table(['What', 'Litres', 'Rate', 'Cost'], [['Deck paint', 40, '$12', '$480'], ['Primer', 10, '$9', '$90'], ['Total', '', '', '$570']])}`);
      put('Projects/New kitchen fit-out/Order.md', '# Order\n\nThe deck paint is $12 a litre. Ask for forty.\n');
      put('Money/Mooring.md', `---\ntype: bill\namount: 484\ncycle: Monthly\nstatus: Active\nsupplier: "[[Dale Harbour]]"\n---\n# Mooring\n\n## Price history\n\n${table(['Date', 'Amount', 'Note'], [[iso(-760), 400, ''], [iso(-395), 440, ''], [iso(-30), 484, '']])}`);
      put('Home/House/Maintenance/Clean the gutters.md', '---\ntype: upkeep\nevery: Yearly\nstatus: Active\n---\n# Clean the gutters\n');
      put('Places/Town hall.md', '# Town hall\n\nHire is $45 an hour.\n\n- Phone: 02 5550 0144\n');
      const old = new Date(at.getTime() - 420 * 864e5);
      utimesSync(path.join(dir, 'Places/Town hall.md'), old, old);
      put('Me/Sky.md', `# Sky\n\nFree trial of Star Charts until ${long(4)}, then $14 a month.\n`);
      put('Projects/Jetty/Jetty.md', `---\ntype: project\nstatus: active\n---\n# Jetty\n\n- [ ] Paint the boat shed 📅 ${iso(2)}\n- [ ] Dig the trench for the drain ⏳ ${iso(2)}\n`);
      put(`Journal/${iso(-20)}.md`, '# A day\n\nLent the ladder to Tom Bell.\n\nChanged the furnace filter, 20x25x1 from the hardware shop, $32.\n');
      put('Projects/Late slip/Late slip.md', `---\ntype: project\nstatus: active\nstarted: ${iso(-60)}\ndue: ${iso(-15)}\n---\n# Late slip\n\n- Scaffold: $420 a week\n- Digger: $100 a week\n\n- [ ] Pour it 📅 ${iso(5)}\n`);
    },
  });
  await w.size(1920, 1100);
}, { timeout: 200000 });
after(() => w?.close());

test('a number that looks wrong is put right with a press, and Undo puts it back', async () => {
  await w.go('Meter', 600);
  await w.until(`/1,200 in March, where every other month is about 120/.test(document.querySelector('${FRONT}').innerText)`, 'the question');
  await w.press(`${FRONT} button`, /^\s*Make it 120$/);
  await w.until(`!/1,200/.test(document.querySelector('${FRONT}').innerText)`, 'the figure put right');
  assert.match(text('Home/Meter.md'), /\| March \| 120 \|/);
  await w.press('button', /^\s*Undo$/);
  await w.until(`/where every other month/.test(document.querySelector('${FRONT}').innerText)`, 'the question back');
  assert.match(text('Home/Meter.md'), /\| March \| 1,200 \|/);
  // "It is right" puts it away for good.
  await w.press(`${FRONT} button`, /^\s*It is right$/);
  await w.until(`!/where every other month/.test(document.querySelector('${FRONT}').innerText)`, 'the question gone');
});

test('a project being thought about says what the last one like it took, from its page and from its menu', async () => {
  await w.go('New kitchen fit-out', 600);
  await w.until(`/“Old kitchen fit-out” took 7 weeks/.test(document.querySelector('${FRONT}').innerText)`, 'what it took');
  await w.press(`${FRONT} button`, /See what they took/);
  await w.until(`/\\$9,150/.test(document.querySelector('.d-slip')?.innerText)`, 'the slip');
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-slip')`, 'the slip gone');
});

test('a bill that crept up is on Today once, with a letter asking for the old price', async () => {
  await w.go('Today', 1500);
  await w.until(`/Mooring has gone up twice/.test(document.querySelector('${FRONT}').innerText)`, 'the bill');
  assert.doesNotMatch(await front(), /Mooring went up/, 'and not a second time by the brief');
  await w.press(`${FRONT} button`, /See how it went/);
  await w.press('.d-slip button', /Ask for the old price/);
  await w.until(`/put it back to \\$440/.test(document.querySelector('.d-slip textarea')?.value)`, 'the letter');
  await w.key('Escape');
});

test('a trial is stopped in time: a job for the day before, and then it is not said again', async () => {
  await w.go('Today', 600);
  await w.until(`/The free trial of Star Charts ends/.test(document.querySelector('${FRONT}').innerText)`, 'the trial');
  await w.press(`${FRONT} button`, /Remind me to stop it/);
  await w.until(`!/The free trial of Star Charts ends/.test(document.querySelector('${FRONT}').innerText)`, 'the trial in hand');
});

test('where the ladder is comes first in the line and in Find, and a line saying it came back wins', async () => {
  await w.key('Control+k');
  await w.type('where is the ladder');
  await w.until(`/Last seen\\s*Ladder, with Tom Bell/.test(document.querySelector('.d-found-row')?.innerText)`, 'the answer first');
  writeFileSync(path.join(w.h.vaultDir, `Journal/${iso(-1)}.md`), '# A day\n\nTom brought the ladder back.\n');
  await w.h.services.rescan(`Journal/${iso(-1)}.md`);
  await w.ev(`window.__nvVaultChanged(['Journal/${iso(-1)}.md'])`);
  await w.until(`/Ladder, back/.test(document.querySelector('.d-found-row')?.innerText)`, 'the later line');
  await w.key('Enter');
  await w.until(`/Tom brought the ladder back/.test(document.querySelector('${FRONT}').innerText)`, 'the line opened');
});

test('a page typed by its whole name opens, though a thing of that name was lent', async () => {
  writeFileSync(path.join(w.h.vaultDir, `Journal/${iso(-2)}.md`), '# A day\n\nLent the map to Dana Pike.\n');
  await w.h.services.rescan(`Journal/${iso(-2)}.md`);
  await w.ev(`window.__nvVaultChanged(['Journal/${iso(-2)}.md'])`);
  await w.key('Control+k');
  await w.type('map');
  await w.until(`/Last seen\\s*Map, with Dana Pike/.test([...document.querySelectorAll('.d-found-row')][1]?.innerText)`, 'where it was last seen, second');
  await w.key('Enter');
  await w.until(`document.querySelector('${FRONT} h1')?.innerText.trim().startsWith('Map')`, 'the Map');
});

test('a rate changed in a note brings the sums worked out from it and what still says the old one, with one press and one Undo', async () => {
  const [plan, letter] = ['Projects/New kitchen fit-out/Paint.md', 'Projects/New kitchen fit-out/Order.md'];
  const was = [text(plan), text(letter)];
  await w.go('Paint', 800);
  // As typing it does: the note saved with the new rate in it.
  await w.ev(`window.nv.notes.write(${JSON.stringify(plan)}, ${JSON.stringify(was[0].replace('| 40 | $12 |', '| 40 | $14 |'))})`);
  await w.until(`/still say/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'the message');
  assert.match(await w.ev(`document.querySelector('.d-toast').innerText`), /‘Deck paint’ is now \$14\. 1 other place still says \$12, and 2 sums were worked out from it\./);
  await w.press('.d-toast button', /See them/);
  await w.until(`/Sums worked out from it/.test(document.querySelector('.x-carry')?.innerText)`, 'the slip');
  assert.match(await w.ev(`document.querySelector('.x-carry').innerText`), /The old figure, said elsewhere/);
  await w.press('.x-carry button', /Change 3 places/);
  await w.until(`/Changed in 3 places/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'said so');
  assert.match(text(plan), /\$14 \| \$560 \|[\s\S]*Total \|\s+\|\s+\| \$650/);
  assert.match(text(letter), /deck paint is \$14 a litre/);
  await w.press('.d-toast button', /^\s*Undo$/);
  await w.until(`!/Changed in 3 places/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'undone');
  assert.equal(text(letter), was[1]);
  assert.match(text(plan), /\$14 \| \$480/);
});

test('a late project says what a week costs, and one left out changes the sum', async () => {
  await w.go('Late slip', 900);
  await w.until(`/Each week late costs about \\$520/.test(document.querySelector('${FRONT}').innerText)`, 'the cost');
  await w.press(`${FRONT} button`, /See what it is/);
  await w.until(`/Digger/.test(document.querySelector('.mo-delay')?.innerText)`, 'the slip');
  await w.ev(`document.querySelectorAll('.mo-delay .d-tick')[0].click()`);
  await w.until(`/costs about \\$(?:420|100)\\b/.test(document.querySelector('.d-slip').innerText)`, 'the sum without it');
  await w.ev(`document.querySelectorAll('.mo-delay .d-tick')[0].click()`);
  await w.key('Escape');
  await w.until(`!document.querySelector('.d-slip')`, 'the slip gone');
});

test('House shows what was done, from a line in a day’s note, and “Again” puts it on the list with its part', async () => {
  await w.go('House', 900);
  await w.until(`/What was done/.test(document.querySelector('${FRONT}').innerText)`, 'the diary');
  assert.match(await front(), /Changed the furnace filter/);
  assert.match(await front(), /20x25x1/);
  await w.press(`${FRONT} [role="button"], ${FRONT} button`, /^\s*Again$/);
  await w.until(`/On your list/.test(document.querySelector('${FRONT}').innerText)`, 'on the list');
  await w.until(`/Added to your tasks/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'said so');
  await w.press('.d-toast button', /^\s*Undo$/);
  await w.until(`!/Added to your tasks/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'undone');
});

test('a note nobody has touched for a year is put right in its slip, or marked as still true, each with one Undo', async () => {
  const rel = 'Places/Town hall.md';
  const was = text(rel);
  await w.go('Town hall', 900);
  await w.until(`/Still true\\?/.test(document.querySelector('${FRONT}').innerText)`, 'the question');
  assert.match(await front(), /Nothing here has changed since/);
  await w.press(`${FRONT} .x-said button`, /^\s*Still true$/);
  await w.until(`/Checked/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'said so');
  assert.match(text(rel), new RegExp(`checked: ${iso(0)}`));
  await w.press('.d-toast button', /^\s*Undo$/);
  await w.until(`!/Checked\\. Ironleaf/.test(document.querySelector('.d-toast')?.innerText ?? '')`, 'undone');
  assert.equal(text(rel), was);
});

test('nothing went wrong on the way', async () => assert.deepEqual(await w.errors(), []));

test('weather: nothing is asked for until it is turned on; then two wet jobs move together, and one Undo puts both back', async () => {
  const jetty = () => text('Projects/Jetty/Jetty.md');
  const was = jetty();
  assert.equal(sky.length, 0);
  await w.go('Weather for outside jobs', 900);
  await w.until(`document.querySelector('${FRONT} [data-setting="Weather for outside jobs"]')`, 'its setting');
  assert.match(await front(), /Off, nothing is sent anywhere\./);
  await w.press('[data-setting="Weather for outside jobs"] [role=switch]');
  await w.until(`document.querySelector('${FRONT} .mo-town')`, 'the town');
  assert.equal(sky.length, 0, 'on, with no town');
  await w.press('.mo-town input');
  await w.type('Corella Bay');
  await w.key('Enter');
  await w.until(`document.querySelectorAll('.mo-towns button').length === 2`, 'both towns');
  await w.press('.mo-towns button', /Tasmania/);
  await w.until(`(${poke}/Corella Bay, Tasmania, Australia\\. Forecast from MET Norway, read/.test(document.querySelector('${FRONT}').innerText))`, 'the town kept, and its forecast come');
  assert.equal(sky.length, 2);
  assert.match(sky[1], /^https:\/\/api\.met\.no\/.*\?lat=-31&lon=153$/);

  await w.go('Today', 600);
  await w.until(`/Two outside jobs are .+, with 14 mm of rain/.test(document.querySelector('${FRONT}').innerText)`, 'what the weather does', 15000);
  await w.press(`${FRONT} button`, /^Move both$/);
  await w.until(`/Two jobs moved/.test(document.body.innerText)`, 'said');
  for (let i = 0; i < 60 && jetty() === was; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(jetty(), was.replaceAll(iso(2), iso(3)));
  await w.press('button', /^Undo$/);
  for (let i = 0; i < 60 && jetty() !== was; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(jetty(), was);
  assert.equal(sky.length, 2, 'and the forecast was asked for once');
});

test('a town nobody can look up is given by where it is, and what isn’t a position is said', async () => {
  await w.go('Weather for outside jobs', 900);
  await w.press('.mo-other', /latitude and longitude/);
  await w.until(`document.querySelector('${FRONT} .mo-spot')`, 'both fields');
  await w.press('.mo-spot input');
  await w.type('Corella');
  await w.key('Enter');
  await w.until(`/Latitude is a number/.test(document.querySelector('${FRONT} .mo-spot').innerText)`, 'what is wrong');
  await w.ev(`document.querySelector('${FRONT} .mo-spot input').select()`);
  await w.type('-30.1234, 153.4567');
  await w.key('Enter');
  await w.until(`(${poke}/30\\.12 south, 153\\.46 east\\. Forecast from MET Norway, read/.test(document.querySelector('${FRONT}').innerText))`, 'the position kept');
  assert.match(sky.at(-1), /\?lat=-30\.12&lon=153\.46$/);
  assert.equal(sky.filter((u) => u.includes('nominatim')).length, 1);
});
