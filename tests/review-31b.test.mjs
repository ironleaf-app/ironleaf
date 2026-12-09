// node --test tests/review-31b.test.mjs — the 3.1 outside review of the newest renderer code (9 Dec 2026): the tag page,
// links in a task's words, the row menus, a person's rooms and the reading place. Each finding that held up is pinned
// here: a task's due day read as the PC's own day, a link never found inside another word, a tag never inside a web
// address, a heading kept on a task's link, a name found past a longer one, "Open in Meetings" for every meeting, a tag
// page's jumps kept to its own pane, and no scroll watcher for a note with no outline. The main-process review ("M#"):
// a bracketed percent still a share, a hex-written mapped address never asked, a refused page's body let go at once,
// and find and replace's worker built in every build, development too.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, 'src/renderer/src', p), 'utf8');
const work = mkdtempSync(path.join(tmpdir(), 'nv-review31b-'));
let R;
const M = {};
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  await build({ input: path.join(root, 'src/renderer/src/lib/openRules.ts'), platform: 'node', output: { file: path.join(work, 'r.mjs'), format: 'esm' }, logLevel: 'silent' });
  R = await import(pathToFileURL(path.join(work, 'r.mjs')).href);
  for (const [name, file] of Object.entries({ calc: 'src/shared/calc.ts', w: 'src/main/web-read.ts' })) {
    await build({ input: path.join(root, file), platform: 'node', external: [/^node:/], output: { file: path.join(work, `${name}.mjs`), format: 'esm' }, logLevel: 'silent' });
    M[name] = await import(pathToFileURL(path.join(work, `${name}.mjs`)).href);
  }
});
after(() => rmSync(work, { recursive: true, force: true }));

test('#1 a tag page reads a task’s due day as the PC’s own day, never as midnight in London', () => {
  const src = read('views/TagPage.tsx');
  assert.doesNotMatch(src, /Date\.parse\(t\.due\)/, 'a YYYY-MM-DD due day parsed by Date.parse is UTC midnight: a day early west of London');
  assert.match(src, /dateOf\(t\.due\)/, 'the one local-day reader (shared/hub dateOf)');
});

test('#2 a task’s link is found as a whole word, a tag never inside a web address', () => {
  const al = R.wordParts('Always email Al', 'Always email [[Al]]');
  assert.deepEqual(al, [{ text: 'Always email ' }, { text: 'Al', link: 'Al' }]);
  // A link joined to its ending ("[[Plan]]s") is still found when no whole word is.
  assert.deepEqual(R.wordParts('Plans due', '[[Plan]]s due'), [{ text: 'Plan', link: 'Plan' }, { text: 's due' }]);
  const url = R.wordParts('See https://example.com/#work and #work', 'See https://example.com/#work and #work');
  assert.deepEqual(url, [{ text: 'See https://example.com/#work and ' }, { text: '#work', tag: 'work' }]);
});

test('#5 a task’s link keeps its heading or block, so it opens there', () => {
  const parts = R.wordParts('Read milestones and Plan', 'Read [[Project Plan#Milestones|milestones]] and [[Plan#^b1]]');
  assert.deepEqual(parts, [{ text: 'Read ' }, { text: 'milestones', link: 'Project Plan#Milestones' }, { text: ' and ' }, { text: 'Plan', link: 'Plan#^b1' }]);
  // Shown as written, the raw link still reads as its name.
  assert.equal(R.wordParts('[[Project Plan#Milestones]] now', '[[Project Plan#Milestones]] now').map((p) => p.text).join(''), 'Project Plan now');
});

test('#4 a person is found in a room record past a longer name that starts with theirs', () => {
  const notes = [{ path: 'Trips/Japan.md', title: 'Japan', props: { type: 'trip', travellers: 'Samantha, Sam' } }];
  const rooms = R.personInRooms(notes, ['Sam']);
  assert.equal(rooms.length, 1);
  assert.deepEqual(rooms[0].notes.map((n) => n.path), ['Trips/Japan.md']);
  assert.deepEqual(R.personInRooms([{ path: 'Trips/Bali.md', title: 'Bali', props: { type: 'trip', travellers: 'Samantha' } }], ['Sam']), []);
});

test('#3 "Open in Meetings" opens every meeting there, typed or not (a Meetings/ note, a stand-up by its name)', () => {
  const src = read('components/rowMenus.ts');
  const body = src.slice(src.indexOf('export function meetingMenu'), src.indexOf('export function cardMenu'));
  assert.match(body, /openModule\('meetings', `meeting:\$\{encodeURIComponent\(path\)\}`\)/, 'a meeting with no type: still its page in Meetings');
});

test('#6 a tag page’s numbers jump within its own pane, never by an id two tag pages share', () => {
  const src = read('views/TagPage.tsx');
  assert.doesNotMatch(src, /document\.getElementById/);
  assert.doesNotMatch(src, /id=\{?[`"]tg-/, 'no fixed ids on the cards');
  assert.match(src, /pageRef\.current\?\.querySelector/);
});

test('#7 the reading place watches no scrolling when there is no outline to light', () => {
  const src = read('views/note/ContextRail.tsx');
  const hook = src.slice(src.indexOf('function useReadingPlace'), src.indexOf('function Outline'));
  assert.match(hook, /useEffect\(\(\) => \{\s*(?:\/\/[^\n]*\s*)?if \(!heads\.length\) return;/);
});

// ── The second (main-process) review: "M#" ──────────────────────────────────────────────────────────────────────────

test('M#1 a percent in brackets is still a share beside + or -', () => {
  const one = (line) => M.calc.evaluateCalcLine(line, M.calc.createCalcScope())?.value;
  assert.equal(one('200 + (10%)'), 220);
  assert.equal(one('200 - (10%)'), 180);
  assert.equal(one('200 + 10%'), 220);
  assert.equal(one('(10%)'), 0.1, 'a lone one is still a hundredth');
  assert.equal(one('200 + (5 + 5)'), 210);
});

test('M#2 a link-local address written as a hex mapped IPv6 is never asked, as the dotted one is', () => {
  assert.equal(M.w.neverIp('::ffff:169.254.169.254'), true);
  assert.equal(M.w.neverIp('::ffff:a9fe:a9fe'), true);
  assert.equal(M.w.neverIp('[0:0:0:0:0:ffff:a9fe:a9fe]'), true);
  assert.equal(M.w.neverIp('::ffff:c0a8:0104'), false, 'a home network address stays allowed for a local calendar');
});

test('M#3 a page refused (an error answer, or a file) lets its body go at once', async () => {
  const lookup = async () => ['203.0.113.5'];
  for (const [status, type, said] of [[404, 'text/html', /answered 404/], [200, 'application/pdf', /a file, not a page/]]) {
    let cancelled = false;
    const res = { ok: status === 200, status, url: '', headers: new Headers({ 'content-type': type }), body: { cancel: async () => void (cancelled = true) }, text: async () => '' };
    await assert.rejects(M.w.readPage('https://example.com/report', async () => res, lookup), said);
    assert.equal(cancelled, true, `the ${status} ${type} body is cancelled`);
  }
});

test('M#4 find and replace’s worker is built with the app itself, in development too, so a slow pattern can be stopped', () => {
  const config = readFileSync(path.join(root, 'electron.vite.config.ts'), 'utf8');
  assert.match(config, /build-replace-worker\.mjs/, 'the main bundle’s build lays replace-worker.cjs beside it');
  assert.match(config, /writeBundle/);
});

test('3.1 QA: the meaning and speaker workers are built with the app itself, so models never run on the main thread', () => {
  const config = readFileSync(path.join(root, 'electron.vite.config.ts'), 'utf8');
  assert.match(config, /build-meaning-worker\.mjs/, 'every build lays meaning-worker.cjs beside the main bundle');
  assert.match(config, /build-speaker-worker\.mjs/, 'every build lays speaker-worker.cjs beside the main bundle');
});
