// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/phone-editor-channels.test.mjs — Stage 5 Phone Companion verification:
//   1. Full Markdown note editing, lossless YAML frontmatter preservation, formatting bar actions, and 1-tap Read Mode checkbox toggle via E2EE sync.
//   2. XSS-safe DOM-constructing Markdown renderer (headings, bold/italic/strike/code/highlights, tables, callouts, wikilinks, tags, checklists, synced images, strict URL/HTML safety).
//   3. E2EE Team Channels (TeamKeyRing seal/open across epochs, Stage 1A strict POST schema, reactions toggle, read receipts, WS ticket + live events, offline sealed cache, viewer read-only lock).
//   4. Paid-only Web Push opt-in helpers (VAPID key decoding, PushManager subscribe/unsubscribe, sw.js push + notificationclick handlers, 402/403 upgrade gating).
//   5. Unified Enterprise 2030 brand tokens, crisp 6-12px radii (zero 999px pills), canonical Ironleaf VaultMark parity, and clean-room compliance.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

process.env.TZ = 'Australia/Melbourne';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-stage5-'));
let M;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  writeFileSync(
    path.join(work, 'pc.ts'),
    ['crypto.ts', 'team-keys.ts', 'protocol.ts', 'local.ts', 'engine.ts', 'memory-api.ts']
      .map((f) => `export * from ${JSON.stringify(path.join(root, 'src/main/sync', f))};`)
      .join('\n'),
  );
  writeFileSync(
    path.join(work, 'phone.ts'),
    [
      `export * from ${JSON.stringify(path.join(root, 'phone/src/editor.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/markdown.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/channels.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/push.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/controller.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/crypto.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/team-keys.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/engine.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/store.ts'))};`,
      `export * from ${JSON.stringify(path.join(root, 'phone/src/sync/bytes.ts'))};`,
    ].join('\n'),
  );
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    [
      `export * as PC from ${JSON.stringify(path.join(work, 'pc.ts'))};`,
      `export * as Phone from ${JSON.stringify(path.join(work, 'phone.ts'))};`,
    ].join('\n'),
  );
  await build({
    input: entry,
    platform: 'node',
    external: ['yaml', /^node:/],
    output: { file: path.join(work, 'bundle.mjs'), format: 'esm' },
    logLevel: 'silent',
  });
  mkdirSync(path.join(work, 'node_modules'), { recursive: true });
  try {
    symlinkSync(path.join(root, 'node_modules', 'yaml'), path.join(work, 'node_modules', 'yaml'), 'junction');
  } catch {}
  M = await import(pathToFileURL(path.join(work, 'bundle.mjs')).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

/** Minimal DOM implementation for testing DOM-constructing Markdown renderer in Node; throws if innerHTML is ever set. */
function makeSafeDom() {
  class FakeNode {
    constructor(type) {
      this.nodeType = type;
      this.childNodes = [];
    }
  }
  class FakeText extends FakeNode {
    constructor(data) {
      super(3);
      this.textContent = String(data);
    }
  }
  class FakeElement extends FakeNode {
    constructor(tag) {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.listeners = new Map();
      this.style = { setProperty(name, value) { this[name] = value; } };
      Object.defineProperty(this, 'innerHTML', {
        get() {
          throw new Error('innerHTML must never be read or assigned in Ironleaf Phone renderer');
        },
        set() {
          throw new Error('innerHTML must never be assigned in Ironleaf Phone renderer');
        },
      });
    }
    get className() {
      return this.attrs.get('class') ?? '';
    }
    set className(v) {
      this.attrs.set('class', String(v));
    }
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(v) {
      this.childNodes = v === '' ? [] : [new FakeText(v)];
    }
    setAttribute(k, v) {
      this.attrs.set(String(k), String(v));
    }
    getAttribute(k) {
      return this.attrs.get(String(k)) ?? null;
    }
    appendChild(child) {
      this.childNodes.push(child);
      return child;
    }
    append(...items) {
      for (const item of items) {
        if (typeof item === 'string') this.childNodes.push(new FakeText(item));
        else if (item) this.childNodes.push(item);
      }
    }
    addEventListener(type, fn) {
      const list = this.listeners.get(type) ?? [];
      list.push(fn);
      this.listeners.set(type, list);
    }
    click() {
      if (this.attrs.has('disabled')) return;
      for (const fn of this.listeners.get('click') ?? []) fn({ target: this });
    }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const child of this.childNodes) {
        if (child instanceof FakeElement) child.findAll(pred, out);
      }
      return out;
    }
  }
  return {
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    createTextNode: (text) => new FakeText(text),
  };
}

function makeMemoryKv() {
  const raw = new Map();
  const wrapped = new Map();
  return {
    raw,
    wrapped,
    async rawGet(k) {
      return raw.get(k);
    },
    async rawPut(k, v) {
      raw.set(k, v);
    },
    async getWrapped(k) {
      return wrapped.get(k) ?? null;
    },
    async putWrapped(k, v) {
      wrapped.set(k, new Uint8Array(v));
    },
    async dropWrapped(k) {
      wrapped.delete(k);
    },
    async wipe() {
      raw.clear();
      wrapped.clear();
    },
  };
}

// ── 1. Full Markdown Editing, YAML Frontmatter Preservation & 1-Tap Checkbox Toggle ──────────────────────────

test('editor helpers preserve YAML frontmatter, apply all 8 formatting tools, and toggle checkboxes cleanly', () => {
  const { Phone } = M;
  const rawNote = [
    '---',
    'title: Harbour Launch',
    'type: project',
    'tags: [launch, ops]',
    '---',
    '# Overview',
    '',
    '- [ ] Confirm site power',
    '- [x] Order timber',
    '',
  ].join('\n');

  const split = Phone.splitFrontmatter(rawNote);
  assert.equal(split.frontmatter, '---\ntitle: Harbour Launch\ntype: project\ntags: [launch, ops]\n---\n');
  assert.equal(split.frontmatterLines, 5);
  assert.equal(split.fieldCount, 3);
  assert.equal(split.body, '# Overview\n\n- [ ] Confirm site power\n- [x] Order timber\n');

  // Rejoining preserves YAML frontmatter verbatim even after rewriting the entire body.
  const updatedBody = '# Overview\n\nUpdated full plan.\n\n- [ ] Confirm site power\n';
  const joined = Phone.joinFrontmatter(split.frontmatter, updatedBody);
  assert.ok(joined.startsWith('---\ntitle: Harbour Launch\ntype: project\ntags: [launch, ops]\n---\n'));
  assert.ok(joined.endsWith(updatedBody));

  // CRLF frontmatter preserved cleanly too.
  const crlf = '---\r\ntitle: CRLF Note\r\n---\r\nBody line\r\n';
  const crlfSplit = Phone.splitFrontmatter(crlf);
  assert.equal(crlfSplit.frontmatterLines, 3);
  assert.equal(Phone.joinFrontmatter(crlfSplit.frontmatter, 'Edited\r\n'), '---\r\ntitle: CRLF Note\r\n---\r\nEdited\r\n');

  // Notes without frontmatter pass straight through.
  const plainSplit = Phone.splitFrontmatter('# Plain note\nHello');
  assert.equal(plainSplit.frontmatter, '');
  assert.equal(plainSplit.frontmatterLines, 0);
  assert.equal(Phone.joinFrontmatter('', 'New body'), 'New body');

  // All 8 formatting toolbar actions work cleanly on selections and lines.
  assert.equal(Phone.applyFormatAction('Hello world', 6, 11, 'bold').value, 'Hello **world**');
  assert.equal(Phone.applyFormatAction('Hello **world**', 6, 15, 'bold').value, 'Hello world');
  assert.equal(Phone.applyFormatAction('Hello world', 6, 11, 'italic').value, 'Hello *world*');
  assert.equal(Phone.applyFormatAction('Plan', 0, 4, 'heading').value, '## Plan');
  assert.equal(Phone.applyFormatAction('## Plan', 0, 7, 'heading').value, '### Plan');
  assert.equal(Phone.applyFormatAction('Buy milk', 0, 8, 'checklist').value, '- [ ] Buy milk');
  assert.equal(Phone.applyFormatAction('First item', 0, 10, 'bullet').value, '- First item');
  assert.equal(Phone.applyFormatAction('Harbour Plan', 0, 12, 'wikilink').value, '[[Harbour Plan]]');
  assert.equal(Phone.applyFormatAction('Key quote', 0, 9, 'quote').value, '> Key quote');
  assert.equal(Phone.applyFormatAction('const x = 1', 0, 11, 'code').value, '`const x = 1`');
  assert.equal(Phone.applyFormatAction('a\nb', 0, 3, 'code').value, '```\na\nb\n```');

  // 1-tap checkbox toggle at exact 0-based file line index (including frontmatter offset).
  const toggledOn = Phone.toggleCheckboxAtLine(rawNote, 7);
  assert.equal(toggledOn.done, true);
  assert.equal(toggledOn.taskText, 'Confirm site power');
  assert.match(toggledOn.text, /- \[x\] Confirm site power/);
  assert.match(toggledOn.text, /^---\ntitle: Harbour Launch/m);

  const toggledOff = Phone.toggleCheckboxAtLine(toggledOn.text, 8);
  assert.equal(toggledOff.done, false);
  assert.match(toggledOff.text, /- \[ \] Order timber/);
});

test('full Markdown edit and 1-tap Read Mode checkbox toggle sync end-to-end between Phone and PC', async () => {
  const { PC, Phone } = M;
  const server = new PC.MemoryServer();
  const baseApi = server.api();
  const { vaultKey, envelope } = await PC.createEnvelope('correct horse battery', { N: 1 << 14, r: 8, p: 1 });
  const { id: vaultId } = await baseApi.createVault(JSON.stringify(envelope));

  // Seed a note with YAML frontmatter + checkboxes from a PC.
  const pcDir = mkdtempSync(path.join(work, 'pc-edit-'));
  const noteFile = path.join(pcDir, 'Projects', 'Harbour.md');
  mkdirSync(path.dirname(noteFile), { recursive: true });
  writeFileSync(
    noteFile,
    [
      '---',
      'title: Harbour Build',
      'status: active',
      '---',
      '# Harbour Build',
      '',
      '- [ ] Book surveyor',
      '- [ ] Send contract',
      '',
    ].join('\n'),
  );
  const desk = new PC.SyncEngine({
    api: baseApi,
    keys: new PC.VaultKeys(vaultKey, vaultId),
    root: pcDir,
    device: { id: 'dev-pc', name: 'Office PC' },
    writer: new PC.FsWriter(pcDir, { deviceName: 'Office PC', trash: async (abs) => rmSync(abs) }),
    store: new PC.FileStateStore(path.join(work, 'pc-edit-state.json')),
    excluded: () => [],
    log: () => {},
  });
  await desk.sync();

  const kv = makeMemoryKv();
  const store = new Phone.MemoryStore();
  const ctrl = new Phone.Controller(undefined, undefined, {
    cfg: { issuer: 'https://id.test', client: 'c', project: 'p', redirect: 'https://app.test/', api: 'https://app.test/api/v1' },
    auth: {
      signedIn: async () => true,
      email: async () => 'sam@example.test',
      signIn: async () => {},
      complete: async () => {},
      token: async () => 'tok',
      refused: async () => {},
      signOut: async () => {},
    },
    api: baseApi,
    kv,
    storeFactory: async () => store,
    online: () => true,
  });

  try {
    await ctrl.loadChoices();
    await ctrl.join('correct horse battery');
    await ctrl.syncNow();

    const loaded = ctrl.s.notes.find((n) => n.path === 'Projects/Harbour.md');
    assert.ok(loaded);

    // 1. Full Markdown edit keeping YAML frontmatter intact.
    const parts = Phone.splitFrontmatter(loaded.text);
    const editedBody = parts.body + '\n## Site notes\n\nAll **approvals** received.\n';
    await ctrl.saveNote(loaded.path, Phone.joinFrontmatter(parts.frontmatter, editedBody));
    await ctrl.syncNow();

    await desk.sync();
    const afterEditOnPc = readFileSync(noteFile, 'utf8');
    assert.match(afterEditOnPc, /^---\ntitle: Harbour Build\nstatus: active\n---\n/);
    assert.match(afterEditOnPc, /All \*\*approvals\*\* received\./);

    // 2. 1-tap checkbox toggle directly from Read Mode (line 6 = '- [ ] Book surveyor').
    await ctrl.toggleNoteCheckbox('Projects/Harbour.md', 6, 'Book surveyor', true);
    assert.match(ctrl.s.notes.find((n) => n.path === 'Projects/Harbour.md').text, /- \[x\] Book surveyor/);
    await ctrl.syncNow();
    await desk.sync();
    assert.match(readFileSync(noteFile, 'utf8'), /- \[x\] Book surveyor/);
  } finally {
    ctrl.destroy();
  }
});

// ── 2. Full Rich Safe Markdown DOM Renderer (Zero Raw Leaks & Strict XSS Safety) ─────────────────────────────

test('a note with looks, set-out tables, pictures and folded parts reads on the phone as it does on the desk', () => {
  const doc = makeSafeDom();
  const toggled = [];
  const md = [
    '---', 'font: Georgia', 'text size: 18', '---',
    '# The fit-out', '', '[TOC]', '', '## Costs ^k3x9', '',
    'The <span style="color:#b3261e">wiring **is** late</span>, <u>ring them</u>, and <span style="color:#3b0a57;position:fixed;background-image:url(x)">plum</span>.',
    '<span style="display:block;text-align:center">In the middle</span>', '',
    '<!-- table: widths 60 40; total 2 -->', '| Job | Cost |', '| --- | ---: |', '| <span style="background:#f5d2ab">Wiring</span> | $4,200 |', '| [x] Tiles<br>and grout | $1,850 |', '| Total | $6,050 |', '',
    '> [!toggle]- What they asked', '> - [ ] The fire plan', '',
    '<div style="page-break-after: always"></div>', '',
    '![[front.png|The front|caption|center|240]]', '', '![[a.png]] ![[b.png]]', '',
    '<!-- columns:2 -->', '- [ ] Clean', '', '<!-- column -->', '', 'Ice', '<!-- end columns -->', '',
    '<!-- a note to', 'whoever opens this -->', '',
    '<span onclick="x()">no</span> <script>alert(1)</script>', '',
    '```button', 'label: New job', 'run: new-note', '```',
  ].join('\n');
  const page = M.Phone.renderMarkdown(md, { doc, facts: { font: 'Georgia', 'text size': 18 }, onToggleTask: (e) => toggled.push(e) });
  const all = (tag) => page.findAll((n) => n.tagName === tag);
  assert.deepEqual([page.style['font-family'], page.style['font-size']], ['Georgia, serif', '18px']);
  const looks = page.findAll((n) => /nv-look/.test(n.className));
  assert.equal(looks[0].style['--tc'], 'var(--tx-red)');
  assert.equal(looks[0].findAll((n) => n.tagName === 'STRONG')[0].textContent, 'is');
  assert.deepEqual(Object.keys(looks[1].style).filter((k) => k !== 'setProperty'), ['--tc'], 'only the looks we know, and only as our own names');
  assert.ok(/is-own/.test(looks[1].className));
  assert.deepEqual([looks[2].style['text-align'], /is-line/.test(looks[2].className)], ['center', true]);
  assert.equal(all('U')[0].textContent, 'ring them');
  assert.deepEqual(all('NAV')[0].childNodes.map((n) => n.textContent), ['Costs'], 'the list of what is in it');
  assert.equal(all('H2')[0].textContent, 'Costs');
  assert.deepEqual(all('COL').map((c) => c.style.width), ['60%', '40%']);
  assert.ok(/nv-fill/.test(all('TD')[0].className));
  assert.equal(all('TD')[2].findAll((n) => n.getAttribute('aria-label') === 'Done').length, 1);
  assert.equal(all('TD')[2].findAll((n) => n.tagName === 'BR').length, 1);
  assert.equal(all('TR').at(-1).className, 'md-totals');
  assert.equal(all('DETAILS')[0].getAttribute('open'), null);
  assert.equal(all('SUMMARY')[0].textContent, 'What they asked');
  const pics = all('FIGURE');
  assert.deepEqual([pics[0].className, pics[0].textContent, pics[0].style['--w']], ['md-image is-center', 'The front', '240px'].map((v, i) => (i === 2 ? undefined : v)));
  assert.equal(page.findAll((n) => n.className === 'md-pictures')[0].childNodes.filter((n) => n.tagName === 'FIGURE').length, 2);
  for (const b of page.findAll((n) => n.getAttribute('data-task-line'))) b.click();
  assert.deepEqual(toggled.map((e) => md.split('\n')[e.line]), ['> - [ ] The fire plan', '- [ ] Clean'], 'a tick lands on its own line, in a fold and in a column');
  for (const e of toggled) assert.match(M.Phone.toggleCheckboxAtLine(md, e.line).text.split('\n')[e.line], /- \[x\]/);
  const folds = new Map([[md.split('\n').indexOf('> [!toggle]- What they asked'), true]]);
  assert.equal(M.Phone.renderMarkdown(md, { doc, folds }).findAll((n) => n.tagName === 'DETAILS')[0].getAttribute('open'), '', 'what was pressed open stays open');
  const words = page.textContent;
  assert.ok(words.includes('<span onclick="x()">no</span> <script>alert(1)</script>'), 'any other tag is only words');
  assert.ok(!/page-break|columns:|whoever|\^k3x9|table:|caption|\[TOC\]/.test(words));
  assert.ok(words.includes('New jobThis button works on your computer.'));

  // On a shared page: sizes beside the page's own, other notes as words, and nothing that needs the app.
  const shared = M.Phone.renderMarkdown('<span style="font-size:34px">Big</span> [[Projects/Plan|the plan]] #job ![[front.png|The front]] [Foo](https://example.com/Foo_(bar))\n\n```button\nlabel: New job\n```', { doc, alone: true, readOnly: true });
  assert.equal(shared.findAll((n) => /nv-look/.test(n.className))[0].style['font-size'], '2em');
  assert.equal(shared.findAll((n) => n.tagName === 'BUTTON').length, 0);
  assert.equal(shared.findAll((n) => n.tagName === 'A')[0].getAttribute('href'), 'https://example.com/Foo_(bar)');
  assert.equal(shared.textContent, 'Big the plan #job A picture: The front Foo');
});

test('renderMarkdown builds rich DOM (headings, inline styles, tables, callouts, wikilinks, tags, checklists, images) with zero innerHTML and strict XSS safety', async () => {
  const { Phone } = M;
  const doc = makeSafeDom();
  const openedLinks = [];
  const clickedTags = [];
  const toggledTasks = [];

  const md = [
    '---',
    'title: Field Report',
    '---',
    '# Heading One',
    '#### Heading Four',
    '',
    'This has **bold**, *italic*, ~~old~~, `inline()`, ==highlighted==, [[Projects/Harbour|Harbour Plan]], and #ops/field.',
    '',
    'Safe link: [Ironleaf](https://ironleaf.example/docs) and [Email](mailto:team@ironleaf.example).',
    'Evil links: [XSS1](javascript:alert(1)) and [XSS2](data:text/html,<script>alert(1)</script>).',
    'Raw HTML injection: <script>alert(1)</script> <img src=x onerror=alert(1)> <svg onload=alert(1)>',
    '',
    '> [!warning] Safety Check',
    '> Wear **protective** gear on site.',
    '',
    '- [ ] Inspect roof trusses',
    '- [x] Confirm delivery',
    '',
    '- Bullet one',
    '- Bullet two',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '| Item | Qty | Status |',
    '| :--- | :---: | ---: |',
    '| Beams | **12** | Ready |',
    '',
    '```ts',
    'const safe = "<script>not-html</script>";',
    '```',
    '',
    '---',
    '',
    '![[Files/site-map.png|Site Map]]',
  ].join('\n');

  const rootEl = Phone.renderMarkdown(md, {
    doc,
    readOnly: false,
    onOpenWikilink: (target, heading) => openedLinks.push({ target, heading }),
    onTagClick: (tag) => clickedTags.push(tag),
    onToggleTask: (ev) => toggledTasks.push(ev),
    resolveImage: async (ref) => (ref === 'Files/site-map.png' ? { url: 'blob:mock-site-map', alt: 'Site Map' } : null),
  });

  // Wait a microtask for async image resolution.
  await new Promise((r) => setTimeout(r, 10));

  // Headings
  const h1s = rootEl.findAll((n) => n.tagName === 'H1');
  const h4s = rootEl.findAll((n) => n.tagName === 'H4');
  assert.equal(h1s.length, 1);
  assert.equal(h1s[0].textContent, 'Heading One');
  assert.equal(h4s.length, 1);
  assert.equal(h4s[0].textContent, 'Heading Four');

  // Inline rich formatting (no raw ** or == leaks in rendered text)
  assert.ok(rootEl.findAll((n) => n.tagName === 'STRONG').some((n) => n.textContent === 'bold'));
  assert.ok(rootEl.findAll((n) => n.tagName === 'EM').some((n) => n.textContent === 'italic'));
  assert.ok(rootEl.findAll((n) => n.tagName === 'DEL').some((n) => n.textContent === 'old'));
  assert.ok(rootEl.findAll((n) => n.tagName === 'CODE').some((n) => n.textContent === 'inline()'));
  assert.ok(rootEl.findAll((n) => n.tagName === 'MARK').some((n) => n.textContent === 'highlighted'));
  assert.ok(!rootEl.textContent.includes('**bold**'), 'no raw **bold** leak');
  assert.ok(!rootEl.textContent.includes('==highlighted=='), 'no raw ==highlight== leak');
  assert.ok(!rootEl.textContent.includes('- [ ]'), 'no raw checkbox markdown leak');

  // Clickable wikilink & tag chip
  const wikilinks = rootEl.findAll((n) => n.getAttribute('data-wikilink') !== null);
  assert.equal(wikilinks.length, 1);
  assert.equal(wikilinks[0].textContent, 'Harbour Plan');
  const said = (md) => Phone.renderMarkdown(md, { doc: makeSafeDom() }).findAll((n) => n.className === 'md-wikilink').map((n) => n.textContent);
  assert.deepEqual(said('[[2019-12-10]] and [[Meetings/2019-12-10 Fit-out check-in]] and [[2019-12-10|that day]] and [[Coffees by status.view.json]]'), ['10 Dec 2019', 'Fit-out check-in', 'that day', 'Coffees by status'], 'a day is said in words');
  wikilinks[0].click();
  assert.deepEqual(openedLinks, [{ target: 'Projects/Harbour', heading: undefined }]);

  const tags = rootEl.findAll((n) => n.getAttribute('data-tag') !== null);
  assert.equal(tags.length, 1);
  assert.equal(tags[0].textContent, '#ops/field');
  tags[0].click();
  assert.deepEqual(clickedTags, ['ops/field']);

  // Callout
  const callouts = rootEl.findAll((n) => n.getAttribute('data-callout') === 'warning');
  assert.equal(callouts.length, 1);
  assert.ok(callouts[0].textContent.includes('Safety Check'));
  assert.ok(callouts[0].findAll((n) => n.tagName === 'STRONG').some((n) => n.textContent === 'protective'));

  // Interactive task checkboxes with accurate full-file line offset (3 frontmatter lines!)
  const checkboxes = rootEl.findAll((n) => n.getAttribute('role') === 'checkbox');
  assert.equal(checkboxes.length, 2);
  assert.equal(checkboxes[0].getAttribute('aria-checked'), 'false');
  assert.equal(checkboxes[0].getAttribute('data-task-line'), '15');
  checkboxes[0].click();
  assert.deepEqual(toggledTasks, [{ line: 15, text: 'Inspect roof trusses', done: true }]);

  // Read-only disables task checkboxes
  const roEl = Phone.renderMarkdown('- [ ] Locked item', {
    doc,
    readOnly: true,
    onToggleTask: () => assert.fail('read-only checkbox must not fire'),
  });
  const roBox = roEl.findAll((n) => n.getAttribute('role') === 'checkbox')[0];
  assert.equal(roBox.getAttribute('disabled'), 'true');
  roBox.click();

  // Lists, table, code block, HR, synced local vault image
  assert.ok(rootEl.findAll((n) => n.tagName === 'UL' && n.className === 'md-list').length >= 1);
  assert.equal(rootEl.findAll((n) => n.tagName === 'OL').length, 1);
  const tables = rootEl.findAll((n) => n.tagName === 'TABLE');
  assert.equal(tables.length, 1);
  assert.equal(tables[0].findAll((n) => n.tagName === 'TH').length, 3);
  assert.equal(tables[0].findAll((n) => n.tagName === 'TD')[1].style.textAlign, 'center');
  assert.equal(tables[0].findAll((n) => n.tagName === 'TD')[2].style.textAlign, 'right');
  assert.ok(rootEl.findAll((n) => n.tagName === 'PRE').some((n) => n.textContent.includes('<script>not-html</script>')));
  assert.equal(rootEl.findAll((n) => n.tagName === 'HR').length, 1);

  const imgs = rootEl.findAll((n) => n.tagName === 'IMG');
  assert.equal(imgs.length, 1, 'only the resolved local vault image created an <img> element');
  assert.equal(imgs[0].getAttribute('src'), 'blob:mock-site-map');
  assert.equal(imgs[0].getAttribute('alt'), 'Site Map');

  // Strict XSS & URL sanitization checks:
  assert.equal(rootEl.findAll((n) => n.tagName === 'SCRIPT').length, 0, 'zero <script> elements ever constructed');
  const anchors = rootEl.findAll((n) => n.tagName === 'A');
  assert.equal(anchors.length, 2, 'only https: and mailto: links became <a> tags');
  assert.equal(anchors[0].getAttribute('href'), 'https://ironleaf.example/docs');
  assert.equal(anchors[0].getAttribute('rel'), 'noopener noreferrer');
  assert.equal(anchors[1].getAttribute('href'), 'mailto:team@ironleaf.example');
  for (const a of anchors) {
    assert.ok(!/^javascript:|^data:|^vbscript:/i.test(a.getAttribute('href') ?? ''));
  }
  assert.equal(Phone.sanitizeHref('javascript:alert(1)'), null);
  assert.equal(Phone.sanitizeHref('data:text/html,hi'), null);
  assert.equal(Phone.sanitizeHref('vbscript:foo'), null);
  assert.equal(Phone.sanitizeHref('https://example.test/a'), 'https://example.test/a');
});

// ── 3. E2EE Team Channels: Multi-Epoch Seal/Open, Stage 1A Wire Contract, Reactions, WS & Viewer Lock ────────

test('TeamKeyRing seals/opens channel messages across key epochs and rejects tampered or cross-channel ciphertexts', async () => {
  const { PC, Phone } = M;
  const vaultId = '11111111-1111-4111-8111-111111111111';
  const teamId = '22222222-2222-4222-8222-222222222222';
  const channelId = '33333333-3333-4333-8333-333333333333';

  const created = PC.newTeamVault(vaultId, 'Operations');
  const ring1 = created.ring;
  const ring2 = PC.rotateRing(ring1);

  const kr1 = await Phone.TeamKeyRing.make(ring1, vaultId);
  const kr2 = await Phone.TeamKeyRing.make(ring2, vaultId);

  const sealedE1 = await kr1.sealChannelMessage(teamId, channelId, 'Epoch 1 secret: review [[Clients/Harbour]] @Ana');
  assert.equal(sealedE1.keyEpoch, 1);
  assert.ok(sealedE1.nonce.length >= 12);
  assert.ok(!sealedE1.ciphertext.includes('Harbour'));

  // Rotated epoch-2 key ring decrypts historical epoch-1 messages cleanly!
  const openedByE2 = await kr2.openChannelMessage(teamId, channelId, sealedE1);
  assert.equal(openedByE2, 'Epoch 1 secret: review [[Clients/Harbour]] @Ana');

  // Epoch-2 seals with keyEpoch: 2 and decrypts with epoch-2 ring, but epoch-1 ring cannot decrypt it!
  const sealedE2 = await kr2.sealChannelMessage(teamId, channelId, 'Post-rotation update');
  assert.equal(sealedE2.keyEpoch, 2);
  assert.equal(await kr2.openChannelMessage(teamId, channelId, sealedE2), 'Post-rotation update');
  await assert.rejects(kr1.openChannelMessage(teamId, channelId, sealedE2), Phone.Tampered);

  // Wrong channelId or teamId AAD is rejected!
  await assert.rejects(kr2.openChannelMessage(teamId, 'other-channel', sealedE2), Phone.Tampered);
  await assert.rejects(kr2.openChannelMessage('other-team', channelId, sealedE2), Phone.Tampered);
});

test('TeamChannelsSession enforces Stage 1A wire contract, toggles reactions, streams WS events, caches offline, and blocks viewers', async () => {
  const { PC, Phone } = M;
  const vaultId = '44444444-4444-4444-8444-444444444444';
  const teamId = '55555555-5555-4555-8555-555555555555';
  const channelId = '66666666-6666-4666-8666-666666666666';
  const created = PC.newTeamVault(vaultId, 'Studio');
  const keys = await Phone.TeamKeyRing.make(created.ring, vaultId);

  const ALLOWED_POST_KEYS = new Set(['nonce', 'ciphertext', 'keyEpoch', 'parentId', 'hasMentions']);
  const postedBodies = [];
  const readReceipts = [];
  const reactionCalls = [];
  let wsConnectedUrl = '';
  let fakeSocket = null;
  let nextId = 10;
  const reactionsByMsg = new Map();
  const storedMsgs = [];

  // Seed one initial encrypted message on the mock server
  const seedSealed = await keys.sealChannelMessage(teamId, channelId, 'Welcome to #general');
  storedMsgs.push({
    id: 10,
    channelId,
    teamId,
    senderAccountId: 'acc-lead',
    sender: { accountId: 'acc-lead', name: 'Lead', email: 'lead@example.test' },
    parentId: null,
    keyEpoch: seedSealed.keyEpoch,
    nonce: seedSealed.nonce,
    ciphertext: seedSealed.ciphertext,
    hasMentions: false,
    replyCount: 0,
    pinned: false,
    reactions: [],
    editedAt: null,
    deletedAt: null,
    createdAt: '2026-12-23T08:00:00.000Z',
  });

  const api = {
    async listChannels(tid) {
      assert.equal(tid, teamId);
      return [
        {
          id: channelId,
          teamId,
          vaultId,
          slug: 'general',
          name: 'general',
          topic: 'Daily updates',
          kind: 'channel',
          keyEpoch: 1,
          archivedAt: null,
          createdAt: '2026-12-23T07:00:00.000Z',
          lastReadId: 0,
          lastMessageId: 10,
          unreadCount: 1,
        },
      ];
    },
    async listMessages(_tid, _cid) {
      return { messages: [...storedMsgs].reverse(), hasMore: false, nextBefore: null };
    },
    async postMessage(tid, cid, body) {
      for (const k of Object.keys(body)) {
        assert.ok(ALLOWED_POST_KEYS.has(k), `Stage 1A strict POST key check failed for "${k}"`);
      }
      postedBodies.push(body);
      const id = ++nextId;
      const wire = {
        id,
        channelId: cid,
        teamId: tid,
        senderAccountId: 'acc-me',
        sender: { accountId: 'acc-me', name: 'Me', email: 'me@example.test' },
        parentId: body.parentId ?? null,
        keyEpoch: body.keyEpoch,
        nonce: body.nonce,
        ciphertext: body.ciphertext,
        hasMentions: Boolean(body.hasMentions),
        replyCount: 0,
        pinned: false,
        reactions: [],
        editedAt: null,
        deletedAt: null,
        createdAt: '2026-12-23T08:05:00.000Z',
      };
      storedMsgs.push(wire);
      return wire;
    },
    async toggleReaction(_tid, cid, msgId, emoji) {
      reactionCalls.push({ msgId, emoji });
      const cur = reactionsByMsg.get(msgId) ?? [];
      const had = cur.find((r) => r.emoji === emoji);
      const next = had
        ? cur.filter((r) => r.emoji !== emoji)
        : [...cur, { emoji, count: 1, mine: true }];
      reactionsByMsg.set(msgId, next);
      return { messageId: msgId, channelId: cid, emoji, added: !had, reactions: next };
    },
    async markRead(_tid, cid, lastReadId) {
      readReceipts.push({ cid, lastReadId });
      return { channelId: cid, lastReadId };
    },
    async wsTicket(tid) {
      assert.equal(tid, teamId);
      return { ticket: 'single-use-ticket-xyz', expiresIn: 60 };
    },
  };

  let isReadOnly = false;
  let isOnline = true;
  const kv = makeMemoryKv();
  const session = new Phone.TeamChannelsSession({
    teamId,
    vaultId,
    apiBase: 'https://cloud.example.test/api/v1',
    api,
    keys,
    kv,
    readOnly: () => isReadOnly,
    online: () => isOnline,
    wsFactory: (url) => {
      wsConnectedUrl = url;
      fakeSocket = {
        readyState: 1,
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send: () => {},
        close: () => {},
      };
      queueMicrotask(() => fakeSocket.onopen?.({}));
      return fakeSocket;
    },
    onChange: () => {},
  });

  try {
    await session.start();
    assert.equal(wsConnectedUrl, `wss://cloud.example.test/api/v1/teams/${teamId}/events?ticket=single-use-ticket-xyz`);
    assert.equal(session.state.channels.length, 1);

    await session.openChannel(channelId);
    assert.equal(session.state.messagesByChannel[channelId].length, 1);
    assert.equal(session.state.messagesByChannel[channelId][0].body, 'Welcome to #general');
    assert.deepEqual(readReceipts[0], { cid: channelId, lastReadId: 10 });

    // Send encrypted reply with @mention -> sets parentId and hasMentions: true strictly!
    const sent = await session.sendMessage(channelId, 'Hi @Alex ready for review!', 10);
    assert.equal(sent.body, 'Hi @Alex ready for review!');
    assert.equal(postedBodies[0].parentId, 10);
    assert.equal(postedBodies[0].hasMentions, true);
    assert.equal(postedBodies[0].keyEpoch, 1);

    // Send plain message -> omits parentId and hasMentions!
    await session.sendMessage(channelId, 'All set');
    assert.equal('parentId' in postedBodies[1], false);
    assert.equal('hasMentions' in postedBodies[1], false);

    // Toggle emoji reaction on & off!
    const added = await session.toggleReaction(channelId, 10, '👍');
    assert.deepEqual(added, [{ emoji: '👍', count: 1, mine: true }]);
    const removed = await session.toggleReaction(channelId, 10, '👍');
    assert.deepEqual(removed, []);
    assert.equal(reactionCalls.length, 2);

    // Live WebSocket incoming encrypted message + reaction + presence snapshot!
    const peerSealed = await keys.sealChannelMessage(teamId, channelId, 'Live from desktop');
    await session.handleWsEvent(
      JSON.stringify({
        event: 'presence.snapshot',
        type: 'presence',
        action: 'snapshot',
        you: 'acc-me',
        members: [{ accountId: 'acc-me' }, { accountId: 'acc-lead' }],
      }),
    );
    assert.equal(session.state.onlineCount, 2);

    await session.handleWsEvent(
      JSON.stringify({
        event: 'channel.message',
        type: 'message',
        action: 'created',
        teamId,
        channelId,
        message: {
          id: 99,
          channelId,
          teamId,
          senderAccountId: 'acc-lead',
          sender: { accountId: 'acc-lead', name: 'Lead', email: 'lead@example.test' },
          parentId: null,
          keyEpoch: peerSealed.keyEpoch,
          nonce: peerSealed.nonce,
          ciphertext: peerSealed.ciphertext,
          reactions: [],
          createdAt: '2026-12-23T08:10:00.000Z',
        },
      }),
    );
    assert.equal(session.state.messagesByChannel[channelId].at(-1).body, 'Live from desktop');

    // Viewer role lock strictly blocks sending messages and toggling reactions!
    isReadOnly = true;
    await assert.rejects(() => session.sendMessage(channelId, 'Viewer blocked'), Phone.ReadOnlyVaultError);
    await assert.rejects(() => session.toggleReaction(channelId, 10, '🔥'), Phone.ReadOnlyVaultError);
    assert.equal(postedBodies.length, 2, 'viewer triggered zero POST /messages');
    assert.equal(reactionCalls.length, 2, 'viewer triggered zero POST /reactions');

    // Sealed offline cache works on a fresh offline session!
    isOnline = false;
    const offlineSession = new Phone.TeamChannelsSession({
      teamId,
      vaultId,
      apiBase: 'https://cloud.example.test/api/v1',
      api,
      keys,
      kv,
      readOnly: () => true,
      online: () => false,
      onChange: () => {},
    });
    await offlineSession.start();
    assert.equal(offlineSession.state.offlineCache, true);
    assert.equal(offlineSession.state.channels.length, 1);
    assert.ok(offlineSession.state.messagesByChannel[channelId].some((m) => m.body === 'Live from desktop'));
    offlineSession.close();
  } finally {
    session.close();
  }
});

// ── 4. Paid-Only Web Push Opt-In & Service Worker Push Handlers + 402/403 Upgrade Gating ────────────────────

test('Web Push helpers decode VAPID keys, subscribe via PushManager, post to /push/subscriptions, and handle sw.js push/click', async () => {
  const { Phone } = M;
  // 65-byte uncompressed P-256 public key (0x04 || 64 bytes) in base64url
  const rawVapid = new Uint8Array(65);
  rawVapid[0] = 0x04;
  for (let i = 1; i < 65; i++) rawVapid[i] = i;
  const vapidB64Url = Phone.toBase64Url(rawVapid);
  const decoded = Phone.urlBase64ToUint8Array(vapidB64Url);
  assert.equal(decoded.length, 65);
  assert.equal(decoded[0], 0x04);

  // HttpPushClient handles 204 unconfigured and 200 { publicKey } + POST /push/subscriptions + DELETE
  const calls = [];
  let keyMode = 'configured';
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(init.body) : undefined });
    if (url.endsWith('/notifications/push-key')) {
      return keyMode === 'configured'
        ? new Response(JSON.stringify({ publicKey: vapidB64Url }), { status: 200, headers: { 'content-type': 'application/json' } })
        : new Response(null, { status: 204 });
    }
    if (url.endsWith('/push/subscriptions') && init?.method === 'POST') {
      return new Response(JSON.stringify({ id: 'sub-uuid-1', endpoint: JSON.parse(init.body).endpoint }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/push/subscriptions/sub-uuid-1') && init?.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  };

  const pushClient = new Phone.HttpPushClient('https://cloud.example.test/api/v1', async () => 'tok', mockFetch);
  assert.equal(await pushClient.getPublicKey(), vapidB64Url);
  keyMode = 'unconfigured';
  assert.equal(await pushClient.getPublicKey(), null);

  let subscribedOpts = null;
  let unsubscribed = false;
  const fakeSub = {
    endpoint: 'https://push.example.test/endpoint/abc',
    toJSON: () => ({
      endpoint: 'https://push.example.test/endpoint/abc',
      keys: { p256dh: 'p256dh-b64url', auth: 'auth-b64url' },
    }),
    async unsubscribe() {
      unsubscribed = true;
      return true;
    },
  };
  const fakeReg = {
    pushManager: {
      async getSubscription() {
        return subscribedOpts ? fakeSub : null;
      },
      async subscribe(opts) {
        subscribedOpts = opts;
        return fakeSub;
      },
    },
  };

  const record = await Phone.enableWebPush({
    publicKey: vapidB64Url,
    api: pushClient,
    deviceId: 'dev-uuid-1',
    getRegistration: async () => fakeReg,
    requestPermission: async () => 'granted',
  });
  assert.equal(record.id, 'sub-uuid-1');
  assert.equal(subscribedOpts.userVisibleOnly, true);
  assert.equal(subscribedOpts.applicationServerKey.length, 65);
  const postCall = calls.find((c) => c.method === 'POST');
  assert.deepEqual(postCall.body, {
    platform: 'web',
    endpoint: 'https://push.example.test/endpoint/abc',
    p256dh: 'p256dh-b64url',
    auth: 'auth-b64url',
    deviceId: 'dev-uuid-1',
  });

  // Denied permission throws clear error without calling Cloud.
  await assert.rejects(
    Phone.enableWebPush({
      publicKey: vapidB64Url,
      api: pushClient,
      getRegistration: async () => fakeReg,
      requestPermission: async () => 'denied',
    }),
    /Alerts are blocked for Ironleaf/,
  );

  // Unsubscribe clears local PushManager and deletes subscription on Cloud.
  await Phone.disableWebPush({ api: pushClient, storedId: 'sub-uuid-1', getRegistration: async () => fakeReg });
  assert.equal(unsubscribed, true);
  assert.ok(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/push/subscriptions/sub-uuid-1')));

  // Evaluate phone/sw.js push & notificationclick handlers in isolated vm sandbox.
  const swSource = readFileSync(path.join(root, 'phone/sw.js'), 'utf8');
  const listeners = new Map();
  const shown = [];
  const opened = [];
  const posted = [];
  const swSelf = {
    location: { origin: 'https://ironleaf.example' },
    addEventListener: (name, fn) => listeners.set(name, fn),
    registration: { showNotification: async (title, opts) => shown.push({ title, opts }) },
    clients: {
      matchAll: async () => [{ focus: async () => {}, postMessage: (m) => posted.push(m) }],
      openWindow: async (u) => opened.push(u),
    },
  };
  const sandbox = { URL, self: swSelf };
  vm.createContext(sandbox);
  vm.runInContext(`${swSource}\nglobalThis.__sw = { parsePushPayload, isCacheableShellRequest, isCacheableShellResponse };`, sandbox);

  assert.ok(listeners.has('push') && listeners.has('notificationclick'));
  let waitPromise = null;
  listeners.get('push')({
    data: { text: () => JSON.stringify({ id: 'n-1', kind: 'mention', title: 'Ana mentioned you', preview: 'Check #ops' }) },
    waitUntil: (p) => (waitPromise = p),
  });
  await waitPromise;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, 'Ana mentioned you');
  assert.equal(shown[0].opts.body, 'Check #ops');
  assert.equal(shown[0].opts.icon, './icon.svg');

  let closedNotif = false;
  listeners.get('notificationclick')({
    notification: { close: () => (closedNotif = true), data: { url: './', kind: 'mention' } },
    waitUntil: (p) => (waitPromise = p),
  });
  await waitPromise;
  assert.equal(closedNotif, true);
  assert.equal(posted[0].type, 'ironleaf:notification-click');
});

test('strict paid-only gating moves free accounts (402/403) to the upgrade screen', async () => {
  const { PC, Phone } = M;
  for (const status of [402, 403]) {
    const ctrl = new Phone.Controller(undefined, undefined, {
      cfg: { issuer: 'https://id.test', client: 'c', project: 'p', redirect: 'https://app.test/', api: 'https://app.test/api/v1' },
      auth: {
        signedIn: async () => true,
        email: async () => 'free@example.test',
        signIn: async () => {},
        complete: async () => {},
        token: async () => 'tok',
        refused: async () => {},
        signOut: async () => {},
      },
      api: {
        async listVaults() {
          throw new PC.SyncHttpError(status, 'entitlement_required');
        },
      },
      kv: makeMemoryKv(),
      online: () => true,
    });
    await ctrl.loadChoices();
    assert.equal(ctrl.s.phase, 'upgrade', `HTTP ${status} enters paid-only upgrade phase`);
    assert.match(ctrl.s.problem, /paid/i);
    ctrl.destroy();
  }
});

// ── 5. The Desk's Look, Its Mark & Clean-Room Rules ──────────────────────────────────────────────────────────────

/** The colours a style sheet gives its names, from the first block its selector opens. */
function namedColours(css, opener) {
  const from = css.indexOf(opener);
  assert.ok(from >= 0, `${opener} is in the style sheet`);
  const block = css.slice(from, css.indexOf('}', from));
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2].toLowerCase()]));
}

const light = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test('the phone wears the desk: the same colours in both lights, words that can be read on them, and no pills or gradients', () => {
  const css = readFileSync(path.join(root, 'phone/src/styles.css'), 'utf8');
  const desk = readFileSync(path.join(root, 'src/renderer/src/desk/css/tokens.css'), 'utf8');
  const day = namedColours(css, ':root {');
  const night = namedColours(css, ":root[data-theme='dark'] {");
  assert.deepEqual(namedColours(css, ":root:not([data-theme='light']) {"), night, 'dark is the same dark, whether the phone or the person chose it');
  const deskDay = namedColours(desk, ':root {');
  const deskNight = namedColours(desk, ":root[data-theme='dark'] {");
  assert.ok(Object.keys(day).length >= 18);
  for (const [name, hex] of Object.entries(day)) assert.equal(hex, deskDay[name], `--${name} by day`);
  for (const [name, hex] of Object.entries(night)) assert.equal(hex, deskNight[name], `--${name} by night`);

  // What is read, on everything it is read on: 4.5 to 1.
  for (const [when, c] of [['day', day], ['night', night]]) {
    for (const [ink, on] of [['ink', 'sheet'], ['ink-2', 'sheet'], ['ink-3', 'sheet'], ['ink-2', 'desk'], ['ink', 'desk'], ['leaf', 'sheet'], ['leaf', 'desk'], ['red', 'sheet'], ['red', 'desk'], ['ink', 'red-wash'], ['ink', 'wash'], ['ink-2', 'wash'], ['ink-2', 'sheet-2'], ['on-leaf', 'leaf']]) {
      assert.ok(contrast(c[ink], c[on]) >= 4.5, `${ink} on ${on} by ${when} is ${contrast(c[ink], c[on]).toFixed(2)}`);
    }
  }

  assert.equal(/gradient\(/i.test(css), false, 'no gradients');
  assert.equal(/text-overflow|line-clamp|text-transform:\s*uppercase/i.test(css), false, 'nothing cut to dots or shouted');
  const round = [...css.matchAll(/border-radius:\s*(\d+)px/g)].map((m) => Number(m[1])).filter((n) => n > 4);
  assert.deepEqual(round, [14], 'only the switch is round');

  // The home-screen icon is the leaf on one flat colour:
  const iconSvg = readFileSync(path.join(root, 'phone/icon.svg'), 'utf8').trim();
  assert.ok(iconSvg.includes('viewBox="0 0 1024 1024"'), 'phone/icon.svg uses canonical 1024x1024 viewBox');
  assert.ok(iconSvg.includes('M654.13 224.26L799.74 369.87L620.16 403.84Z'), 'phone/icon.svg matches canonical folded-corner VaultMark');
  assert.equal(/Gradient|filter/i.test(iconSvg), false, 'the icon is flat');

  // app.ts uses canonical folded-corner leaf path, zero innerHTML, zero em dashes:
  const appSrc = readFileSync(path.join(root, 'phone/src/app.ts'), 'utf8');
  assert.ok(appSrc.includes('M654.13 224.26L799.74 369.87L620.16 403.84Z'), 'app.ts renders canonical folded-corner VaultMark');
  const stripped = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/innerHTML/i.test(stripped), false, 'app.ts never uses innerHTML');
  assert.equal(/—/.test(stripped), false, 'app.ts contains no em dashes');

  // Zero innerHTML in markdown.ts either, and clean-room across all phone/ files:
  const mdSrc = readFileSync(path.join(root, 'phone/src/markdown.ts'), 'utf8');
  const mdStripped = mdSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(/innerHTML/i.test(mdStripped), false, 'markdown.ts never uses innerHTML');

  const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
      if (name === 'dist' || name === 'node_modules') return [];
      const full = path.join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  for (const file of walk(path.join(root, 'phone'))) {
    const src = readFileSync(file, 'utf8');
    assert.equal(/obsidian/i.test(src), false, `clean-room check failed in ${file}`);
  }
});
