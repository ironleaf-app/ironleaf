// SPDX-License-Identifier: AGPL-3.0-or-later
// The team as the window knows it: one shared view, read once and kept current by the main side's notices.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { EMPTY_TEAMS_VIEW, type TeamsView } from '../../../../main/teams/view';
import { errorMessage } from '../../lib/errors';
import { forgetTodayData } from '../../lib/todayData';

let view: TeamsView | null = null;
let started = false;
const listeners = new Set<() => void>();

const myName = (value: TeamsView | null) => value?.members.find((m) => m.me)?.name ?? '';

export const updateTeamsView = (value: TeamsView) => {
  if (myName(value) !== myName(view)) forgetTodayData();
  view = value;
  for (const listener of listeners) listener();
};

/** The person's own name in their team ('' until the team has loaded, or with no team). */
export const useTeamName = () => myName(useTeams());

export function useTeams() {
  useEffect(() => {
    if (started) return;
    started = true;
    window.nv.teams.onChange(updateTeamsView);
    void window.nv.teams.view().then(updateTeamsView, (err) => {
      updateTeamsView({ ...(view ?? EMPTY_TEAMS_VIEW), error: errorMessage(err) });
    });
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => view,
  );
}

export function peopleInSpace(rel: string) {
  const file = rel.normalize('NFC').toLowerCase();
  return view?.peopleBySpace?.find(({ folder }) => !folder || file.startsWith(`${folder.normalize('NFC').toLowerCase()}/`))?.people ?? [];
}

/** The team's name, when there is one, for where a hook can't go. */
export const teamName = (): string | undefined => view?.team?.name;

/** How many messages wait in a team's channels, counted again as each arrives. */
export function useTeamWaiting(team: string | undefined): [number, (n: number) => void] {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    setWaiting(0);
    if (!team) return;
    let live = true;
    const count = () => void window.nv.teamChannels.list(team).then((list) => live && setWaiting(list.reduce((n, c) => n + (c.unread || 0), 0)), () => undefined);
    count();
    const off = window.nv.teamChannels.onEvent((e) => e.teamId === team && e.kind === 'message' && e.action === 'created' && count());
    return () => {
      live = false;
      off();
    };
  }, [team]);
  return [waiting, setWaiting];
}

export function useTeamEditor(rel: string): boolean {
  const team = useTeams();
  const [permission, setPermission] = useState<{ rel: string; allowed: boolean }>();
  useEffect(() => {
    let active = true;
    void window.nv.teams.canEdit(rel).then((allowed) => {
      if (active) setPermission({ rel, allowed });
    }, () => {});
    return () => { active = false; };
  }, [rel, team]);
  return permission?.rel !== rel || permission.allowed;
}
