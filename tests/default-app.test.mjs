// Double-click a Markdown file and it opens in Ironleaf (9.0), only when asked for.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const D = await load('src/main/default-app.ts');
const windows = (start = {}) => {
  const reg = new Map(Object.entries(start));
  const wrote = [];
  return { reg, wrote, run: async (a) => {
    if (a[0] === 'query') { if (!reg.has(a[1])) throw new Error('none'); return `${a[1]}\r\n${reg.get(a[1])}\r\n`; }
    wrote.push(a[1]); reg.set(a[1], `    (Default)    REG_SZ    ${a[a.indexOf('/d') + 1]}`); return '';
  } };
};
const CHOSEN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.md\\UserChoice';

test('Windows: another program’s place is never written over; its own page opens for the choice', async () => {
  const w = windows({ [CHOSEN]: '    ProgId    REG_SZ    VSCode.md' });
  const opened = [];
  assert.equal(await D.windowsOpens(w.run), 'other');
  assert.deepEqual(await D.windowsTake(async (u) => void opened.push(u), w.run), { now: 'other', asked: true });
  assert.deepEqual([w.wrote, opened], [[], ['ms-settings:defaultapps?registeredAppUser=Ironleaf']]);
  w.reg.set(CHOSEN, '    ProgId    REG_SZ    NeuralVault.Markdown');
  assert.equal(await D.windowsOpens(w.run), 'ironleaf');
});
test('Windows: where nobody has chosen, one press is enough', async () => {
  const w = windows();
  assert.equal(await D.windowsOpens(w.run), 'nobody');
  assert.deepEqual(await D.windowsTake(async () => assert.fail('no page is needed'), w.run), { now: 'ironleaf', asked: false });
  assert.deepEqual(w.wrote, ['.md', '.markdown', '.mdown', '.mkd'].map((e) => `HKCU\\Software\\Classes\\${e}`), 'plain text files are left alone');
});
test('Linux: a launcher of the person’s own, quoted so a folder with spaces works', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nv-default-'));
  try {
    await writeFile(path.join(dir, 'icon.png'), 'PNG');
    let now = 'code.desktop';
    const run = async (file, a) => { if (file === 'xdg-mime' && a[0] === 'default') now = a[1]; return file === 'xdg-mime' && a[0] === 'query' ? `${now}\n` : ''; };
    assert.equal(await D.linuxOpens(run), 'other');
    assert.deepEqual(await D.linuxTake({ exe: '/home/pat/My apps/100% $new/Ironleaf.AppImage', launchArgs: [], icon: path.join(dir, 'icon.png'), dataHome: dir }, run), { now: 'ironleaf', asked: false });
    const text = await readFile(path.join(dir, 'applications', D.DESKTOP_ID), 'utf8');
    assert.match(text, /^Exec="\/home\/pat\/My apps\/100%% \\\\\$new\/Ironleaf\.AppImage" %F$/m);
    assert.match(text, /^MimeType=text\/markdown;/m);
    assert.equal(await readFile(path.join(dir, 'icons/hicolor/512x512/apps/com.kaitiaki_it.Ironleaf.png'), 'utf8'), 'PNG');
  } finally {
    await rm(dir, { recursive: true });
  }
});
