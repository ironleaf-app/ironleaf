// node --test tests/connect-40.test.mjs — Outlook (Microsoft 365) and Google Calendar, both ways (4.0,
// src/main/connect/): sign-in by authorisation code with PKCE through the loopback, the code traded and the token
// renewed quietly, the sign-in sealed and wiped at sign-out, plain words while this build has no app registered,
// events in (the one calendar shape, attendees too), a task and a meeting out (a second time changes the event, never a
// second one), Microsoft To Do both ways by id (a tick in either place, nothing duplicated or lost), and an Outlook
// email into a note with its attachment. Against a stand-in Microsoft, Graph and Google on 127.0.0.1 started here:
// never a real account.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-connect-'));
const read = (p) => readFileSync(path.join(root, p), 'utf8');
let S, C, T, CFG, CAL, SYNC, EF, EN, ICS;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const files = [
    ['s', 'src/main/connect/service.ts'],
    ['c', 'src/main/connect/convert.ts'],
    ['t', 'src/main/connect/todo-sync.ts'],
    ['cfg', 'src/main/connect/config.ts'],
    ['cal', 'src/shared/calendar.ts'],
    ['sync', 'src/shared/calendar-sync.ts'],
    ['ef', 'src/shared/email-file.ts'],
    ['en', 'src/shared/email-note.ts'],
  ];
  for (const [name, file] of files) {
    const entry = path.join(work, `${name}.ts`);
    writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, file))};\n`);
    await build({ input: entry, platform: 'node', output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
  }
  const load = (n) => import(pathToFileURL(path.join(work, `${n}.mjs`)).href);
  [S, C, T, CFG, CAL, SYNC, EF, EN] = await Promise.all(['s', 'c', 't', 'cfg', 'cal', 'sync', 'ef', 'en'].map(load));
  ICS = C;
});
after(() => {
  for (const s of servers) s.close();
  rmSync(work, { recursive: true, force: true });
});

// ── The stand-in Microsoft (sign-in + Graph) and Google ───────────────────────────────────────────────────────────

const servers = [];
const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const utcAt = (offsetDays, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(h, m, 0, 0);
  return d.toISOString().slice(0, 19) + '.0000000';
};

function fake() {
  const st = {
    asks: [],
    codes: new Map(), // code -> { challenge, redirect, client }
    tokens: new Map(), // access token -> provider
    refresh: new Map(), // refresh token -> provider
    refused: new Set(),
    revoked: [],
    n: 0,
    msEvents: [],
    gEvents: [],
    todoLists: [],
    todoTasks: new Map(), // id -> task
    mail: [],
    mime: new Map(),
  };
  const mint = (provider) => {
    const access = `at-${provider}-${++st.n}`;
    const refresh = `rt-${provider}-${st.n}`;
    st.tokens.set(access, provider);
    st.refresh.set(refresh, provider);
    return { access_token: access, refresh_token: refresh, expires_in: 3600, token_type: 'Bearer' };
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let body = '';
    for await (const c of req) body += c;
    st.asks.push({ method: req.method, path: url.pathname, query: url.search, auth: req.headers.authorization ?? '', body, prefer: req.headers.prefer ?? '', consistency: req.headers.consistencylevel ?? '' });
    const json = (code, v) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(v));
    };
    // Sign-in: the token endpoints.
    if (url.pathname === '/ms/token' || url.pathname === '/g/token') {
      const f = new URLSearchParams(body);
      const provider = url.pathname === '/ms/token' ? 'microsoft' : 'google';
      if (provider === 'google' && f.get('client_secret') !== 'desktop-secret-for-tests') return json(401, { error: 'invalid_client' });
      if (f.get('grant_type') === 'authorization_code') {
        const c = st.codes.get(f.get('code'));
        if (!c) return json(400, { error: 'invalid_grant' });
        st.codes.delete(f.get('code'));
        const challenge = createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url');
        if (challenge !== c.challenge || f.get('redirect_uri') !== c.redirect || f.get('client_id') !== c.client) return json(400, { error: 'invalid_grant' });
        return json(200, mint(provider));
      }
      if (f.get('grant_type') === 'refresh_token') {
        const rt = f.get('refresh_token');
        if (!st.refresh.has(rt) || st.refused.has(rt)) return json(400, { error: 'invalid_grant' });
        const t = mint(provider);
        if (provider === 'microsoft') st.refresh.delete(rt); // Microsoft hands back a new one each time.
        else delete t.refresh_token; // Google keeps the one it gave.
        return json(200, t);
      }
      return json(400, { error: 'unsupported_grant_type' });
    }
    if (url.pathname === '/g/revoke') {
      st.revoked.push(new URLSearchParams(body).get('token'));
      return json(200, {});
    }
    // The APIs: a current token, or 401.
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const who = st.tokens.get(token);
    if (!who) return json(401, { error: { code: 'InvalidAuthenticationToken' } });
    const p = url.pathname;
    if (p.startsWith('/graph/')) {
      const g = p.slice('/graph'.length);
      if (g === '/me') return json(200, { displayName: 'Sam Rivers', mail: 'sam@firm.example', userPrincipalName: 'sam@firm.example' });
      if (g === '/me/calendars') return json(200, { value: [{ id: 'cal-main', name: 'Calendar', isDefaultCalendar: true, canEdit: true, hexColor: '#3366cc' }, { id: 'cal-hol', name: 'Holidays', isDefaultCalendar: false, canEdit: false }] });
      let m = /^\/me\/calendars\/([^/]+)\/calendarView$/.exec(g);
      if (m) return json(200, { value: m[1] === 'cal-main' ? st.msEvents : [] });
      m = /^\/me\/calendars\/([^/]+)\/events$/.exec(g);
      if (m && req.method === 'POST') {
        const e = { id: `ms-ev-${++st.n}`, ...JSON.parse(body) };
        st.msEvents.push(e);
        return json(201, e);
      }
      m = /^\/me\/events\/([^/]+)$/.exec(g);
      if (m) {
        const e = st.msEvents.find((x) => x.id === decodeURIComponent(m[1]));
        if (!e) return json(404, { error: { code: 'ErrorItemNotFound' } });
        if (req.method === 'PATCH') Object.assign(e, JSON.parse(body));
        if (req.method === 'DELETE') st.msEvents.splice(st.msEvents.indexOf(e), 1);
        return req.method === 'DELETE' ? (res.writeHead(204), res.end()) : json(200, e);
      }
      if (g === '/me/todo/lists' && req.method === 'GET') return json(200, { value: st.todoLists });
      if (g === '/me/todo/lists' && req.method === 'POST') {
        const l = { id: `list-${++st.n}`, ...JSON.parse(body) };
        st.todoLists.push(l);
        return json(201, l);
      }
      m = /^\/me\/todo\/lists\/([^/]+)\/tasks$/.exec(g);
      if (m && req.method === 'GET') return json(200, { value: [...st.todoTasks.values()].filter((t) => t.list === m[1]) });
      if (m && req.method === 'POST') {
        const b = JSON.parse(body);
        const t = { id: `todo-${++st.n}`, list: m[1], title: b.title, status: b.status ?? 'notStarted', dueDateTime: b.dueDateTime ?? null, linkedResources: (b.linkedResources ?? []).map((l) => ({ id: `lr-${++st.n}`, ...l })), lastModifiedDateTime: new Date().toISOString() };
        st.todoTasks.set(t.id, t);
        return json(201, t);
      }
      m = /^\/me\/todo\/lists\/([^/]+)\/tasks\/([^/]+)$/.exec(g);
      if (m && req.method === 'PATCH') {
        const t = st.todoTasks.get(decodeURIComponent(m[2]));
        if (!t) return json(404, {});
        Object.assign(t, JSON.parse(body), { lastModifiedDateTime: new Date().toISOString() });
        return json(200, t);
      }
      m = /^\/me\/todo\/lists\/([^/]+)\/tasks\/([^/]+)\/linkedResources$/.exec(g);
      if (m && req.method === 'POST') {
        const t = st.todoTasks.get(decodeURIComponent(m[2]));
        if (!t) return json(404, {});
        t.linkedResources.push({ id: `lr-${++st.n}`, ...JSON.parse(body) });
        return json(201, {});
      }
      if (g === '/me/messages') {
        const q = url.searchParams.get('$search');
        const words = q ? q.replace(/"/g, '').toLowerCase() : '';
        return json(200, { value: st.mail.filter((x) => !words || `${x.subject} ${x.from.emailAddress.name}`.toLowerCase().includes(words)) });
      }
      m = /^\/me\/messages\/([^/]+)\/\$value$/.exec(g);
      if (m) {
        const raw = st.mime.get(decodeURIComponent(m[1]));
        if (!raw) return json(404, {});
        res.writeHead(200, { 'content-type': 'message/rfc822' });
        return res.end(raw);
      }
      return json(404, { error: { code: 'NotFound', path: g } });
    }
    if (p.startsWith('/gcal/')) {
      const g = p.slice('/gcal'.length);
      if (g === '/users/me/calendarList') return json(200, { items: [{ id: 'jo@home.example', summary: 'Jo Lane', primary: true, accessRole: 'owner', backgroundColor: '#16a765' }] });
      const m = /^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(g);
      if (m && req.method === 'GET' && !m[2]) return json(200, { items: st.gEvents });
      if (m && req.method === 'POST') {
        const e = { id: `g-ev-${++st.n}`, ...JSON.parse(body) };
        st.gEvents.push(e);
        return json(200, e);
      }
      if (m && m[2]) {
        const e = st.gEvents.find((x) => x.id === decodeURIComponent(m[2]));
        if (!e) return json(404, {});
        if (req.method === 'PATCH') Object.assign(e, JSON.parse(body));
        return json(200, e);
      }
      return json(404, {});
    }
    json(404, {});
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      servers.push(server);
      const origin = `http://127.0.0.1:${server.address().port}`;
      resolve({ st, origin });
    });
  });
}

/** The person's browser: reads the sign-in address, signs in at once and comes back to the loopback. */
function browser(f, { deny = false, wrongState = false } = {}) {
  const opened = [];
  return {
    opened,
    open: async (u) => {
      const url = new URL(u);
      opened.push(url);
      const code = `code-${Math.random().toString(36).slice(2)}`;
      f.st.codes.set(code, { challenge: url.searchParams.get('code_challenge'), redirect: url.searchParams.get('redirect_uri'), client: url.searchParams.get('client_id') });
      const back = new URL(url.searchParams.get('redirect_uri'));
      if (deny) back.search = new URLSearchParams({ error: 'access_denied', state: url.searchParams.get('state') }).toString();
      else back.search = new URLSearchParams({ code, state: wrongState ? 'not-this-one' : url.searchParams.get('state') }).toString();
      setTimeout(() => void fetch(back).catch(() => {}), 5);
    },
  };
}

/** A protected store that marks what it sealed (the checks look for plain tokens on disk). */
const sealer = () => ({ available: () => true, seal: (s) => Buffer.from(`SEALED:${Buffer.from(s).toString('base64')}`), open: (b) => Buffer.from(b.toString().slice(7), 'base64').toString() });

let clock = Date.now();
function service(f, dataDir, b, extra = {}) {
  return new S.ConnectService({
    dataDir,
    protect: sealer(),
    fetch: (u, i) => fetch(u, i),
    openBrowser: b.open,
    now: () => clock,
    endpoints: {
      microsoft: { authorize: `${f.origin}/ms/authorize`, token: `${f.origin}/ms/token`, api: `${f.origin}/graph` },
      google: { authorize: `${f.origin}/g/authorize`, token: `${f.origin}/g/token`, revoke: `${f.origin}/g/revoke`, api: `${f.origin}/gcal` },
    },
    signInTimeoutMs: 5000,
    ...extra,
  });
}
const MS_ID = '11111111-2222-3333-4444-555555555555';
const G_ID = 'test-client.apps.googleusercontent.example';

// ── The checks ───────────────────────────────────────────────────────────────────────────────────────────────────

test('placeholder client IDs: each connection says plainly this build isn’t set up, and sign-in refuses', async () => {
  assert.ok(CFG.isPlaceholder(CFG.MICROSOFT_CLIENT_ID), 'the built-in Microsoft ID is a placeholder until registered');
  assert.ok(CFG.isPlaceholder(CFG.GOOGLE_CLIENT_ID) && CFG.isPlaceholder(CFG.GOOGLE_CLIENT_SECRET));
  const f = await fake();
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), browser(f));
  const views = await svc.views();
  for (const v of views) {
    assert.equal(v.status, 'unconfigured');
    assert.equal(v.configured, false);
    assert.match(v.words, /isn’t set up to connect to (Microsoft 365|Google Calendar) yet/);
  }
  await assert.rejects(svc.signIn('microsoft'), /isn’t set up to connect to Microsoft 365 yet/);
  assert.equal(f.st.asks.length, 0, 'nothing was asked of anyone');
  // The scopes and authority asked for.
  assert.equal(CFG.MICROSOFT_AUTHORITY, 'https://login.microsoftonline.com/common');
  assert.deepEqual([...CFG.MICROSOFT_SCOPES], ['offline_access', 'User.Read', 'Calendars.ReadWrite', 'Tasks.ReadWrite', 'Mail.Read']);
  assert.deepEqual([...CFG.GOOGLE_SCOPES], ['https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.readonly']);
  // A pasted ID that isn't one is refused in words.
  await assert.rejects(svc.setOwnClient('microsoft', 'not an id!'), /doesn’t look like a client ID/);
});

test('sign-in: PKCE in the browser, the loopback answer, the code traded, the sign-in sealed (never plain on disk)', async () => {
  const f = await fake();
  const dir = mkdtempSync(path.join(work, 'd-'));
  const b = browser(f);
  const svc = service(f, dir, b);
  await svc.setOwnClient('microsoft', MS_ID);
  const views = await svc.signIn('microsoft');
  const ms = views.find((v) => v.provider === 'microsoft');
  assert.equal(ms.status, 'connected');
  assert.deepEqual(ms.account, { name: 'Sam Rivers', email: 'sam@firm.example' });
  assert.deepEqual(ms.calendars.map((c) => [c.name, c.on, c.canWrite]), [['Calendar', true, true], ['Holidays', true, false]]);
  const u = b.opened[0];
  assert.equal(u.origin + u.pathname, `${f.origin}/ms/authorize`);
  assert.equal(u.searchParams.get('client_id'), MS_ID);
  assert.equal(u.searchParams.get('response_type'), 'code');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.match(u.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
  assert.equal(u.searchParams.get('scope'), 'offline_access User.Read Calendars.ReadWrite Tasks.ReadWrite Mail.Read');
  const sealed = readFileSync(path.join(dir, 'connect-microsoft.sealed'), 'utf8');
  assert.match(sealed, /^SEALED:/);
  assert.ok(!sealed.includes('at-microsoft') && !sealed.includes('rt-microsoft'), 'no token in plain text');
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) assert.ok(!/at-microsoft|rt-microsoft/.test(readFileSync(path.join(dir, name), 'utf8')), `${name} holds no token`);
  // Kept between starts: a new service reads the sealed sign-in.
  const again = service(f, dir, b);
  assert.equal((await again.views()).find((v) => v.provider === 'microsoft').status, 'connected');
  // A refusal in the browser says so.
  const svc2 = service(f, mkdtempSync(path.join(work, 'd-')), browser(f, { deny: true }));
  await svc2.setOwnClient('microsoft', MS_ID);
  await assert.rejects(svc2.signIn('microsoft'), /cancelled/i);
  assert.equal((await svc2.views()).find((v) => v.provider === 'microsoft').status, 'signed-out');
});

test('Google: the desktop secret goes with the code, and who it is comes from the primary calendar', async () => {
  const f = await fake();
  const b = browser(f);
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), b);
  await svc.setOwnClient('google', G_ID, 'desktop-secret-for-tests');
  const g = (await svc.signIn('google')).find((v) => v.provider === 'google');
  assert.equal(g.status, 'connected');
  assert.equal(g.account.email, 'jo@home.example');
  assert.equal(b.opened[0].searchParams.get('access_type'), 'offline');
  assert.equal(b.opened[0].searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly');
  const tokenAsk = f.st.asks.find((a) => a.path === '/g/token');
  assert.match(tokenAsk.body, /client_secret=desktop-secret-for-tests/);
  assert.match(tokenAsk.body, /code_verifier=/);
});

test('refresh: a token about to run out is renewed quietly (Microsoft’s new refresh token kept); a refused renewal signs out in words', async () => {
  const f = await fake();
  const dir = mkdtempSync(path.join(work, 'd-'));
  const svc = service(f, dir, browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.signIn('microsoft');
  const first = svc.store.get('microsoft').tokens;
  clock += 2 * 3600_000; // past its hour
  await svc.refresh('microsoft');
  const second = svc.store.get('microsoft').tokens;
  assert.notEqual(second.accessToken, first.accessToken);
  assert.notEqual(second.refreshToken, first.refreshToken, 'Microsoft’s rotated refresh token is the one kept');
  const refreshes = f.st.asks.filter((a) => a.path === '/ms/token' && /grant_type=refresh_token/.test(a.body));
  assert.equal(refreshes.length, 1);
  assert.match(refreshes[0].body, new RegExp(`refresh_token=${first.refreshToken}`));
  assert.ok(f.st.asks.at(-1).auth.endsWith(second.accessToken), 'the call after used the new token');
  // A 401 from the API with a token not yet expired: renewed once and tried again.
  f.st.tokens.delete(second.accessToken);
  await svc.refresh('microsoft');
  assert.notEqual(svc.store.get('microsoft').tokens.accessToken, second.accessToken);
  // The refresh token refused: the sign-in ends, its file goes, and the words say to sign in again.
  f.st.refused.add(svc.store.get('microsoft').tokens.refreshToken);
  clock += 2 * 3600_000;
  const v = (await svc.refresh('microsoft')).find((x) => x.provider === 'microsoft');
  assert.equal(v.status, 'signed-out');
  assert.match(v.problem, /Sign in again/);
  assert.ok(!existsSync(path.join(dir, 'connect-microsoft.sealed')));
});

test('events in: Outlook and Google events in the one calendar shape, with attendees, joining Today’s pipeline; Take notes links the note', async () => {
  const f = await fake();
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.setOwnClient('google', G_ID, 'desktop-secret-for-tests');
  await svc.signIn('microsoft');
  await svc.signIn('google');
  f.st.msEvents.push(
    { id: 'ev-1', subject: 'Year-end with Harbour Bakery', start: { dateTime: utcAt(0, 10), timeZone: 'UTC' }, end: { dateTime: utcAt(0, 11), timeZone: 'UTC' }, isAllDay: false, location: { displayName: 'Meeting room 2' }, onlineMeeting: { joinUrl: 'https://teams.microsoft.com/l/meetup-join/abc' }, webLink: 'https://outlook.office.com/calendar/item/1', showAs: 'busy', attendees: [{ type: 'required', emailAddress: { name: 'Priya Shah', address: 'priya@bakery.example' } }, { type: 'resource', emailAddress: { name: 'Room 2', address: 'room2@firm.example' } }], lastModifiedDateTime: new Date().toISOString() },
    { id: 'ev-2', subject: 'Cancelled', isCancelled: true, start: { dateTime: utcAt(0, 12) }, end: { dateTime: utcAt(0, 13) } },
    { id: 'ev-3', subject: 'BAS due', isAllDay: true, start: { dateTime: `${day(0)}T00:00:00.0000000`, timeZone: 'UTC' }, end: { dateTime: `${day(1)}T00:00:00.0000000`, timeZone: 'UTC' } },
  );
  f.st.gEvents.push({ id: 'g-1', summary: 'School pick-up', start: { dateTime: new Date(new Date().setHours(15, 0, 0, 0)).toISOString() }, end: { dateTime: new Date(new Date().setHours(15, 30, 0, 0)).toISOString() }, attendees: [{ email: 'jo@home.example', self: true, responseStatus: 'tentative' }], htmlLink: 'https://calendar.google.com/event?eid=1', status: 'confirmed' });
  assert.equal(await svc.has(), true);
  const evs = await svc.between(day(0), day(0));
  assert.deepEqual(evs.map((e) => e.title), ['BAS due', 'Year-end with Harbour Bakery', 'School pick-up']);
  const meet = evs.find((e) => e.id === 'ev-1');
  assert.equal(meet.calendarId, 'outlook:cal-main');
  assert.equal(meet.calendar, 'Calendar');
  assert.equal(Date.parse(meet.start), Date.parse(`${utcAt(0, 10).slice(0, 19)}Z`));
  assert.match(meet.start, /[+-]\d{2}:\d{2}$/, 'a time with this PC’s offset, as the calendar links give');
  assert.deepEqual(meet.attendees, ['Priya Shah'], 'people, not rooms');
  assert.equal(meet.meetingLink, 'https://teams.microsoft.com/l/meetup-join/abc');
  assert.equal(evs.find((e) => e.id === 'ev-3').allDay, true);
  const g = evs.find((e) => e.id === 'g-1');
  assert.equal(g.calendarId, 'google:jo@home.example');
  assert.equal(g.tentative, true);
  // Asked in UTC, with the calendar's own window.
  assert.ok(f.st.asks.some((a) => a.path === '/graph/me/calendars/cal-main/calendarView' && a.prefer === 'outlook.timezone="UTC"'));
  // The same checks every calendar answer goes through keep them, attendees too.
  const checked = CAL.cleanCalendar({ connected: true, date: day(0), events: evs });
  assert.deepEqual(checked.events.find((e) => e.id === 'ev-1').attendees, ['Priya Shah']);
  // Take notes: the meeting note's title, time, who is invited, and the event it came from.
  const note = CAL.meetingNoteFor(meet, day(0));
  assert.equal(note.values['calendar-event'], 'ev-1');
  assert.equal(note.values['calendar-id'], 'outlook:cal-main');
  assert.deepEqual(note.values.attendees, ['Priya Shah']);
  assert.match(note.values.time, /^\d{2}:\d{2}$/);
  assert.match(note.title, /^Year-end with Harbour Bakery /);
  // A calendar switched off shows nowhere.
  await svc.setCalendar('microsoft', 'cal-main', { on: false });
  assert.deepEqual((await svc.between(day(0), day(0))).map((e) => e.id), ['g-1']);
  // The writable calendars, for the calendar list.
  assert.deepEqual((await svc.list()).map((c) => c.id), ['outlook:cal-main', 'google:jo@home.example']);
});

test('task and meeting out: on the chosen calendar, and a second time changes that event, never a second one', async () => {
  const f = await fake();
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.setOwnClient('google', G_ID, 'desktop-secret-for-tests');
  await svc.signIn('microsoft');
  await svc.signIn('google');
  // A task with a day and no time: an all-day event.
  const allDay = SYNC.meetingDraft({ title: 'Lodge the BAS for Harbour Bakery', date: day(3), time: '', where: '' });
  const put = await svc.put('microsoft', allDay);
  assert.equal(put.calendarId, 'outlook:cal-main');
  assert.match(put.words, /Put on your Outlook calendar/);
  const made = f.st.msEvents.find((e) => e.id === put.eventId);
  assert.equal(made.subject, 'Lodge the BAS for Harbour Bakery');
  assert.equal(made.isAllDay, true);
  assert.deepEqual(made.start, { dateTime: `${day(3)}T00:00:00`, timeZone: 'UTC' });
  assert.deepEqual(made.end, { dateTime: `${day(4)}T00:00:00`, timeZone: 'UTC' });
  await svc.rememberTaskEvent('k3x9qa', { calendarId: put.calendarId, eventId: put.eventId });
  // The same task again, now with a time: the event moves.
  const timed = SYNC.meetingDraft({ title: 'Lodge the BAS for Harbour Bakery', date: day(3), time: '14:30', where: '' });
  const again = await svc.put('microsoft', timed, svc.taskEvent('k3x9qa'));
  assert.equal(again.eventId, put.eventId);
  assert.match(again.words, /Changed on your Outlook calendar/);
  assert.equal(f.st.msEvents.filter((e) => e.subject === 'Lodge the BAS for Harbour Bakery').length, 1, 'never a second event');
  assert.equal(made.isAllDay, false);
  assert.equal(Date.parse(`${made.start.dateTime}Z`), Date.parse(timed.start));
  // Removed from the calendar since: made again.
  f.st.msEvents.length = 0;
  const remade = await svc.put('microsoft', timed, svc.taskEvent('k3x9qa'));
  assert.notEqual(remade.eventId, put.eventId);
  assert.equal(f.st.msEvents.length, 1);
  // A meeting on Google: a moment with its offset.
  const meeting = SYNC.meetingDraft({ title: 'Payroll catch-up', date: day(1), time: '9:00 AM', where: 'Office' });
  const g = await svc.put('google', meeting);
  const ge = f.st.gEvents.find((e) => e.id === g.eventId);
  assert.equal(ge.summary, 'Payroll catch-up');
  assert.equal(ge.location, 'Office');
  assert.equal(Date.parse(ge.start.dateTime), Date.parse(meeting.start));
  const g2 = await svc.put('google', { ...meeting, location: 'Online' }, { calendarId: g.calendarId, eventId: g.eventId });
  assert.equal(g2.eventId, g.eventId);
  assert.equal(f.st.gEvents.length, 1);
  assert.equal(ge.location, 'Online');
  // No day, no event.
  await assert.rejects(svc.put('microsoft', SYNC.meetingDraft({ title: 'Someday', date: '', time: '', where: '' })), /Give it a day first/);
});

/** Tasks in the notes, as the To Do sync sees them (src/main/app.ts reads and writes the real lines). */
function notesHost(initial) {
  const tasks = initial.map((t, i) => ({ ref: `Notes/Clients.md#${i}`, id: '', done: false, due: null, ...t }));
  let n = 0;
  const calls = { giveId: 0, add: 0, apply: [] };
  return {
    tasks,
    calls,
    failAdd: 0,
    host: {
      tasks: () => tasks.map((t) => ({ ...t })),
      giveId: async (ref) => {
        calls.giveId++;
        const t = tasks.find((x) => x.ref === ref);
        t.id ||= `id${++n}`;
        return t.id;
      },
      apply: async (id, _ref, patch) => {
        calls.apply.push({ id, patch });
        Object.assign(tasks.find((x) => x.id === id), patch);
      },
      add: async function (t) {
        if (this.failNext) {
          this.failNext = false;
          throw new Error('The disk was busy.');
        }
        calls.add++;
        tasks.push({ ref: `Inbox.md#${tasks.length}`, ...t });
      },
    },
  };
}
const todoOf = (f) => [...f.st.todoTasks.values()];

test('To Do both ways: dated tasks go up, To Do tasks come down, a tick either side ticks the other, and nothing is duplicated', async () => {
  const f = await fake();
  const dir = mkdtempSync(path.join(work, 'd-'));
  const svc = service(f, dir, browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.signIn('microsoft');
  await svc.setTodo(true);
  const notes = notesHost([
    { title: 'Send Harbour Bakery the engagement letter', due: day(2) },
    { title: 'Undated thought' },
    { title: 'Done before it was ever sent', due: day(-1), done: true },
  ]);
  // Someone adds a task on their phone first.
  f.st.todoLists.push({ id: 'list-ironleaf', displayName: 'Ironleaf' });
  f.st.todoTasks.set('todo-phone', { id: 'todo-phone', list: 'list-ironleaf', title: 'Call the ATO about the late lodgement', status: 'notStarted', dueDateTime: { dateTime: `${day(1)}T00:00:00.0000000`, timeZone: 'UTC' }, linkedResources: [] });
  await svc.syncTodo(notes.host);
  assert.equal(f.st.todoLists.length, 1, 'the existing Ironleaf list is used, not a second one');
  const up = todoOf(f).find((t) => t.title === 'Send Harbour Bakery the engagement letter');
  assert.ok(up, 'the dated task went up');
  assert.equal(up.dueDateTime.dateTime.slice(0, 10), day(2));
  const id = notes.tasks[0].id;
  assert.ok(id, 'it was given its own id first');
  assert.deepEqual(up.linkedResources.map((l) => [l.applicationName, l.externalId]), [['Ironleaf', id]]);
  assert.ok(!todoOf(f).some((t) => t.title === 'Undated thought' || t.title === 'Done before it was ever sent'));
  const down = notes.tasks.find((t) => t.title === 'Call the ATO about the late lodgement');
  assert.ok(down, 'the To Do task came down');
  assert.equal(down.due, day(1));
  assert.ok(down.id && f.st.todoTasks.get('todo-phone').linkedResources.some((l) => l.externalId === down.id), 'and is linked by its new id');
  assert.match(svc.view('microsoft').todo.words, /1 sent to To Do, 1 brought in from To Do/);

  // A second sync is quiet: nothing made on either side.
  const before = { remote: todoOf(f).length, local: notes.tasks.length };
  await svc.syncTodo(notes.host);
  assert.deepEqual({ remote: todoOf(f).length, local: notes.tasks.length }, before);
  assert.equal(svc.view('microsoft').todo.words, 'Everything is in step.');

  // A tick in To Do ticks the note; a tick in the note ticks To Do; a new day in To Do moves the note.
  up.status = 'completed';
  f.st.todoTasks.get('todo-phone').dueDateTime = { dateTime: `${day(5)}T00:00:00.0000000`, timeZone: 'UTC' };
  await svc.syncTodo(notes.host);
  assert.equal(notes.tasks[0].done, true);
  assert.equal(down.due, day(5));
  down.done = true;
  await svc.syncTodo(notes.host);
  assert.equal(f.st.todoTasks.get('todo-phone').status, 'completed');

  // Both sides changed the words: Ironleaf wins. Unticked here only: the untick is a change on one side, copied.
  f.st.todoTasks.get('todo-phone').title = 'Ring the ATO';
  down.title = 'Call the ATO (late lodgement)';
  down.done = false;
  await svc.syncTodo(notes.host);
  assert.equal(f.st.todoTasks.get('todo-phone').title, 'Call the ATO (late lodgement)');
  assert.equal(down.title, 'Call the ATO (late lodgement)');
  assert.equal(f.st.todoTasks.get('todo-phone').status, 'notStarted');

  // The kept pairs lost (a new PC): found again by id, never made twice.
  const fresh = mkdtempSync(path.join(work, 'd-'));
  for (const name of readdirSync(dir).filter((x) => x.startsWith('connect-microsoft') || x === 'connections.json')) writeFileSync(path.join(fresh, name), readFileSync(path.join(dir, name)));
  const svc2 = service(f, fresh, browser(f));
  const count = todoOf(f).length;
  const local = notes.tasks.length;
  await svc2.syncTodo(notes.host);
  assert.equal(todoOf(f).length, count, 'no task made twice in To Do');
  assert.equal(notes.tasks.length, local, 'no task made twice in the notes');
  assert.equal(svc2.todoState().links.length, 2);
});

test('To Do: removals are never copied, and a sync cut short finishes without a duplicate', async () => {
  const f = await fake();
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.signIn('microsoft');
  await svc.setTodo(true);
  const notes = notesHost([{ title: 'Chase the payroll summary', due: day(1) }, { title: 'Reconcile the trust account', due: day(2) }]);
  await svc.syncTodo(notes.host);
  assert.equal(todoOf(f).length, 2);
  // The note's line deleted: its To Do task stays exactly as it was, and is never brought back.
  const gone = notes.tasks.shift();
  await svc.syncTodo(notes.host);
  assert.ok(todoOf(f).some((t) => t.title === gone.title && t.status === 'notStarted'), 'left in To Do');
  await svc.syncTodo(notes.host);
  assert.ok(!notes.tasks.some((t) => t.title === gone.title), 'never imported back');
  // A To Do task deleted: the note keeps its line, and it is not sent again.
  const other = todoOf(f).find((t) => t.title === 'Reconcile the trust account');
  f.st.todoTasks.delete(other.id);
  await svc.syncTodo(notes.host);
  await svc.syncTodo(notes.host);
  assert.ok(notes.tasks.some((t) => t.title === 'Reconcile the trust account'), 'kept in the notes');
  assert.ok(!todoOf(f).some((t) => t.title === 'Reconcile the trust account'), 'not sent again');
  // A new To Do task whose line couldn't be written the first time: written once on the next sync.
  f.st.todoTasks.set('todo-new', { id: 'todo-new', list: f.st.todoLists[0].id, title: 'Book the audit', status: 'notStarted', dueDateTime: null, linkedResources: [] });
  notes.host.failNext = true;
  await svc.syncTodo(notes.host);
  assert.equal(svc.view('microsoft').todo.ok, false);
  assert.ok(!notes.tasks.some((t) => t.title === 'Book the audit'));
  await svc.syncTodo(notes.host);
  await svc.syncTodo(notes.host);
  assert.equal(notes.tasks.filter((t) => t.title === 'Book the audit').length, 1, 'written exactly once');
  assert.equal(todoOf(f).filter((t) => t.title === 'Book the audit').length, 1);
  // The notes not loaded (no linked task found): nothing in To Do is let go.
  const saved = notes.tasks.splice(0);
  const links = svc.todoState().links.length;
  await svc.syncTodo(notes.host);
  assert.equal(svc.todoState().links.length, links, 'no pair let go while the notes can’t be read');
  notes.tasks.push(...saved);
});

test('the To Do rules, on their own: a change on one side is copied, a conflict follows the written rule', () => {
  const agreed = { title: 'A', due: '2026-12-20', done: false };
  assert.deepEqual(T.reconcile({ ...agreed, title: 'B' }, agreed, agreed).toRemote, { title: 'B' });
  assert.deepEqual(T.reconcile(agreed, { ...agreed, due: '2026-12-21' }, agreed).toLocal, { due: '2026-12-21' });
  const both = T.reconcile({ ...agreed, title: 'Mine' }, { ...agreed, title: 'Theirs' }, agreed);
  assert.deepEqual(both.toRemote, { title: 'Mine' });
  assert.deepEqual(both.toLocal, {});
  const tick = T.reconcile({ ...agreed, done: false }, { ...agreed, done: true }, { ...agreed, done: true });
  assert.deepEqual(tick.toRemote, { done: false }, 'an untick here after both agreed it was done goes up');
  const fight = T.reconcile({ ...agreed, done: false }, { ...agreed, done: true }, null);
  assert.deepEqual(fight.toLocal, { done: true }, 'with no snapshot the tick wins');
  const src = read('src/main/connect/todo-sync.ts');
  assert.match(src, /THE RULES/);
  assert.match(src, /the tick wins/);
  assert.match(src, /Ironleaf wins/);
  assert.match(src, /Removals are never copied/);
});

test('mail to a note: recent Outlook mail found, one message read whole, saved as an email note with its attachment', async () => {
  const f = await fake();
  const svc = service(f, mkdtempSync(path.join(work, 'd-')), browser(f));
  await svc.setOwnClient('microsoft', MS_ID);
  await svc.signIn('microsoft');
  f.st.mail.push(
    { id: 'm-1', subject: 'Signed engagement letter', from: { emailAddress: { name: 'Priya Shah', address: 'priya@bakery.example' } }, receivedDateTime: new Date().toISOString(), hasAttachments: true, bodyPreview: 'Hi, attached is the signed letter.' },
    { id: 'm-2', subject: 'Lunch?', from: { emailAddress: { name: 'Tom Webb', address: 'tom@firm.example' } }, receivedDateTime: new Date().toISOString(), hasAttachments: false, bodyPreview: 'Friday?' },
  );
  const pdf = Buffer.from('%PDF-1.4 made-up letter');
  f.st.mime.set(
    'm-1',
    [
      'From: Priya Shah <priya@bakery.example>',
      'To: Sam Rivers <sam@firm.example>',
      'Subject: Signed engagement letter',
      'Date: Mon, 14 Dec 2026 09:12:00 +1100',
      'Message-ID: <letter-1@bakery.example>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b1"',
      '',
      '--b1',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hi Sam, attached is the signed letter.',
      '--b1',
      'Content-Type: application/pdf; name="Engagement letter.pdf"',
      'Content-Disposition: attachment; filename="Engagement letter.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      pdf.toString('base64'),
      '--b1--',
      '',
    ].join('\r\n'),
  );
  const recent = await svc.searchMail('');
  assert.deepEqual(recent.map((m) => m.subject), ['Signed engagement letter', 'Lunch?']);
  assert.equal(recent[0].from, 'Priya Shah <priya@bakery.example>');
  assert.equal(recent[0].attachments, true);
  assert.ok(f.st.asks.some((a) => a.path === '/graph/me/messages' && /orderby=receivedDateTime/.test(decodeURIComponent(a.query))));
  const found = await svc.searchMail('engagement');
  assert.deepEqual(found.map((m) => m.id), ['m-1']);
  assert.ok(f.st.asks.some((a) => a.consistency === 'eventual' && /\$search/.test(decodeURIComponent(a.query))));
  const raw = await svc.mailBytes('m-1');
  const parsed = EF.readEmlFile(raw);
  assert.equal(parsed.subject, 'Signed engagement letter');
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].name, 'Engagement letter.pdf');
  assert.deepEqual(Buffer.from(parsed.files[0].data), pdf, 'the attachment’s bytes come through whole');
  const text = EN.emailNoteText(EN.fieldsOf(parsed), { sender: 'Priya Shah' });
  assert.match(text, /^---\ntype: email\n/);
  assert.match(text, /email_id: "?<letter-1@bakery\.example>"?/);
  assert.match(text, /!\[\[Engagement letter\.pdf\]\]/);
  // Filed through the Inbox's own email door, into the chosen folder, attachments beside it.
  const app = read('src/main/app.ts');
  assert.match(app, /lifeApi\.landEmail\(fieldsOf\(parsed\), parsed\.files\.map\(\(x\) => \(\{ name: x\.name, data: x\.data \}\)\), \{ folder: f \}\)/);
  const life = read('src/main/life.ts');
  assert.match(life, /folder !== null \? `\$\{folder \? `\$\{folder\}\/` : ''\}Files\/\$\{ownStem\}`/);
});

test('sign-out wipes the tokens: the sealed file and the copy in memory go, Google’s token is revoked, the events go from every view', async () => {
  const f = await fake();
  const dir = mkdtempSync(path.join(work, 'd-'));
  const svc = service(f, dir, browser(f));
  await svc.setOwnClient('google', G_ID, 'desktop-secret-for-tests');
  await svc.signIn('google');
  f.st.gEvents.push({ id: 'g-1', summary: 'Pick-up', start: { date: day(0) }, end: { date: day(1) } });
  assert.equal((await svc.between(day(0), day(0))).length, 1);
  const rt = svc.store.get('google').tokens.refreshToken;
  assert.ok(existsSync(path.join(dir, 'connect-google.sealed')));
  const v = (await svc.signOut('google')).find((x) => x.provider === 'google');
  assert.equal(v.status, 'signed-out');
  assert.equal(v.account, undefined);
  assert.equal(svc.store.get('google'), null);
  assert.ok(!existsSync(path.join(dir, 'connect-google.sealed')), 'the sealed sign-in is gone from this PC');
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(f.st.revoked, [rt]);
  assert.deepEqual(await svc.between(day(0), day(0)), []);
  assert.equal(await svc.has(), false);
  // A new start finds nothing.
  assert.equal((await service(f, dir, browser(f)).views()).find((x) => x.provider === 'google').status, 'signed-out');
});

test('wired: Settings beside the calendars and findable, the calendar pipeline, the assistant’s calendar, the actions', () => {
  const app = read('src/main/app.ts');
  assert.match(app, /connect\.between\(from, to\)/, 'Outlook and Google events join the calendar links’');
  assert.match(app, /await connect\.has\(\)\)/);
  assert.match(app, /calendar: \(\) => \(waveDCalendar \? waveDCalendar\(\)/, 'calendar_get reads what Today shows');
  for (const h of ['connect:list', 'connect:sign-in', 'connect:sign-out', 'connect:own-client', 'connect:put', 'connect:todo', 'connect:mail-search', 'connect:mail-save']) assert.ok(app.includes(`handle('${h}'`), h);
  assert.ok(read('src/renderer/src/components/CalendarLinksSettings.tsx').includes('<ConnectionsSettings />'));
  const search = read('src/renderer/src/lib/settingsSearch.ts');
  assert.ok(search.includes("title: 'Microsoft 365 / Outlook'") && search.includes("title: 'Google Calendar'"));
  assert.ok(read('src/renderer/src/views/TasksView.tsx').includes("kind: 'task'"), 'a task goes on the calendar from its menu');
  assert.ok(read('src/renderer/src/views/meeting/MeetingTop.tsx').includes("kind: 'meeting'"), 'a meeting from its page');
  assert.match(read('src/renderer/src/views/today/CalendarDayEvents.tsx'), /Take notes/);
  // The redirect address and scopes, as registered.
  const cfg = read('src/main/connect/config.ts');
  assert.match(cfg, /http:\/\/127\.0\.0\.1\/callback/);
  assert.match(read('src/main/account/loopback.ts'), /redirectUri: `http:\/\/127\.0\.0\.1:\$\{port\}\/callback`/);
  // Only Graph and Google's calendar: never contacts or files.
  assert.doesNotMatch(read('src/main/connect/apis.ts'), /\/contacts|\/drive|Files\.Read/);
  assert.ok(ICS);
});
