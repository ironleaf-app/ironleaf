// What a new note starts from (9.0): the template its table, its kind or its folder has chosen, with what that place gives
// it. The template is read afresh each time; one that has gone says so and the note starts empty.

import type { PropValue } from '../../../shared/frontmatter';
import { cleanTemplatePath, templateFor } from '../../../shared/folder-templates';
import { fuzzyFilter } from '../lib/fuzzy';
import { handOver, holdKeys, letGo } from '../lib/typeAhead';
import { pick } from '../components/Pickers';
import * as A from './actions';
import { getWorkspace } from './layout';
import { getState, loadNotes, prefs, savePrefs, showError, toast } from './store';
import { askTemplateAnswers, placeCursorLater } from './templateFields';
import { listTemplates, noteTemplates, openTemplates } from './templates';
import { markTemplateUsed } from './templateUsed';
import * as W from './workspace';

/** The template a folder's new notes start from: its own, else the nearest folder's above it. */
export const folderTemplate = (folder: string): string | undefined => templateFor(prefs().folderTemplates, folder);

interface From {
  folder: string;
  title?: string;
  where?: W.Where;
  /** What the place gives it: a column's value, a kind, a tag. */
  values?: Record<string, PropValue>;
  open?: boolean;
}
/** A note made from a template. `undefined`: the template isn't there, so it is for the caller to make a plain one; null:
 *  the person thought better of it. */
export async function noteFrom(template: string, from: From): Promise<string | null | undefined> {
  // What is typed straight after asking is the new note's (lib/typeAhead.ts), whatever has to be read first.
  const { open = true } = from;
  if (open) holdKeys();
  try {
    const made = await makeFrom(template, from);
    if (open) made ? handOver() : letGo();
    return made;
  } catch (err) {
    if (open) letGo();
    throw err;
  }
}
async function makeFrom(template: string, { folder, title = 'Untitled', where = 'current', values, open = true }: From): Promise<string | null | undefined> {
  const all = (await listTemplates()).filter((t) => t.kind === 'note');
  const name = template.split('/').pop()!.toLowerCase();
  const t = all.find((x) => x.path.toLowerCase() === template.toLowerCase()) ?? all.find((x) => x.path.split('/').pop()!.toLowerCase() === name);
  if (!t) {
    toast(`The template “${A.titleOf(template)}” isn’t there any more, so this one starts empty.`, { label: 'Templates', run: () => openTemplates() });
    return undefined;
  }
  const answers = await askTemplateAnswers(t.text, { template: t.path, name: t.name, title });
  if (!answers) return null;
  const { path, cursor } = await window.nv.templates.make(t.path, title, folder, undefined, answers, values);
  markTemplateUsed(t.path);
  await loadNotes();
  if (!open) return path;
  A.openMade(path, title, W.activeTab(getWorkspace()).type === 'empty' ? 'current' : where);
  if (cursor && !/^untitled/i.test(title)) placeCursorLater(path, cursor);
  return path;
}

const NONE = 'none';
/** Which template, or none. `undefined`: closed without choosing. */
export async function pickTemplate(what: string, now?: string): Promise<string | null | undefined> {
  const all = await noteTemplates();
  const id = await pick({
    placeholder: what,
    items: (q) => [
      ...(q ? [] : [{ id: NONE, label: 'An empty note', sub: now ? undefined : 'Chosen now', icon: 'file' as const }]),
      ...fuzzyFilter(all, q, (t) => `${t.name} ${t.description}`).map((t) => ({ id: t.path, label: t.name, sub: t.path === now ? 'Chosen now' : t.description || undefined, icon: 'template' as const })),
    ],
    extraRow: () => ({ label: 'See every template', run: () => openTemplates() }),
  });
  return !id ? undefined : id === NONE ? null : cleanTemplatePath(id);
}

/** "New notes here start from": a folder's own template, chosen or taken off. */
export async function chooseFolderTemplate(folder: string): Promise<void> {
  try {
    const now = prefs().folderTemplates ?? {};
    const chosen = await pickTemplate(`New notes in ${folder.split('/').pop()} start from`, now[folder]);
    if (chosen === undefined || (chosen ?? undefined) === now[folder]) return;
    const { [folder]: _, ...rest } = now;
    const put = (folderTemplates: Record<string, string>) => savePrefs({ folderTemplates });
    await put(chosen ? { ...rest, [folder]: chosen } : rest);
    const name = chosen && (getState().byPath.get(chosen)?.title ?? A.titleOf(chosen));
    toast(name ? `New notes in ${folder.split('/').pop()} start from “${name}”.` : `New notes in ${folder.split('/').pop()} start empty.`, { label: 'Undo', run: () => void put(now) });
  } catch (err) {
    showError(err);
  }
}
