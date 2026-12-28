// A ```button block (3.1 wave B, #4; src/shared/buttons.ts reads it): one or more buttons in a note. What each does is done
// here, one step after another (9.0), and what changed a note can be undone in one go. Local only, no AI step.

import { EditorView } from '@codemirror/view';
import { buttonWords, parseButtons, withButtonBlock, writeButtons, type ButtonAction, type ButtonSpec } from '../../../shared/buttons';
import { readProps, type PropValue } from '../../../shared/frontmatter';
import { DAY_NAMES, isoOf } from '../../../shared/hub';
import { timeWords } from '../../../shared/rule-clock';
import { fillRuleLine } from '../../../shared/rules';
import { GALLERY } from '../../../shared/template-gallery';
import { iconMarkup } from '../components/Icon';
import { openLink, titleOf } from '../state/actions';
import { errorMessage } from './errors';
import { docs } from '../state/docs';
import { openModal } from '../state/modals';
import { getState, loadNotes, showError, toast } from '../state/store';

const stop = (e: Event) => e.stopPropagation();
interface Did { say: string; undo?(): Promise<void> }

const fill = (words: string, from: string | undefined): string => {
  const now = new Date();
  const title = from ? (getState().byPath.get(from)?.title ?? titleOf(from)) : '';
  return fillRuleLine(words, { date: isoOf(now), day: DAY_NAMES[now.getDay()], time: timeWords(`${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`), title, note: title, folder: from?.split('/').slice(0, -1).join('/') });
};

/** The last line a step added, taken off again while it is still the last. */
const takeLine = (path: string, line: string) => async () => {
  const text = await docs.readThrough(path);
  const kept = text.trimEnd();
  if (kept !== line && !kept.endsWith(`\n${line}`)) throw new Error(`“${titleOf(path)}” has changed since, so its line was left there.`);
  await docs.writeThrough(path, kept.slice(0, kept.length - line.length), 'button', { quietSync: true });
};

const plainName = (name: string) => name.toLowerCase().replace(/…$/, '');
async function commands() {
  const { COMMANDS } = await import('../state/commands');
  return (said: string) => COMMANDS.find((c) => c.id === said || plainName(c.name) === plainName(said));
}

async function step(a: ButtonAction, from: string | undefined): Promise<Did> {
  if (a.kind === 'command') {
    const { runCommand } = await import('../state/commands');
    const id = (await commands())(a.id)?.id;
    if (!id) throw new Error(`There’s no command called “${a.id}”.`);
    runCommand(id);
    return { say: '' };
  }
  if (a.kind === 'open') {
    await openLink(a.target, from);
    return { say: '' };
  }
  if (a.kind === 'template') {
    const { startFromTemplate } = await import('../state/templates');
    const r = await window.nv.templates.list();
    const want = a.name.toLowerCase().replace(/\.md$/, '');
    let t = r.templates.find((x) => x.name.toLowerCase() === want || x.path.toLowerCase().replace(/\.md$/, '').endsWith(want));
    if (!t) {
      const g = GALLERY.find((x) => x.name.toLowerCase() === want || x.id === want);
      if (g) {
        const path = await window.nv.waveB.galleryAdd(g.id);
        t = (await window.nv.templates.list()).templates.find((x) => x.path === path);
      }
    }
    if (!t) throw new Error(`There’s no template called “${a.name}”.`);
    await startFromTemplate(t);
    return { say: '' };
  }
  if (a.kind === 'set') {
    if (!from) throw new Error('This button isn’t in a note, so it has no details to change.');
    const { setProp } = await import('../state/savedViews');
    const props = readProps(await docs.readThrough(from));
    const key = Object.keys(props).find((k) => k.toLowerCase() === a.key.toLowerCase()) ?? a.key;
    const value = fill(a.value, from).trim();
    if (!(await setProp(from, key, value || null, { quiet: true }))) throw new Error(`${key} couldn’t be changed.`);
    const old = (props[key] ?? null) as PropValue | null;
    return { say: value ? `${key} is ${value}` : `${key} is taken off`, undo: async () => void (await setProp(from, key, old, { quiet: true })) };
  }
  const words = fill(a.words, from);
  const line = a.kind === 'task' && !/^-\s+\[[^\]]\]\s+/.test(words) ? `- [ ] ${words.trim()}` : words.trimEnd();
  if (a.kind === 'line' && !a.to && !from) throw new Error('This button isn’t in a note, so say which note its line goes to.');
  const where = a.kind === 'task' ? await window.nv.waveB.addTask(words, a.to) : await window.nv.waveB.addLine(words, a.to ?? from!);
  await loadNotes();
  return { say: `${a.kind === 'task' ? 'Task' : 'Line'} added to “${titleOf(where)}”`, undo: takeLine(where, line) };
}

let busy = false;
async function press(b: ButtonSpec, from: string | undefined): Promise<void> {
  if (busy) return;
  if (!b.steps.length) return toast('This button doesn’t do anything yet. Press the pencil beside it to choose what it does.');
  busy = true;
  const did: Did[] = [];
  let wrong = '';
  try {
    for (const [i, a] of b.steps.entries()) {
      try {
        did.push(await step(a, from));
      } catch (err) {
        wrong = `${b.steps.length > 1 ? `Step ${i + 1} didn’t work, so it stopped there. ` : ''}${errorMessage(err)}`;
        break;
      }
    }
  } finally {
    busy = false;
  }
  const said = did.map((d) => d.say.replace(/^\p{Ll}/u, (c) => c.toUpperCase())).filter(Boolean);
  const back = did.flatMap((d) => (d.undo ? [d.undo] : [])).toReversed();
  if (!said.length && !wrong) return;
  const words = [said.length ? `${said.join('. ')}.` : '', wrong].filter(Boolean).join(' ');
  const undo = async () => {
    for (const one of back) await one();
    await loadNotes();
    toast('Undone.');
  };
  toast(words, back.length ? { label: 'Undo', run: () => void undo().catch(showError) } : undefined, wrong ? 9000 : undefined);
}

/** One button in the block changed (or taken away) in the note itself. */
async function change(box: HTMLElement, path: string, source: string, at: number): Promise<void> {
  const all = parseButtons(source);
  const button = await new Promise<ButtonSpec | null>((done) => openModal({ kind: 'button', path, button: all[at], done }));
  const next = button ? all.with(at, button) : all.toSpliced(at, 1);
  // Where the block starts, so the right one of two the same is changed.
  const view = EditorView.findFromDOM(box);
  const line = view?.dom.contains(box) ? view.state.doc.lineAt(view.posAtDOM(box)).number - 1 : Number(box.dataset.line ?? 0);
  const text = await docs.readThrough(path);
  let after = withButtonBlock(text, line, source, writeButtons(next));
  if (after !== null && !next.length) after = after.replace(/(^|\n)[ \t]*(`{3,}|~{3,})[ \t]*button[ \t]*\r?\n\s*?\2[ \t]*(?=\n|$)/i, '$1');
  if (after === null) return toast('The note changed while the button was open, so it was left as it is.');
  await docs.writeThrough(path, after, 'button', { quietSync: true });
}

export async function fillButtonBlock(box: HTMLElement, source: string): Promise<void> {
  box.classList.add('bb-block');
  const from = (box.closest('[data-path]') as HTMLElement | null)?.dataset.path || undefined;
  const buttons = parseButtons(source);
  const mine = !!from && getState().canEdit && !box.closest('[data-still]');
  const out: HTMLElement[] = [];
  for (const [i, b] of buttons.entries()) {
    const one = document.createElement('span');
    one.className = 'bb-one';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'd-btn';
    btn.textContent = b.label;
    btn.title = buttonWords(b);
    // What a command is called is known once they are read: a button never hides what it does.
    if (b.steps.some((a) => a.kind === 'command')) void commands().then((of) => (btn.title = buttonWords(b, (id) => of(id)?.name.replace(/…$/, ''))));
    btn.addEventListener('mousedown', stop);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void press(b, from).catch(showError);
    });
    one.append(btn);
    if (mine) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'd-tool bb-edit';
      edit.title = 'Change this button';
      edit.setAttribute('aria-label', `Change the button “${b.label}”`);
      edit.innerHTML = iconMarkup('pencil', 14);
      edit.addEventListener('mousedown', stop);
      edit.addEventListener('click', (e) => {
        e.stopPropagation();
        void change(box, from, source, i).catch(showError);
      });
      one.append(edit);
    }
    out.push(one);
  }
  const unread = buttons.flatMap((b) => b.unread);
  if (unread.length) {
    const p = document.createElement('p');
    p.className = 'qb-unread';
    p.textContent = `Not understood: ${unread.join(', ')}. Press the pencil beside the button to choose what it does.`;
    out.push(p);
  }
  if (!out.length) {
    const p = document.createElement('p');
    p.className = 'qb-none';
    p.textContent = 'An empty button. Add “label: …” and what it does.';
    out.push(p);
  }
  box.replaceChildren(...out);
}
