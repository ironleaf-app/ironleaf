// node --test tests/review-31.test.mjs — the 3.1 outside review (9 Dec 2026), each finding that held up pinned here:
// web reads only on the open web (each redirect checked, the host looked up, the body read only so far), calendar
// links added from the window as web addresses only, the saved list read once for every caller, a private calendar
// address never in the log, time spent past a day kept, Someday's indent kept, years-old daily repeats still shown,
// quoted ICS parameters and escaped backslashes read, og:title with an apostrophe, $10 in a replacement, and a find
// and replace that leaves alone a note changed since its preview. The second (renderer) review's findings: "M#".
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-review31-'));
const M = {};
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const files = { j: 'src/main/replace-job.ts', run: 'src/main/replace-runner.ts', w: 'src/main/web-read.ts', i: 'src/shared/ics.ts', c: 'src/main/ics-calendars.ts', t: 'src/shared/task-plan.ts', r: 'src/shared/vault-replace.ts', p: 'src/renderer/src/lib/projectLook.ts' };
  for (const [name, file] of Object.entries(files)) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', external: [/^node:/], output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
    M[name] = await import(pathToFileURL(path.join(work, `${name}.mjs`)).href);
  }
  // The find and replace worker, built as tools/build-replace-worker.mjs builds it.
  await build({ input: path.join(root, 'src/main/replace-worker.ts'), platform: 'node', external: [/^node:/], output: { file: path.join(work, 'replace-worker.cjs'), format: 'cjs' }, logLevel: 'silent' });
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

// Every name is on the open web unless it says otherwise; nothing here asks the real DNS.
const lookup = async (host) => (host.endsWith('.inside.test') ? ['10.0.0.5'] : host.endsWith('.loop.test') ? ['::ffff:127.0.0.1'] : ['203.0.113.5']);
const html = (body, type = 'text/html; charset=utf-8') => ({ ok: true, status: 200, headers: new Headers({ 'content-type': type }), text: async () => body });
const moved = (to) => ({ ok: false, status: 302, headers: new Headers({ location: to }), text: async () => '' });
const ICS = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Work', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Stand-up', 'DTSTART:20261209T000000Z', 'DTEND:20261209T001500Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');

test('#2 a pasted link’s title: every redirect checked before it is followed, never this PC or a local network', async () => {
  const asked = [];
  const fake = (answers) => async (url, init) => {
    asked.push({ url, init });
    return answers[url] ?? html('<title>none</title>');
  };
  asked.length = 0;
  assert.equal(await M.w.pageTitle('https://attacker.example/r', fake({ 'https://attacker.example/r': moved('http://127.0.0.1:8080/shutdown') }), 4000, lookup), '');
  assert.deepEqual(asked.map((a) => a.url), ['https://attacker.example/r'], 'the private address is never asked');
  assert.equal(asked[0].init.redirect, 'manual');
  assert.equal(asked[0].init.credentials, 'omit');
  asked.length = 0;
  assert.equal(await M.w.pageTitle('https://a.example/', fake({ 'https://a.example/': moved('/b'), 'https://a.example/b': html('<title>Moved here</title>') }), 4000, lookup), 'Moved here', 'a redirect on the open web is followed');
  asked.length = 0;
  assert.equal(await M.w.pageTitle('https://a.example/', fake({ 'https://a.example/': moved('http://cal.inside.test/') }), 4000, lookup), '', 'a name that looks up to a local network is refused');
  assert.equal(asked.length, 1);
  asked.length = 0;
  assert.equal(await M.w.pageTitle('https://x.loop.test/', fake({}), 4000, lookup), '');
  assert.equal(asked.length, 0, 'a name that looks up to this PC is never asked');
  asked.length = 0;
  const loop = async (url) => (asked.push({ url }), moved(`${url}x`));
  assert.equal(await M.w.pageTitle('https://a.example/', loop, 4000, lookup), '');
  assert.ok(asked.length <= 6, 'at most five redirects');
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.9', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'fe80::1', 'fd12::1', '[::1]']) assert.equal(M.w.privateIp(ip), true, ip);
  for (const ip of ['203.0.113.5', '198.51.100.7', '2001:db8::1']) assert.equal(M.w.privateIp(ip), false, ip);
});

test('#3 a body is read only as far as the cap, the rest never downloaded', async () => {
  let pulled = 0;
  const endless = () =>
    new ReadableStream({
      pull(c) {
        if (pulled >= 16_000_000) return c.close();
        pulled += 65_536;
        c.enqueue(new TextEncoder().encode(pulled === 65_536 ? `<title>Big</title>${' '.repeat(65_518)}` : ' '.repeat(65_536)));
      },
    });
  const big = async () => new Response(endless(), { status: 200, headers: { 'content-type': 'text/html' } });
  assert.equal(await M.w.pageTitle('https://big.example/', big, 4000, lookup), 'Big');
  assert.ok(pulled < 1_000_000, `read ${pulled} bytes, not the whole answer`);
  const r = await M.w.readCapped(new Response('abcdef'), 4);
  assert.deepEqual(r, { text: 'abcd', cut: true });
  assert.deepEqual(await M.w.readCapped(new Response('abcd'), 4), { text: 'abcd', cut: false });
});

test('#1 calendar links: only the open web, every redirect checked, files only through the file picker', async () => {
  const dir = path.join(work, 'ics1');
  const asked = [];
  const fake = async (url) => (asked.push(url), url === 'https://cal.example/r.ics' ? moved('http://169.254.169.254/latest/meta-data/') : { ok: true, status: 200, text: async () => ICS });
  const store = new M.c.IcsCalendars(path.join(dir, 'ics-calendars.json'), fake, undefined, lookup);
  // 3.1 (9 Dec 2026): a calendar the person types on their own network is allowed now (round 2, below); link-local
  // addresses and file paths from the window stay refused.
  for (const bad of ['http://169.254.169.254/latest/x.ics', 'http://[fe80::1]/x.ics', '/etc/some.ics', '../../../Users/alice/private.ics']) await assert.rejects(store.add(bad, ''), undefined, bad);
  assert.equal(asked.length, 0, 'nothing was asked of a link-local address or a file');
  const views = await store.add('https://cal.example/r.ics', '');
  assert.deepEqual(asked, ['https://cal.example/r.ics'], 'the redirect to a private address is not followed');
  assert.ok(views[0].problem);
  assert.equal((await store.between('2026-12-09', '2026-12-09')).length, 0);
  const file = path.join(dir, 'mine.ics');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, ICS);
  const withFile = await store.add(file, 'Mine', 'file');
  assert.equal(withFile.find((v) => v.kind === 'file')?.events, 1, 'a file the picker chose is read');
  const app = read('src/main/app.ts');
  assert.ok(app.includes("icsCalendars.add(address, name, 'link')"), 'ics:add takes web addresses only');
  assert.ok(app.includes("replace(/\\.ics$/i, ''), 'file')"), 'ics:add-file passes the picked file');
});

test('#4 the saved calendars are read once for every caller: none sees, or saves over, an empty list', async () => {
  const dir = path.join(work, 'ics4');
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'ics-calendars.json');
  writeFileSync(file, JSON.stringify([{ id: 'a', name: 'A', address: 'https://a.example/a.ics', on: true }, { id: 'b', name: 'B', address: 'https://b.example/b.ics', on: true }]));
  const store = new M.c.IcsCalendars(file, async () => ({ ok: true, status: 200, text: async () => ICS }), undefined, lookup);
  const [has] = await Promise.all([store.has(), store.add('https://c.example/c.ics', 'C')]);
  assert.equal(has, true);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).length, 3, 'both saved calendars kept beside the new one');
});

test('#7 a calendar’s private address never reaches the log; a webcal link that doesn’t read is refused', async () => {
  assert.equal(M.i.cleanIcsAddress('webcal://calendar.google.com /ical/private-SECRET_TOKEN/basic.ics'), null);
  assert.equal(M.i.cleanIcsAddress('webcal://'), null);
  const logged = [];
  const fake = async (url) => {
    throw new Error(`Failed to parse URL from ${url}`);
  };
  const store = new M.c.IcsCalendars(path.join(work, 'ics7', 'ics-calendars.json'), fake, (m) => logged.push(m), lookup);
  await store.add('https://calendar.example/ical/private-SECRET_TOKEN/basic.ics', '');
  assert.ok(logged.length, 'the failure is logged');
  assert.ok(!logged.join('\n').includes('SECRET_TOKEN'), logged.join('\n'));
  assert.match(logged.join('\n'), /calendar\.example/);
  assert.ok(!M.c.redact('ENOENT: no such file, open \'/home/me/private/work.ics\'', { kind: 'file', address: '/home/me/private/work.ics' }).includes('/home/me'));
});

test('#5 time spent adds up past a day, and a length is still at most a day', () => {
  assert.equal(M.t.addSpent('- [ ] Site redesign [spent:: 24h]', 30), '- [ ] Site redesign [spent:: 24h30m]');
  assert.equal(M.t.addSpent('- [ ] Site redesign [spent:: 24h30m]', 15), '- [ ] Site redesign [spent:: 24h45m]');
  assert.equal(M.t.readSpent('[spent:: 40h]'), 2400);
  assert.equal(M.t.readLength('Plan ⏱ 30h'), null);
});

test('#8 taking Someday off keeps a subtask’s indent', () => {
  assert.equal(M.t.setSomeday('    - [ ] Subtask #someday', false), '    - [ ] Subtask');
  assert.equal(M.t.setSomeday('\t- [ ] Sub  #someday  later', false), '\t- [ ] Sub later');
});

test('#9 a daily repeat that began years ago still shows today', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:old', 'SUMMARY:Old daily', 'DTSTART:20170101T090000Z', 'DTEND:20170101T091500Z', 'RRULE:FREQ=DAILY', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:oldw', 'SUMMARY:Old weekly', 'DTSTART:19500104T090000Z', 'DTEND:19500104T091500Z', 'RRULE:FREQ=WEEKLY', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const got = M.i.icsEventsBetween(M.i.parseIcs(ics).events, '2026-12-09', '2026-12-09', 'Work');
  assert.deepEqual(got.map((e) => e.title), ['Old daily', 'Old weekly'], 'both fall on a Wednesday');
  assert.equal(M.i.icsEventsBetween(M.i.parseIcs(ics).events, '2026-12-01', '2026-12-31', 'Work').filter((e) => e.title === 'Old weekly').length, 5, 'every Wednesday of December');
});

test('#10 quoted parameters with : and ;, and an escaped backslash before n', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:q', 'SUMMARY;ALTREP="https://example.com/agenda;x=1":Team Sync', 'LOCATION:C:\\\\notes\\, room 2', 'DESCRIPTION:one\\ntwo', 'DTSTART:20261209T090000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const [e] = M.i.parseIcs(ics).events;
  assert.equal(e.summary, 'Team Sync');
  assert.equal(e.location, 'C:\\notes, room 2');
  assert.equal(e.description, 'one\ntwo');
});

test('#11 og:title with an apostrophe or quotes inside', () => {
  assert.equal(M.w.titleOfHtml(`<meta property="og:title" content="Alice's Notes">`), "Alice's Notes");
  assert.equal(M.w.titleOfHtml(`<meta property='og:title' content='The "best" one'>`), 'The "best" one');
});

test('#12 $10 with one group is group 1 then a 0, as String.replace has it', () => {
  const q = { find: '(\\w+)', replace: '$10', regex: true, matchCase: false, wholeWord: false, folder: '' };
  assert.equal(M.r.replaceInNote('item', q, 'all'), 'item'.replace(/(\w+)/, '$10'));
  assert.equal(M.r.replaceInNote('item', { ...q, replace: '$1-$2' }, 'all'), 'item-$2');
});

test('#6 replace: a note changed since the preview is left alone, and the count is what really changed', () => {
  const app = read('src/main/app.ts');
  const apply = app.slice(app.indexOf("handle('replace:apply'"), app.indexOf("handle('replace:undo'"));
  assert.ok(app.includes('version: textVersion(seen.get(f.path)'), 'the preview gives each note’s version');
  assert.match(apply, /typeof r\.version !== 'string'/, 'picks carry the version back');
  // 3.1 (9 Dec 2026): round 2 works the changes out in the replace worker, so the check reads as one line.
  assert.match(apply, /if \(textVersion\(before\) !== version\) missed\+\+;/, 'a changed note is left alone and said');
  assert.match(apply, /changes \+= real;/);
  assert.match(read('src/renderer/src/components/FindReplacePanel.tsx'), /version: f\.version/);
});

test('M#1 Replace applies the query its preview was made from, never words typed since', () => {
  const panel = read('src/renderer/src/components/FindReplacePanel.tsx');
  assert.match(panel, /setShownQ\(q\)/);
  assert.match(panel, /\.apply\(shownQ, picks\)/);
});

test('M#3 a pattern that repeats a repeat is refused, and a slow preview stops and says so', () => {
  const q = (find) => ({ find, replace: '', regex: true, matchCase: false, wholeWord: false, folder: '' });
  for (const bad of ['(a+)+$', '(.*a){20}', '(x*)*', '((ab)+)+', '(\\w+\\s?)*end']) assert.equal(typeof M.r.compileFind(q(bad)), 'string', bad);
  for (const ok of ['(\\w+)\\s+(\\d+)', 'a+b*', '(ab)+', '[(+]+', '\\(a+\\)+', '(a+)?', '(a){1}']) assert.ok(M.r.compileFind(q(ok)) instanceof RegExp, ok);
  const notes = Array.from({ length: 50 }, (_, i) => ({ path: `n${i}.md`, title: `n${i}`, text: 'abc' }));
  assert.equal(M.r.previewReplace(notes, q('b'), undefined, -1).error, M.r.TOO_SLOW);
  assert.equal(M.r.previewReplace(notes, q('b')).total, 50);
});

test('M#4 a repeating task’s tick taken back in the editor or Reading takes its next one away again', () => {
  const back = M.t.untickRepeatingIn(['- [ ] Pay rent 🔁 every month 📅 2027-01-01', '- [x] Pay rent 🔁 every month 📅 2026-12-01 ✅ 2026-12-09'], 1);
  assert.deepEqual(back.lines, ['- [ ] Pay rent 🔁 every month 📅 2026-12-01']);
  const setup = read('src/renderer/src/editor/setup.ts');
  assert.match(setup, /untickRepeatingIn\(\[above\.text, line\.text\], 1\)/);
  assert.match(read('src/renderer/src/views/NoteView.tsx'), /untickRepeatingIn\(lines, line\)/);
});

test('M#6 How long and Start focus are off on a reminder, as the other plan items are', () => {
  const plan = read('src/renderer/src/components/tasks/TaskPlan.tsx');
  assert.ok(!plan.includes('disabled: !canEdit || !!t.done,'), 'every plan item uses off (no reminders)');
});

test('M#7 an impossible due day reads as none', () => {
  assert.equal(M.p.readDate('2026-13-99'), null);
  assert.equal(M.p.readDate('2026-02-30'), null);
  assert.equal(M.p.readDate('31 Feb 2026'), null);
  assert.equal(M.p.readDate('2026-12-09'), new Date(2026, 11, 9).getTime());
  assert.equal(M.p.readDate('9 Dec 2026'), new Date(2026, 11, 9).getTime());
});

test('M#9 an ICS time that isn’t real, or a repeat that overflows, shows nothing rather than junk', () => {
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:bad', 'SUMMARY:Bad day', 'DTSTART:20261345T090000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:huge', 'SUMMARY:Huge', 'DTSTART:20261209T090000Z', 'RRULE:FREQ=DAILY;INTERVAL=999999999999999999', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const evs = M.i.icsEventsBetween(M.i.parseIcs(ics).events, '2026-01-01', '2027-12-31', 'Work');
  assert.deepEqual(evs.map((e) => e.title), ['Huge'], 'the impossible day is dropped; the overflowing repeat shows its first only');
});

// ── Round 2 (9 Dec 2026): calendars on the person's own network, matching in a worker, the checked address pinned ──

test('R2 a calendar the person types on their own network is read there, and only there', async () => {
  const dir = path.join(work, 'r2-local');
  const asked = [];
  const answers = {
    'http://192.168.1.4/cal.ics': { ok: true, status: 200, text: async () => ICS },
    'http://192.168.1.4/moved.ics': moved('/cal.ics'),
    'http://192.168.1.4/away.ics': moved('http://192.168.1.9/cal.ics'),
    'http://192.168.1.4/out.ics': moved('https://cal.example/x.ics'),
    'https://nas.inside.test/cal.ics': { ok: true, status: 200, text: async () => ICS },
  };
  const fake = async (url) => (asked.push(url), answers[url] ?? { ok: true, status: 200, text: async () => ICS });
  const file = path.join(dir, 'ics-calendars.json');
  const store = new M.c.IcsCalendars(file, fake, undefined, lookup);
  let views = await store.add('http://192.168.1.4/cal.ics', 'Home');
  assert.equal(views[0].local, true, 'kept as on the person’s own network');
  assert.equal(views[0].events, 1, 'and read there');
  views = await store.add('https://nas.inside.test/cal.ics', 'NAS');
  assert.equal(views.find((v) => v.name === 'NAS').local, true, 'a name that looks up to a local network is local too');
  views = await store.add('http://192.168.1.4/moved.ics', 'Moved');
  assert.equal(views.find((v) => v.name === 'Moved').events, 1, 'a redirect within the same host is followed');
  asked.length = 0;
  views = await store.add('http://192.168.1.4/away.ics', 'Away');
  assert.ok(views.find((v) => v.name === 'Away').problem, 'a redirect to another host is refused');
  views = await store.add('http://192.168.1.4/out.ics', 'Out');
  assert.ok(views.find((v) => v.name === 'Out').problem);
  assert.deepEqual(asked, ['http://192.168.1.4/away.ics', 'http://192.168.1.4/out.ics'], 'neither other host is asked');
  const again = new M.c.IcsCalendars(file, fake, undefined, lookup);
  assert.equal((await again.views()).find((v) => v.name === 'Home').local, true, 'kept as local when read back');
  // A public calendar still can't be sent into a private one; titles and the assistant's reads stay on the open web.
  const pub = new M.c.IcsCalendars(path.join(dir, 'pub.json'), async (url) => (url === 'https://cal.example/p.ics' ? moved('http://192.168.1.4/cal.ics') : { ok: true, status: 200, text: async () => ICS }), undefined, lookup);
  assert.ok((await pub.add('https://cal.example/p.ics', ''))[0].problem);
  assert.equal((await pub.views())[0].local, false);
  assert.equal(await M.w.pageTitle('http://192.168.1.4/', async () => html('<title>x</title>'), 4000, lookup), '');
  await assert.rejects(M.w.readPage('http://192.168.1.4/', async () => html('<title>x</title>'), lookup), /open web/);
  assert.match(read('src/renderer/src/components/CalendarLinksSettings.tsx'), /c\.local \? ' · On your own network' : ''/);
});

test('R2 pattern matching runs in a worker that is stopped when too slow, so the app never freezes', async () => {
  const q = (find, replace = '') => ({ find, replace, regex: true, matchCase: false, wholeWord: false, folder: '' });
  const workerFile = path.join(work, 'replace-worker.cjs');
  const ok = await M.run.runReplace({ kind: 'preview', q: q('b'), notes: [{ path: 'a.md', title: 'a', text: 'abc', skip: false }, { path: 'p.md', title: 'p', text: 'b', skip: true }] }, workerFile);
  assert.equal(ok.preview.total, 1);
  assert.equal(ok.preview.skipped, 1);
  const applied = await M.run.runReplace({ kind: 'apply', q: q('(b)', '[$1]'), files: [{ path: 'a.md', text: 'abcb', ids: [1] }] }, workerFile);
  assert.deepEqual(applied.files, [{ path: 'a.md', after: 'abc[b]', changes: 1 }]);
  // (a|a)* on one long line runs for ages; the pattern check lets it through, the worker's time limit doesn't.
  assert.ok(M.r.compileFind(q('(a|a)*$')) instanceof RegExp);
  let ticks = 0;
  const tick = setInterval(() => ticks++, 20);
  const t0 = Date.now();
  await assert.rejects(M.run.runReplace({ kind: 'preview', q: q('(a|a)*$'), notes: [{ path: 'x.md', title: 'x', text: `${'a'.repeat(40)}b`, skip: false }] }, workerFile, 400), new RegExp(M.run.PATTERN_TOO_SLOW.replace(/\./g, '\\.')));
  clearInterval(tick);
  assert.ok(Date.now() - t0 < 3000, 'stopped at its time limit');
  assert.ok(ticks >= 5, `this thread kept running meanwhile (${ticks} ticks)`);
  const app = read('src/main/app.ts');
  assert.match(app, /runReplace\(\{ kind: 'preview'/);
  assert.match(app, /runReplace\(\{ kind: 'apply'/);
  assert.ok(!/previewReplace\(notes, q, replaceSkip\)|replaceInNote\(before/.test(app), 'no matching on the main thread');
  assert.match(read('package.json'), /node tools\/build-replace-worker\.mjs/);
  assert.match(read('tools/pack-win.mjs'), /replace-worker\.cjs/);
  assert.match(read('tools/release.mjs'), /'replace-worker\.cjs'/);
});

test('R2 the address checked is the address connected to (no second lookup to swap it)', async () => {
  // webGet looks each host up once and hands that very address to the connection.
  let lookups = 0;
  const seen = [];
  const flip = async () => (++lookups === 1 ? ['203.0.113.5'] : ['127.0.0.1']);
  const transport = async (url, address) => (seen.push([url.href, address]), new Response('<title>Pinned</title>', { status: 200, headers: { 'content-type': 'text/html' } }));
  const r = await M.w.webGet('https://rebind.example/', { lookup: flip, transport, timeoutMs: 2000, headers: {} });
  assert.equal(await r.text(), '<title>Pinned</title>');
  assert.equal(lookups, 1);
  assert.deepEqual(seen, [['https://rebind.example/', '203.0.113.5']]);
  // The real connection: a made-up name that no DNS knows, connected at the address given, the name kept as Host.
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/calendar' });
    res.end(`host=${req.headers.host}`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const port = server.address().port;
    const got = await M.w.pinnedFetch(new URL(`http://calendar.nowhere.test:${port}/cal.ics`), '127.0.0.1', { signal: AbortSignal.timeout(5000), headers: {} });
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('content-type'), 'text/calendar');
    assert.equal((await M.w.readCapped(got, 1000)).text, `host=calendar.nowhere.test:${port}`);
  } finally {
    server.close();
  }
  assert.ok(!/fetchImpl \?\? fetch/.test(read('src/main/web-read.ts')), 'no unpinned fetch by default');
  assert.ok(read('src/main/app.ts').includes("new IcsCalendars(path.join(host.dataDir, 'ics-calendars.json'), undefined,"), 'calendars use the pinned connection');
});
