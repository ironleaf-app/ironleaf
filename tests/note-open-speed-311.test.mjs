// node --test tests/note-open-speed-311.test.mjs — 3.1.1 (10 Dec 2026): opening a note from the Notes list stays as quick as
// it was in 3.0.6. 3.1 opened notes about a third slower, measured on a 3,000-note vault: the row a person clicks takes
// the focus, and the Notes page was then taken down with the focus still inside it, which made Chromium work out the
// page's styles again in the middle of React's removal (state/layout.ts releaseLeavingFocus now lets go first); and
// every note opened read the reference files for citations, a walk over the whole notes folder (editor/citations.ts
// now reads them only for a note that cites something). The vault is made up: the harness's vault plus 1,500
// generated notes. Clicks are real mouse presses (CDP), so the row takes the focus as it does for a person.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

function seed(vaultDir) {
  const AREAS = ['Work', 'Me', 'Business', 'Home'];
  for (let i = 0; i < 1500; i++) {
    const dir = path.join(vaultDir, AREAS[i % AREAS.length]);
    mkdirSync(dir, { recursive: true });
    const body =
      `---\ntype: note\ntags: [open${i % 20}]\n---\n# Open note ${i}\n\nThe harbour work continues [[Open note ${(i + 1) % 1500}]]. See also #open${i % 20}.\n\n` +
      `## Details ${i}\n\n- [ ] Follow up item ${i}\n- [x] File the paperwork ${i}\n\n` +
      `Paragraph about the roster and more words to fill the note with ordinary project talk. `.repeat(8) +
      `\n\n## More ${i}\n\n` +
      `Another paragraph with a [[Open note ${(i + 7) % 1500}]] link and some **bold** words. `.repeat(5) +
      '\n';
    writeFileSync(path.join(dir, `Open note ${i}.md`), body);
  }
}

test('3.1.1: a note opens from the Notes list without taking the page down around the focus', { timeout: 600000 }, async () => {
  const H = await import('./vault-controls-harness.mjs');
  const work = mkdtempSync(path.join(tmpdir(), 'nv-open311-'));
  const close = [];
  try {
    const vaultDir = path.join(work, 'vault');
    mkdirSync(vaultDir, { recursive: true });
    H.writeVault(vaultDir);
    seed(vaultDir);
    mkdirSync(path.join(work, 'data'), { recursive: true });
    const core = await H.loadCore(work);
    const services = await H.openServices(vaultDir, path.join(work, 'data'), core);
    const distDir = await H.buildRenderer(work);
    const server = await H.startServer(distDir, () => services);
    close.push(() => server.close());
    const browser = await H.startBrowser(server.origin);
    close.push(() => browser.close());
    const { ev, send } = browser;
    const waitFor = async (expr, ms = 20000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        try {
          if (await ev(expr)) return true;
        } catch {}
        await sleep(150);
      }
      return false;
    };
    assert.ok(await waitFor(`!!document.querySelector('.app')`, 45000), 'the app loads');
    await send('Emulation.setDeviceMetricsOverride', { width: 1219, height: 709, deviceScaleFactor: 1, mobile: false });
    await sleep(1500);
    await send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Every removal of a part of the page that held the focus, as it happens.
    await ev(`(() => {
      window.__focusedRemovals = [];
      const orig = Node.prototype.removeChild;
      Node.prototype.removeChild = function (child) {
        const held = child.nodeType === 1 && child.contains(document.activeElement) && document.activeElement !== document.body;
        const t0 = performance.now();
        const out = orig.call(this, child);
        if (held) window.__focusedRemovals.push({ cls: String(child.className || child.nodeName).slice(0, 60), ms: performance.now() - t0 });
        return out;
      };
      return 1;
    })()`);
    const NOTES = `(() => { const m = document.querySelector('main'); return !!m && m.querySelectorAll('.w2b-row').length > 5 && !m.querySelector('.cm-editor'); })()`;
    const toNotes = async () => {
      const r = await ev(`(() => {
        const root = document.querySelector('.sidebar.left');
        const el = [...root.querySelectorAll('button, a[href], [role="button"]')].find((e) => e.getBoundingClientRect().width > 2 && (e.innerText || '').replace(/\\s+/g, ' ').includes('Notes'));
        if (!el) return 'NOTFOUND';
        el.click();
        return 'CLICKED';
      })()`);
      assert.equal(r, 'CLICKED', 'the side bar reaches Notes');
      assert.ok(await waitFor(NOTES), 'the Notes list shows');
      await sleep(500);
    };
    const citationReads = () => services.calls.filter((c) => c.method === 'citations:files').length;
    const times = [];
    let citationsBefore = 0;
    for (let k = 0; k < 15; k++) {
      await toNotes();
      if (k === 2) citationsBefore = citationReads();
      // The row's middle, then a real press and release there: the row takes the focus, as under a person's mouse.
      const at = await ev(`(() => {
        const rows = [...document.querySelectorAll('main .w2b-row')].filter((r) => r.getBoundingClientRect().height > 4 && r.getBoundingClientRect().bottom < innerHeight - 4);
        const row = rows[${k} % Math.min(rows.length, 8)];
        const r = row.getBoundingClientRect();
        window.__open = new Promise((resolve) => {
          let t0 = 0;
          document.addEventListener('mousedown', () => { t0 = performance.now(); }, { capture: true, once: true });
          const obs = new MutationObserver(() => {
            if (t0 && document.querySelector('main .cm-editor .cm-line')) { obs.disconnect(); resolve(performance.now() - t0); }
          });
          obs.observe(document.querySelector('main'), { childList: true, subtree: true });
          setTimeout(() => { obs.disconnect(); resolve(-1); }, 15000);
        });
        return { x: r.left + Math.min(r.width / 2, 200), y: r.top + r.height / 2 };
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      const ms = await ev(`window.__open.then(async (v) => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return v; })`);
      assert.ok(ms >= 0, `note ${k} opens`);
      if (k >= 2) times.push(ms);
    }
    await sleep(800);
    const removals = await ev(`window.__focusedRemovals`);
    const citations = citationReads() - citationsBefore;
    console.log(`      3.1.1 note open x${times.length} (4x throttle, real clicks): median ${q(times, 0.5).toFixed(1)} p95 ${q(times, 0.95).toFixed(1)} ms; pages taken down holding the focus: ${removals.length}; reference-file reads: ${citations}`);
    // The mechanism: nothing holding the focus is taken down by the open (the focus was let go first).
    assert.deepEqual(removals.map((r) => r.cls), [], 'no page is taken down with the focus inside it');
    // Notes with no citation never read the reference files.
    assert.equal(citations, 0, 'opening notes without citations reads no reference files');
    // A ceiling for a gross slip only (real clicks at 4x on a busy test box ran 160 to 230 ms): the two checks above
    // are the guard, as they fail on the cause, whatever the box's load. The page-switch budgets are t102's.
    assert.ok(q(times, 0.5) < 400, `a note opens in under 400 ms at 4x (median ${q(times, 0.5).toFixed(1)} ms)`);
  } finally {
    for (const fn of close.reverse()) {
      try {
        await fn();
      } catch {}
    }
    rmSync(work, { recursive: true, force: true });
  }
});
