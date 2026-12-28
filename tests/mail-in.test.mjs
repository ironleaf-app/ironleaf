// node --test tests/mail-in.test.mjs — Mail to Ironleaf (3.1, 9 Dec 2026): the small IMAP client (src/main/imap.ts)
// against a made-up server (greeting, sign-in, literals split across packets, a non-English folder name, MOVE and the
// COPY fallback, a server that stops answering, TLS with a checked certificate), and the service (src/main/mail-in.ts):
// new mail lands once, is marked read or moved, the password is sealed and never written plain or logged.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-mailin-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, ['src/main/imap.ts', 'src/main/mail-in.ts', 'src/shared/email-file.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, f))};`).join('\n'));
  await build({ input: entry, platform: 'node', external: ['yaml', 'electron', /^node:/], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

/** A made-up message: a subject, a sender, plain words and a small attachment. */
const message = (n) =>
  [
    'From: June Park <june@example.invalid>',
    'To: capture@example.invalid',
    `Subject: =?utf-8?Q?Quote_for_the_awning_=E2=80=94_${n}?=`,
    'Date: Mon, 7 Dec 2026 09:30:00 +1000',
    `Message-ID: <made-up-${n}@example.invalid>`,
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    `Here is the quote, number ${n}. See https://example.invalid/track (never opened).`,
    '--b1',
    'Content-Type: text/plain; name="quote.txt"',
    'Content-Disposition: attachment; filename="quote.txt"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from('Awning: 1,200 dollars').toString('base64'),
    '--b1--',
    '',
  ].join('\r\n');

/** A made-up IMAP server: messages by UID, a script of what it answers. */
function fakeServer(o = {}) {
  const box = { validity: o.validity ?? '77', folder: o.folder ?? 'INBOX', msgs: (o.msgs ?? [1, 2]).map((uid) => ({ uid, seen: false, body: Buffer.from(message(uid)) })), moved: [], copied: [], logins: [], commands: [] };
  const caps = o.caps ?? 'IMAP4rev1 MOVE UIDPLUS';
  const handler = (sock) => {
    if (o.silent) return;
    sock.write(`* OK [CAPABILITY ${caps}] Made-up server ready\r\n`);
    let buf = Buffer.alloc(0);
    let pending = null; // { line, need }
    const run = (line, lits) => {
      const m = /^(\S+) (.*)$/.exec(line);
      if (!m) return;
      const [, tag, rest] = m;
      box.commands.push(rest.replace(/^LOGIN .*/, 'LOGIN …'));
      const ok = (w = 'done') => sock.write(`${tag} OK ${w}\r\n`);
      if (/^LOGIN/i.test(rest)) {
        const q = [...rest.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1].replace(/\\(.)/g, '$1'));
        const [u, p] = lits.length ? lits.map((b) => b.toString('utf8')) : q;
        box.logins.push(u);
        if (u === (o.user ?? 'me@example.invalid') && p === (o.pass ?? 'app-pass-1')) return ok(`[CAPABILITY ${caps}] Signed in`);
        return sock.write(`${tag} NO [AUTHENTICATIONFAILED] Wrong user name or password\r\n`);
      }
      if (/^SELECT/i.test(rest)) {
        const name = /"(.*)"/.exec(rest)?.[1];
        if (name !== box.folder) return sock.write(`${tag} NO No such folder\r\n`);
        sock.write(`* ${box.msgs.length} EXISTS\r\n* OK [UIDVALIDITY ${box.validity}] ok\r\n`);
        return ok('[READ-WRITE] Selected');
      }
      if (/^UID SEARCH UNSEEN/i.test(rest)) {
        sock.write(`* SEARCH ${box.msgs.filter((x) => !x.seen).map((x) => x.uid).join(' ')}\r\n`);
        return ok();
      }
      let f = /^UID FETCH ([\d,]+) \(UID RFC822\.SIZE\)/i.exec(rest);
      if (f) {
        for (const uid of f[1].split(',').map(Number)) {
          const i = box.msgs.findIndex((x) => x.uid === uid);
          if (i >= 0) sock.write(`* ${i + 1} FETCH (UID ${uid} RFC822.SIZE ${o.huge === uid ? 99999999 : box.msgs[i].body.length})\r\n`);
        }
        return ok();
      }
      f = /^UID FETCH (\d+) \(UID BODY\.PEEK\[\]\)/i.exec(rest);
      if (f) {
        const uid = Number(f[1]);
        const i = box.msgs.findIndex((x) => x.uid === uid);
        const body = box.msgs[i].body;
        // The literal split across packets, as a real network does.
        const head = Buffer.from(`* ${i + 1} FETCH (UID ${uid} BODY[] {${body.length}}\r\n`);
        const all = Buffer.concat([head, body, Buffer.from(')\r\n'), Buffer.from(`${tag} OK done\r\n`)]);
        sock.write(all.subarray(0, 30));
        setTimeout(() => sock.write(all.subarray(30, 200)), 5);
        setTimeout(() => sock.write(all.subarray(200)), 10);
        return;
      }
      f = /^UID STORE (\d+) \+FLAGS\.SILENT \(([^)]*)\)/i.exec(rest);
      if (f) {
        const msg = box.msgs.find((x) => x.uid === Number(f[1]));
        if (msg && /\\Seen/.test(f[2])) msg.seen = true;
        if (msg && /\\Deleted/.test(f[2])) msg.deleted = true;
        return ok();
      }
      f = /^UID (MOVE|COPY) (\d+) "(.*)"/i.exec(rest);
      if (f) {
        const uid = Number(f[2]);
        (f[1].toUpperCase() === 'MOVE' ? box.moved : box.copied).push({ uid, to: f[3] });
        if (f[1].toUpperCase() === 'MOVE') box.msgs = box.msgs.filter((x) => x.uid !== uid);
        return ok();
      }
      if (/^UID EXPUNGE/i.test(rest)) return ok();
      if (/^CAPABILITY/i.test(rest)) {
        sock.write(`* CAPABILITY ${caps}\r\n`);
        return ok();
      }
      if (/^LOGOUT/i.test(rest)) {
        sock.write('* BYE Bye\r\n');
        ok();
        return sock.end();
      }
      sock.write(`${tag} BAD Unknown\r\n`);
    };
    let lits = [];
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (pending && pending.need >= 0) {
          if (buf.length < pending.need) return;
          lits.push(buf.subarray(0, pending.need));
          buf = buf.subarray(pending.need);
          pending = { line: pending.line, need: -1 };
        }
        const at = buf.indexOf('\r\n');
        if (at < 0) return;
        const line = buf.subarray(0, at).toString('utf8');
        buf = buf.subarray(at + 2);
        const full = pending ? pending.line + line : line;
        const lit = /\{(\d+)\}$/.exec(line);
        if (lit) {
          pending = { line: full.replace(/\{\d+\}$/, ''), need: Number(lit[1]) };
          sock.write('+ go on\r\n');
          continue;
        }
        pending = null;
        run(full, lits);
        lits = [];
      }
    });
    sock.on('error', () => {});
  };
  return { box, handler };
}

async function listen(handler) {
  const server = net.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port, connect: () => net.connect(server.address().port, '127.0.0.1') };
}

test('replies are read whole: literals across packets, long lines refused', () => {
  const r = new M.ReplyReader();
  assert.deepEqual(r.push(Buffer.from('* 1 FETCH (UID 4 BODY[] {5}\r\nhe')), []);
  const out = r.push(Buffer.from('llo)\r\nN1 OK done\r\n'));
  assert.equal(out.length, 2);
  assert.equal(out[0].literals[0].toString(), 'hello');
  assert.equal(out[1].text, 'N1 OK done');
  assert.throws(() => new M.ReplyReader().push(Buffer.alloc(M.MAX_LINE + 10, 0x61)), /too long/);
  assert.throws(() => new M.ReplyReader().push(Buffer.from(`* 1 FETCH (BODY[] {${M.MAX_LITERAL + 1}}\r\n`)), /too large/);
});

test('quoting, folder names in modified UTF-7, SEARCH and FETCH replies', () => {
  assert.equal(M.quoted('pa"ss\\word'), '"pa\\"ss\\\\word"');
  assert.equal(M.quoted('line\r\nbreak'), null);
  assert.equal(M.quoted('pässword'), null, 'eight-bit goes as a literal instead');
  assert.equal(M.folderName('Entwürfe'), 'Entw&APw-rfe');
  assert.equal(M.folderName('A & B'), 'A &- B');
  assert.equal(M.folderName('INBOX'), 'INBOX');
  assert.deepEqual(M.searchUids([{ text: '* SEARCH 9 4 7', literals: [] }, { text: '* OK fine', literals: [] }]), [4, 7, 9]);
  assert.deepEqual(M.fetched([{ text: '* 2 FETCH (UID 12 RFC822.SIZE 3400)', literals: [] }]), [{ uid: 12, size: 3400 }]);
  assert.equal(M.serverWords('[AUTHENTICATIONFAILED] Wrong\r\npassword'), 'Wrong password');
});

test('settings are cleaned: a server name only, a sane port, a known interval', () => {
  assert.equal(M.cleanHost('imaps://imap.example.com:993/path'), 'imap.example.com');
  assert.equal(M.cleanHost('bad host name'), '');
  const c = M.cleanMailConfig({ host: 'IMAP.Example.com', port: 99999, every: 7, after: 'delete', folder: '', user: ' me@example.invalid ' });
  assert.equal(c.host, 'imap.example.com');
  assert.equal(c.port, 993);
  assert.equal(c.every, 15);
  assert.equal(c.after, 'read');
  assert.equal(c.folder, 'INBOX');
  assert.equal(c.user, 'me@example.invalid');
});

test('the client signs in, finds unread mail, fetches it whole and marks it read', async () => {
  const { box, handler } = fakeServer();
  const s = await listen(handler);
  try {
    const c = await M.ImapClient.open({ host: 'imap.example.invalid', port: s.port, user: 'me@example.invalid', pass: 'app-pass-1', connect: s.connect, timeout: 3000 });
    assert.ok(c.capabilities.has('MOVE'));
    assert.equal(await c.select('INBOX'), '77');
    assert.deepEqual(await c.unseen(), [1, 2]);
    const sizes = await c.sizes([1, 2]);
    assert.equal(sizes.get(1), box.msgs[0].body.length);
    const raw = await c.message(1);
    assert.equal(raw.toString(), message(1), 'the message comes back byte for byte');
    await c.markRead(1);
    assert.equal(box.msgs[0].seen, true);
    await c.move(2, 'Ironleaf');
    assert.deepEqual(box.moved, [{ uid: 2, to: 'Ironleaf' }]);
    await c.logout();
    assert.ok(!box.commands.some((x) => x.includes('app-pass-1')), 'the password goes only in the sign-in');
  } finally {
    s.server.close();
  }
});

test('a password with letters beyond ASCII goes as a literal; a wrong one is refused in plain words', async () => {
  const { box, handler } = fakeServer({ pass: 'pässwörd' });
  const s = await listen(handler);
  try {
    const c = await M.ImapClient.open({ host: 'x.invalid', port: s.port, user: 'me@example.invalid', pass: 'pässwörd', connect: s.connect, timeout: 3000 });
    await c.logout();
    await assert.rejects(M.ImapClient.open({ host: 'x.invalid', port: s.port, user: 'me@example.invalid', pass: 'wrong', connect: s.connect, timeout: 3000 }), /didn’t accept that sign-in: Wrong user name or password/);
    assert.equal(box.logins.length, 2);
  } finally {
    s.server.close();
  }
});

test('without MOVE, a message is copied then marked read and deleted', async () => {
  const { box, handler } = fakeServer({ caps: 'IMAP4rev1' });
  const s = await listen(handler);
  try {
    const c = await M.ImapClient.open({ host: 'x.invalid', port: s.port, user: 'me@example.invalid', pass: 'app-pass-1', connect: s.connect, timeout: 3000 });
    await c.select('INBOX');
    await c.move(1, 'Ironleaf');
    assert.deepEqual(box.copied, [{ uid: 1, to: 'Ironleaf' }]);
    assert.equal(box.msgs[0].seen, true);
    assert.equal(box.msgs[0].deleted, true);
    await c.logout();
  } finally {
    s.server.close();
  }
});

test('a server that never answers times out instead of hanging', async () => {
  const { handler } = fakeServer({ silent: true });
  const s = await listen(handler);
  try {
    const t0 = Date.now();
    await assert.rejects(M.ImapClient.open({ host: 'x.invalid', port: s.port, user: 'u', pass: 'p', connect: s.connect, timeout: 300 }), /didn’t answer/);
    assert.ok(Date.now() - t0 < 2000);
  } finally {
    s.server.close();
  }
});

test('TLS: a certificate it trusts signs in; one it doesn’t is refused', async (t) => {
  const dir = path.join(work, 'tls');
  mkdirSync(dir, { recursive: true });
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore', timeout: 30000 });
  if (made.status !== 0) return t.skip('openssl is not on this PC');
  const cert = readFileSync(path.join(dir, 'c.pem'), 'utf8');
  const { handler } = fakeServer();
  const server = tls.createServer({ key: readFileSync(path.join(dir, 'k.pem')), cert }, handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const c = await M.ImapClient.open({ host: 'localhost', port, user: 'me@example.invalid', pass: 'app-pass-1', ca: cert, timeout: 3000 });
    assert.equal(await c.select('INBOX'), '77');
    await c.logout();
    await assert.rejects(M.ImapClient.open({ host: 'localhost', port, user: 'me@example.invalid', pass: 'app-pass-1', timeout: 3000 }), /certificate couldn’t be trusted/);
  } finally {
    server.close();
  }
});

/** A stand-in for the OS's protected store: reversible, never the plain words. */
const protect = { available: () => true, ready: async () => true, seal: async (s) => Buffer.from(`SEALED:${Buffer.from(s).toString('base64').split('').reverse().join('')}`), open: async (b) => Buffer.from(b.toString().slice(7).split('').reverse().join(''), 'base64').toString() };

function service(s, extra = {}) {
  const dataDir = mkdtempSync(path.join(work, 'data-'));
  const landed = [];
  const logs = [];
  const svc = new M.MailIn({ dataDir, protect, land: async (raw) => (landed.push(Buffer.from(raw).toString()), `Inbox/m${landed.length}.md`), changed: () => {}, log: (m) => logs.push(m), connect: s.connect, timeout: 3000, ...extra });
  return { svc, dataDir, landed, logs };
}

test('the service: new mail lands once, is marked read, and the next look finds nothing new', async () => {
  const { box, handler } = fakeServer({ msgs: [5, 6, 7] });
  const s = await listen(handler);
  try {
    const { svc, dataDir, landed } = service(s);
    let v = await svc.set({ on: true, host: 'imap.example.invalid', port: 993, user: 'me@example.invalid', folder: 'INBOX', after: 'read', every: 15 }, 'app-pass-1');
    assert.equal(v.hasPassword, true);
    v = await svc.check();
    assert.equal(v.ok, true, v.words);
    assert.equal(landed.length, 3);
    assert.match(v.words, /3 new messages put in your Inbox/);
    assert.ok(box.msgs.every((m) => m.seen));
    assert.ok(v.lastChecked > 0);
    // Not read again even if the server forgot the flag.
    box.msgs[0].seen = false;
    v = await svc.check();
    assert.equal(landed.length, 3, 'nothing lands twice');
    assert.equal(v.words, 'No new mail.');
    // The password is sealed, never plain, and never in the settings file.
    const files = readdirSync(dataDir);
    for (const f of files) assert.ok(!readFileSync(path.join(dataDir, f)).toString().includes('app-pass-1'), `${f} has no plain password`);
    assert.ok(files.includes('mail-in-key.bin'));
    svc.stop();
  } finally {
    s.server.close();
  }
});

test('the service moves when asked, skips huge messages, and says why a look failed without the password', async () => {
  const { box, handler } = fakeServer({ msgs: [1, 2], huge: 2 });
  const s = await listen(handler);
  try {
    const { svc, landed, logs } = service(s);
    await svc.set({ on: true, host: 'imap.example.invalid', user: 'me@example.invalid', after: 'move', moveTo: 'Filed' }, 'app-pass-1');
    let v = await svc.check();
    assert.equal(landed.length, 1);
    assert.deepEqual(box.moved, [{ uid: 1, to: 'Filed' }]);
    assert.match(v.words, /too large/);
    await svc.set({}, 'wrong-pass-9');
    v = await svc.check();
    assert.equal(v.ok, false);
    assert.match(v.words, /didn’t accept that sign-in/);
    assert.ok(logs.length && logs.every((m) => !m.includes('wrong-pass-9')), 'the log has the reason, never the password');
    v = await svc.forget();
    assert.equal(v.hasPassword, false);
    assert.equal(v.on, false);
    svc.stop();
  } finally {
    s.server.close();
  }
});

test('the made-up message reads as an email with its attachment (the Inbox door files it)', () => {
  const doc = M.readEmlFile(new TextEncoder().encode(message(3)));
  assert.equal(doc.subject, 'Quote for the awning — 3');
  assert.match(doc.from, /June Park/);
  assert.match(doc.words, /Here is the quote, number 3/);
  assert.equal(doc.files.length, 1);
  assert.equal(doc.files[0].name, 'quote.txt');
  assert.equal(new TextDecoder().decode(doc.files[0].data), 'Awning: 1,200 dollars');
});
