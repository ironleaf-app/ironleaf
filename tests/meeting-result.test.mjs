// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-meeting-result-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const entry = path.join(work, 'entry.ts');
  const src = (p) => JSON.stringify(path.join(root, p));
  writeFileSync(
    entry,
    [
      `export * as result from ${src('src/shared/meeting-result.ts')};`,
      `export * as notes from ${src('src/shared/meeting-notes.ts')};`,
      `export * as ai from ${src('src/shared/ironleaf-ai.ts')};`,
      `export * as acctModel from ${src('src/renderer/src/components/account/accountMenuModel.ts')};`,
    ].join('\n'),
  );
  await build({ input: entry, platform: 'node', output: { file: path.join(work, 'm.mjs'), format: 'esm', codeSplitting: false }, logLevel: 'silent' });
  M = await import(pathToFileURL(path.join(work, 'm.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

test('generic meeting titles are detected and derived from notes or transcript', () => {
  const { isGenericMeetingTitle, deriveMeetingTitle } = M.result;
  assert.equal(isGenericMeetingTitle('Meeting 11 Dec 2026'), true);
  assert.equal(isGenericMeetingTitle('2026-12-11 Meeting'), true);
  assert.equal(isGenericMeetingTitle('Untitled'), true);
  assert.equal(isGenericMeetingTitle('Cash flow forecast with Dave'), false);
  assert.equal(deriveMeetingTitle('', [], 'Cash flow forecast and new saw'), 'Cash flow forecast and new saw');
  const fallback = deriveMeetingTitle('Agreed the cash flow forecast for the new saw goes to the bank by Tuesday.', []);
  assert.ok(fallback && fallback.length > 8 && fallback.length <= 64, `fallback title ok: ${fallback}`);
});

test('stripEmptyTemplateHeadings removes empty Agenda and Notes headings above Summary', () => {
  const { stripEmptyTemplateHeadings } = M.result;
  const raw = `---\ntype: meeting\ndate: 2026-12-11\n---\n\n## Agenda\n- \n\n## Notes\n\n## Summary\nWe agreed the yearly fee stays at $3,850 plus GST.\n`;
  const cleaned = stripEmptyTemplateHeadings(raw);
  assert.ok(!cleaned.includes('## Agenda'));
  assert.ok(!cleaned.includes('## Notes'));
  assert.ok(cleaned.includes('## Summary'));
  const kept = `## Agenda\n- Review cash flow forecast\n\n## Summary\nDone.\n`;
  assert.ok(stripEmptyTemplateHeadings(kept).includes('## Agenda'));
});

test('speakerTalkShares, extractKeyFigures, extractBookmarks, findMomentForText, firmDateOptions', () => {
  const { speakerTalkShares, extractKeyFigures, extractBookmarks, findMomentForText, firmDateOptions } = M.result;
  const lines = [
    { at: 0, who: 'Avery', text: 'Let us review the cash flow forecast for the new saw.' },
    { at: 18, who: 'Dave', text: 'The bank wants it by 15 December and the fee is $3,850 plus GST.' },
    { at: 42, who: 'Avery', text: 'Great, I will send it on Tuesday.' },
  ];
  const shares = speakerTalkShares(lines, {});
  assert.equal(shares.length, 2);
  assert.equal(shares[0].percent + shares[1].percent, 100);

  const figs = extractKeyFigures(lines);
  assert.ok(figs.some((f) => f.value.includes('$3,850') && f.at === 18));
  assert.ok(figs.some((f) => f.value.includes('15 December') && f.at === 18));

  const at = findMomentForText('bank wants the cash flow forecast', lines);
  assert.ok(at === 0 || at === 18);

  const bms = extractBookmarks('## Notes\n- [0:18] Bank deadline for new saw\n- [1:05] Insurance invoice check\n');
  assert.equal(bms.length, 2);
  assert.equal(bms[0].at, 18);
  assert.equal(bms[1].at, 65);

  const opts = firmDateOptions('by Friday', new Date('2026-12-11T12:00:00'));
  assert.ok(opts.length >= 2);
  assert.ok(opts.every((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.iso)));
});

test('accountMenuModel shows Pro / Plus / Standard plan instead of Sync', () => {
  const { planLine } = M.acctModel;
  const proView = {
    status: 'signed-in',
    persistent: true,
    me: {
      account: { id: '1', name: 'Avery Hart', email: 'avery@example.com' },
      plan: { id: 'pro', name: 'Pro' },
      entitlements: ['sync', 'ai'],
      devices: [],
    },
  };
  assert.equal(planLine(proView), 'Pro');
  const syncWithAiPro = {
    status: 'signed-in',
    persistent: true,
    me: {
      account: { id: '1', name: 'Avery Hart', email: 'avery@example.com' },
      plan: { id: 'personal-sync', name: 'Sync' },
      entitlements: ['sync', 'ai'],
      devices: [],
    },
  };
  assert.equal(planLine(syncWithAiPro, 'pro'), 'Pro');
  assert.equal(planLine(syncWithAiPro, 'plus'), 'Plus');
  assert.equal(planLine(syncWithAiPro, 'standard'), 'Standard');
});

test('remainingPlainWords summarises meeting hours and questions cleanly', () => {
  const { parseUsage, remainingPlainWords } = M.ai;
  const u = parseUsage({
    plan: 'pro',
    allowance: 16000,
    used: 1000,
    remaining: 15000,
    period: { start: Date.parse('2026-12-01T00:00:00Z'), end: Date.parse('2027-01-01T00:00:00Z') },
    equivalents: { question: 2, deep: 25, meetingHour: 70, dictationMinute: 1, voiceMinute: 15, readMinute: 18 },
  });
  const s = remainingPlainWords(u);
  assert.match(s, /214 hours of meetings/);
  assert.match(s, /7,500 questions/);
});
