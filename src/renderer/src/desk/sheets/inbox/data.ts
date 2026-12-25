// What is waiting in the Inbox, where each thing could go, and what can be done with it.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDatedName, type FilingTarget, type InboxItem, type InboxSuggestion } from '../../../../../shared/inbox';
import type { Away, AwayRecord } from '../../../../../shared/inbox-away';
import { reworded } from '../../../../../shared/inbox-kinds';
import { suggestInboxHome } from '../../../../../shared/inbox-suggest';
import { isFinished } from '../../../../../shared/finished';
import { modulesOn } from '../../../../../shared/life-modules';
import { isProjectProps } from '../../../../../shared/project-file';
import { errorMessage } from '../../../lib/errors';
import { resolveAny } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { areaOfPath, getAreas, useAreas } from '../../../state/areas';
import { docs } from '../../../state/docs';
import { lifeChanged, useLifeTick } from '../../../state/life';
import { getState, showError, toast, useApp, usePrefs } from '../../../state/store';
import { isPersonCard } from './where';

const NOTE = 'Inbox.md';
type Listed = { items: InboxItem[]; suggestions: Record<string, InboxSuggestion[]> };

/** What the notes themselves say about where a thing belongs, for when nothing better was suggested. */
function useHomes(data: Listed | null): Record<string, InboxSuggestion[]> {
  const prefs = usePrefs();
  const areas = useAreas();
  return useMemo(() => {
    const out: Record<string, InboxSuggestion[]> = {};
    if (!data) return out;
    // As they are now: the list is read again after they change, so they aren't watched here as well.
    const { notes } = getState();
    const area = (p: string) => areaOfPath(p)?.id;
    const every = notes.filter((n) => isProjectProps(n.props));
    // Nothing goes into a finished project, so none is offered, nor one that was offered before it was finished.
    const over = new Set(every.filter((n) => isFinished(n.props?.status)).map((n) => n.path));
    const projects = every.filter((n) => !over.has(n.path)).map((n) => ({ path: n.path, name: n.label || n.title, people: [] as string[], tags: n.tags, modified: n.mtime, area: area(n.path) }));
    const people = notes.filter((n) => isPersonCard(n.props?.type)).map((n) => ({ name: n.title, path: n.path, names: n.aliases, area: area(n.path) }));
    const known = new Set([...every, ...people].map((x) => x.path));
    const templates = prefs.templatesFolder ? `${prefs.templatesFolder.toLowerCase()}/` : null;
    const rest = notes.filter((n) => !known.has(n.path) && !/^(inbox(\/|\.md$)|private notes\/|daily\/)/i.test(n.path) && !(templates && n.path.toLowerCase().startsWith(templates))).map((n) => ({ title: n.title, path: n.path, area: area(n.path) }));
    const ctx = { projects, people, notes: rest, areas: (getAreas()?.areas ?? []).filter((a) => !a.hidden).map((a) => ({ id: a.id, name: a.name })), modules: modulesOn(prefs.modules).map((m) => ({ id: m.id, name: m.name })), resolve: (t: string) => resolveAny(t, NOTE) };
    for (const it of data.items) out[it.id] = (data.suggestions[it.id]?.length ? data.suggestions[it.id] : suggestInboxHome(it, ctx)).filter((s) => !isDatedName(s.target.name) && !over.has(s.target.path ?? ''));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, prefs.modules, prefs.templatesFolder, areas]);
}

export function useInbox() {
  const revision = useApp((s) => s.revision);
  const files = useApp((s) => s.filesRevision);
  const life = useLifeTick();
  const [data, setData] = useState<Listed | null>(null);
  const [failed, setFailed] = useState('');
  // Gone from the page at once; the list catches up a moment later.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const busy = useRef(0);
  const homes = useHomes(data);
  const load = useCallback(() => void window.nv.life.inbox.list().then((d) => {
    if (busy.current) return;
    // While what changed is being read again a place can be missing from the answer: the last one known stands.
    setData((was) => ({ items: d.items, suggestions: Object.fromEntries(d.items.map((i) => [i.id, d.suggestions[i.id]?.length ? d.suggestions[i.id] : was?.suggestions[i.id] ?? []])) }));
    setGone(new Set());
    setFailed('');
  }, (e) => setFailed(errorMessage(e))), []);
  useEffect(() => {
    const t = setTimeout(load, data ? 200 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, files, life]);

  /** Does it, takes the things off the page, and says what was done. */
  const act = async (items: readonly InboxItem[], doing: () => Promise<void>) => {
    busy.current++;
    setGone((g) => new Set([...g, ...items.map((i) => i.id)]));
    try {
      await doing();
      lifeChanged();
    } catch (err) {
      showError(err);
    } finally {
      busy.current--;
      load();
    }
  };
  const put = async (item: InboxItem, target: FilingTarget) => {
    const t = target.kind === 'area' && !target.type ? { ...target, type: item.task ? 'task' : 'note' } : target;
    const r = await window.nv.life.inbox.file(item.id, t);
    const back = async () => (t.kind === 'module' ? window.nv.recmod.undoReceipt(r.undo!) : (await window.nv.life.inbox.undoAuto(r.undo!)).words);
    return { ...r, back: r.undo ? back : null };
  };
  const undo = async (backs: readonly (() => Promise<string>)[], words?: string) => {
    let said = '';
    for (const back of backs) said = await back();
    toast(words ?? said);
    lifeChanged();
    load();
  };
  const file = (item: InboxItem, target: FilingTarget) => act([item], async () => {
    const { words, paths, back } = await put(item, target);
    const at = target.path ?? paths.find((p) => p !== NOTE);
    toast(words, back ? { label: 'Undo', run: () => void undo([back]).catch(showError) } : at ? { label: 'Open', run: () => A.openPath(at) } : undefined);
  });
  /** All of them to one place, or each where suggested. */
  const fileAll = (items: readonly InboxItem[], target?: FilingTarget) => act(items, async () => {
    // Undone from the last one back, as each was written over the one before.
    const backs: (() => Promise<string>)[] = [];
    let n = 0;
    // One that can't be put away stays in the Inbox, and the rest go on.
    const wrong: unknown[] = [];
    try {
      for (const it of items) {
        try {
          const { back } = await put(it, target ?? homes[it.id][0].target);
          n++;
          if (back) backs.unshift(back);
        } catch (err) {
          wrong.push(err);
        }
      }
      if (wrong.length) throw wrong[0];
    } finally {
      const where = target ? `in ${target.name}` : 'where suggested';
      if (n) toast(n === 1 ? `Put ${where}.` : `${n} put ${where}.`, backs.length ? { label: 'Undo', run: () => void undo(backs, 'They are back in the Inbox.').catch(showError) } : undefined);
    }
  });
  const asItWas = (before: string, after: string) => {
    const undo = async () => {
      if ((await docs.readThrough(NOTE)) !== after) return toast('The Inbox changed since, so nothing was undone.');
      await docs.writeThrough(NOTE, before, 'inbox');
      lifeChanged();
      load();
    };
    return { label: 'Undo', run: () => void undo().catch(showError) };
  };
  /** Lines are only moved within the Inbox note, so the note as it was is the way back. */
  const within = async (items: readonly InboxItem[], each: (it: InboxItem) => Promise<unknown>, words: string) => {
    const lines = items.every((i) => i.kind === 'line');
    const before = lines ? await docs.readThrough(NOTE) : '';
    await act(items, async () => {
      for (const it of items) await each(it);
      const after = lines ? await docs.readThrough(NOTE) : '';
      toast(words, lines ? asItWas(before, after) : undefined);
    });
  };
  const done = (items: readonly InboxItem[]) => within(items, (it) => window.nv.life.inbox.done(it.id), `${items.length === 1 ? 'Done' : `${items.length} done`}, and kept ${items.every((i) => i.kind === 'line') ? 'at the foot of the Inbox note' : 'under Done in the Inbox'}.`);
  const trash = (it: InboxItem) => window.nv.life.inbox.thrown(it.id).then(() => A.trashPath(it.path));
  const bin = (items: readonly InboxItem[]) => (items.length === 1 && items[0].kind !== 'line' ? act(items, async () => void (await trash(items[0]))) : within(items, (it) => (it.kind === 'line' ? window.nv.life.inbox.remove(it.id) : trash(it)), items.length === 1 ? 'Thrown away.' : `${items.length} thrown away.`));

  /** The words of a line, said better. */
  const reword = async (item: InboxItem, words: string) => {
    try {
      const before = await docs.readThrough(NOTE);
      const after = reworded(before, item, words);
      if (after === null) throw new Error('That is not in the Inbox note any more.');
      await docs.writeThrough(NOTE, after, 'inbox');
      lifeChanged();
      load();
      toast('Changed.', asItWas(before, after));
    } catch (err) {
      showError(err);
    }
  };
  /** Something that left, waiting again. */
  const back = async (x: Away) => {
    try {
      toast((await (x.undo ? window.nv.life.inbox.undoAuto(x.undo) : window.nv.life.inbox.back(x.id))).words);
      lifeChanged();
      load();
    } catch (err) {
      showError(err);
    }
  };

  /** A line becomes a tick box first, then goes to its project as one of its tasks. */
  const makeTask = async (item: InboxItem, target: FilingTarget) => {
    if (item.task || item.kind !== 'line' || target.kind !== 'project') return file(item, target);
    try {
      const lines = (await docs.readThrough(NOTE)).split(/\r?\n/);
      const first = item.text.split('\n')[0];
      const at = item.from !== undefined && lines[item.from]?.includes(first) ? item.from : lines.findIndex((l) => l.trim() === first.trim());
      if (at < 0) throw new Error('That is not in the Inbox note any more.');
      lines[at] = lines[at].replace(/^(\s*[-*+]\s+|\s*\d+[.)]\s+|\s*)/, '$1[ ] ');
      await docs.writeThrough(NOTE, lines.join('\n'), 'inbox');
      const now = (await window.nv.life.inbox.list()).items.filter((x) => x.kind === 'line');
      const it = now.find((x) => x.from === at) ?? now.find((x) => x.words === item.words);
      if (!it) throw new Error('That is not in the Inbox any more.');
      setGone((g) => new Set([...g, item.id]));
      await file(it, target);
    } catch (err) {
      showError(err);
      load();
    }
  };
  const items = useMemo(() => data?.items.filter((i) => !gone.has(i.id)) ?? null, [data, gone]);
  return { items, homes, failed, load, file, fileAll, done, bin, makeTask, reword, back };
}

/** What left the Inbox in the last weeks, newest first; null until it is read. */
export function useAway(): AwayRecord | null {
  const revision = useApp((s) => s.revision);
  const life = useLifeTick();
  const [data, setData] = useState<AwayRecord | null>(null);
  useEffect(() => {
    const t = setTimeout(() => void window.nv.life.inbox.away().then(setData, () => setData((was) => was ?? { since: new Date().toISOString(), away: [] })), data ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, life]);
  return data;
}
