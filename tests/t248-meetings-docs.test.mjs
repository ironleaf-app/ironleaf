// node --test tests/t248-meetings-docs.test.mjs — one meeting page and documents that open (t248,
// 12 Nov 2026: the acceptance critics' meetings and documents half). The note is the meeting: its rows
// are Tasks and ticking marks them done, with Decisions and Questions beside them; the Meetings room
// keeps the record around it (recording, transcript, prep) and opens the note for the rest. Documents
// open from their rows through the vault's own viewer, name their file and signer, choose status from
// its choices, and stay one document in search. Made-up vault only.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { sleep } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
// ── Static: one meeting page, joined as it is (item 1) ──────────────────────

test('the room opens the meeting: counts and one way in, no second rows', () => {
});

// ── Static: rows read whole, dates keep meaning, questions read plainly ─────

// ── Static: the card agrees, errors go back, search stays one document ──────

test('the project meeting card reads its own actions whole (item 6)', () => {
  assert.ok(read('src/shared/project-hub.ts').includes('today: number, fold = true'), 'the hub still folds everywhere else');
  assert.ok(read('src/shared/records.ts').includes('filedElsewhere'), 'filed matches ride along for the card');
});

// ── Live ─────────────────────────────────────────────────────────────────────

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
    w('People/June Park.md', `---\ntype: person\nrole: Bookkeeper\n---\n# June Park\n\nBookkeeper for the shop. Signs the contracts.\n`);
    w('People/Alex Chen.md', `---\ntype: person\nrole: Shop developer\n---\n# Alex Chen\n\nRuns the cart fix.\n`);
    w('Projects/Harbourline Cart Fix/Harbourline Cart Fix.md', `---\ntype: project\nstatus: active\nhealth: at risk\nowner: Alex Chen\ndue: 2026-11-20\n---\n# Harbourline Cart Fix\n\n## Summary\n\nThe shop's cart drops about one order in forty at payment.\n\n## What's next\n\n- [ ] Retry the failed payment twice before showing an error — Priya Nair — due 2026-11-06\n- [ ] Ring ShadeCo about the awning quote before it lapses — Alex Chen — due 2026-11-07\n\n## Key dates\n\n- 2026-11-20: Cart fix done (milestone)\n\n## People\n\n- Alex Chen (owner)\n- June Park\n\n## Documents\n\n- \`Docs/Shopfit Contract v2.pdf\` — Shopfit contract\n  doc_status: signed\n  signed_by: June Park\n  signed_on: 2026-11-03\n  replaces: [[Docs/Shopfit Contract v1.pdf]]\n- \`Docs/Shopfit Contract v1.pdf\` — First version\n\n## Notes\n\nKept for the fix.\n`);
    w('Meetings/2026-11-10 Tuesday standup.md', `---\ntype: meeting\ndate: 2026-11-10\nattendees: [Alex Chen, June Park]\nproject: Projects/Harbourline Cart Fix/Harbourline Cart Fix.md\n---\n# 2026-11-10 Tuesday standup\n\n## Agenda\n\n- The retry fix and the Friday release\n\n## Actions\n\n- [ ] Run the Saturday soak test with twenty real orders in a row — Sam Ortega — due 2026-11-09\n- [ ] Retry the failed payment twice — Priya Nair — due 2026-11-06\n- [ ] Ring ShadeCo about the awning quote before it lapses — Alex Chen — due 2026-11-07\n\n## Decisions\n\n- Retry twice, then fail loud\n\n## Questions\n\n- Who signs off the oven logs? (asked by June Park)\n`);
    w('Meetings/2026-11-11 Call with no project.md', `---\ntype: meeting\ndate: 2026-11-11\nattendees: [Alex Chen]\n---\n# 2026-11-11 Call with no project\n\n## Actions\n\n- [ ] Ring the bank about the card reader — Alex Chen\n`);
    w('Docs/Shopfit Contract v2.pdf', pdf('Shopfit Contract v2', 'Signed by June Park on 3 Nov 2026.'));
    w('Docs/Shopfit Contract v1.pdf', pdf('Shopfit Contract v1', 'First version, sent for review.'));
    w('Docs/Shopfit Contract v1.md', `---\ntype: contract\nproject: Projects/Harbourline Cart Fix/Harbourline Cart Fix.md\ndoc_status: sent\n---\n# Shopfit Contract v1\n\nFirst version of the shopfit contract, sent to June.\n`);
    w('Docs/Shopfit Contract v2.md', `---\ntype: contract\nproject: Projects/Harbourline Cart Fix/Harbourline Cart Fix.md\ndoc_status: signed\nsigned_by: June Park\nsigned_on: 2026-11-03\nreplaces: "[[Docs/Shopfit Contract v1]]"\n---\n# Shopfit Contract v2\n\nSigned version of the shopfit contract.\n`);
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
  await H?.close().catch(() => {});
  H = null;
});
