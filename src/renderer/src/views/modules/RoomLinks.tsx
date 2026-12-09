// The rooms' cross-links on their pages (3.1 rooms 2, 9 Dec 2026; link audit #35 and #41; the model is
// src/shared/room-links.ts). Each link is one property in one note, and both ends show it:
//   a project's rooms (`rooms:`) on the project and on each room; a goal's projects (`projects:`) on the goal and on
//   each project; a trip's albums (`albums:`, or the album's own `trip:`) on the trip and on the album.
// Every name is a link of its own; the picker beside it is a separate control, so opening never starts a change.

import { useMemo, type ReactNode } from 'react';
import { isProjectProps } from '../../../../shared/project-file';
import { addLink, linkFor, type LinkedNote } from '../../../../shared/relation-links';
import { albumsOfTrip, goalsOfProject, projectsInRoom, projectsOfGoal, roomIdOf, roomsOfProject, tripOfAlbum, type PropNote } from '../../../../shared/room-links';
import { moduleInfo, moduleOn } from '../../../../shared/life-modules';
import { ProjectLink } from '../../components/LinkParts';
import * as A from '../../state/actions';
import { openModule, useModules } from '../../state/modules';
import { setProp } from '../../state/savedViews';
import { useApp } from '../../state/store';
import { packName } from './pack87';
import { openDetail } from './work/WorkShell';

const ROOM_IDS = ['house', 'business', 'family', 'vehicles', 'travel', 'career', 'goals', 'sites', 'systems', 'vendors', 'finance', 'health'];

function useNotes(): { projects: PropNote[]; goals: PropNote[]; trips: PropNote[]; albums: PropNote[]; all: LinkedNote[] } {
  const notes = useApp((s) => s.notes);
  return useMemo(() => {
    const as = (n: (typeof notes)[number]): PropNote => ({ path: n.path, title: n.title, props: n.props ?? {} });
    const typed = (t: string) => notes.filter((n) => String(n.props?.type ?? '').toLowerCase() === t).map(as);
    return {
      projects: notes.filter((n) => isProjectProps(n.props)).map(as),
      goals: typed('goal'),
      trips: typed('trip'),
      albums: typed('album'),
      all: notes.map((n) => ({ path: n.path, title: n.title })),
    };
  }, [notes]);
}

/** A labelled line of links with its add picker at the end. */
function LinkLine({ label, empty, children, pick }: { label: string; empty: string; children: ReactNode[]; pick?: ReactNode }) {
  return (
    <div className="rl31-line" role="group" aria-label={label}>
      <span className="rl31-k">{label}</span>
      <span className="rl31-v">
        {children.length ? children : <span className="rl31-none">{empty}</span>}
        {pick}
      </span>
    </div>
  );
}

/** A native picker: the choices not linked yet; choosing one writes the link. Keyboard reachable as any select. */
function Picker({ label, options, onPick }: { label: string; options: { value: string; label: string }[]; onPick(value: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  if (!canEdit || !options.length) return null;
  return (
    <select className="rl31-pick" aria-label={label} value="" onChange={(e) => e.target.value && onPick(e.target.value)}>
      <option value="">{label}…</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

const roomName = (id: string) => packName(id, moduleInfo(id)?.name ?? id);

/** On a room's page: the projects that belong to it, and a picker to add one. */
export function RoomProjects({ room }: { room: string }) {
  const { projects } = useNotes();
  const mine = projectsInRoom(projects, room);
  const name = roomName(room);
  const others = projects.filter((p) => !mine.includes(p));
  return (
    <LinkLine label={`Projects in ${name}`} empty="None yet" pick={<Picker label="Add a project" options={others.map((p) => ({ value: p.path, label: p.title }))} onPick={(path) => {
      const p = projects.find((x) => x.path === path);
      if (p) void setProp(path, 'rooms', addLink(p.props.rooms ?? null, name));
    }} />}>
      {mine.map((p) => <ProjectLink key={p.path} path={p.path} name={p.title} />)}
    </LinkLine>
  );
}

/** On a project's page: the rooms it belongs to and the goals that name it, each a link, with a picker for a room. */
export function ProjectRoomsGoals({ path }: { path: string }) {
  const { projects, goals } = useNotes();
  const switches = useModules();
  const me = projects.find((p) => p.path === path);
  if (!me) return null;
  const rooms = roomsOfProject(me.props);
  const mine = goalsOfProject(goals, path, projects);
  const free = ROOM_IDS.filter((id) => moduleOn(switches, id) && !rooms.includes(id));
  return (
    <div className="rl31">
      <LinkLine label="Rooms" empty="In no room" pick={<Picker label="Put it in a room" options={free.map((id) => ({ value: id, label: roomName(id) }))} onPick={(id) => void setProp(path, 'rooms', addLink(me.props.rooms ?? null, roomName(id)))} />}>
        {rooms.map((id) => <button key={id} type="button" className="rs31-link" onClick={() => openModule(id)}>{roomName(id)}</button>)}
      </LinkLine>
      {moduleOn(switches, 'goals') && (
        <LinkLine label="Goals" empty="No goal names it">
          {mine.map((g) => <button key={g.path} type="button" className="rs31-link" onClick={() => A.openPath(g.path)}>{g.title}</button>)}
        </LinkLine>
      )}
    </div>
  );
}

/** On a goal's page: the projects it names, each a link, with a picker. */
export function GoalProjects({ path }: { path: string }) {
  const { projects, goals, all } = useNotes();
  const me = goals.find((g) => g.path === path);
  if (!me) return null;
  const mine = projectsOfGoal(me, projects);
  return (
    <LinkLine label="Projects" empty="None named" pick={<Picker label="Add a project" options={projects.filter((p) => !mine.includes(p.path)).map((p) => ({ value: p.path, label: p.title }))} onPick={(p) => {
      const note = projects.find((x) => x.path === p);
      if (note) void setProp(path, 'projects', addLink(me.props.projects ?? null, linkFor(note, all), all));
    }} />}>
      {mine.map((p) => <ProjectLink key={p} path={p} name={projects.find((x) => x.path === p)?.title} />)}
    </LinkLine>
  );
}

/** On a trip's page: its albums (named by it or naming it), each a link, with a picker. */
export function TripAlbums({ path }: { path: string }) {
  const { trips, albums, all } = useNotes();
  const me = trips.find((t) => t.path === path);
  if (!me) return null;
  const mine = albumsOfTrip(me, albums, trips);
  return (
    <LinkLine label="Albums" empty="None yet" pick={<Picker label="Add an album" options={albums.filter((a) => !mine.includes(a)).map((a) => ({ value: a.path, label: a.title }))} onPick={(p) => {
      const note = albums.find((x) => x.path === p);
      if (note) void setProp(path, 'albums', addLink(me.props.albums ?? null, linkFor(note, all), all));
    }} />}>
      {mine.map((a) => <button key={a.path} type="button" className="rs31-link" onClick={() => openDetail('family', 'album', a.path)}>{a.title}</button>)}
    </LinkLine>
  );
}

/** On an album's page: the trip it belongs to, a link, with a picker to set it. */
export function AlbumTrip({ path }: { path: string }) {
  const { trips, albums, all } = useNotes();
  const me = albums.find((a) => a.path === path);
  if (!me) return null;
  const trip = tripOfAlbum(me, trips, albums);
  return (
    <LinkLine label="Trip" empty="No trip" pick={<Picker label={trip ? 'Change the trip' : 'Choose its trip'} options={trips.filter((t) => t !== trip).map((t) => ({ value: t.path, label: t.title }))} onPick={(p) => {
      const note = trips.find((x) => x.path === p);
      if (note) void setProp(path, 'trip', linkFor(note, all));
    }} />}>
      {trip ? [<button key={trip.path} type="button" className="rs31-link" onClick={() => openDetail('travel', 'trip', trip.path)}>{trip.title}</button>] : []}
    </LinkLine>
  );
}

export { roomIdOf };
