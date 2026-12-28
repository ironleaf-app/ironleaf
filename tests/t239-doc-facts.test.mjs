// node --test tests/t239-doc-facts.test.mjs — documents carry version, status and signer (t239, plan item 4, their
// decision 4): status (draft, sent, signed, or plain none), signer and signed-on when signed, and versions chained
// by `replaces`, so "Latest" is a fact. The document's own page shows them at the top, with one-click status and
// new version; a project's notes, documents and files show in ONE list, latest only, with a version count and a
// status chip per row. Real input (the real mouse over CDP). Made-up vault only.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { sleep } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
// ── Static: the facts live in typed fields, the page reads them ─────────────

test('a file’s facts live as typed sub-lines its Documents entry keeps', () => {
  const shared = read('src/shared/doc-versions.ts');
  assert.ok(shared.includes('doc_status') && shared.includes('signed_by') && shared.includes('signed_on') && shared.includes('replaces'), 'the four typed fields');
  assert.ok(shared.includes('export function readDocFactsMore'), 'files read them from sub-lines');
  assert.ok(shared.includes('export function docFactsToMore'), 'files write them back keeping the person’s lines');
  const file = read('src/shared/project-file.ts');
  assert.ok(file.includes("documents: [['path', 300], ['what', 300], ['more', 2000]]"), 'a Documents line carries sub-lines through edits');
});

// ── Live ─────────────────────────────────────────────────────────────────────

let H = null;
let FOLDER = '';
async function harness() {
  if (!H) {
    FOLDER = path.join(tmpdir(), `nv-t239f-folder-${Date.now()}`);
    mkdirSync(path.join(FOLDER, 'Budget'), { recursive: true });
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
      objs.forEach((o, i) => {
        offsets.push(Buffer.byteLength(out));
        out += `${i + 1} 0 obj\n${o}\nendobj\n`;
      });
      const xref = Buffer.byteLength(out);
      out += `xref\n0 6\n0000000000 65535 f \n` + offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
      return Buffer.from(out, 'latin1');
    };
    writeFileSync(path.join(FOLDER, 'Budget', 'Shopfit Contract v2.pdf'), pdf('Shopfit Contract v2', 'Signed by June Park on 3 Oct 2026.'));
    writeFileSync(path.join(FOLDER, 'Budget', 'Shopfit Contract v1.pdf'), pdf('Shopfit Contract v1', 'First version, sent for review.'));
    const { readdirSync, statSync, rmSync } = await import('node:fs');
    const groups = ['Budget'].map((g) => ({
      name: g,
      files: readdirSync(path.join(FOLDER, g)).map((f) => {
        const st = statSync(path.join(FOLDER, g, f));
        return { rel: `${g}/${f}`, name: f, ext: 'pdf', size: st.size, modified: Date.now() - 86400000 };
      }),
    }));
    H = await startHarness({ projectFiles: { folder: FOLDER, exists: true, groups, total: 2, more: 0 } });
    H.folderCleanup = () => rmSync(FOLDER, { recursive: true, force: true });
    const w = (rel, text) => {
      const p = path.join(H.vaultDir, ...rel.split('/'));
      mkdirSync(path.dirname(p), { recursive: true });
      writeFileSync(p, text);
    };
    w('People/June Park.md', `---\ntype: person\nrole: Bookkeeper\n---\n# June Park\n\nBookkeeper for the shop. Signs the contracts.\n`);
    w('Projects/Harbourline Cart Fix/Harbourline Cart Fix.md', `---\ntype: project\nstatus: active\nhealth: at risk\nowner: Alex Chen\ndue: 2026-11-20\n---\n# Harbourline Cart Fix\n\n## Summary\n\nThe shop's cart drops about one order in forty at payment.\n\n## What's next\n\n- [ ] Chase the 2 carts that failed on Friday — Alex Chen — due 2026-11-05\n\n## Key dates\n\n- 2026-11-20: Cart fix done (milestone)\n\n## People\n\n- Alex Chen (owner)\n- June Park\n\n## Documents\n\n- \`Budget/Shopfit Contract v2.pdf\` — Shopfit contract\n  doc_status: signed\n  signed_by: June Park\n  signed_on: 2026-10-03\n  replaces: [[Budget/Shopfit Contract v1.pdf]]\n- \`Budget/Shopfit Contract v1.pdf\` — First version\n\n## Notes\n\nKept for the fix.\n`);
    w('Docs/Shopfit Contract v1.md', `---\ntype: contract\nproject: Projects/Harbourline Cart Fix/Harbourline Cart Fix.md\ndoc_status: sent\n---\n# Shopfit Contract v1\n\nFirst version of the shopfit contract, sent to June.\n`);
    w('Docs/Shopfit Contract v2.md', `---\ntype: contract\nproject: Projects/Harbourline Cart Fix/Harbourline Cart Fix.md\ndoc_status: signed\nsigned_by: June Park\nsigned_on: 2026-10-03\nreplaces: "[[Docs/Shopfit Contract v1]]"\n---\n# Shopfit Contract v2\n\nSigned version of the shopfit contract.\n`);
    w('Docs/Plain supplier note.md', `---\ntype: note\n---\n# Plain supplier note\n\nAn older note with no facts at all. Nothing about it is invented.\n`);
    await H.services.rescanAll();
    await H.browser.send('Page.navigate', { url: `${H.origin}/harness.html` });
    for (let i = 0; i < 90; i++) {
      await sleep(500);
      try {
        if (await H.browser.ev(`!!document.querySelector('.app')`)) break;
      } catch {}
    }
    await sleep(2500);
  }
  return H;
}
after(async () => {
  try {
    H?.folderCleanup?.();
  } catch {}
  await H?.close().catch(() => {});
  H = null;
});

/** One of the project page's own tabs (t255: the folio reads through tabs). */
/** The facts line reads words (its chain re-reads after a write lands). */
/** The app rebooted (the harness delivers no change events, so the lists re-read the index this way;
 *  the real app's watcher does it live). */
