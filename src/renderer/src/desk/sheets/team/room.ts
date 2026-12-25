// A team as its pages see it: its open tasks, who is here, what changed, and every change to it said with a way back.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TeamsMemberView, TeamsView } from '../../../../../main/teams/view';
import { pathInSpace, reassignTaskLine, teamOpenTasks } from '../../../../../shared/biz-team-helpers';
import { addDays, isoOf } from '../../../../../shared/hub';
import { doneWords, type VaultTask } from '../../../../../shared/tasks';
import type { TeamPresenceMember } from '../../../../../shared/team-channels';
import { personLabel } from '../../../../../shared/team-people';
import { updateTeamsView, useTeamWaiting } from '../../../components/teams/TeamEntry';
import { errorMessage } from '../../../lib/errors';
import { useLiveActivity } from '../../../state/biz-live';
import { showError, toast, useApp } from '../../../state/store';

export interface Computer {
  accountId: string;
  id: string;
  name: string;
  lastSeen: string | number | null;
}

export const seenAt = (c: Computer) => (typeof c.lastSeen === 'number' ? c.lastSeen : c.lastSeen ? Date.parse(c.lastSeen) : 0) || 0;

export const copy = (text: string, said: string) => void navigator.clipboard.writeText(text).then(() => toast(said), showError);

/** Writes a note only as it was read: these are shared, and a teammate's change is never written over. */
export async function save(path: string, text: string, version: string) {
  if (!(await window.nv.notes.write(path, text, undefined, version, { onConflict: 'reject' })).ok) throw new Error('Someone has changed that note since, so it was left as it is.');
}

/** Puts a note back as it was before what has just been written, for as long as nobody changes it again. */
export async function wayBack(path: string, was: string, again: () => void) {
  const { version } = await window.nv.notes.open(path);
  return { label: 'Undo', run: () => void save(path, was, version).then(again, showError) };
}

/** Ticks a task where it is written, and offers to take the tick back. */
export const tickOff = (t: { path: string; line: number; text: string }, words: string, again: () => void) =>
  window.nv.tasks.tick(t.path, t.line, t.text, true).then((r) => {
    const rest = r.line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
    toast(words, { label: 'Undo', run: () => void window.nv.tasks.tick(t.path, t.line, rest, false).then(again, showError) });
  });

/** Asks the team service for something. It answers with the team as it now stands. */
export function useAsk() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const ask = useCallback(async (work: () => Promise<TeamsView>, said?: string) => {
    setBusy(true);
    setFailure('');
    try {
      updateTeamsView(await work());
      if (said) toast(said);
      return true;
    } catch (err) {
      setFailure(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, failure, ask };
}

export function useRoom(view: TeamsView) {
  const team = view.team!;
  const { members, vaults } = view;
  const notes = useApp((s) => s.notes);
  const revision = useApp((s) => s.revision);
  const { changes: all, unread } = useLiveActivity();
  const [tasks, setTasks] = useState<VaultTask[]>([]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [computers, setComputers] = useState<Computer[]>([]);
  const [present, setPresent] = useState<TeamPresenceMember[]>([]);
  const [waiting, setWaiting] = useTeamWaiting(team.id);
  const asking = useAsk();

  const load = useCallback(() => void window.nv.tasks.view().then((d) => {
    setTasks(d.tasks);
    setTicked(new Set());
  }, () => undefined), []);
  useEffect(load, [load, revision, team.id]);

  useEffect(() => {
    setComputers([]);
    if (team.canAdmin) void window.nv.teams.devices().then(setComputers, () => undefined);
  }, [team.id, team.canAdmin]);

  useEffect(() => {
    const api = window.nv.teamChannels;
    setPresent([]);
    void api.presence(team.id).then(setPresent, () => undefined);
    return api.onPresence((e) => e.teamId === team.id && setPresent(e.members));
  }, [team.id]);

  const open = useMemo(() => teamOpenTasks(tasks, vaults, members), [tasks, vaults, members]);
  const changes = useMemo(() => all.filter((c) => c.teamId === team.id), [all, team.id]);

  /** Here now: on the line and not away, seen on a computer in the last quarter hour, or in a note with you. */
  const here = useMemo(() => {
    const names = new Set((view.onlinePeers ?? []).map((n) => n.trim().toLowerCase()));
    const lately = Date.now() - 15 * 60_000;
    const out = new Set(present.filter((p) => p.status !== 'away').map((p) => p.accountId));
    for (const c of computers) if (seenAt(c) >= lately) out.add(c.accountId);
    for (const m of members) if (m.me || names.has(personLabel(m).toLowerCase())) out.add(m.accountId);
    return out;
  }, [view.onlinePeers, present, computers, members]);

  const changedThisWeek = useMemo(() => {
    const from = Date.parse(`${addDays(isoOf(new Date()), -6)}T00:00:00`);
    const mine = vaults.filter((v) => v.here);
    return new Set([
      ...notes.filter((n) => n.mtime >= from && mine.some((v) => pathInSpace(n.path, v.folder ?? ''))).map((n) => n.path.toLowerCase()),
      ...changes.filter((c) => !c.deleted && c.at >= from).map((c) => c.path.toLowerCase()),
    ]).size;
  }, [notes, changes, vaults]);

  const tick = (t: VaultTask) => {
    setTicked((s) => new Set(s).add(t.key));
    void tickOff(t, doneWords(t.words), load).catch((err) => {
      load();
      showError(err);
    });
  };

  /** Gives a task to someone else by changing the name on its own line. */
  const give = (t: VaultTask, to: TeamsMemberView | null) =>
    void window.nv.notes.open(t.path).then(async ({ text: was, version }) => {
      const lines = was.split('\n');
      const line = lines[t.line];
      const cr = line?.endsWith('\r') ? '\r' : '';
      const next = line === undefined ? line : reassignTaskLine(line.slice(0, line.length - cr.length), to, members) + cr;
      if (next === undefined || next === line) return;
      lines[t.line] = next;
      await save(t.path, lines.join('\n'), version);
      load();
      toast(to ? `Given to ${personLabel(to)}.` : 'Given to nobody yet.', await wayBack(t.path, was, load));
    }).catch(showError);

  return { view, team, notes, open, ticked, tick, give, load, changes, unread: useMemo(() => new Set(unread), [unread]), changedThisWeek, here, present, computers, waiting, setWaiting, ...asking };
}

export type Room = ReturnType<typeof useRoom>;
