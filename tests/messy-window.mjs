// A window on long, messy, made-up notes, every pack on and a cafe's worth in each: opens a page by its name and says
// what a person would find wrong with it, at three sizes and after dark, or on each of its tabs. For window-messy*.test.mjs.
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { messy } from './messy-notes.mjs';
import { openWindow, wait } from './window-kit.mjs';

export const PACKS = ['Money', 'Papers', 'Suppliers', 'Sites', 'Systems', 'Business', 'Publications', 'Weekly', 'Trips', 'House', 'Cars', 'Career', 'Health', 'Family', 'Goals', 'Lists'];
const ON = ['meetings', 'finance', 'documents', 'vendors', 'sites', 'systems', 'business', 'publications', 'weekly', 'travel', 'house', 'vehicles', 'career', 'health', 'family', 'goals', 'lists'];
const SIZES = [[1280, 800, false], [2000, 1169, true], [3440, 1400, false]];
// Meant as they are: a recording's own file name, the two marks in a note's margin, and a habit's weeks of squares, whose
// days are ticked in the list above them. And a day somebody wrote as code in a task's own words stays as they wrote it.
const MEANT = /Voice \d{4}-\d\d-\d\d|Settled 2027-01-06 02:00 UTC|cm-nv-block-(add|handle)|\| 14 by 14$/;

export async function messyWindow() {
  const w = await openWindow({
    prefs: { modules: Object.fromEntries(ON.map((id) => [id, { on: true }])) },
    notes: (dir) => {
      cpSync(new URL('./fixtures/roastery', import.meta.url), dir, { recursive: true });
      messy(dir);
    },
  });
  const lint = async () => (await w.lint()).filter((f) => !MEANT.test(f));

  /** Colours fade from day to night: they are read once they have arrived. */
  const still = async () => {
    await wait(120);
    for (let i = 0; i < 20 && (await w.ev(`document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity)`)); i++) await wait(50);
  };

  /** Opens it by its name and makes sure it is what stands in front. What the line would ask the assistant instead, with
   *  the assistant open, isn't a page opened: so that one is put away again. */
  const open = async (name, ms) => {
    const before = await w.title();
    await w.go(name, ms);
    const is = await w.ev(`document.querySelector('.d-sheet[data-front]')?.getAttribute('aria-label') ?? ''`);
    const over = await w.ev(`!!document.querySelector('.d-slip, .d-notices, [role=dialog]')`);
    return is === name || over || (await w.title()) !== before ? [] : [`${name} never opened: ${is} is still in front`];
  };
  const away = async (name) => {
    await w.key('Escape');
    if (name === 'Ask AI') await w.key('Control+w');
  };

  /** Opens it and looks at three sizes, the middle one after dark. */
  const visit = async (name, ms = 700) => {
    const wrong = await open(name, ms);
    const errors = await w.errors();
    if (errors.length) wrong.push(`${name}: ${errors[0].slice(0, 300)}`);
    for (const [width, height, night] of SIZES) {
      await w.size(width, height);
      await w.dark(night);
      await still();
      for (const fault of await lint()) wrong.push(`${name} at ${width}: ${fault}`);
    }
    await away(name);
    return wrong;
  };

  /** Opens it and goes through every tab and every way of looking at it. */
  const tabs = async (names, least) => {
    const wrong = [];
    await w.size(2000, 1169);
    await w.dark(false);
    const all = '.d-sheet[data-front] :is([role=tab], .d-tabs button, .d-ways button, .d-pickone button, [role=radio])';
    const said = `((e) => (e.getAttribute('aria-label') || e.innerText).trim().replace(/\\s+/g, ' '))`;
    let seen = 0;
    for (const name of names) {
      wrong.push(...(await open(name, 700)));
      const here = await w.ev(`[...new Set([...document.querySelectorAll('${all}')].filter((e) => e.getClientRects().length && !e.closest('.d-near, [data-lint=quiet]')).map(${said}))]`);
      for (const tab of here) {
        const turned = await w.ev(`(() => { const b = [...document.querySelectorAll('${all}')].find((e) => ${said}(e) === ${JSON.stringify(tab)}); if (!b || b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-checked') === 'true') return false; b.click(); return true; })()`);
        if (!turned) continue;
        seen++;
        await wait(500);
        for (const fault of await lint()) wrong.push(`${name}, ${tab}: ${fault}`);
      }
      await away(name);
    }
    assert.ok(seen >= least, `only ${seen} were looked at`);
    return wrong;
  };
  return { w, visit, tabs };
}
