// Try it in pencil, and Put it down: the side of it that reads and writes files. Both are kept in Ironleaf's own folder on
// this PC, by library, and never in the notes. What is kept of a try goes into the project only through the project's
// own change (projects:edit), so nothing here writes a note.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { VaultIndex } from '../indexer';
import { isoOf } from '../../shared/hub';
import { isPrivatePath } from '../../shared/private';
import { cleanAllDown, cleanPrints, cleanPutDown, followed, followedDown, MOST_PRINT, type Prints, type PutDown } from '../../shared/put-down';
import { newsOf, type News, type Since } from '../../shared/put-down-news';
import { cleanAllTries, cleanTries } from '../../shared/trial-file';
import type { Trial } from '../../shared/trial';
import { cleanAuthor } from '../../shared/versions';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

type Tries = Record<string, Trial[]>;

const COPIES = 24;
const text = (v: unknown) => (typeof v === 'string' ? v : '');
const nameOf = (rel: string) => (rel.split('/').pop() ?? rel).replace(/\.md$/i, '');

/** A note that isn't where it was: the one with the very same words, else the only one of its name. */
function findMoved(index: VaultIndex, rel: string, print: string | undefined): string | null {
  const all = index.allMeta().map((m) => m.path);
  const same = print?.trim() ? all.filter((p) => index.content(p) === print) : [];
  const named = all.filter((p) => nameOf(p).toLowerCase() === nameOf(rel).toLowerCase());
  return same.length === 1 ? same[0] : named.length === 1 ? named[0] : null;
}

export function registerTrial(handle: PartHandle, host: PartHost): void {
  const tries = new KeptFile<Tries>(() => path.join(host.dataDir, 'trials', `${host.libraryKey()}.json`), cleanAllTries, (projects) => ({ version: 1, projects }));
  const changeTries = async (how: (t: Tries) => Tries) => {
    await tries.change(how);
    host.send('trial:tries-changed');
  };
  handle('trial:tries', () => tries.read());
  handle('trial:save-tries', async (at, list) => {
    const rel = text(at);
    if (!rel || rel.length >= 1000 || isPrivatePath(rel)) return;
    const kept = cleanTries(list);
    await changeTries(({ [rel]: _, ...rest }) => (kept.length ? { ...rest, [rel]: kept } : rest));
  });

  const folder = () => path.join(host.dataDir, 'put-down', host.libraryKey());
  const downs = new KeptFile<PutDown[]>(() => path.join(folder(), 'list.json'), cleanAllDown);
  const prints = (id: string) => new KeptFile<Prints>(() => path.join(folder(), `${id}.json`), cleanPrints);
  /** Forgotten in this session, so Undo has it whole. */
  const forgotten = new Map<string, { down: PutDown; prints: Prints }>();
  const changeDowns = async (how: (d: PutDown[]) => PutDown[]) => {
    const next = await downs.change((d) => cleanAllDown(how(d)));
    host.send('trial:downs-changed');
    return next;
  };
  handle('trial:downs', () => downs.read());
  handle('trial:put-down', async (raw) => {
    const down = cleanPutDown(raw);
    if (!down) throw new Error('There was nothing on the desk to put down.');
    const kept: Prints = {};
    for (const { path: rel } of down.sheets) {
      const said = rel && !isPrivatePath(rel) ? host.index.content(rel) : undefined;
      if (rel && said !== undefined && said.length <= MOST_PRINT) kept[rel] = said;
    }
    await prints(down.id).change(() => kept);
    await changeDowns((all) => [down, ...all.filter((d) => d.id !== down.id)]);
  });
  handle('trial:change-down', (id, to) => {
    const next = (to && typeof to === 'object' ? to : {}) as { name?: unknown; line?: unknown };
    return changeDowns((all) => all.map((d) => (d.id === id ? { ...d, ...(typeof next.name === 'string' && next.name.trim() ? { name: next.name } : {}), ...(typeof next.line === 'string' ? { line: next.line } : {}) } : d))).then(() => undefined);
  });
  handle('trial:forget', async (raw) => {
    const id = text(raw);
    const down = (await downs.read()).find((d) => d.id === id);
    if (!down) return;
    forgotten.set(id, { down, prints: await prints(id).read() });
    await changeDowns((all) => all.filter((d) => d.id !== id));
    await fsp.rm(path.join(folder(), `${id}.json`), { force: true });
  });
  handle('trial:remember', async (raw) => {
    const had = forgotten.get(text(raw));
    if (!had) throw new Error('That is no longer here to bring back.');
    await prints(had.down.id).change(() => had.prints);
    await changeDowns((all) => [had.down, ...all]);
    forgotten.delete(had.down.id);
  });

  handle('trial:since', async (raw): Promise<Record<string, Since>> => {
    const down = (await downs.read()).find((d) => d.id === raw);
    if (!down) return {};
    const was = await prints(down.id).read();
    const [at, today] = [isoOf(new Date(down.at)), isoOf(new Date())];
    const out: Record<string, Since> = Object.create(null) as Record<string, Since>;
    for (const { path: rel, title, type } of down.sheets) {
      // A page of Ironleaf's own (Today, a map, a folder's notes) is there whatever is in it.
      if (!rel || out[rel] || !(rel in was || /\.md$/i.test(rel)) || (type !== 'note' && !(rel in was))) continue;
      const here = host.index.has(rel) ? rel : findMoved(host.index, rel, was[rel]);
      if (!here) {
        out[rel] = { path: null, news: [{ words: `‘${title}’ isn’t in your notes any more.`, tone: 'gone' }] };
        continue;
      }
      const now = host.index.content(here) ?? '';
      const news: News[] = here === rel ? [] : [{ words: nameOf(here) === nameOf(rel) ? `‘${title}’ is in ${here.split('/').slice(0, -1).pop() ?? 'your notes'} now.` : `‘${title}’ is called ‘${nameOf(here)}’ now.`, path: here }];
      if (rel in was) {
        const copies = was[rel] === now ? [] : (await host.recovery.versions(here)).filter((v) => v.time > Date.parse(down.at)).slice(0, COPIES).reverse();
        const between = await Promise.all(copies.map(async (v) => ({ text: await host.recovery.read(here, v.id).catch(() => ''), by: cleanAuthor(v.by) })));
        news.push(...newsOf({ was: was[rel], now, between: between.filter((b) => b.text), at, today, title, path: here }));
      } else if (host.index.has(here)) news.push({ words: `‘${title}’ is too long to say what has changed in it.`, path: here });
      out[rel] = { path: here, news };
    }
    return out;
  });

  /** A note or a folder renamed or moved: what is kept here goes on standing for it. */
  handle('trial:moved', async (a, b) => {
    const [from, to] = [text(a), text(b)];
    if (!from || !to || from === to) return;
    if (Object.keys(await tries.read()).some((p) => followed(p, from, to) !== p)) await changeTries((t) => Object.fromEntries(Object.entries(t).map(([p, list]) => [followed(p, from, to), list])));
    const down = (await downs.read()).filter((d) => d.sheets.some((s) => s.path && followed(s.path, from, to) !== s.path));
    if (!down.length) return;
    for (const d of down) await prints(d.id).change((p) => Object.fromEntries(Object.entries(p).map(([rel, said]) => [followed(rel, from, to), said])));
    await changeDowns((all) => all.map((d) => followedDown(d, from, to)));
  });
}
