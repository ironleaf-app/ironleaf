// The relations seam, the main side (10.0 Endless Tech, b1links: links between notes stay right whoever writes them).
// Every note write lands here after it lands (src/main/app.ts noteWritten and the create doors): the changed relation
// properties are planned through the shared planner (src/shared/relation-links.ts) and the back-links written back
// through the guarded write, so the side chat, agents, imports, the bot, views and note Properties all keep the other
// side in sync the same way. Pure planning plus a host-injected applier, so the tests drive it on fakes.

import { frontMatterRange, readProps, type PropValue } from '../shared/frontmatter';
import { normalizeTarget } from '../shared/markdown';
import { addLink, bracketTargets, diffRelationProps, planRelationSync, relationTargets, relinkPropValue, resolveRelation, unlinkPathFromProps, type LinkedNote, type RelationWrite, type UnlinkWrite } from '../shared/relation-links';
import type { SyncedBacklink } from '../shared/types';
import { setNoteProp } from '../shared/views';

export interface SyncNotes {
  notes: readonly LinkedNote[];
  propsOf(path: string): Record<string, unknown>;
}

/** The back-writes a save needs: each changed relation key planned through the shared planner. Pure. */
export function planSyncAfterWrite(source: LinkedNote, beforeText: string, afterText: string, by: SyncNotes): RelationWrite[] {
  const out: RelationWrite[] = [];
  for (const { key, before, after } of diffRelationProps(readProps(beforeText), readProps(afterText))) {
    const was = resolveRelation(relationTargets(before), by.notes);
    const now = resolveRelation(relationTargets(after), by.notes);
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    const explicit = resolveRelation(bracketTargets(after), by.notes);
    out.push(...planRelationSync({ source, key, before: was, after: now, explicit, propsOf: by.propsOf, notes: by.notes }));
  }
  return out;
}

/** A trashed note's links taken out of every other note's properties (body links stay for the tidy to offer). Several
 *  that go together from one property leave it one after another, so none is put back by the next. Pure. */
export function planUnlinkForTrash(trashed: readonly string[], notes: readonly LinkedNote[], propsOf: (path: string) => Record<string, unknown>): { path: string; writes: UnlinkWrite[] }[] {
  const gone = new Set(trashed);
  // What a property could call each by: looked up first, so a big folder going is quick in a big vault.
  const called = new Map<string, Set<string>>();
  const call = (by: string, path: string): unknown => by && (called.get(by)?.add(path) ?? called.set(by, new Set([path])));
  for (const t of trashed) call(normalizeTarget(t), t);
  for (const n of notes) if (gone.has(n.path)) call(n.title.trim().toLowerCase(), n.path);
  const out: { path: string; writes: UnlinkWrite[] }[] = [];
  for (const n of notes) {
    if (gone.has(n.path)) continue;
    let props = propsOf(n.path);
    const maybe = new Set(Object.values(props).flatMap(relationTargets).flatMap((t) => [...(called.get(normalizeTarget(t)) ?? []), ...(called.get(t.trim().toLowerCase()) ?? [])]));
    const writes = new Map<string, UnlinkWrite>();
    for (const t of maybe)
      for (const w of unlinkPathFromProps(props, t, notes)) {
        writes.set(w.key, w);
        props = { ...props, [w.key]: w.value, ...(w.kindKey === undefined ? {} : { [w.kindKey]: w.kindValue ?? null }) };
      }
    if (writes.size) out.push({ path: n.path, writes: [...writes.values()] });
  }
  return out;
}

/** A note that named something which went to the bin: what its properties said before the name came out of them and
 *  after. Kept with the thing itself, so that bringing it back puts the name back too. */
export interface NamedIn {
  path: string;
  /** The top of the file as it was, and as it was left; none when they can't be told apart from the words under them. */
  head?: { was: string; now: string };
  /** Each property that changed. `kindOf`: it holds the kinds of that other property's links. */
  props: { key: string; was: PropValue | null; now: PropValue | null; kindOf?: string }[];
}

/** What to call things that came back somewhere else: by path under the new one, or by name where a note's own changed. */
export function newNames(from: string, to: string): (target: string) => string | null {
  const [was, now] = [normalizeTarget(from), to.replace(/\.md$/i, '')];
  const [name, next] = [was.split('/').pop()!, now.split('/').pop()!];
  return (target) => {
    const t = normalizeTarget(target);
    return t === was ? now : t.startsWith(`${was}/`) ? `${now}/${target.replace(/\\/g, '/').slice(was.length + 1)}` : t === name && /\.md$/i.test(from) ? next : null;
  };
}

const topOf = (text: string): string => text.slice(0, frontMatterRange(text)?.to ?? 0);
const saidOf = (props: Record<string, PropValue>, key: string): PropValue | null => props[Object.keys(props).find((k) => k.toLowerCase() === key.toLowerCase()) ?? key] ?? null;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What a removal's planned writes will change in a note, taken down before they are made. Null when that is nothing. */
export function namedIn(path: string, text: string, writes: readonly UnlinkWrite[]): NamedIn | null {
  let after = text;
  const props: NamedIn['props'] = [];
  try {
    const before = readProps(text);
    for (const w of writes) {
      after = setNoteProp(after, w.key, w.value);
      props.push({ key: w.key, was: saidOf(before, w.key), now: w.value });
      if (w.kindKey === undefined) continue;
      after = setNoteProp(after, w.kindKey, w.kindValue ?? null);
      props.push({ key: w.kindKey, was: saidOf(before, w.kindKey), now: w.kindValue ?? null, kindOf: w.key });
    }
  } catch {
    return null;
  }
  if (after === text) return null;
  const now = topOf(after);
  const was = text.slice(0, text.length - (after.length - now.length));
  return { path, props, ...(was.length >= topOf(text).length && text.slice(was.length) === after.slice(now.length) ? { head: { was, now } } : {}) };
}

/** The note with the name back in it: its properties word for word where nobody has touched them since, else each link
 *  that went added to the list it came out of. One value changed since is left as it is. `moved` says what to call
 *  something that came back under another name. The same text when there is nothing to put back. */
export function nameBack(text: string, { head, props }: NamedIn, notes: readonly LinkedNote[], moved?: (target: string) => string | null): string {
  if (head && !moved && topOf(text) === head.now) return head.was + text.slice(head.now.length);
  let out = text;
  try {
    const said = readProps(text);
    const whole = new Set<string>();
    for (const p of props) {
      const was = moved ? relinkPropValue(p.was, moved).value : p.was;
      const at = saidOf(said, p.key);
      if (was === null || same(at, was)) continue;
      if (p.kindOf !== undefined) {
        if (whole.has(p.kindOf) && same(at, p.now)) out = setNoteProp(out, p.key, was);
      } else if (same(at, p.now)) {
        whole.add(p.key);
        out = setNoteProp(out, p.key, was);
      } else if (Array.isArray(was)) {
        const left = new Set(relationTargets(p.now).map(normalizeTarget));
        const lost = relationTargets(was).filter((t) => !left.has(normalizeTarget(t)));
        out = setNoteProp(out, p.key, lost.reduce<PropValue>((all, t) => addLink(all, `[[${t}]]`, notes), at));
      }
    }
  } catch {
    return text;
  }
  return out;
}

/** Back-writes never land in a template (20 Nov 2026: an import rewrote the relation properties of templates it
 *  brought in): the templates folder, whatever the vault calls it, and any note whose type is template. A template's
 *  own relation properties are placeholders, so a save of one plans nothing either. Pure. */
export function withoutTemplates(writes: readonly RelationWrite[], isTemplate: (path: string) => boolean): RelationWrite[] {
  return writes.filter((w) => !isTemplate(w.path));
}

/** Whether a note is a template: in the templates folder (any case), or `type: template`. Pure. */
export function templateNote(path: string, templatesFolder: string | undefined, props: Record<string, unknown> | undefined): boolean {
  const dir = (templatesFolder ?? '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (dir && path.toLowerCase().startsWith(`${dir}/`)) return true;
  const type = props?.type;
  const first = Array.isArray(type) ? type[0] : type;
  return typeof first === 'string' && /^templates?$/i.test(first.trim());
}

export interface SyncHost {
  /** Fresh text, or null when the note is gone (a back-link never recreates a note). */
  read(path: string): Promise<string | null>;
  /** The guarded write; false when it did not land (changed mid-save, gone, unreadable properties). */
  write(path: string, text: string): Promise<boolean>;
}

/** Back-writes applied: each note read fresh, its property and kind sibling set, written once. */
export async function applyRelationWrites(writes: readonly RelationWrite[], host: SyncHost): Promise<{ synced: SyncedBacklink[]; missed: number }> {
  let missed = 0;
  const synced: SyncedBacklink[] = [];
  for (const w of writes) {
    const text = await host.read(w.path);
    if (text === null) {
      missed++;
      continue;
    }
    let next: string;
    try {
      next = setNoteProp(text, w.key, w.value);
      if (w.kindKey !== undefined) next = setNoteProp(next, w.kindKey, w.kindValue ?? null);
    } catch {
      missed++;
      continue;
    }
    if (next !== text && !(await host.write(w.path, next))) {
      missed++;
      continue;
    }
    synced.push({ path: w.path, key: w.key });
  }
  return { synced, missed };
}

// A back-write landing re-enters the seam (it is a write too): its echo plans nothing, because the note it would write
// back already links it — the planner is a fixpoint (applying it twice is applying it once), so no guard is needed and
// none may skip a real save's sync under concurrent writes.
