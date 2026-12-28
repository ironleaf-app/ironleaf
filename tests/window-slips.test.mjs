// node --test tests/window-slips.test.mjs — every slip a command opens, in the real window on a small laptop: it lies inside
// the window with the button that does its work in reach, Escape puts it away, and the keys go back to the page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

// The commands that open one. ALL=1 walks every command there is and prints which do, to bring this list up to date.
const SLIPS = ['open-note-type', 'new-note-from-template', 'starter-template', 'business-setup', 'new-project', 'new-doc', 'new-whiteboard', 'new-view', 'new-view-board', 'new-board', 'new-view-calendar', 'new-view-cards', 'replace-all', 'tags', 'areas', 'publish', 'files-move-attachments', 'records-new', 'rename', 'move', 'present', 'merge', 'find-tasks', 'find-tasks-paste', 'plan-my-day', 'shut-down', 'insert-template', 'save-as-template', 'assistant-work', 'mail-to-file'];
const ALL = !!process.env.ALL;
// These leave the window, or change the whole of it.
const NOT = new Set(['quit', 'reload', 'close-window', 'check-updates', 'account-sign-in', 'reveal-library', 'reveal-system', 'open-default', 'open-folder', 'open-vault', 'demo-vault', 'zoom-in', 'zoom-out', 'pop-out', 'new-window', 'toggle-mode', 'theme', 'open-file', 'open-pdf']);
const src = readFileSync(new URL('../src/renderer/src/state/commands.ts', import.meta.url), 'utf8');
const COMMANDS = [...src.matchAll(/\{ id: '([\w-]+)',(?: ai: true,)?(?: outward: true,)?(?: ai: true,)? name: (?:'([^']*)'|"([^"]*)")/g)].map(([, id, a, b]) => ({ id, name: a ?? b })).filter((c) => (ALL ? !NOT.has(c.id) : SLIPS.includes(c.id)));

let w;
before(async () => void (w = await openWindow()), { timeout: 200000 });
after(() => w?.close());

test('every slip fits a small laptop, its button in reach, and Escape puts it away', { timeout: 420000 }, async () => {
  if (!ALL) assert.deepEqual(SLIPS.filter((id) => !COMMANDS.some((c) => c.id === id)), [], 'every one of them is still a command');
  await w.size(1100, 640);
  const seen = [];
  const faults = [];
  const back = async () => {
    for (let i = 0; i < 4 && (await w.ev(`!!document.querySelector('dialog[open], [role=menu]')`)); i++) await w.key('Escape');
  };
  const note = async () => {
    await back();
    await w.go('Receipts spec', 350);
  };
  await note();
  for (const c of COMMANDS) {
    await w.key('Control+k');
    await w.key('Control+a');
    await w.type('>' + c.name, 0);
    await wait(120);
    await w.key('Enter');
    for (let i = 0; i < 12 && !(await w.ev(`!!document.querySelector('dialog[open]')`)); i++) await wait(80);
    await wait(260);
    const slip = await w.ev(`(() => {
      const d = [...document.querySelectorAll('dialog[open]')].filter((x) => x.getBoundingClientRect().width > 40).pop();
      if (!d) return null;
      const r = d.getBoundingClientRect();
      const b = [...d.querySelectorAll('.d-btn[data-kind^=main], .d-btn[data-kind=danger-main]')].pop();
      const m = b?.getBoundingClientRect();
      const top = m && document.elementFromPoint(m.x + m.width / 2, m.y + m.height / 2);
      return {
        out: r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ? [r.left, r.top, r.right, r.bottom].map(Math.round).join(' ') : '',
        button: !b ? '' : m.bottom > innerHeight || m.top < 0 || !top?.closest('.d-btn, .d-slip-acts')?.contains(b) ? b.innerText : '',
        keys: d.contains(document.activeElement),
      };
    })()`);
    if (slip) {
      seen.push(c.id);
      if (slip.out) faults.push(`${c.name}: runs out of the window (${slip.out})`);
      if (slip.button) faults.push(`${c.name}: “${slip.button}” is out of reach`);
      if (!slip.keys) faults.push(`${c.name}: doesn’t take the keys`);
      await w.key('Escape');
      await wait(260);
      if (await w.ev(`!!document.querySelector('dialog[open]')`)) {
        await w.key('Escape');
        await wait(260);
        if (await w.ev(`!!document.querySelector('dialog[open]')`)) faults.push(`${c.name}: Escape doesn’t put it away`);
      }
    }
    if ((await w.ev(`document.querySelector('.d-sheet[data-front]')?.getAttribute('data-type')`)) !== 'note' || slip) await note();
    else await back();
    faults.push(...(await w.errors()).map((e) => `${c.name}: ${e}`));
  }
  assert.deepEqual(SLIPS.filter((id) => !seen.includes(id)), [], 'each opened its slip');
  if (ALL) console.log(seen.map((x) => `'${x}'`).join(', '));
  assert.deepEqual(faults, []);
});
