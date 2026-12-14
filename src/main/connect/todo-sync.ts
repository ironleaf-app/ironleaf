// SPDX-License-Identifier: AGPL-3.0-or-later
// Dated tasks and Microsoft To Do, both ways (4.0, an optional switch in Settings › Microsoft 365 / Outlook): every
// open task with a due day goes to a To Do list called "Ironleaf", and a tick, a new title or a new day in either
// place reaches the other. Pure: this works out what to do; src/main/connect/service.ts does it, one step at a time,
// saving after each, so a sync cut short starts again where it stopped.
//
// Matched by id, never by words. An Ironleaf task carries its own id on its line (🆔, src/shared/task-deps.ts, the
// id dependencies already use); the To Do task carries the same id as its linked resource (applicationName
// "Ironleaf", externalId the id). Ironleaf also keeps the last values the two agreed on (the snapshot), per pair.
//
// THE RULES (what happens when, written down so nobody has to guess):
//   1. Pairing. A pair is found by the kept link (Ironleaf id ↔ To Do id), else by the To Do task's linked id. So a
//      link lost (a new PC, a cleared data folder) is found again, never made twice. A To Do task already paired is
//      never paired again; two Ironleaf lines with the same id (a copied line) count as the first one only.
//   2. A change on one side only (that side differs from the snapshot, the other does not) is copied to the other.
//   3. A conflict (both sides changed the same thing since they last agreed, to different values):
//        - done or not: the tick wins. When the two disagree and nothing says which side moved alone (no snapshot),
//          the task is ticked on both; a tick is never lost to an untick. (An untick on one side only is rule 2.)
//        - the words and the due day: Ironleaf wins, and To Do is set to match. The note is the record the firm
//          keeps; To Do is the reminder on the phone.
//      A pair found by id with no snapshot (rule 1's second way) is treated as a conflict on every field.
//   4. Removals are never copied, so nothing is ever lost by a sync:
//        - an Ironleaf line gone (deleted, or its note gone): its To Do task is left exactly as it is and let go
//          (never imported back);
//        - a To Do task gone: its Ironleaf line stays as it is and is let go (never sent again).
//      When none of the linked tasks can be found at all on one side (the notes not loaded yet, an empty answer),
//      nothing is let go on the other.
//   5. New: an open Ironleaf task with a due day and no pair goes up (it gets its 🆔 first, then the To Do task is made
//      carrying it, so a sync cut in between pairs them next time instead of making a second). A task done before it
//      was ever sent stays put. An open To Do task with no pair and no Ironleaf id comes down into the Inbox note
//      (the To Do task is given its new Ironleaf id first, and the step is noted as pending until its line is
//      written, so a sync cut in between finishes it next time instead of making a second). One with an Ironleaf id
//      that matches nothing here came from Ironleaf and was let go: it stays where it is.
//   6. At most PUSH_CAP new tasks go up and PULL_CAP come down in one sync; the rest go next time.

export interface LocalTask {
  /** Its 🆔 ('' when it has none yet). */
  id: string;
  /** How the executor finds the line again (opaque here). */
  ref: string;
  title: string;
  due: string | null;
  done: boolean;
}

export interface RemoteTaskLite {
  id: string;
  title: string;
  due: string | null;
  done: boolean;
  /** The Ironleaf id it carries, '' when none. */
  externalId: string;
}

export interface Snapshot {
  title: string;
  due: string | null;
  done: boolean;
}

export interface TodoLink {
  localId: string;
  remoteId: string;
  /** The values the two last agreed on (null: found by id, never agreed yet). */
  agreed: Snapshot | null;
}

export interface TodoState {
  links: TodoLink[];
  /** To Do tasks let go (rule 4): never imported again. */
  releasedRemote: string[];
  /** Ironleaf ids let go: never sent again. */
  releasedLocal: string[];
}

export type Patch = Partial<Snapshot>;

export type TodoAction =
  | { kind: 'push'; local: LocalTask }
  | { kind: 'pull'; remote: RemoteTaskLite }
  | { kind: 'pair'; localId: string; remoteId: string; local: LocalTask; remote: RemoteTaskLite; toRemote: Patch; toLocal: Patch; agreed: Snapshot }
  | { kind: 'release-remote'; localId: string; remoteId: string }
  | { kind: 'release-local'; localId: string; remoteId: string };

export const PUSH_CAP = 50;
export const PULL_CAP = 50;

const same = (a: Snapshot[keyof Snapshot], b: Snapshot[keyof Snapshot]) => (a ?? null) === (b ?? null);

/** One pair's changes each way, by rules 2 and 3, and the values they agree on after. */
export function reconcile(local: Snapshot, remote: Snapshot, agreed: Snapshot | null): { toRemote: Patch; toLocal: Patch; agreed: Snapshot } {
  const toRemote: Patch = {};
  const toLocal: Patch = {};
  const out: Snapshot = { ...local };
  // Done: the tick wins whenever the two disagree and the snapshot cannot say which side moved alone.
  if (local.done !== remote.done) {
    const localMoved = !agreed || local.done !== agreed.done;
    const remoteMoved = !agreed || remote.done !== agreed.done;
    const done = localMoved && remoteMoved ? true : localMoved ? local.done : remote.done;
    out.done = done;
    if (done !== local.done) toLocal.done = done;
    if (done !== remote.done) toRemote.done = done;
  }
  for (const k of ['title', 'due'] as const) {
    if (same(local[k], remote[k])) continue;
    const remoteMoved = !agreed || !same(remote[k], agreed[k]);
    const localMoved = !agreed || !same(local[k], agreed[k]);
    // Only To Do moved: copy down. Otherwise (only Ironleaf moved, or both): Ironleaf wins.
    if (remoteMoved && !localMoved) {
      (toLocal as Record<string, unknown>)[k] = remote[k];
      (out as unknown as Record<string, unknown>)[k] = remote[k];
    } else {
      (toRemote as Record<string, unknown>)[k] = local[k];
    }
  }
  return { toRemote, toLocal, agreed: out };
}

const snap = (t: { title: string; due: string | null; done: boolean }): Snapshot => ({ title: t.title, due: t.due ?? null, done: t.done });

/** What one sync does, by the rules above. */
export function planTodoSync(o: { locals: readonly LocalTask[]; remotes: readonly RemoteTaskLite[]; state: TodoState }): TodoAction[] {
  const actions: TodoAction[] = [];
  const localById = new Map<string, LocalTask>();
  for (const l of o.locals) if (l.id && !localById.has(l.id)) localById.set(l.id, l);
  const remoteById = new Map(o.remotes.map((r) => [r.id, r]));
  const remoteByExternal = new Map<string, RemoteTaskLite>();
  for (const r of o.remotes) if (r.externalId && !remoteByExternal.has(r.externalId)) remoteByExternal.set(r.externalId, r);
  const releasedRemote = new Set(o.state.releasedRemote);
  const releasedLocal = new Set(o.state.releasedLocal);
  const pairedLocal = new Set<string>();
  const pairedRemote = new Set<string>();

  // Rule 4's guard: none of the linked Ironleaf tasks found at all means the notes are not there to read.
  const anyLinkedHere = o.state.links.some((k) => localById.has(k.localId));
  const mayRelease = anyLinkedHere || o.state.links.length === 0;
  // And the other way: none of the linked To Do tasks there at all is an answer not to act on (the list is read
  // again next time; a list made anew starts the links again, service.ts).
  const anyLinkedThere = o.state.links.some((k) => remoteById.has(k.remoteId));
  const mayReleaseLocal = anyLinkedThere || o.state.links.length === 0;

  // 1. Kept links.
  for (const link of o.state.links) {
    if (pairedLocal.has(link.localId) || pairedRemote.has(link.remoteId)) continue;
    const local = localById.get(link.localId);
    const remote = remoteById.get(link.remoteId);
    if (local && remote) {
      pairedLocal.add(local.id);
      pairedRemote.add(remote.id);
      const r = reconcile(snap(local), snap(remote), link.agreed);
      actions.push({ kind: 'pair', localId: local.id, remoteId: remote.id, local, remote, ...r });
    } else if (!local && remote) {
      pairedRemote.add(remote.id);
      if (mayRelease) actions.push({ kind: 'release-remote', localId: link.localId, remoteId: remote.id });
    } else if (local && !remote) {
      pairedLocal.add(local.id);
      if (mayReleaseLocal) actions.push({ kind: 'release-local', localId: local.id, remoteId: link.remoteId });
    } else {
      // Both gone: the link goes quietly (as a release of the To Do side, which is gone too).
      if (mayRelease) actions.push({ kind: 'release-remote', localId: link.localId, remoteId: link.remoteId });
    }
  }
  // 1b. Found again by id (no kept link).
  for (const local of localById.values()) {
    if (pairedLocal.has(local.id) || releasedLocal.has(local.id)) continue;
    const remote = remoteByExternal.get(local.id);
    if (!remote || pairedRemote.has(remote.id) || releasedRemote.has(remote.id)) continue;
    pairedLocal.add(local.id);
    pairedRemote.add(remote.id);
    const r = reconcile(snap(local), snap(remote), null);
    actions.push({ kind: 'pair', localId: local.id, remoteId: remote.id, local, remote, ...r });
  }
  // 5. New on Ironleaf's side.
  let pushes = 0;
  const pushedLines = new Set<string>();
  for (const local of o.locals) {
    if (pushes >= PUSH_CAP) break;
    if (local.done || !local.due) continue;
    if (local.id && (pairedLocal.has(local.id) || releasedLocal.has(local.id) || localById.get(local.id) !== local)) continue;
    if (pushedLines.has(local.ref)) continue;
    pushedLines.add(local.ref);
    actions.push({ kind: 'push', local });
    pushes++;
  }
  // 5. New on To Do's side.
  let pulls = 0;
  for (const remote of o.remotes) {
    if (pulls >= PULL_CAP) break;
    if (remote.done || pairedRemote.has(remote.id) || releasedRemote.has(remote.id)) continue;
    if (remote.externalId) continue; // Came from Ironleaf and was let go, or is waiting for its line: stays put.
    actions.push({ kind: 'pull', remote });
    pulls++;
  }
  return actions;
}
