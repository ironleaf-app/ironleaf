// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from 'node:crypto';
import { teamNoteEvents, type TeamPerson } from '../../shared/team-people';
import { libraryKey } from '../library-state';
import { inSpace, type SpaceMount } from './space-paths';

export function teamActivity(root: string, mounts: SpaceMount[], people: ReadonlyMap<string, TeamPerson[]>, notes: Iterable<{ path: string; text: string }>) {
  const notices = new Map<string, { key: string; kind: string; title: string; body: string; path: string; line: number }>();
  const assigned = new Set<string>();
  for (const note of notes) {
    const mount = mounts.find((item) => inSpace(note.path, item.folder));
    const roster = mount && people.get(mount.team);
    const current = roster?.find((person) => person.me);
    if (!mount || !roster || !current) continue;
    for (const event of teamNoteEvents(note.text, roster)) {
      if (event.kind === 'team-task') assigned.add(mount.team);
      if (event.account !== current.accountId) continue;
      const digest = createHash('sha256').update(JSON.stringify([event.kind, event.identity])).digest('base64url');
      const key = `team:${libraryKey(root)}:${current.accountId}:${mount.id}:${note.path}:${digest}`;
      notices.set(key, {
        key, kind: event.kind, path: note.path, line: event.line,
        title: event.kind === 'team-task' ? 'A team task was assigned to you' : 'You were mentioned in a team note',
        body: note.path.split('/').at(-1)?.replace(/\.md$/i, '') ?? '',
      });
    }
  }
  return { notices: [...notices.values()], assigned };
}
