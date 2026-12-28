// What a list shows beside it for the row under the pointer or the keys. Most rows are a note, read as its first lines
// (Nearby.tsx). A row that is a thing of its own, a project or a person, shows how that thing stands instead: its
// figures and what is next, with what can be changed there. The first that fits is shown.

import type { ReactNode } from 'react';
import { CLIENT_TYPE } from '../../../shared/client-practice';
import { isMeetingNote } from '../../../shared/meetings';
import { isRecordProps } from '../../../shared/module-records';
import { isProjectProps } from '../../../shared/project-file';
import type { NoteMeta } from '../../../shared/types';
import { typeOfTab } from '../state/noteTypes';
import type { TabState } from '../state/workspace';
import { setGlance } from './glance';
import { NearClient } from './sheets/clients/Near';
import { NearMark } from './sheets/highlights/Near';
import { NearNote } from './sheets/library/Near';
import { NearMeeting } from './sheets/meetings/Near';
import { NearRecord } from './sheets/packs/Near';
import { NearPerson } from './sheets/people/Near';
import { lookedFor } from './sheets/people/known';
import { NearProject } from './sheets/projects/Near';
import { NearTask } from './sheets/tasks/Near';

export interface LookedAt {
  tab: TabState;
  note: NoteMeta;
  /** The line of the note the row stands on, for a row that is a line: a task, a decision. */
  line?: number;
}

const ofClients = (tab: TabState) => typeOfTab(tab) === CLIENT_TYPE;

export const LOOKS: { fits(at: LookedAt): boolean; show(at: LookedAt): ReactNode; /** Its own name at the top, instead of the note's. */ named?: boolean }[] = [
  { fits: ({ note, line }) => line === undefined && isProjectProps(note.props), show: ({ note }) => <NearProject path={note.path} /> },
  { fits: ({ note, line }) => line === undefined && isMeetingNote(note.path, note.props), show: ({ note }) => <NearMeeting path={note.path} /> },
  { fits: ({ tab, line }) => ofClients(tab) && line === undefined, show: ({ note }) => <NearClient path={note.path} />, named: true },
  { fits: ({ tab, line }) => (tab.type === 'tasks' || ofClients(tab)) && line !== undefined, show: ({ tab, note, line }) => <NearTask path={note.path} line={line!} onShow={(at) => setGlance(tab.id, at)} />, named: true },
  { fits: ({ tab }) => tab.type === 'people', show: ({ note, line }) => <NearPerson at={lookedFor(note.path, line)} />, named: true },
  { fits: ({ note, line }) => line === undefined && isRecordProps(note.props), show: ({ note }) => <NearRecord key={note.path} note={note} /> },
  { fits: ({ tab, line }) => line === undefined && ['type', 'tag', 'bookmarks'].includes(tab.type), show: ({ note }) => <NearNote path={note.path} /> },
  { fits: ({ tab }) => tab.type === 'highlights', show: ({ tab }) => <NearMark tab={tab.id} />, named: true },
];
