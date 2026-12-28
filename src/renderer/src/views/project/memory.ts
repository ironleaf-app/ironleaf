// The parts of a project's page by name: a link to one of its headings, or "Go to Key dates" on the line, lands there.

import { matchesHeading } from '../../../../shared/blocks';
import { HEADINGS, projectHeadingKind } from '../../../../shared/project-file';

export const PROJECT_TABS = [
  { id: 'overview', title: 'Overview' },
  { id: 'about', title: 'What it is about' },
  { id: 'whats-next', title: 'Next steps' },
  { id: 'waiting', title: 'Waiting on others' },
  { id: 'questions', title: 'Open questions' },
  { id: 'key-dates', title: 'Key dates' },
  { id: 'notes', title: 'Notes' },
  { id: 'files', title: 'Files' },
  { id: 'people', title: 'People' },
  { id: 'decisions', title: 'Decisions' },
  { id: 'risks', title: 'Risks' },
  { id: 'updates', title: 'Updates' },
  { id: 'money', title: 'Money' },
  { id: 'activity', title: 'What changed lately' },
];

/** A link may use the heading, its fragment or a name an older page had. */
const HEADING_TAB: Record<keyof typeof HEADINGS, string> = {
  summary: 'about', next: 'whats-next', dates: 'key-dates', people: 'people',
  risks: 'risks', decisions: 'decisions', updates: 'updates', documents: 'notes', notes: 'notes',
};

export function projectSectionForHeading(heading: string): string | undefined {
  const name = heading.trim().toLowerCase();
  const section = PROJECT_TABS.find((tab) => tab.id === name || matchesHeading(tab.title, name));
  if (section) return section.id;
  if (name === 'tasks' || name === 'your next') return 'whats-next';
  if (name === 'notes and files') return 'notes';
  const kind = projectHeadingKind(name.replaceAll('-', ' '))
    ?? (Object.keys(HEADINGS) as (keyof typeof HEADINGS)[]).find((id) => matchesHeading(HEADINGS[id], name));
  return kind ? HEADING_TAB[kind] : undefined;
}
