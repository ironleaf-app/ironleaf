// node --test tests/caldav.test.mjs — CalDAV calendars, read only (3.1, 10 Dec 2026; src/main/caldav.ts): the calendars
// found from a server address (PROPFIND: the well-known address, the signed-in user, their calendar home, the calendars
// in it), the picked ones read with one REPORT calendar-query and parsed with the iCal reader, their events joining the
// calendar links' wherever those show. Against a tiny stand-in server on 127.0.0.1 started here: no real server is ever
// asked. The app password is sealed and never kept plain, shown or logged; a sign-in never follows another site.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-caldav-'));
let D;
let W;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  for (const [name, file] of [['d', 'src/main/caldav.ts'], ['w', 'src/main/web-read.ts']]) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  D = await import(pathToFileURL(path.join(work, 'd.mjs')).href);
  W = await import(pathToFileURL(path.join(work, 'w.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const USER = 'sam@example.test';
const PASS = 'abcd-efgh-ijkl-mnop';
const day = (offset) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
};
const iso = (offset) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const vevent = (uid, summary, offset) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${summary}`, `DTSTART:${day(offset)}T120000Z`, `DTEND:${day(offset)}T130000Z`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The stand-in server: a principal, a calendar home with an events calendar, a to-do list and a plain folder. */
function standIn() {
  const asks = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      asks.push({ method: req.method, url: req.url, depth: req.headers.depth, auth: req.headers.authorization, body });
      if (req.headers.authorization !== `Basic ${Buffer.from(`${USER}:${PASS}`).toString('base64')}`) {
        res.writeHead(401, { 'www-authenticate': 'Basic realm="cal"' });
        return res.end();
      }
      const ms = (xml) => {
        res.writeHead(207, { 'content-type': 'application/xml; charset=utf-8' });
        res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:ic="http://apple.com/ns/ical/">${xml}</d:multistatus>`);
      };
      if (req.url === '/.well-known/caldav') {
        res.writeHead(301, { location: '/dav/' });
        return res.end();
      }
      if (req.method === 'PROPFIND' && req.url === '/dav/') return ms('<d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:current-user-principal><d:href>/dav/principals/sam/</d:href></d:current-user-principal><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat><d:propstat><d:prop><cal:calendar-home-set/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>');
      if (req.method === 'PROPFIND' && req.url === '/dav/principals/sam/') return ms('<d:response><d:href>/dav/principals/sam/</d:href><d:propstat><d:prop><cal:calendar-home-set><d:href>/dav/calendars/sam/</d:href></cal:calendar-home-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>');
      if (req.method === 'PROPFIND' && req.url === '/dav/calendars/sam/')
        return ms(
          '<d:response><d:href>/dav/calendars/sam/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:displayname>Home</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' +
            '<d:response><d:href>/dav/calendars/sam/work/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>Work &amp; clients</d:displayname><cal:supported-calendar-component-set><cal:comp name="VEVENT"/></cal:supported-calendar-component-set><ic:calendar-color>#3366CCFF</ic:calendar-color></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' +
            '<d:response><d:href>/dav/calendars/sam/todo/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>Reminders</d:displayname><cal:supported-calendar-component-set><cal:comp name="VTODO"/></cal:supported-calendar-component-set></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' +
            '<response xmlns="DAV:"><href>/dav/calendars/sam/family/</href><propstat><prop><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype><displayname>Family</displayname></prop><status>HTTP/1.1 200 OK</status></propstat></response>',
        );
      if (req.method === 'REPORT' && req.url === '/dav/calendars/sam/work/')
        return ms(`<d:response><d:href>/dav/calendars/sam/work/a.ics</d:href><d:propstat><d:prop><d:getetag>"1"</d:getetag><cal:calendar-data><![CDATA[${vevent('a', 'Client review', 3)}]]></cal:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>/dav/calendars/sam/work/b.ics</d:href><d:propstat><d:prop><cal:calendar-data>${esc(vevent('b', 'Plan & budget', 3))}</cal:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
      if (req.method === 'REPORT' && req.url === '/dav/calendars/sam/family/') return ms(`<d:response><d:href>/dav/calendars/sam/family/c.ics</d:href><d:propstat><d:prop><cal:calendar-data>${esc(vevent('c', 'School pick-up', 4))}</cal:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`);
      res.writeHead(404);
      res.end();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asks, base: `http://127.0.0.1:${server.address().port}` })));
}

const sealer = () => ({ ready: async () => true, seal: async (s) => Buffer.from(`sealed:${Buffer.from(s).toString('hex').split('').reverse().join('')}`), open: async (b) => Buffer.from(b.toString().slice(7).split('').reverse().join(''), 'hex').toString() });

test('the XML read: responses by name whatever the prefix, only 200 properties, CDATA and escaped calendar data', () => {
  const xml = '<D:multistatus xmlns:D="DAV:"><D:response><D:href>/a/</D:href><D:propstat><D:prop><D:displayname>A &amp; B</D:displayname></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat><D:propstat><D:prop><D:getetag/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response></D:multistatus>';
  const [r] = D.davResponses(xml);
  assert.equal(r.href, '/a/');
  assert.match(r.ok, /displayname/);
  assert.doesNotMatch(r.ok, /getetag/);
  assert.equal(D.xmlText('<![CDATA[a < b]]>'), 'a < b');
  assert.equal(D.xmlText('a &lt; b &#38; c'), 'a < b & c');
  assert.equal(D.propHref('<c:calendar-home-set><d:href>/home/</d:href></c:calendar-home-set>', 'calendar-home-set'), '/home/');
  // "calendar" never matches calendar-home-set or calendar-data.
  assert.deepEqual(D.calendarsIn('<d:response><d:href>/x/</d:href><d:propstat><d:prop><d:resourcetype><c:calendar-home-set/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>', new URL('https://cal.example.test/')), []);
});

test('addresses: https added, only http(s), no sign-in in the address; a sign-in follows only its own site', () => {
  assert.equal(D.cleanServer('cal.example.test')?.href, 'https://cal.example.test/');
  assert.equal(D.cleanServer('ftp://cal.example.test'), null);
  assert.equal(D.cleanServer('https://sam:pw@cal.example.test/'), null);
  assert.equal(D.siteOf('p42-caldav.example.com'), 'example.com');
  assert.equal(D.siteOf('dav.example.com.au'), 'example.com.au');
  const account = new URL('https://caldav.example.com/');
  // 3.1 (10 Dec 2026): another server on the same site is followed only for a known calendar service that spreads
  // accounts over numbered servers (review round 4: a shared hosting name puts strangers under one site).
  assert.equal(D.mayFollow(new URL('https://p42-caldav.example.com/1/calendars/'), account, false), false);
  assert.equal(D.mayFollow(new URL('http://p42-caldav.example.com/1/'), account, false), false);
  assert.equal(D.mayFollow(new URL('https://elsewhere.test/'), account, false), false);
  assert.equal(D.mayFollow(new URL('http://10.0.0.5:5232/x/'), new URL('http://10.0.0.5:5232/'), true), true);
  assert.equal(D.mayFollow(new URL('http://10.0.0.6:5232/x/'), new URL('http://10.0.0.5:5232/'), true), false);
  assert.equal(D.redactDav(`failed at https://cal.example.test/dav/${USER}/ with ${PASS}`, [PASS, USER]), 'failed at cal.example.test with •••');
});

test('a sign-in never follows a redirect to another site (webGet)', async () => {
  const fetchImpl = async (url) => (url.includes('first.example.test') ? new Response(null, { status: 307, headers: { location: 'https://second.example.test/' } }) : new Response('<x/>', { status: 207 }));
  const lookup = async () => ['203.0.113.7'];
  await assert.rejects(W.webGet('https://first.example.test/', { fetchImpl, lookup, timeoutMs: 2000, method: 'PROPFIND', body: '<x/>', headers: { authorization: 'Basic eA==' } }), /another site/);
  // Without a sign-in the same redirect is followed as before.
  const r = await W.webGet('https://first.example.test/', { fetchImpl, lookup, timeoutMs: 2000, headers: {} });
  assert.equal(r.status, 207);
});

test('found, picked, read: the stand-in server on 127.0.0.1, events joining between(), the password sealed and never logged', async () => {
  const { server, asks, base } = await standIn();
  const dir = path.join(work, 'acct');
  const logs = [];
  try {
    const cals = new D.CalDavCalendars(dir, { protect: sealer(), log: (m) => logs.push(m) });
    // A wrong password says so plainly.
    await assert.rejects(cals.discover(base, USER, 'wrong'), /wasn’t accepted/);
    const found = await cals.discover(base, USER, PASS);
    assert.equal(found.where, '127.0.0.1');
    assert.deepEqual(found.found.map((f) => f.name), ['Work & clients', 'Family']);
    assert.equal(found.found[0].color, '#3366CC');
    assert.equal(found.found[0].href, `${base}/dav/calendars/sam/work/`);
    // The well-known address first, followed to the server's own, then the user, their home and its calendars.
    assert.deepEqual(asks.filter((a) => a.auth?.endsWith(Buffer.from(`${USER}:${PASS}`).toString('base64'))).map((a) => `${a.method} ${a.url} ${a.depth}`), ['PROPFIND /.well-known/caldav 0', 'PROPFIND /dav/ 0', 'PROPFIND /dav/principals/sam/ 0', 'PROPFIND /dav/calendars/sam/ 1']);
    // Nothing kept until picked.
    assert.deepEqual(await cals.views(), []);
    const views = await cals.add(found.token, [found.found[0].href]);
    assert.equal(views.length, 1);
    assert.equal(views[0].local, true, '127.0.0.1 is the person’s own network');
    assert.deepEqual(views[0].calendars.map((c) => [c.name, c.on, c.events]), [['Work & clients', true, 2], ['Family', false, 0]]);
    const report = asks.find((a) => a.method === 'REPORT');
    assert.equal(report.depth, '1');
    assert.match(report.body, /<c:calendar-query[\s\S]*<c:comp-filter name="VEVENT"><c:time-range start="\d{8}T000000Z" end="\d{8}T000000Z"\/>/);
    assert.equal(asks.filter((a) => a.method === 'REPORT' && a.url.includes('family')).length, 0, 'a calendar not picked is never read');
    const events = await cals.between(iso(2), iso(4));
    assert.deepEqual(events.map((e) => [e.title, e.calendar]).sort(), [['Client review', 'Work & clients'], ['Plan & budget', 'Work & clients']]);
    // Switching one on reads it.
    await cals.set(views[0].id, found.found[1].href, { on: true });
    assert.deepEqual((await cals.between(iso(2), iso(5))).map((e) => e.title).sort(), ['Client review', 'Plan & budget', 'School pick-up']);
    // A second Ironleaf start reads the saved account and opens the sealed password.
    const again = new D.CalDavCalendars(dir, { protect: sealer() });
    assert.equal(await again.has(), true);
    assert.equal((await again.between(iso(2), iso(5))).length, 3);
    // The password: never plain on disk, never in a view, never in the log.
    for (const f of readdirSync(dir)) assert.ok(!readFileSync(path.join(dir, f), 'utf8').includes(PASS), f);
    assert.ok(!JSON.stringify(await cals.views()).includes(PASS));
    assert.ok(!logs.join('\n').includes(PASS) && !logs.join('\n').includes(Buffer.from(`${USER}:${PASS}`).toString('base64')));
    // Removed: the sealed password goes with it.
    await cals.remove(views[0].id);
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.key')), []);
  } finally {
    server.close();
  }
});

test('never asked: link-local addresses; nothing kept when this PC cannot seal the password', async () => {
  const cals = new D.CalDavCalendars(path.join(work, 'none'), { protect: { ready: async () => false, seal: async () => Buffer.alloc(0), open: async () => '' } });
  await assert.rejects(cals.discover('http://169.254.169.254/', USER, PASS), /can’t be read/);
  const { server, base } = await standIn();
  try {
    const found = await cals.discover(base, USER, PASS);
    await assert.rejects(cals.add(found.token, [found.found[0].href]), /can’t protect/);
    assert.deepEqual(await cals.views(), []);
  } finally {
    server.close();
  }
});

test('wired: kept in Ironleaf’s data (never the vault), events joined with the calendar links’, Settings adds them', () => {
  const app = read('src/main/app.ts');
  assert.ok(app.includes("new CalDavCalendars(path.join(host.dataDir, 'caldav'), { protect: osProtect"));
  assert.match(app, /calDav\.between\(from, to\)/);
  for (const h of ["handle('caldav:discover'", "handle('caldav:add'", "handle('caldav:remove'", "handle('caldav:set'", "handle('caldav:refresh'"]) assert.ok(app.includes(h), h);
  assert.ok(read('src/renderer/src/components/Settings.tsx').includes('<CalendarLinksSettings />'));
  assert.ok(read('src/renderer/src/components/CalendarLinksSettings.tsx').includes('<CalDavSettings'));
  assert.ok(read('src/renderer/src/lib/settingsSearch.ts').includes("title: 'CalDAV calendars'"));
  // Read only: nothing in it writes to a calendar.
  assert.doesNotMatch(read('src/main/caldav.ts'), /'PUT'|'DELETE'|'MKCALENDAR'|method: 'POST'/);
});

// ── Review round 4 (10 Dec 2026) ──────────────────────────────────────────────────────────────────────────────────

test('a password never goes over plain http to a server on the internet; only to the person’s own network', async () => {
  const asked = [];
  const fetchImpl = async (url) => (asked.push(url), new Response('<x/>', { status: 207 }));
  const cals = new D.CalDavCalendars(path.join(work, 'plain'), { protect: sealer(), fetchImpl, lookup: async () => ['203.0.113.7'] });
  await assert.rejects(cals.discover('http://cal.example.test/', USER, PASS), /secure address/);
  assert.deepEqual(asked, [], 'nothing was sent');
});

test('a sign-in follows only the very address it was given: no http from https, no other port, no other tenant', () => {
  // On the person's own network: the same scheme, host and port only.
  const nas = new URL('https://nas.local:8443/dav/');
  assert.equal(D.mayFollow(new URL('https://nas.local:8443/dav/cal/'), nas, true), true);
  assert.equal(D.mayFollow(new URL('http://nas.local/steal'), nas, true), false, 'never down to plain http');
  assert.equal(D.mayFollow(new URL('https://nas.local:8080/'), nas, true), false, 'never another port');
  // On the internet: another tenant on a shared hosting name is another site.
  const tenant = new URL('https://cal.example.github.io/');
  assert.equal(D.mayFollow(new URL('https://evil.github.io/cal/'), tenant, false), false);
  assert.equal(D.mayFollow(new URL('https://cal.example.github.io:8443/'), tenant, false), false);
  // A calendar service that spreads one account over numbered servers of its own still works.
  const cloud = new URL('https://caldav.icloud.com/');
  assert.equal(D.mayFollow(new URL('https://p42-caldav.icloud.com:443/1/calendars/'), cloud, false), true);
  assert.equal(D.mayFollow(new URL('http://p42-caldav.icloud.com/1/'), cloud, false), false);
});

test('a calendar address that does not decode never stops the others being found', () => {
  const xml = '<d:response><d:href>/cal/100%ZZ/</d:href><d:propstat><d:prop><d:resourcetype><c:calendar/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' + '<d:response><d:href>/cal/home/</d:href><d:propstat><d:prop><d:resourcetype><c:calendar/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
  assert.deepEqual(D.calendarsIn(xml, new URL('https://cal.example.test/')).map((c) => c.name), ['100%ZZ', 'home']);
});

test('picking twice adds the account once; two quick changes both save', async () => {
  const { server, base } = await standIn();
  const dir = path.join(work, 'twice');
  try {
    const cals = new D.CalDavCalendars(dir, { protect: sealer() });
    const found = await cals.discover(base, USER, PASS);
    const both = await Promise.allSettled([cals.add(found.token, [found.found[0].href]), cals.add(found.token, [found.found[0].href])]);
    assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1, 'one add, the other told it took a while');
    const views = await cals.views();
    assert.equal(views.length, 1);
    await Promise.all([cals.set(views[0].id, found.found[0].href, { on: false }), cals.set(views[0].id, found.found[1].href, { on: true })]);
    const again = new D.CalDavCalendars(dir, { protect: sealer() });
    assert.deepEqual((await again.views())[0].calendars.map((c) => c.on), [false, true]);
  } finally {
    server.close();
  }
});
