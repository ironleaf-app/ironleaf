// A ```button block (3.1 wave B, #4; src/shared/rules.ts reads it): one or more buttons in a note that run a command,
// open a page, make a note from a template or add a task. Local only, no AI step.

import { parseButtons, type ButtonSpec } from '../../../shared/rules';
import { GALLERY } from '../../../shared/template-gallery';
import { openLink, openPath } from '../state/actions';
import { loadNotes, showError, toast } from '../state/store';

const stop = (e: Event) => e.stopPropagation();

async function press(b: ButtonSpec, from: string | undefined): Promise<void> {
  const a = b.action;
  if (!a) return toast('This button doesn’t say what to do yet. Add a line such as “open: [[Weekly plan]]”.');
  if (a.kind === 'command') {
    const { COMMANDS, runCommand } = await import('../state/commands');
    const id = COMMANDS.find((c) => c.id === a.id || c.name.toLowerCase() === a.id.toLowerCase())?.id;
    if (!id) return toast(`There’s no command called “${a.id}”.`);
    return runCommand(id);
  }
  if (a.kind === 'open') return openLink(a.target, from);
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
    if (!t) return toast(`There’s no template called “${a.name}”.`);
    await startFromTemplate(t);
    return;
  }
  const where = await window.nv.waveB.addTask(a.words, a.to);
  await loadNotes();
  toast(`Task added to “${where.split('/').pop()!.replace(/\.md$/i, '')}”.`, { label: 'Open', run: () => openPath(where) });
}

export async function fillButtonBlock(box: HTMLElement, source: string): Promise<void> {
  box.classList.add('bb-block');
  const from = (box.closest('[data-path]') as HTMLElement | null)?.dataset.path;
  const buttons = parseButtons(source);
  const out: HTMLElement[] = [];
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `bb-button is-${b.action?.kind ?? 'none'}`;
    btn.textContent = b.label;
    btn.title = b.action ? { command: 'Runs a command', open: 'Opens a page', template: 'Makes a note from a template', task: 'Adds a task' }[b.action.kind] : 'Says nothing to do yet';
    btn.addEventListener('mousedown', stop);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void press(b, from).catch(showError);
    });
    out.push(btn);
  }
  const unread = buttons.flatMap((b) => b.unread);
  if (unread.length) {
    const p = document.createElement('p');
    p.className = 'qb-unread';
    p.textContent = `Not understood: ${unread.join(' · ')}. Try “label: …”, “open: [[Note]]”, “template: Weekly review”, “task: Ring Sam” or “run: journal”.`;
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
