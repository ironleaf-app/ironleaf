// What stands between code marks: only what is code is drawn as code.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { codeSaid } = await load('src/shared/code-said.ts');
const { renderMarkdown } = await load('src/renderer/src/lib/markdownRender.ts');

const SAID = {
  words: ['05:52 AEDT', '3 Nov 4:20 PM', 'Fri 20 Nov 10:00-11:30 AM', '6–8 PM', '14 & 15 Nov 2026', '2026-12-09', '~6 Feb 2027', '$218.60', 'US$31.5k', '£18,204.65', '20%', '2700 × 1160 mm', '24/7', '$73.20 ex GST', 'Dana Whitcombe', '77 Harbour Road', 'Server error (5xx)', 'Tide Roster.xlsx', 'Not started. The parts are ordered once the drawing is agreed.', '12'],
  mark: ['QH-508213', 'QHTM000518', '#3816-2047-9051', 'TD-KX4RM7PQ', '204418350076612', 'VHF', 'dana@lighthouse.example.com', '0400 000 000', 'K2048613T'],
  code: ['npm run build', 'src/main/app.ts', 'keeper-north-01', 'main', '--force', 'x = 2', '{{date+1w}}', '10.0.1', '192.0.2.55', 'sheet.addRow()', 'NODE_ENV', 'git status', 'https://example.com', 'g:\\Drive\\Copies', 'config.yaml', 'due: 2026-12-09', ''],
};
for (const [kind, all] of Object.entries(SAID)) test(`${kind}: ${all.length} of them`, () => { for (const s of all) assert.equal(codeSaid(s), kind, s); });

test('a page draws each as what it is, and keeps every letter', () => {
  const html = renderMarkdown('Paid `$218.60` on `9 Dec` for `QH-508213` with `npm run pay`.');
  assert.match(html, /<code class="says-words">\$218\.60<\/code> on <code class="says-words">9 Dec<\/code> for <code class="is-short says-mark">QH-508213<\/code> with <code class="is-short">npm run pay<\/code>/);
});
