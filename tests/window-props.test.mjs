// node --test tests/window-props.test.mjs — the properties at the top of a note are out of sight while it is written in,
// so nothing written, pasted, deleted or put in from elsewhere may land among them. Every way in, in the real window, each
// read back from the plain file on the disk.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { openWindow, wait } from './window-kit.mjs';

const HEAD = '---\ntype: note\nproject: "[[Harbour Street cafe]]"\nsensitivity: normal\n---\n';
const BODY = 'The roaster is booked for Friday.\n\nThe grinder needs a burr.\n';
const NOTES = ['Typed at the top', 'Select all and type', 'Select all and paste', 'Select all and delete', 'Backspace at the top', 'Word taken back at the top', 'Up and left at the top', 'Selected to the top', 'Pressed above the words', 'Changed underneath', 'Properties added underneath', 'Answer put in', 'Undone', 'Found and replaced', 'Words among them', 'Pasted straight in', 'Pasted with no copy', 'Not plain', 'Cut at the top', 'Nothing under the properties', 'Pressed under the words', 'Pressed with nothing there', 'Anything at all'];
const STRAY = 'I’ve sorted the quotes. Here is each one:\n\n* **[[Bean and Co]]:** $18 a kilo.\n\nNothing was thrown away.';
const SET = { 'Properties added underneath': BODY, 'Nothing under the properties': HEAD.trimEnd(), 'Pressed with nothing there': HEAD.trimEnd(), 'Words among them': `${HEAD.replace('normal\n---\n', '')}\n${STRAY}\nnormal\n---\n${BODY}`, 'Pasted straight in': HEAD.replace('normal', `${STRAY}normal`) + BODY, 'Pasted with no copy': HEAD.replace('normal', `${STRAY}normal`) + BODY, 'Not plain': `---\nno colon here\nor here\n---\n${BODY}` };
const at = (name) => `Notes/${name}.md`;

let w;
before(async () => {
  w = await openWindow({
    copies: { [at('Pasted straight in')]: [{ at: Date.now() - 9e6, by: 'you', text: HEAD + BODY }, { at: Date.now() - 6e6, by: 'you', text: SET['Pasted straight in'] }] },
    notes: (dir) => {
      mkdirSync(path.join(dir, 'Notes'), { recursive: true });
      for (const n of NOTES) writeFileSync(path.join(dir, at(n)), SET[n] ?? HEAD + BODY);
    },
  });
  await w.size(1440, 900);
}, { timeout: 200000 });
after(() => w?.close());

const VIEW = () => `document.querySelector('${w.FRONT} .cm-content').cmView?.view ?? document.querySelector('${w.FRONT} .cm-content').cmTile?.view`;
/** Opens it and puts the caret in its words, by a press at the end of its first line. */
const into = async (name) => {
  await w.go(name, 600);
  await w.until(`document.querySelector('${w.FRONT} .cm-content .cm-line')`, `${name} is open`);
  const p = await w.ev(`(() => { const l = [...document.querySelectorAll('${w.FRONT} .cm-content .cm-line')].find((x) => x.innerText.trim()) ?? document.querySelector('${w.FRONT} .cm-content .cm-line'); const r = l.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; })()`);
  await w.point(p);
  await w.until(`document.activeElement?.closest('${w.FRONT} .cm-content') != null`, 'the caret is in the words');
};
const head = (text) => /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text)?.[0] ?? null;
/** The properties are as they were, letter for letter, and the rest is what it should be. */
const holds = async (name, body, was = HEAD) => {
  await wait(900);
  const now = w.file(at(name));
  assert.equal(head(now)?.trimEnd(), was.trimEnd(), `${name}: the properties are as they were, in ${JSON.stringify(now)}`);
  const rest = now.slice(head(now).length);
  if (body instanceof RegExp) assert.match(rest, body, name); else assert.equal(rest, body, name);
  assert.equal(await w.ev(`!!document.querySelector('${w.FRONT} .properties.is-broken')`), false, `${name}: nothing says they can’t be read`);
};
const paste = (text) => w.ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${JSON.stringify(text)}); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);

test('typing at the very top goes on the first line', { timeout: 60000 }, async () => {
  await into('Typed at the top');
  await w.key('Control+Home');
  await w.type('First. ');
  await holds('Typed at the top', `First. ${BODY}`);
});
test('selecting everything and typing leaves the properties', { timeout: 60000 }, async () => {
  await into('Select all and type');
  await w.key('Control+a');
  await w.type('New words');
  await holds('Select all and type', /^New words\n?$/);
});
test('selecting everything and pasting leaves the properties', { timeout: 60000 }, async () => {
  await into('Select all and paste');
  await w.key('Control+a');
  await paste('Pasted\n\nin two');
  await holds('Select all and paste', /^Pasted\n\nin two\n?$/);
});
test('selecting everything and deleting leaves the properties, and the next words go under them', { timeout: 60000 }, async () => {
  await into('Select all and delete');
  await w.key('Control+a');
  await w.key('Backspace');
  await holds('Select all and delete', /^\n?$/);
  await w.type('Begun again');
  await holds('Select all and delete', /^\n*Begun again\n?$/);
});
test('Backspace on the first line stops at the first line', { timeout: 60000 }, async () => {
  await into('Backspace at the top');
  await w.key('Control+Home');
  for (let i = 0; i < 6; i++) await w.key('Backspace');
  await w.type('Now ');
  await holds('Backspace at the top', `Now ${BODY}`);
  await into('Word taken back at the top');
  await w.key('Control+Home');
  for (let i = 0; i < 3; i++) await w.key('Control+Backspace');
  await w.type('Now ');
  await holds('Word taken back at the top', `Now ${BODY}`);
});
test('no key takes the caret out of sight', { timeout: 60000 }, async () => {
  await into('Up and left at the top');
  await w.key('Control+Home');
  for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'Control+ArrowLeft', 'Home', 'Home']) await w.key(k);
  await w.type('Here ');
  await holds('Up and left at the top', `Here ${BODY}`);
  await into('Selected to the top');
  await w.key('Control+Shift+Home');
  await w.type('Over ');
  await holds('Selected to the top', /^Over .*\n\nThe grinder needs a burr\.\n$/);
});
test('cutting the first line cuts that line', { timeout: 60000 }, async () => {
  await into('Cut at the top');
  await w.key('Control+Home');
  await w.key('Control+x');
  await holds('Cut at the top', /^\n?The grinder|^\n\nThe grinder|^The roaster/);
});
test('a press in the space over the words lands on the first line', { timeout: 60000 }, async () => {
  await into('Pressed above the words');
  const p = await w.ev(`(() => { const r = document.querySelector('${w.FRONT} .cm-content .cm-line').getBoundingClientRect(); return { x: r.left + 4, y: r.top - 6 }; })()`);
  await w.point(p);
  await w.type('Up ');
  const now = (await wait(900), w.file(at('Pressed above the words')));
  assert.equal(head(now)?.trimEnd(), HEAD.trimEnd(), JSON.stringify(now));
});
/** The note's file changed by something else (a sync, an assistant), and the window told, as the app tells it. */
const elsewhere = async (name, text, shows) => {
  writeFileSync(path.join(w.h.vaultDir, at(name)), text);
  await w.ev(`window.__nvVaultChanged([${JSON.stringify(at(name))}])`);
  await w.until(shows, `${name}: the change shows`);
};
const words = (re) => `${re}.test(document.querySelector('${w.FRONT} .cm-content').innerText)`;
test('changed from elsewhere while the caret is in it: what is typed next is still in the words', { timeout: 60000 }, async () => {
  await into('Changed underneath');
  await elsewhere('Changed underneath', HEAD.replace('normal', 'private') + BODY.replace('Friday', 'Monday'), words(/Monday/));
  await w.type('Typed. ');
  await holds('Changed underneath', /Typed\. /, HEAD.replace('normal', 'private'));
});
test('properties added from elsewhere over the caret', { timeout: 60000 }, async () => {
  await into('Properties added underneath');
  await w.key('Control+Home');
  await elsewhere('Properties added underneath', HEAD + BODY.replace('Friday', 'Monday'), words(/Monday/));
  await w.type('Typed. ');
  await holds('Properties added underneath', `Typed. ${BODY.replace('Friday', 'Monday')}`);
});
test('an answer put where you were writing, after the note changed underneath, goes in the words', { timeout: 60000 }, async () => {
  await into('Answer put in');
  await elsewhere('Answer put in', HEAD.replace('normal', 'private') + BODY.replace('Friday', 'Monday'), words(/Monday/));
  const answer = 'I’ve checked the quotes:\n\n* **[[Bean and Co]]:** $18 a kilo.';
  // As Ask AI puts it: what is chosen, replaced, by the page that is open.
  await w.ev(`(() => { const v = ${VIEW()}; v.dispatch({ ...v.state.replaceSelection(${JSON.stringify(`\n${answer}\n`)}), scrollIntoView: true }); })()`);
  await holds('Answer put in', /I’ve checked the quotes:\n\n\* \*\*\[\[Bean and Co\]\]:\*\* \$18 a kilo\./, HEAD.replace('normal', 'private'));
});
test('Find looks only in what can be seen, and Replace all leaves the properties', { timeout: 60000 }, async () => {
  await into('Found and replaced');
  await w.key('Control+f');
  await w.until(`document.querySelector('.n-find input[name=search]') === document.activeElement`, 'the find bar is open');
  await w.type('normal');
  await w.until(`document.querySelector('.n-find output').textContent === 'None'`, 'nothing is found among the properties');
  await w.key('Escape');
});
test('words that are among them already go under them with one press, and Undo puts them back', { timeout: 60000 }, async () => {
  const was = w.file(at('Words among them'));
  await w.go('Words among them', 600);
  await w.until(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn')?.textContent === 'Put it right'`, 'the button is there');
  await w.ev(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn').click()`);
  await w.until(`!document.querySelector('${w.FRONT} .properties.is-broken')`, 'it is put right');
  await holds('Words among them', `${STRAY}\n\n${BODY}`);
  await w.ev(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Undo').click()`);
  await wait(900);
  assert.equal(w.file(at('Words among them')), was);
});
test('pasted straight into a property, they come out again and the property is what an earlier copy says', { timeout: 60000 }, async () => {
  await w.go('Pasted straight in', 600);
  await w.until(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn')?.textContent === 'Put it right'`, 'the button is there');
  await w.ev(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn').click()`);
  await holds('Pasted straight in', `${STRAY}\n\n${BODY}`);
});
test('with no earlier copy to go by, nothing is guessed', { timeout: 60000 }, async () => {
  await w.go('Pasted with no copy', 600);
  await w.until(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn')?.textContent === 'Show them as text'`, 'it is shown as text instead');
});
test('properties only a person can mend are shown as text', { timeout: 60000 }, async () => {
  await w.go('Not plain', 600);
  await w.until(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn')?.textContent === 'Show them as text'`, 'the button is there');
  await w.ev(`document.querySelector('${w.FRONT} .properties.is-broken .d-btn').click()`);
  await w.until(`!document.querySelector('${w.FRONT} .properties.is-broken') && /no colon here/.test(document.querySelector('${w.FRONT} .cm-content').innerText)`, 'the plain Markdown shows');
});
test('Undo never brings them out', { timeout: 60000 }, async () => {
  await into('Undone');
  await w.key('Control+a');
  await w.type('Gone');
  await w.key('Control+z');
  await w.key('Control+z');
  await holds('Undone', BODY);
});
/** The middle of the blank strip straight under the last line of the note. */
const strip = () => w.ev(`(() => { const r = document.querySelector('${w.FRONT} .note-foot-host').getBoundingClientRect(); return { x: r.left + 60, y: r.top + 12 }; })()`);
test('a note with nothing under its properties takes its first words under them', { timeout: 60000 }, async () => {
  await w.go('Nothing under the properties', 600);
  await w.until(`document.activeElement?.closest('${w.FRONT} .cm-content') != null`, 'the caret is in the note');
  await w.type('The first words');
  await holds('Nothing under the properties', /^\n*The first words\n?$/);
});
test('a press on the blank paper under the words is a place to type', { timeout: 60000 }, async () => {
  await into('Pressed under the words');
  await w.point(await strip());
  await w.type('Last.');
  await holds('Pressed under the words', `${BODY}Last.`);
  await w.go('Pressed with nothing there', 600);
  await w.point(await strip());
  await w.type('The first words');
  await holds('Pressed with nothing there', /^\n*The first words\n?$/);
});
test('whatever is typed, pasted, cut or moved, anywhere: the properties stay letter for letter', { timeout: 60000 }, async () => {
  await into('Anything at all');
  const bad = await w.ev(`(() => {
    const v = ${VIEW()};
    const head = ${JSON.stringify(HEAD)};
    let seed = 7;
    const r = (n) => ((seed = (seed * 48271) % 2147483647), seed % n);
    const kinds = ['input.type', 'input.paste', 'input', 'input.format', 'input.drop', 'input.replace', 'delete.backward', 'delete.selection', 'delete.cut', 'move.line', undefined];
    const words = ['a', ' ', '\\n', '---', '---\\n', 'type: page', '\\n\\n* **x:** y\\n', '# '];
    for (let i = 0; i < 3000; i++) {
      const n = v.state.doc.length;
      const near = r(2) ? n + 1 : Math.min(n + 1, head.length + 6);
      const [a, b] = [r(near), r(near)].sort((x, y) => x - y);
      const event = kinds[r(kinds.length)];
      const what = r(5);
      const was = v.state.doc.toString();
      if (what === 0) v.dispatch({ selection: { anchor: r(2) ? a : b, head: r(2) ? b : a } });
      else if (what === 1) v.dispatch({ ...v.state.replaceSelection(words[r(words.length)]), userEvent: event });
      else if (what === 2) v.dispatch({ changes: { from: a, to: b }, userEvent: event });
      else if (what === 3) v.dispatch({ changes: { from: a, to: r(3) ? a : b, insert: words[r(words.length)] }, selection: { anchor: a }, userEvent: event });
      else v.dispatch({ changes: [{ from: a, insert: words[r(words.length)] }, ...(b > a ? [{ from: b, insert: 'z' }] : [])], userEvent: event });
      const now = v.state.doc.toString();
      const { from } = v.state.selection.main;
      if (!now.startsWith(head)) return JSON.stringify({ i, what, a, b, event, was: was.slice(0, 160), now: now.slice(0, 160) });
      if (from < head.length) return JSON.stringify({ i, what, a, b, event, caret: from });
      if (now.length > 4000) v.dispatch({ changes: { from: head.length, to: now.length, insert: 'Begun again.\\n' } });
    }
    return '';
  })()`);
  assert.equal(bad, '');
});
