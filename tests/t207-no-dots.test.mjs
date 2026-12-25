// Nothing a person reads is cut off with dots: it wraps, or only so many whole lines show and the rest comes up under the
// pointer (desk/whole.ts). Every style sheet is read for truncation, and every source for words sliced and dotted; only
// what a model reads, a log's own marks and excerpts of a search are let through.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const cssOf = (dir) => readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.css')).map((f) => `${dir}/${f}`);
const SHEETS = cssOf('src/renderer/src/desk/css');
const walk = (dir, out = []) => {
  for (const e of readdirSync(path.join(root, dir))) {
    const rel = `${dir}/${e}`;
    if (statSync(path.join(root, rel)).isDirectory()) walk(rel, out);
    else if (/\.tsx?$/.test(e)) out.push(rel);
  }
  return out;
};
const SOURCES = [...walk('src/renderer/src'), ...walk('src/shared'), ...walk('src/main')];
// Allow-list (reported in the report): only model-facing words keep slice+… (the agent's own
// shorteners and payload caps, never shown to a person), explicit cut markers (a log file, model context
// trims that say where they cut) and the search excerpt markers (the app's word-edge snippets, pinned by
// t200, and the published site's own search). t212 also sees the list shape (`? '…'`, `+ '…'`): person-visible
// lists now read ", and N more" instead; the excerpt markers (citation quotes, archive and index snippets)
// and model tool lists stay, each entered below. Nothing a person reads in the app is on it.
const ALLOW_JS = [
  // What the chat's model is sent of a long answer, a tool's result or a tool's fields.
  ['main/ai/history.ts', 'line.slice(0, most)'],
  ['main/ai/history.ts', 't.content.slice(0, eac'],
  ['main/ai/loop.ts', 'const short = (text'],
  ['main/ai/shape.ts', 'said.slice(0, notes)'],
  ['main/ai/shape.ts', 'what.length > most'],
  // Excerpts of what was found, marked where they are cut from the note.
  ['main/omni-index.ts', 'one.slice(0, max - 1)'],
  ['main/omni-index.ts', 'clean.slice(0, upTo(maxLen - 1))'],
  ['main/omni-index.ts', "start > 0 && sentence === undefined ? '…'"],
  ['main/omni-index.ts', "end < clean.length ? '…'"],
  ['shared/agent-access.ts', 'slice(0, max'],
  ['shared/agent-access.ts', 'cut short here'],
  ['shared/assistant-memory.ts', 'FACT_CHARS'],
  ['shared/task-write.ts', 'already there'],
  ['shared/site-publish.ts', 'p.x.slice'],
  // Document design passes labelled source excerpts to the model within its input budget.
  ['shared/design-doc.ts', 'plain.slice(0, half)'],
  ['shared/snippet.ts', "…'"],
  ['main/agent-access.ts', 'p.summary.slice'],
  ['main/agent-full.ts', 'slice(0, 599)'],
  ['main/agent-full.ts', 'slice(0, 299)'],
  ['main/agent.ts', '[…the rest of the note'],
  ['main/agent.ts', "f.words || '…'"],
  ['main/agent.ts', 'OLD_ANSWER_CHARS'],
  ['main/error-log.ts', 'slice(0, max - 1)'],
  ['main/office-edit.ts', 'c.formula.slice'],
  ['main/office-edit.ts', 's.slice(0, max - 1)'],
  ['main/office-edit.ts', 'v.slice(0, n - 1)'],
  ['shared/notebook.ts', 'w.slice(0, words)'],
  ['shared/publications.ts', 'flat.slice(from, at + 110)'],
  ['main/indexer.ts', 'SNIPPET_CHARS'],
  ['shared/skills.ts', 'description.slice(0, 297)'],
  ['main/agent.ts', 'edits.slice(0, 6)'],
  ['main/agent.ts', 'lost.slice(0, 25)'],
  ['main/work/meetings.ts', 'x.people.slice(0, 6)'],
  // 23 Nov 2026: the account service's log line shortens the account id on purpose (the log file never holds
  // the whole id); the log is not shown in the app, like error-log.ts's marked cuts above.
  ['main/account/service.ts', 'profile.sub.slice(0, 8)'],
];

test('no truncation outside the allow-list', () => {
  assert.ok(SHEETS.length > 20, `the scan covers every sheet (${SHEETS.length})`);
  assert.ok(SOURCES.length > 750, `the scan covers every source (${SOURCES.length})`);
  const bad = [];
  for (const f of SHEETS) {
    const src = stripComments(read(f));
    for (const m of src.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const sel = m[1].trim().slice(-100).replace(/\s+/g, ' '), body = m[2];
      if (/text-overflow\s*:\s*ellipsis/.test(body)) bad.push(`${f} :: ${sel} { text-overflow:ellipsis }`);
      if (/(?:-webkit-)?line-clamp\s*:\s*(?!unset|none)/.test(body)) bad.push(`${f} :: ${sel} { line-clamp }`);
    }
  }
  for (const f of SOURCES) {
    const src = stripComments(read(f));
    for (const line of src.split('\n')) {
      if (textOverflowEllipsis(line) || lineClampDecl(line)) {
        bad.push(`${f} :: embedded CSS dots: ${line.trim().slice(0, 100)}`);
        continue;
      }
      if (/\.slice\(0,[^)\n]*\)[^\n;:?]{0,80}…/.test(line) && !ALLOW_JS.some(([file, bit]) => f.endsWith(file) && line.includes(bit)))
        bad.push(`${f} :: slice+… ${line.trim().slice(0, 100)}`);
      if (/\?\s*["']…["']|\+ ["']…["']/.test(line) && !ALLOW_JS.some(([file, bit]) => f.endsWith(file) && line.includes(bit)))
        bad.push(`${f} :: list+… ${line.trim().slice(0, 100)}`);
      if (/textOverflow\s*:\s*['"]ellipsis['"]/.test(line))
        bad.push(`${f} :: textOverflow ellipsis ${line.trim().slice(0, 100)}`);
    }
  }
  assert.equal(bad.length, 0, `no truncation outside the allow-list:\n  ${bad.slice(0, 40).join('\n  ')}${bad.length > 40 ? `\n  … and ${bad.length - 40} more` : ''}`);
});

const textOverflowEllipsis = (line) => /text-overflow\s*:\s*ellipsis/.test(line);
const lineClampDecl = (line) => /(?:-webkit-)?line-clamp\s*:\s*(?!unset|none)/.test(line);

// The allow-list itself is present (the test guards the exceptions, not an empty scan).
test('the allow-list guards real exceptions', () => {
  const agent = read('src/shared/agent-access.ts');
  assert.ok(agent.includes('cut short here'), 'the agent cut marker says where and why');
  assert.ok(read('src/shared/assistant-memory.ts').includes('the model is asked what to forget'), 'memory facts feed the model');
  assert.ok(read('src/shared/task-write.ts').includes('What the model is told on a match'), 'match words tell the model');
  assert.ok(read('src/shared/site-publish.ts').includes('p.x.slice'), 'the published search keeps its excerpt markers');
  assert.ok(read('src/shared/snippet.ts').includes('The cuts land on word edges'), 'app snippets cut on word edges (t200)');
  assert.ok(read('src/main/agent-access.ts').includes('p.summary.slice(0, 2499)'), 'agent project payloads cap with a marker');
  assert.ok(read('src/main/agent-full.ts').includes('slice(0, 599)'), 'agent canvas payloads cap with a marker');
  assert.ok(read('src/main/error-log.ts').includes('slice(0, max - 1)'), 'the log file marks its cuts');
  assert.ok(read('src/main/office-edit.ts').includes('workbookOverview'), 'workbook payloads cap with markers');
  assert.ok(read('src/shared/notebook.ts').includes("shown on the chip's hover"), 'citation quotes excerpt first words (t212)');
  assert.ok(read('src/shared/publications.ts').includes('Every item and edition the words are in'), 'archive search excerpts (t212)');
  assert.ok(read('src/main/indexer.ts').includes('SNIPPET_CHARS'), 'index snippets mark their window (t212)');
  assert.ok(read('src/main/agent.ts').includes('edits.slice(0, 6)'), 'cell lists tell the model (t212)');
  assert.ok(read('src/main/agent.ts').includes('call reorganise_project again'), 'rewrite retries tell the model (t212)');
  assert.ok(read('src/main/work/meetings.ts').includes("The agents' tools"), 'meeting lists brief the agent (t212)');
  assert.ok(read('src/main/account/service.ts').includes('this.log(`signed in (${profile.sub.slice(0, 8)}'), 'the sign-in log line shortens the account id');
});

// Cut lists read ", and N more", never dots (t212: six person-visible lists cut with … outside the old scan).
test('cut lists read ", and N more", never dots', () => {
  assert.ok(read('src/main/site-publish.ts').includes(', and ${r.excluded.length - 3} more'), 'left-out notes say how many more');
  assert.ok(read('src/main/pairing/outliner.ts').includes('`, and ${missing.length - 3} more`'), 'missing files say how many more');
});

test('what runs past its room shows whole under the pointer', () => {
  assert.match(read('src/renderer/src/desk/boot.ts'), /useEffect\(\(\) => showWhole\(\), \[\]\)/, 'on for the whole window');
  const whole = read('src/renderer/src/desk/whole.ts');
  assert.ok(whole.includes('.title = words') && whole.includes("removeAttribute('title')"), 'said while the pointer is on it, and taken off again');
});
