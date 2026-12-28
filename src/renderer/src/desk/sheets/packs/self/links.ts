// Records that belong together, by the links on their notes: a goal and the projects that get it there, an album and
// its trip.

import { isProjectProps } from '../../../../../../shared/project-file';
import { addLink, linkFor } from '../../../../../../shared/relation-links';
import { projectsOfGoal, tripOfAlbum } from '../../../../../../shared/room-links';
import { openModule } from '../../../../state/modules';
import { setProp } from '../../../../state/savedViews';
import { useApp } from '../../../../state/store';

/** An album's trip, the trips it could have, and how to say which. */
export function useTrip(album: string) {
  const notes = useApp((s) => s.notes);
  const of = (type: string) => notes.filter((n) => String(n.props?.type ?? '').toLowerCase() === type);
  const trips = of('trip');
  const mine = notes.find((n) => n.path === album);
  const trip = mine ? tripOfAlbum(mine, trips, of('album')) : null;
  return { trips, trip, open: () => trip && openModule('travel', `trip:${encodeURIComponent(trip.path)}`), choose: (path: string) => void setProp(album, 'trip', linkFor(trips.find((t) => t.path === path)!, notes)) };
}

/** The projects a goal is reached through, the ones it could have, and how to add one. */
export function useGoalProjects(goal: string) {
  const notes = useApp((s) => s.notes);
  const projects = notes.filter((n) => isProjectProps(n.props));
  const mine = notes.find((n) => n.path === goal);
  const has = mine ? projectsOfGoal(mine, projects) : [];
  return { projects: projects.filter((p) => has.includes(p.path)), others: projects.filter((p) => !has.includes(p.path)), add: (path: string) => void setProp(goal, 'projects', addLink(mine?.props?.projects ?? null, linkFor(projects.find((p) => p.path === path)!, notes))) };
}
