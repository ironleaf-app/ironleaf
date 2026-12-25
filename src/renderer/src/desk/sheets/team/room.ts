// A team as its pages see it: its open tasks, who is here, what changed, and every change to it said with a way back.

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TeamsMemberView, TeamsView } from '../../../../../main/teams/view';
import { groupActivityByDay, teamOpenTasks } from '../../../../../shared/biz-team-helpers';
import { addDays, isoOf } from '../../../../../shared/hub';
import type { TeamPresenceMember } from '../../../../../shared/team-channels';
import { personLabel, teamPerson } from '../../../../../shared/team-people';
import { changedNotes } from '../../../../../shared/team-week';
import { plural } from '../../../../../shared/words';
import { updateTeamsView, useTeamWaiting } from '../../../components/teams/TeamEntry';
import { errorMessage } from '../../../lib/errors';
import { useLiveActivity } from '../../../state/biz-live';
import { showError, toast, useApp } from '../../../state/store';
import { offer, type Job, useJobs } from '../../work/jobs';

export interface Computer {
  accountId: string;
  id: string;
  name: string;
  lastSeen: string | number | null;
}

export const seenAt = (c: Computer) => (typeof c.lastSeen === 'number' ? c.lastSeen : c.lastSeen ? Date.parse(c.lastSeen) : 0) || 0;

export const copy = (text: string, said: string) => void navigator.clipboard.writeText(text).then(() => toast(said), showError);

/** Writes a note only as it was read: these are shared, and a teammate's change is never written over. */
async function save(path: string, text: string, version: string) {
  if (!(await window.nv.notes.write(path, text, undefined, version, { onConflict: 'reject' })).ok) throw new Error('Someone has changed that note since, so it was left as it is.');
}

/** Puts a note back as it was before what has just been written, for as long as nobody changes it again. */
export async function wayBack(path: string, was: string): Promise<() => Promise<void>> {
  const { version } = await window.nv.notes.open(path);
  return () => save(path, was, version);
}

/** Ticks a task where it is written, and offers to take the tick back. */
export const tickOff = (t: { path: string; line: number; text: string }, words: string, again: () => void) =>
  window.nv.tasks.tick(t.path, t.line, t.text, true).then((r) => {
    const rest = r.line.replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[^\]]\]\s+/, '');
    offer(words, () => window.nv.tasks.tick(t.path, t.line, rest, false).then(again));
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
  const { changes: all, unread: isNew } = useLiveActivity();
  const api = useJobs();
  const [computers, setComputers] = useState<Computer[]>([]);
  const [present, setPresent] = useState<TeamPresenceMember[]>([]);
  const [waiting, setWaiting] = useTeamWaiting(team.id);
  const asking = useAsk();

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

  const open = useMemo(() => teamOpenTasks(api.data?.tasks ?? [], vaults, members), [api.data, vaults, members]);
  const jobs = useMemo(() => new Map((api.jobs ?? []).map((j) => [j.t.key, j])), [api.jobs]);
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

  const unread = useMemo(() => new Set(isNew), [isNew]);
  /** Every note that changed, once, the last one first. */
  const changed = useMemo(() => changedNotes(groupActivityByDay(changes, notes, vaults, unread, new Date(), Infinity)), [changes, notes, vaults, unread]);

  /** Gives tasks to somebody else, or to nobody yet, by changing the name on their own lines. */
  const give = (these: readonly Job[], to: TeamsMemberView | null) => {
    const left = these.filter((j) => (open.find((t) => t.task.key === j.t.key)?.assignee?.accountId ?? null) !== (to?.accountId ?? null));
    // Two people of one name are told apart by their addresses.
    const who = !to ? '' : teamPerson(members, personLabel(to)) ? personLabel(to) : to.email;
    if (left.length) void api.change(left.map((j) => j.t), () => ({ who }), (n) => `${n === 1 ? 'Given' : `${plural(n, 'task')} given`} to ${to ? personLabel(to) : 'nobody yet'}.`);
  };

  /** Writes a new one in the list a space keeps for the team. */
  const write = async ({ words, to, due, folder }: { words: string; to: TeamsMemberView | null; due: string | null; folder: string }) => {
    const path = `${folder}/Team tasks.md`;
    const line = `- [ ] ${words.trim()}${to ? ` @${personLabel(to)}` : ''}${due ? ` 📅 ${due}` : ''}${to ? ` <!-- team-owner:${to.accountId} -->` : ''}\n`;
    const was = (await window.nv.notes.resolve(path)) === path ? await window.nv.notes.open(path) : null;
    if (was) await save(path, `${was.text}${was.text && !was.text.endsWith('\n') ? '\n' : ''}${line}`, was.version);
    else await window.nv.notes.create(path, `# Team tasks\n\n${line}`);
    api.reload();
    void window.nv.teams.view().then(updateTeamsView, () => undefined);
    offer(to ? `Given to ${personLabel(to)}.` : 'Added, for anybody to take.', was ? await wayBack(path, was.text) : () => window.nv.files.trash(path));
  };

  return { view, team, notes, api, open, jobs, give, write, changes, changed, here, present, computers, waiting, setWaiting, ...asking };
}

/** Midnight six days back: a week, with today the last of it. */
export const weekAgo = () => Date.parse(`${addDays(isoOf(new Date()), -6)}T00:00:00`);

export type Room = ReturnType<typeof useRoom>;
