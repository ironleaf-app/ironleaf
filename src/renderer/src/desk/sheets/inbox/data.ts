// What is waiting in the Inbox, where each thing could go, and what can be done with it.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FilingTarget, InboxItem, InboxSuggestion } from '../../../../../shared/inbox';
import { suggestInboxHome } from '../../../../../shared/inbox-suggest';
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
/** A day's or a week's own note is nowhere to keep a thing. */
const DATED = /^\d{4}-(W?\d{2})(-\d{2})?$/;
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
    const projects = notes.filter((n) => isProjectProps(n.props)).map((n) => ({ path: n.path, name: n.label || n.title, people: [] as string[], tags: n.tags, modified: n.mtime, area: area(n.path) }));
    const people = notes.filter((n) => isPersonCard(n.props?.type)).map((n) => ({ name: n.title, path: n.path, names: n.aliases, area: area(n.path) }));
    const known = new Set([...projects, ...people].map((x) => x.path));
    const templates = prefs.templatesFolder ? `${prefs.templatesFolder.toLowerCase()}/` : null;
    const rest = notes.filter((n) => !known.has(n.path) && !/^(inbox(\/|\.md$)|private notes\/|daily\/)/i.test(n.path) && !(templates && n.path.toLowerCase().startsWith(templates))).map((n) => ({ title: n.title, path: n.path, area: area(n.path) }));
    const ctx = { projects, people, notes: rest, areas: (getAreas()?.areas ?? []).filter((a) => !a.hidden).map((a) => ({ id: a.id, name: a.name })), modules: modulesOn(prefs.modules).map((m) => ({ id: m.id, name: m.name })), resolve: (t: string) => resolveAny(t, NOTE) };
    for (const it of data.items) out[it.id] = (data.suggestions[it.id]?.length ? data.suggestions[it.id] : suggestInboxHome(it, ctx)).filter((s) => !DATED.test(s.target.name));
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
  const fileAll = (items: readonly InboxItem[]) => act(items, async () => {
    // Undone from the last one back, as each was written over the one before.
    const backs: (() => Promise<string>)[] = [];
    for (const it of items) {
      const { back } = await put(it, homes[it.id][0].target);
      if (back) backs.unshift(back);
    }
    toast(items.length === 1 ? 'Put where suggested.' : `${items.length} put where suggested.`, backs.length ? { label: 'Undo', run: () => void undo(backs, 'They are back in the Inbox.').catch(showError) } : undefined);
  });
  /** Lines are only moved within the Inbox note, so the note as it was is the way back. */
  const within = async (items: readonly InboxItem[], each: (it: InboxItem) => Promise<unknown>, words: string) => {
    const lines = items.every((i) => i.kind === 'line');
    const before = lines ? await docs.readThrough(NOTE) : '';
    await act(items, async () => {
      for (const it of items) await each(it);
      const after = lines ? await docs.readThrough(NOTE) : '';
      const undo = async () => {
        if ((await docs.readThrough(NOTE)) !== after) return toast('The Inbox changed since, so nothing was undone.');
        await docs.writeThrough(NOTE, before, 'inbox');
        lifeChanged();
        load();
      };
      toast(words, lines ? { label: 'Undo', run: () => void undo().catch(showError) } : undefined);
    });
  };
  const done = (items: readonly InboxItem[]) => within(items, (it) => window.nv.life.inbox.done(it.id), `${items.length === 1 ? 'Done' : `${items.length} done`}, and kept ${items.every((i) => i.kind === 'line') ? 'at the foot of the Inbox note' : 'under Done in the Inbox'}.`);
  const bin = (items: readonly InboxItem[]) => (items.length === 1 && items[0].kind !== 'line' ? act(items, async () => void (await A.trashPath(items[0].path))) : within(items, (it) => (it.kind === 'line' ? window.nv.life.inbox.remove(it.id) : A.trashPath(it.path)), items.length === 1 ? 'Thrown away.' : `${items.length} thrown away.`));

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
  return { items: data?.items.filter((i) => !gone.has(i.id)) ?? null, homes, failed, load, file, fileAll, done, bin, makeTask };
}
