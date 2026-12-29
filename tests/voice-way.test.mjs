// node --test tests/voice-way.test.mjs — how you write: learnt only from the pages chosen, kept as lines about how and never
// about what, and a draft said again that way with every fact held.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { load } from './desk-load.mjs';

const V = await load('src/shared/voice/way.ts');
const { registerVoice } = await load('src/main/parts/voice.ts');
const { VaultIndex } = await load('src/main/indexer.ts');
const dir = mkdtempSync(path.join(tmpdir(), 'nv-way-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const known = ['Mia Tran', 'Tom Reid', 'Sam Rivers'];

test('what is learnt is about how, never about what', () => {
  const got = V.readWay('Here is how:\n- Opens with "Hi" and the first name\n- Tells Mia about the lease a lot\n- Short sentences, often with no "I"\n- Charges $4,850 for kitchens\n- Often writes in January\n* Signs off with "Cheers,"\nThat is all.', known);
  assert.equal(got, '- Opens with "Hi" and the first name\n- Short sentences, often with no "I"\n- Signs off with "Cheers,"');
  assert.equal(V.readWay('I cannot tell from these.', known), null);
});

const DRAFT = 'Dear Mr Hart,\n\nThank you for your message regarding the invoice of $1,250 dated 3 December. The payment has not been received.\n\nCould you please advise when it will be paid?\n\nKind regards,\nSam\n';
test('a draft is said again line by line, and a line that would change a fact stays', () => {
  assert.match(V.putAsk(DRAFT, '- Short'), /How they write\n\n- Short[\s\S]*1\| Dear Mr Hart,[\s\S]*5\| Sam/);
  const got = V.readPut("1| Hi Mr Hart,\n2| Got your message about the $1,250 invoice from 3 December. Payment hasn't come through yet.\n3| Can you let me know when it'll be paid?\n4| Cheers,\n5| Sam", DRAFT, known);
  assert.equal(got.text, "Hi Mr Hart,\n\nGot your message about the $1,250 invoice from 3 December. Payment hasn't come through yet.\n\nCan you let me know when it'll be paid?\n\nCheers,\nSam\n");
  assert.deepEqual([got.put, got.kept], [4, 0]);
  const bad = V.readPut('2| Got your message about the $1,300 invoice from 3 December. Payment has come through.\n3| Can you tell Tom when it will be paid?', DRAFT, known);
  assert.deepEqual([bad.text, bad.put, bad.kept], [DRAFT, 0, 2]);
});

test('the name at the foot stays, though the AI puts how you sign off on its line', () => {
  const draft = 'Hi Ola,\n\nWe are unable to start before 20 January.\n\nSam';
  assert.equal(V.readPut("1| Hi Ola,\n2| Can't start before 20 January.\n3| Cheers,\nSam", draft, known).text, "Hi Ola,\n\nCan't start before 20 January.\n\nSam");
});

const LETTER = (n) => `# Letter ${n}\n\nHi Mia,\n\n${'Quick one about the yard and the lights, which I had another look at. '.repeat(6)}\n\nCheers,\nSam\n\n## Back of the page\n\nShe is worried about the lease\n`;
function app({ may = () => true, says = [] } = {}) {
  const index = new VaultIndex();
  const put = (rel, text, day = 1) => index.set(rel, text, Date.UTC(2026, 11, day), text.length);
  for (let i = 1; i <= 8; i++) put(`Letters/${i}.md`, LETTER(i), i);
  put('Letters/To me.md', LETTER(9).replace('Hi Mia', 'Hi Sam'), 20);
  put('Private notes/Diary.md', LETTER('private'), 21);
  put('Notes/Shed.md', '# Shed\n\nNot a letter.\n', 22);
  const asked = [];
  const on = {};
  const host = {
    index, dataDir: mkdtempSync(path.join(dir, 'a-')), libraryKey: () => 'k', isTemplate: () => false, me: () => 'Sam Rivers',
    recovery: {}, log: () => {}, aiMayRead: (paths) => paths.filter(may), askAi: async (o) => (asked.push(o), says.shift() ?? ''),
  };
  registerVoice((name, fn) => (on[name] = fn), host);
  return { on, asked, put, host };
}
const LINES = '- Opens with Hi\n- Short sentences\n- Signs off with Cheers';

test('it learns from the last six letters you wrote, never a private one, one to you, or the back of a page', async () => {
  const { on, asked, host } = app({ may: (p) => p !== 'Letters/8.md', says: [LINES] });
  const before = await on['voice:get']();
  assert.deepEqual(before.now.map((p) => [p.path, !!p.closed]), [['Letters/8.md', true], ...[7, 6, 5, 4, 3].map((n) => [`Letters/${n}.md`, false])]);
  assert.equal(asked.length, 0, 'nothing goes to anybody until it is pressed');
  const now = await on['voice:learn']();
  assert.equal(now.words, LINES);
  assert.deepEqual(asked[0].of, [7, 6, 5, 4, 3].map((n) => `Letters/${n}.md`));
  assert.doesNotMatch(asked[0].words, /lease|private/);
  assert.doesNotMatch(readFileSync(path.join(host.dataDir, 'voice', 'k.json'), 'utf8'), /yard|lights/, 'the pages are not kept');
});
test('or from pages you choose; your own words for it are kept as yours, and used', async () => {
  const { on, asked } = app({ says: ['1| Hi Mia,\n2| Skip’s booked.'] });
  const chosen = await on['voice:set']({ from: 'pages', pages: ['Letters/2.md', 'Private notes/Diary.md', 'Letters/2.md'] });
  assert.deepEqual(chosen.now.map((p) => p.path), ['Letters/2.md']);
  await assert.rejects(() => on['voice:put']('Hi Mia,\n\nThe skip is booked.'), /hasn’t learnt/);
  assert.equal((await on['voice:set']({ words: '- Short' })).at, null);
  assert.equal((await on['voice:put']('Hi Mia,\n\nThe skip is booked.')).text, 'Hi Mia,\n\nSkip’s booked.');
  assert.match(asked[0].words, /- Short/);
  assert.doesNotMatch(asked[0].words, /yard/, 'only the lines and the draft are sent, not the pages');
});
test('a page about to be put your way, one made for a reader and a kept message are not what it learns from', async () => {
  const { on, put } = app();
  put('Letters/Made.md', `---\nfrom_page: "[[Shed]]"\n---\n${LETTER('made')}`, 23);
  put('Letters/Kept.md', `---\nmessage_to: Mia\n---\n${LETTER('kept')}`, 24);
  assert.deepEqual((await on['voice:get']('Letters/7.md')).now.map((p) => p.path), [8, 6, 5, 4, 3, 2].map((n) => `Letters/${n}.md`));
});
test('a page the AI has put your way is not one of your letters after that, unless you choose it', async () => {
  const { on, put, host } = app({ says: ['1| Hi Mia,\n2| Skip’s booked.'] });
  await on['voice:set']({ words: '- Short' });
  await on['voice:put']('Hi Mia,\n\nThe skip is booked.', 'Letters/6.md');
  assert.deepEqual((await on['voice:get']()).now.map((p) => p.path), [8, 7, 5, 4, 3, 2].map((n) => `Letters/${n}.md`));
  assert.deepEqual((await on['voice:set']({ from: 'pages', pages: ['Letters/6.md'] })).now.map((p) => p.path), ['Letters/6.md']);
  assert.ok(!(await on['voice:set']({ from: 'letters' })).now.some((p) => p.path === 'Letters/6.md'), 'and changing what it learns from forgets nothing');
  put('Letters/Six again.md', LETTER(6), 25);
  host.recovery.onRenamed('Letters/6.md', 'Letters/Six again.md');
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(!(await on['voice:get']()).now.some((p) => p.path === 'Letters/Six again.md'), 'nor does a new name');
  assert.deepEqual((await on['voice:set']({ from: 'pages' })).now.map((p) => p.path), ['Letters/Six again.md'], 'and a page you chose is still chosen');
});
test('a page too long is said to be, never cut short', async () => {
  const { on } = app();
  await on['voice:set']({ words: '- Short' });
  await assert.rejects(() => on['voice:put']('Hi Mia,\n\n' + 'The skip is booked. '.repeat(3000)), /too long/);
});
test('too little to go by is said, and a note kept from the AI is not put', async () => {
  const { on } = app({ may: (p) => p !== 'Notes/Shed.md' });
  await on['voice:set']({ from: 'pages', pages: ['Notes/Shed.md'], words: '- Short' });
  await assert.rejects(() => on['voice:learn'](), /too little/);
  await assert.rejects(() => on['voice:put']('Not a letter.', 'Notes/Shed.md'), /kept from the AI/);
});
