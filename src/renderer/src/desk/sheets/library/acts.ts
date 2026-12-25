// What a few notes together can do: a tag on all of them, moved to another folder, or gone. Each can be undone.

import { addTag, cleanTag, removeTag, tagUses } from '../../../../../shared/tags';
import { plural } from '../../../../../shared/words';
import { pick, pickFile } from '../../../components/Pickers';
import { fuzzyFilter } from '../../../lib/fuzzy';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { getState, showError, toast } from '../../../state/store';

/** Each note's words changed in turn; the ones that did change. */
async function rewrite(paths: readonly string[], change: (text: string) => string): Promise<string[]> {
  const done: string[] = [];
  for (const p of paths) {
    try {
      const was = await docs.readThrough(p);
      const next = change(was);
      if (next === was) continue;
      await docs.writeThrough(p, next, 'notes-bulk-tag');
      done.push(p);
    } catch (e) {
      showError(e);
      break;
    }
  }
  return done;
}

export async function tagThese(paths: readonly string[]): Promise<void> {
  const uses = tagUses(getState().notes);
  const typed = await pick({
    placeholder: `A tag for ${paths.length === 1 ? A.titleOf(paths[0]) : `these ${plural(paths.length, 'note')}`}`,
    items: (q) => fuzzyFilter(uses, q, (u) => u.tag, 40).map((u) => ({ id: u.tag, label: u.tag, detail: plural(u.count, 'note'), icon: 'tag' as const })),
    extraRow: (q) => {
      const tag = cleanTag(q);
      return tag && !uses.some((u) => u.tag.toLowerCase() === tag.toLowerCase()) ? { label: `New tag “${tag}”`, run: () => void put(paths, tag) } : null;
    },
  });
  if (typed) await put(paths, typed);
}
async function put(paths: readonly string[], tag: string): Promise<void> {
  const done = await rewrite(paths, (text) => addTag(text, tag));
  toast(done.length ? `${plural(done.length, 'note')} tagged ${tag}.` : `${paths.length === 1 ? 'It has' : 'They have'} that tag already.`, done.length ? { label: 'Undo', run: () => void rewrite(done, (text) => removeTag(text, tag)) } : undefined);
}

export async function moveThese(paths: readonly string[]): Promise<void> {
  const places = [...new Set(getState().notes.map((n) => n.path.split('/').slice(0, -1).join('/')).filter(Boolean))].sort();
  const to = await pickFile(`Move ${plural(paths.length, 'note')} where?`, places, (f) => f.replaceAll('/', ' / '));
  if (to) await moveTo(paths, to);
}
export async function moveTo(paths: readonly string[], to: string): Promise<void> {
  const back: [string, string][] = [];
  for (const p of paths) {
    const next = `${to}/${p.split('/').pop()}`;
    const now = next === p ? null : await A.movePath(p, next);
    if (now) back.push([now, p]);
  }
  if (back.length) toast(`${plural(back.length, 'note')} moved to ${to.replaceAll('/', ' / ')}.`, { label: 'Undo', run: () => void (async () => { for (const [now, was] of back) await A.movePath(now, was); })() });
}

/** Gone to Recently deleted, which says so and offers them back. */
export const binThese = (paths: readonly string[]): Promise<number> => A.trashPaths([...paths]);
