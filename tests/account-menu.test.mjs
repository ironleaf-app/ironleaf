// node --test tests/account-menu.test.mjs — the account's lines in the menu on the notes' name (accountMenu.ts), for each
// state: signing in is always optional, billing shows only with something to manage, and signing out asks first.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = 'src/renderer/src/components/account/accountMenu.ts';
const work = mkdtempSync(path.join(tmpdir(), 'nv-acct-menu-'));
let M;
before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  // The window's own parts (the pages it opens, the question it asks) stand aside: only the lines are checked here.
  const aside = { name: 'aside', resolveId: (id) => (/(aboutState|Dialogs|accountState)$/.test(id) ? `\0${id}` : null), load: (id) => (id.startsWith('\0') ? 'export const openAboutPage = () => {}, confirm = async () => false, account = {}, openAccountPage = () => {}, signInFromAnywhere = () => {};' : null) };
  const entry = path.join(work, 'entry.ts');
  writeFileSync(entry, `export * from ${JSON.stringify(path.join(root, src))};\n`);
  await build({ input: entry, platform: 'node', plugins: [aside], output: { file: path.join(work, 'm.mjs'), format: 'esm' }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const words = (items) => items.map((i) => ('separator' in i ? '—' : (i.heading ?? i.label)));
const hint = (items, label) => items.find((i) => i.label === label)?.hint;
const signedIn = (o = {}) => ({ status: 'signed-in', persistent: true, online: true, licence: null, profile: { name: 'Ana Whitlock', email: 'ana@example.com' }, me: { account: { id: 'a1', name: 'Ana Whitlock', email: 'ana@example.com' }, plan: { id: o.plan ?? 'community', name: o.planName ?? 'Community', ...(o.renews ? { renews: o.renews } : {}) }, entitlements: o.has ?? [], devices: [], teams: o.teams ?? [] } });
const update = (stage, dismissed = false) => ({ enabled: true, autoDownload: true, current: '4.0.0', available: { version: '4.1.0', date: '', notes: '', canInstall: true, size: 1, dismissed }, checkedAt: null, stage, progress: null, error: null, updated: null, failed: null });

test('signed out: one line to sign in that says it is never needed', () => {
  for (const view of [null, { status: 'signed-out', persistent: true, licence: null }]) assert.deepEqual(words(M.accountItems(view, null, '4.0.0')), ['Sign in (you never have to)', 'About Ironleaf']);
});

test('signed in: who, the plan, billing only with something to manage, and the way out', () => {
  const free = M.accountItems(signedIn(), null, '4.0.0');
  assert.deepEqual(words(free), ['Ana Whitlock, ana@example.com', 'Account and plan', 'Sign out', '—', 'About Ironleaf']);
  assert.equal(hint(free, 'Account and plan'), 'Community');
  const paid = M.accountItems(signedIn({ plan: 'personal-sync', planName: 'Sync', has: ['sync'], renews: Date.now() + 864e5 }), null, '4.0.0');
  assert.ok(words(paid).includes('Manage billing'));
  assert.equal(hint(paid, 'Account and plan'), 'Sync');
});

test('the plan in a word: a team by its name, a plan by its own, a thank-you as Supporter', () => {
  const plan = (o, ai) => M.planWords(signedIn(o), ai);
  assert.equal(plan({ has: ['teams', 'sync'], teams: [{ id: 't', name: 'Harbour Roasters', role: 'owner' }] }), 'Harbour Roasters');
  assert.equal(plan({ has: ['teams'] }), 'Teams');
  assert.equal(plan({ planName: 'Plus', has: ['sync', 'ai'] }), 'Plus');
  assert.equal(plan({ planName: 'Community', has: ['ai'] }, 'pro'), 'Pro');
  for (const [ai, says] of [['pro', 'Pro'], ['plus', 'Plus'], ['standard', 'Standard']]) assert.equal(plan({ plan: 'personal-sync', planName: 'Sync', has: ['sync', 'ai'] }, ai), says);
  assert.equal(plan({ planName: 'Supporter', has: ['supporter'] }), 'Supporter');
});

test('while signing in, and where accounts are turned off', () => {
  assert.deepEqual(words(M.accountItems({ status: 'signing-in', persistent: true }, null, '4.0.0')), ['Finish signing in in your browser', 'Cancel signing in', 'About Ironleaf']);
  for (const status of ['off', 'unconfigured']) assert.deepEqual(words(M.accountItems({ status, persistent: true }, null, '4.0.0')), ['Account', 'About Ironleaf']);
});

test('the update shows where the version was, until it is put off', () => {
  const about = (u) => hint(M.accountItems(null, u, '4.0.0'), 'About Ironleaf');
  assert.equal(about(null), '4.0.0');
  assert.equal(about(update('ready')), 'Restart to update');
  assert.equal(about(update('downloading')), 'Downloading');
  assert.equal(about(update('idle')), 'Update available');
  assert.equal(about(update('idle', true)), '4.0.0');
});

test('signing out asks first and says the notes stay', () => {
  const file = readFileSync(path.join(root, src), 'utf8');
  assert.match(file, /if \(await confirm\('Sign out of Ironleaf\?', \{ message: 'Your notes stay exactly as they are\.[^}]+\}\)\) await account\.signOut\(\);/);
});
