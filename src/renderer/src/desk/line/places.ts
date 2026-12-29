// Every page of the app that is always there, by the names it goes by.

import type { ViewType } from '../../state/workspace';

/** Every place, by its name and by what else people call it. Those in OPENERS have openers; the rest are commands. */
export const PLACES: readonly [id: string, name: string, ...called: string[]][] = [
  ['today', 'Today', 'home', 'my day'],
  ['inbox', 'Inbox'],
  ['tasks', 'Tasks', 'to do', 'todo list', 'todos'],
  ['notes', 'Notes', 'all notes', 'recent notes'],
  ['projects', 'Projects'],
  ['people', 'People', 'contacts', 'organisations', 'clients', 'crm'],
  ['meetings', 'Meetings'],
  ['graph', 'Map', 'graph'],
  ['ask', 'Ask AI', 'ask', 'ai', 'the ai', 'assistant', 'chat', 'ask my notes'],
  ['design', 'Design', 'design studio', 'brand', 'make a report', 'make slides', 'make a pdf'],
  ['arrange', 'Arrange', 'rearrange', 'reorder', 'move parts', 'split a note', 'turn into a project', 'restructure'],
  ['look', 'Look', 'looks', 'theme', 'themes', 'appearance', 'customise', 'customize', 'skins', 'change the colours'],
  ['abilities', 'Index', 'help', 'features', 'everything it can do'],
  ['settings', 'Settings', 'preferences', 'options'],
  ['search', 'Find', 'search', 'search everything', 'find in notes'],
  ['templates', 'Templates'],
  ['rules-page', 'Rules', 'automations'],
  ['bin', 'Recently deleted', 'bin', 'trash', 'deleted notes'],
  ['assets', 'Files and pictures', 'files', 'pictures', 'assets', 'attachments', 'images'],
  ['bookmarks', 'Bookmarks', 'favourites', 'favorites', 'pinned', 'starred'],
  ['highlights', 'Highlights'],
  ['reading-list', 'Reading list'],
  ['head', 'Empty your head', 'brain dump', 'everything on my mind', 'get it all out'],
  ['away', 'Going away', 'i am going on leave', 'holiday handover', 'who covers for me', 'time off'],
  ['ai-seen', 'What the AI has seen', 'what has the ai read', 'ai history', 'which notes did ai read', 'keep a note from ai'],
  ['will', 'A will for your notes', 'will', 'if i die', 'legacy', 'who gets my notes', 'emergency access', 'next of kin'],
  ['margins', 'Margins', 'margin notes', 'notes in the margin', 'annotations'],
  ['ahead', 'Ahead', 'plan my week', 'look ahead', 'the weeks ahead', 'coming weeks', 'capacity', 'will it fit'],
  ['timeline', 'Timeline', 'gantt', 'roadmap', 'schedule'],
  ['dashboards', 'Dashboards'],
  ['stickies', 'Sticky notes', 'stickies'],
  ['binder', 'Write as a book', 'binder'],
  ['private', 'Locked', 'private notes'],
  ['weekly-review', 'Weekly review', 'review my week'],
  ['changes', 'Changes'],
  ['rewind', 'Rewind', 'time machine', 'go back in time', 'another day', 'last week', 'history'],
  ['notices', 'Notices', 'notifications', 'alerts', 'needs attention'],
  ['weekly-tidy', 'Tidy up', 'broken links', 'duplicates', 'empty notes', 'clean up'],
  ['shared-spaces', 'Shared spaces'],
  ['gone-by', 'Gone by', 'stale notes', 'out of date', 'old notes', 'no longer true'],
  ['put-down-page', 'Put down', 'what you put down', 'pick up', 'where was i', 'what i was doing'],
  ['blocks', 'Blocks of your own', 'my blocks', 'custom blocks', 'widgets'],
  ['whats-new', 'New in 10', "what's new", 'whats new', 'new features'],
  ['scan-page', 'Scan a page'],
];
export const SHEET: Partial<Record<string, ViewType>> = { ask: 'ask', head: 'head', away: 'away', 'ai-seen': 'seen', will: 'will', margins: 'margins', design: 'design', arrange: 'arrange', look: 'look', abilities: 'index', search: 'find', templates: 'templates', 'rules-page': 'rules', bin: 'bin', bookmarks: 'bookmarks', highlights: 'highlights', 'reading-list': 'reading', timeline: 'timeline', dashboards: 'dashboards', stickies: 'stickies', binder: 'binder', 'weekly-review': 'review', changes: 'changes', 'weekly-tidy': 'tidy', 'shared-spaces': 'shared-spaces', 'scan-page': 'scan', 'gone-by': 'gone-by', rewind: 'rewind', 'put-down-page': 'put-down', blocks: 'blocks', 'whats-new': 'new', ahead: 'ahead' };
export const OPENERS = new Set(['today', 'inbox', 'tasks', 'notes', 'projects', 'people', 'meetings', 'graph']);
/** Commands that only open one of them, so the line doesn't offer the same page twice. */
export const SAME = new Set([...PLACES.map(([id]) => id), 'home', 'rules']);
