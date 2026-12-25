// node --test tests/window-files.test.mjs — files in the real window: a project's own folder and the vault's PDFs open and
// show their pages, a link lands on its page, one that is gone says so and goes back, and names of any length are read
// whole, with nothing cut off with dots.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

/** A plain PDF with a page for each title. */
const pdf = (...titles) => {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${titles.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${titles.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  titles.forEach((t, i) => {
    const words = `BT /F1 24 Tf 72 770 Td (${t}) Tj ET`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${words.length} >>\nstream\n${words}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => {
    const from = Buffer.byteLength(out);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return from;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
};

const LONG = 'Quarterly catering review for Wiremu Te Rangi-Fitzgerald and Associates (Northern Region) November 2026 final draft for signing';
const UNBROKEN = 'TeRangiFitzgeraldAssociatesNorthernRegionQuarterlyCateringSupplierInvoiceNovember2026FinalCopyForAccounts';
const folder = mkdtempSync(path.join(tmpdir(), 'nv-window-files-'));
let w;
before(async () => {
  mkdirSync(path.join(folder, 'Stalls'));
  const put = (rel, bytes) => {
    writeFileSync(path.join(folder, rel), bytes);
    const name = rel.split('/').pop();
    return { rel, name, ext: name.slice(name.lastIndexOf('.') + 1), size: statSync(path.join(folder, rel)).size, modified: Date.now() - 864e5 };
  };
  const top = [put('Top deck.pdf', pdf('Top Deck')), put('till-lines.json', '{"lines":["flour"]}')];
  const groups = [{ name: '', files: top }, { name: 'Stalls', files: [put('Stalls/Stall quote.pdf', pdf('Stall Quote'))] }];
  w = await openWindow({ projectFiles: { folder, exists: true, groups, total: 3, more: 0 } });
  const note = (rel, text) => {
    mkdirSync(path.dirname(path.join(w.h.vaultDir, rel)), { recursive: true });
    writeFileSync(path.join(w.h.vaultDir, rel), text);
  };
  note('Projects/Harbour Light Launch/Harbour Light Launch.md', `---\ntype: project\nstatus: active\nowner: Alex Chen\n---\n# Harbour Light Launch\n\n## What's next\n\n- [ ] Present the deck — Alex Chen\n\n## Documents\n\n- \`Site Map.pdf\`\n- \`Docs/Kept Contract.pdf\`\n- \`Docs/Gone.pdf\`\n`);
  note('Site Map.pdf', pdf('Site Map', 'The stalls', 'The car park'));
  note('Docs/Kept Contract.pdf', pdf('Kept Contract'));
  note('Stall plan.md', `# Stall plan\n\nWhere each stall stands is on [[Site Map.pdf#page=2]], and the lease is [[Docs/Kept Contract.pdf|the contract]].\n\nAgreed on [[2026-11-04]].\n`);
  note(`${LONG}.md`, `# ${LONG}\n\n- [ ] Send ${LONG.toLowerCase()} to everyone who asked for it at the last meeting — Alex Chen — by 2026-12-30\n`);
  note(`Suppliers/${UNBROKEN}.md`, `# ${UNBROKEN}\n\nPaid in full.\n`);
  await w.h.services.rescanAll();
  await w.send('Page.navigate', { url: `${w.h.origin}/harness.html` });
  await w.until(`!!document.querySelector('.d-sheet[data-front]')`, 'the window opens', 30000);
  await w.size(1440, 900);
}, { timeout: 200000 });
after(async () => {
  await w?.close();
  rmSync(folder, { recursive: true, force: true });
});

/** A PDF in front, its first page drawn. */
const reads = async (name) => {
  await w.until(`document.querySelector('.d-sheet[data-front] .rd-page canvas') != null`, `${name} shows its pages`, 20000);
  assert.equal(await w.ev(`!!document.querySelector('.d-sheet[data-front] .d-none')`), false, `${name} isn’t said to be gone`);
};

test('a project’s documents and the files in its folder all open', { timeout: 120000 }, async () => {
  for (const [words, name] of [[/Site Map/, 'Site Map.pdf'], [/Kept Contract/, 'Kept Contract.pdf'], [/Top deck/, 'Top deck.pdf'], [/Stall quote/, 'Stall quote.pdf']]) {
    await w.go('Harbour Light Launch', 1100);
    await w.press('.d-sheet[data-front] :is(button, a)', words);
    await reads(name);
  }
  assert.deepEqual(await w.errors(), []);
});

test('a link to a page of a PDF opens it there', { timeout: 60000 }, async () => {
  await w.go('Stall plan', 900);
  await w.press('.d-sheet[data-front] .cm-nv-wikilink', /page 2/);
  await reads('Site Map.pdf');
  await w.until(`(() => {
    const page = document.querySelector('.d-sheet[data-front] .rd-page[data-page="2"]'), box = document.querySelector('.d-sheet[data-front]').getBoundingClientRect();
    const top = page?.getBoundingClientRect().top;
    return top > box.top - 40 && top < box.top + box.height * 0.6;
  })()`, 'its second page is the one on show');
  await w.go('Stall plan', 900);
  await w.press('.d-sheet[data-front] .cm-nv-wikilink', /contract/);
  await reads('Kept Contract.pdf');
  await w.go('Stall plan', 900);
  await w.press('.d-sheet[data-front] .cm-nv-wikilink', /4 Nov/);
  await w.until(`/4 November/.test(document.querySelector('.d-sheet[data-front]')?.innerText ?? '')`, 'a link to a day opens the day');
  assert.deepEqual(await w.errors(), []);
});

test('a document that is gone says so, and the project is a press away', { timeout: 60000 }, async () => {
  await w.go('Harbour Light Launch', 1100);
  await w.press('.d-sheet[data-front] :is(button, a)', /Gone/);
  await w.until(`/Gone|isn’t|gone/.test(document.querySelector('.d-sheet[data-front] .d-none, .d-slip, .d-toast')?.innerText ?? '')`, 'it says so in words');
  assert.deepEqual(await w.errors(), []);
});

test('names of any length are read whole at every size, with no dots', { timeout: 120000 }, async () => {
  for (const [width, page] of [[1000, 'Notes'], [1000, 'Tasks'], [1440, 'Notes'], [1440, 'Stall plan'], [2560, 'Tasks'], [2560, LONG], [1000, LONG]]) {
    await w.size(width);
    await w.go(page, 900);
    const bad = await w.ev(`[...document.querySelectorAll('.d-app *')].filter((e) => {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('.d-spine, .cm-editor')) return false;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(e);
      return s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none' || (e.childElementCount === 0 && e.textContent.trim() && r.width > 0 && s.overflowX === 'visible' && words.getBoundingClientRect().width > r.width + 2);
    }).map((e) => e.className + ': ' + e.textContent.trim().slice(0, 60))`);
    assert.deepEqual(bad, [], `${page} at ${width}`);
    assert.deepEqual((await w.lint()).filter((f) => /^(past|cut|over)/.test(f)), [], `${page} at ${width}: nothing past its sheet`);
  }
  await w.size(1440, 900);
  await w.go('Notes', 900);
  assert.ok((await w.front('.d-row')).some((t) => t.includes(LONG)), 'the whole name is in the list');
  assert.ok((await w.ev(`[...document.querySelectorAll('.d-toc-name')].map((e) => e.innerText)`)).includes(LONG), 'and in the contents');
  assert.deepEqual(await w.errors(), []);
});
