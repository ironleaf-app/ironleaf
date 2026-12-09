import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickExact, waitFor } from './t152-lib.mjs';
import { startHarness } from './vault-controls-harness.mjs';

test('a submenu keeps the same item bounds from the first hover frame', { timeout: 60000 }, async (t) => {
  const h = await startHarness();
  t.after(() => h.close());
  assert.ok(await waitFor(h, "!!document.querySelector('.sidebar.left')"), 'workspace opened');
  await h.browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 660, deviceScaleFactor: 1, mobile: false });
  assert.equal(await clickExact(h, 'More', '.sidebar.left'), 'CLICKED');
  const parent = '.menu [role="menuitem"]:has(.menu-more)';
  assert.ok(await waitFor(h, `!!document.querySelector('${parent}')`), 'parent item opened');
  const point = await h.browser.ev(`(() => {
    const item = document.querySelector('${parent}');
    item.scrollIntoView({ block: 'nearest' });
    const bounds = item.getBoundingClientRect();
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  })()`);
  await h.browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  assert.ok(await waitFor(h, "document.querySelectorAll('.menu').length === 2"), 'hover opened the submenu');
  const measured = await h.browser.ev(`(() => {
    const submenu = document.querySelectorAll('.menu')[1];
    const item = submenu.querySelector('[role="menuitem"]');
    const entry = submenu.getAnimations()[0];
    const bounds = () => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return [x, y, width, height];
    };
    if (!entry) return { start: bounds(), end: bounds() };
    entry.pause();
    entry.currentTime = 0;
    const start = bounds();
    entry.finish();
    return { start, end: bounds() };
  })()`);
  assert.deepEqual(measured.start, measured.end, 'the menu item stays under the same pointer coordinates');

  const bounds = await h.browser.ev(`(() => {
    const root = document.querySelector('.menu');
    root.style.left = (innerWidth - root.offsetWidth - 6) + 'px';
    const opener = document.querySelector('${parent}');
    const row = opener.getBoundingClientRect();
    const child = document.querySelectorAll('.menu')[1].getBoundingClientRect();
    return {
      childRight: child.right,
      openerLeft: row.left,
      openerReachable: document.elementFromPoint(row.x + row.width / 2, row.y + row.height / 2)?.closest('[role="menuitem"]') === opener,
    };
  })()`);
  assert.ok(bounds.childRight <= bounds.openerLeft && bounds.openerReachable, 'at the right edge the submenu opens to the left without covering its opener');
  await h.browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  await h.browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  assert.ok(await waitFor(h, "document.querySelectorAll('.menu').length === 1"), 'Left returns to the parent menu');
});
