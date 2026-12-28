// Links between rooms and the work in them (3.1 rooms 2, 9 Dec 2026; link audit #35 and #41). Plain Markdown:
// each link is a property in one note's front matter, and every page reads both directions, so writing it once
// shows it on both ends.
//
//   A project belongs to rooms:  `rooms: [House, Business]` on the project note (room names as the sidebar says them,
//                                 or their ids); the House and Business pages list it.
//   A goal names its projects:   `projects: ["[[Shop Refit]]"]` on the goal; the project shows the goal.
//   A trip has albums, an album belongs to a trip: `albums: ["[[Beach week]]"]` on the trip or `trip: "[[Tasmania]]"`
//                                 on the album. Either side is enough: both read the union.
// Pure: no files, no DOM.

import { LIFE_MODULES, MODULE_ALIASES, resolveModule } from './life-modules';
import { relationTargets, resolveRelation, type LinkedNote } from './relation-links';

export interface PropNote extends LinkedNote {
  props: Record<string, unknown>;
}

const PACK_NAMES: Record<string, string> = {
  // The sidebar's short names for the packs whose catalogue names are longer (life-modules.ts keeps both).
  finance: 'Money',
  documents: 'Papers',
  vehicles: 'Cars',
  travel: 'Trips',
  vendors: 'Suppliers',
};

/** A room's id from the words a note uses for it ("House", "house", "[[House]]", "Cars" or "vehicles"); null for
 *  words that name no room. */
export function roomIdOf(words: string): string | null {
  const w = String(words ?? '').trim().replace(/^\[\[|\]\]$/g, '').split('|')[0].trim().toLowerCase();
  if (!w) return null;
  // Own names only ("constructor" names no room).
  if (Object.hasOwn(MODULE_ALIASES, w)) return MODULE_ALIASES[w];
  for (const m of LIFE_MODULES) {
    if (m.id === w || m.name.toLowerCase() === w || PACK_NAMES[m.id]?.toLowerCase() === w || (m.aliases ?? []).some((a) => a.toLowerCase() === w)) return m.id;
  }
  return null;
}

/** The rooms a project belongs to, by id, in the order written (unknown words left out). */
export function roomsOfProject(props: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const t of relationTargets(props?.rooms ?? props?.room)) {
    const id = roomIdOf(t);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** The projects that belong to a room (the room's id or name). */
export function projectsInRoom<T extends PropNote>(projects: readonly T[], room: string): T[] {
  const id = roomIdOf(room) ?? resolveModule(room);
  return projects.filter((p) => roomsOfProject(p.props).includes(id));
}

/** The projects a goal names, as paths among the projects given. */
export function projectsOfGoal(goal: PropNote, projects: readonly LinkedNote[]): string[] {
  return resolveRelation(relationTargets(goal.props?.projects ?? goal.props?.project), projects);
}

/** The goals that name a project. */
export function goalsOfProject<T extends PropNote>(goals: readonly T[], projectPath: string, projects: readonly LinkedNote[]): T[] {
  return goals.filter((g) => projectsOfGoal(g, projects).includes(projectPath));
}

/** A trip's albums: those its `albums:` names and those whose `trip:` names it, each once, in that order. */
export function albumsOfTrip<T extends PropNote>(trip: PropNote, albums: readonly T[], trips: readonly LinkedNote[]): T[] {
  const named = resolveRelation(relationTargets(trip.props?.albums), albums);
  const out = named.map((p) => albums.find((a) => a.path === p)!).filter(Boolean);
  for (const a of albums) {
    if (out.includes(a)) continue;
    if (resolveRelation(relationTargets(a.props?.trip), trips).includes(trip.path)) out.push(a);
  }
  return out;
}

/** An album's trip: the one its `trip:` names, else a trip whose `albums:` names it; null when none does. */
export function tripOfAlbum<T extends PropNote>(album: PropNote, trips: readonly T[], albums: readonly LinkedNote[]): T | null {
  const own = resolveRelation(relationTargets(album.props?.trip), trips)[0];
  if (own) return trips.find((t) => t.path === own) ?? null;
  return trips.find((t) => resolveRelation(relationTargets(t.props?.albums), albums).includes(album.path)) ?? null;
}
