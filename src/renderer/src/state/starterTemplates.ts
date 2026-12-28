// Starting from a template (8.8, src/shared/starter-templates.ts): a set's files written into a folder the
// person names, then the main one opened. Files go through the same create as every note and view (names stay unique:
// "Weekly shop 2" rather than over anything), the notes list is read again, and the main file opens where it belongs
// (a view as its view, a project file as its page).

import { propSaid, sayOf } from '../../../shared/prop-book';
import { cleanStarterFolder, splitStarterPath, starterById, starterFiles, starterOpenPath, type StarterTemplate } from '../../../shared/starter-templates';
import * as A from './actions';
import { changePropBook, getPropBook } from './propBook';
import { loadFiles, loadNotes, showError, toast } from './store';

/** Today's date for starter content (shared with the picker's counts, so both read the same day). */
export const todayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The set's own note templates, put with the person's; one of that name already there is theirs, and is used as it is. */
async function putTemplates(of: StarterTemplate): Promise<{ made: string[]; at: Map<string, string> }> {
  const made: string[] = [];
  const at = new Map<string, string>();
  if (!of.templates?.length) return { made, at };
  const { folder, templates } = await window.nv.templates.list();
  if (!folder) return { made, at };
  for (const t of of.templates) {
    const have = templates.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
    const path = have?.path ?? (await window.nv.files.create(`${folder}/Notes`, t.name, '.md', t.text));
    if (!have) made.push(path);
    at.set(`Templates/Notes/${t.name}.md`, path);
  }
  return { made, at };
}

/** What its columns hold, said once: a choice already in your notes keeps its colour, and the set's are added to it. */
async function sayProps(of: StarterTemplate): Promise<(() => Promise<void>) | null> {
  if (!of.props?.length) return null;
  const was = getPropBook();
  await changePropBook((book) => of.props!.reduce((b, p) => {
    const said = propSaid(b, p.key);
    if (said?.kind && said.kind !== p.kind) return b;
    const has = new Set((said?.choices ?? []).map((c) => c.name.toLowerCase()));
    return sayOf(b, p.key, { kind: p.kind, choices: [...(said?.choices ?? []), ...(p.choices ?? []).filter((c) => !has.has(c.name.toLowerCase()))] });
  }, book));
  return () => changePropBook(() => was);
}

export async function startStarter(id: string, folderName: string): Promise<void> {
  const template = starterById(id);
  if (!template) return;
  const folder = cleanStarterFolder(folderName, template.folder);
  const today = todayIso();
  try {
    const { made: templates, at: templateAt } = await putTemplates(template);
    const unsay = await sayProps(template);
    const made: string[] = [];
    const files = starterFiles(id, folder, today);
    for (const file of files) {
      const { folder: dir, base, ext } = splitStarterPath(file.path);
      let text = file.text;
      if (ext === '.view.json') for (const [from, to] of templateAt) text = text.replace(JSON.stringify(from), JSON.stringify(to));
      made.push(await window.nv.files.create(dir, base, ext, text));
    }
    await Promise.all([loadNotes(), loadFiles()]);
    const at = files.findIndex((f) => f.path === starterOpenPath(id, folder));
    A.openPath(made[at] ?? made[0], { where: 'tab' });
    toast(`${template.name} is in “${folder}”, with examples to write over.`, {
      label: 'Undo',
      run: () => void (async () => {
        for (const path of [...made, ...templates]) await window.nv.files.trash(path);
        await unsay?.();
        await Promise.all([loadNotes(), loadFiles()]);
      })().catch(showError),
    }, 12000);
  } catch (err) {
    await Promise.all([loadNotes().catch(() => undefined), loadFiles().catch(() => undefined)]);
    showError(err);
  }
}
