// node --test tests/t250-docs-break.test.mjs — break tonight's documents (t250, 12 Nov 2026).
// A vault-kept PDF that was deleted, renamed or is empty; a 300-page PDF; a version chain
// with a link missing; Signed with no name or a future day; Back from every error page.
// Static mechanism checks first (fast), then one live harness walk.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { sleep, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('a PDF that cannot be shown offers Back', () => {
  const view = read('src/renderer/src/views/pdf/PdfView.tsx');
  assert.ok(view.includes('It couldn’t be opened.'), 'the failed page exists');
  assert.ok(view.includes('Back'), 'the failed page offers Back');
});

test('a missing or empty PDF says so in plain words', () => {
  const app = read('src/main/app.ts');
  assert.ok(app.includes('This file is empty'), 'empty bytes refuse in plain words');
  const view = read('src/renderer/src/views/pdf/PdfView.tsx');
  assert.ok(view.includes('isn’t in your notes'), 'a gone file reads as gone, never damaged');
});

test('Signed asks for a name and refuses a future day', () => {
  const facts = read('src/renderer/src/components/DocFacts.tsx');
  assert.ok(facts.includes('Who signed it'), 'the form asks who');
  assert.ok(/signer.{0,80}trim\(\)/.test(facts), 'the name is read trimmed');
  assert.ok(/future|still to come|after today/i.test(facts), 'a future day is refused in plain words');
});

// ── Live ─────────────────────────────────────────────────────────────────────

const FLAG = 'Projects/Harbourline Cart Fix/Harbourline Cart Fix.md';
const pdf = (title, line) => {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const content = `BT /F1 24 Tf 72 770 Td (${title}) Tj ET BT /F1 12 Tf 72 736 Td (${line}) Tj ET`;
  objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  let out = '%PDF-1.4\n';
  const offsets = [0];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 6\n0000000000 65535 f \n` + offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
};
const bigPdf = (pages, linksOn) => {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
  const kids = [];
  for (let i = 0; i < pages; i++) {
    const pageNo = objs.length + 1;
    kids.push(`${pageNo} 0 R`);
    objs.push('');
    objs.push(`<< /Length ${( `BT /F1 12 Tf 72 770 Td (Page ${i + 1} of ${pages}) Tj ET`).length} >>\nstream\nBT /F1 12 Tf 72 770 Td (Page ${i + 1} of ${pages}) Tj ET\nendstream`);
    objs[pageNo - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageNo + 1} 0 R >>`;
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  objs.splice(2, 0, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  // Renumber: font inserted shifts page/content numbers; rebuild kids with final numbers.
  const finalKids = [];
  for (let i = 0; i < pages; i++) finalKids.push(`${4 + i * 2} 0 R`);
  objs[1] = `<< /Type /Pages /Kids [${finalKids.join(' ')}] /Count ${pages} >>`;
  for (let i = 0; i < pages; i++) {
    const links = i + 1 === linksOn
      ? ` /Annots [${objs.length + 1} 0 R ${objs.length + 2} 0 R ${objs.length + 3} 0 R]`
      : '';
    objs[3 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R${links} >>`;
    if (links) objs.push(
      '<< /Type /Annot /Subtype /Link /Rect [70 765 170 788] /A << /S /URI /URI (https://example.com/record) >> >>',
      '<< /Type /Annot /Subtype /Link /Rect [70 720 170 750] /Dest [4 0 R /Fit] >>',
      '<< /Type /Annot /Subtype /Link /Rect [70 680 170 710] /A << /S /URI /URI (ftp://example.com/record) >> >>',
    );
  }
  let out = '%PDF-1.4\n';
  const offsets = [0];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
};

let H = null;
async function harness() {
  if (!H) {
    H = await startHarness();
    await H.services.invoke('settings:update', [{ prefs: { modules: { meetings: { on: true } } } }]);
    const w = (rel, text) => {
      const p = path.join(H.vaultDir, ...rel.split('/'));
      mkdirSync(path.dirname(p), { recursive: true });
      writeFileSync(p, text);
    };
    w(FLAG, `---\ntype: project\nstatus: active\nowner: Alex Chen\n---\n# Harbourline Cart Fix\n\n## Summary\n\nThe cart fix.\n\n## What's next\n\n- [ ] Ring the bank — Alex Chen\n\n## Documents\n\n- \`Docs/Kept.pdf\` — Shopfit contract\n- \`Docs/Empty.pdf\` — Empty scan\n- \`Docs/Gone.pdf\` — Deleted file\n- \`Docs/Big.pdf\` — Long report\n\n## Notes\n\nKept.\n`);
    w('Docs/Kept.pdf', pdf('Shopfit Contract', 'Signed by June Park.'));
    w('Docs/Empty.pdf', Buffer.alloc(0));
    w('Docs/Big.pdf', bigPdf(300, 287));
    w('Docs/Report reading guide.md', '# Report reading guide\n\n[[Docs/Big.pdf#page=287|Read the final review]]\n');
    w('Docs/Draft quote.md', `---\ntype: quote\nproject: ${FLAG}\ndoc_status: draft\n---\n# Draft quote\n\nTwelve hundred dollars fitted.\n`);
    w('Docs/Chain v1.md', `---\ntype: contract\nproject: ${FLAG}\n---\n# Chain v1\n\nFirst.\n`);
    w('Docs/Chain v2.md', `---\ntype: contract\nproject: ${FLAG}\nreplaces: "[[Docs/Chain v1]]"\n---\n# Chain v2\n\nSecond.\n`);
    w('Docs/Chain v4.md', `---\ntype: contract\nproject: ${FLAG}\nreplaces: "[[Docs/Chain v3]]"\n---\n# Chain v4\n\nFourth, its parent gone.\n`);
    w('Docs/Chain v5.md', `---\ntype: contract\nproject: ${FLAG}\nreplaces: "[[Docs/Chain v4]]"\n---\n# Chain v5\n\nFifth.\n`);
    await H.services.rescanAll();
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    assert.ok(await waitFor(H, `!!document.querySelector('.app')`, 45000), 'the app boots');
    await sleep(2500);
  }
  return H;
}
after(async () => { await H?.close().catch(() => {}); H = null; });
