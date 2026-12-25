// What the Vault can do (8.8, 31 Oct 2026: rival notes apps): the one registry of every ability, grouped, each in one
// plain line with a "Show me" target that opens the real place or does the first step. The Vault's page
// (views/AbilitiesPage.tsx), the website's features page (docs/abilities.json, written by tools/export-abilities.mjs
// from this file) and the tests all read this one source. Pure: no files, no window. A target is a command
// (state/commands.ts), a page (state/workspace.ts ViewType, Settings sections by path), or a pack (life-modules.ts,
// with an optional part). The guard (tests/abilities-88.test.mjs) fails if a command or a page is added without an
// entry here or an explicit mark in NON_FEATURE_COMMANDS / NON_FEATURE_PAGES.

import { LIFE_MODULES } from './life-modules';

export type AbilityGroupId =
  | 'write' | 'organise' | 'views' | 'projects' | 'meetings' | 'packs' | 'find' | 'capture' | 'private' | 'spark';

export interface AbilityGroup {
  id: AbilityGroupId;
  title: string;
  /** One plain line under the group name. */
  words: string;
}

export const ABILITY_GROUPS: AbilityGroup[] = [
  { id: 'write', title: 'Write', words: 'Notes, docs, drawings and everything inside them.' },
  { id: 'organise', title: 'Organise', words: 'Folders, tags, links and canvases that keep it tidy.' },
  { id: 'views', title: 'Views and databases', words: 'Tables, boards, calendars and cards over your notes.' },
  { id: 'projects', title: 'Projects and tasks', words: 'Projects, their dates, and every tick box.' },
  { id: 'meetings', title: 'Meetings', words: 'Notes, recordings, series and prep packs.' },
  { id: 'packs', title: 'Packs', words: 'Optional life areas, each switched on when you need it.' },
  { id: 'find', title: 'Find and ask', words: 'Search, the map, research notebooks and the assistant.' },
  { id: 'capture', title: 'Capture and import', words: 'Quick notes in, and other apps out of your way.' },
  { id: 'private', title: 'Private and safe', words: 'Locked notes, secrets, versions and backups.' },
  { id: 'spark', title: 'AI and other apps', words: 'Your AI connections, agents, plugins and exports.' },
];

export type AbilityTarget =
  /** Run a command (its id in state/commands.ts). */
  | { kind: 'command'; command: string }
  /** Open a page (a ViewType; Settings takes its section as the path). */
  | { kind: 'page'; page: string; path?: string }
  /** Open a pack (life-modules.ts; a switched off pack opens Settings so it can be switched on). */
  | { kind: 'pack'; pack: string; part?: string };

export interface Ability {
  id: string;
  group: AbilityGroupId;
  title: string;
  /** One plain line: what it does. */
  words: string;
  target: AbilityTarget;
}

const cmd = (command: string): AbilityTarget => ({ kind: 'command', command });
const page = (pageName: string, path?: string): AbilityTarget => ({ kind: 'page', page: pageName, path });
const pack = (packId: string, part?: string): AbilityTarget => ({ kind: 'pack', pack: packId, part });

// Every ability but the packs (the packs are generated from LIFE_MODULES below, so the registry always lists the
// eighteen the app has, with the same names).
const ABILITIES_HEAD: Ability[] = [
  // Write
  { id: 'notes', group: 'write', title: 'Notes', words: 'Plain Markdown notes with links, pictures and files.', target: cmd('new-note') },
  { id: 'pages-under', group: 'write', title: 'Pages under a page', words: 'Keep the pages that belong to one page under it, as deep as you like.', target: cmd('new-page-under') },
  { id: 'daily-notes', group: 'write', title: 'Daily notes', words: 'One note per day, today’s a key away.', target: cmd('daily') },
  // 3.1 (9 Dec 2026): week, month and year notes beside the day's.
  { id: 'week-notes', group: 'write', title: 'Week notes', words: 'One note per week to plan in, linked to its days.', target: cmd('week-note') },
  { id: 'month-notes', group: 'write', title: 'Month notes', words: 'One note per month for goals and looking back.', target: cmd('month-note') },
  { id: 'year-notes', group: 'write', title: 'Year notes', words: 'One note per year for themes and the big picture.', target: cmd('year-note') },
  { id: 'note-templates', group: 'write', title: 'Note templates', words: 'Meetings, updates and today’s note, pre-shaped.', target: cmd('templates') },
  { id: 'note-types', group: 'write', title: 'Note types', words: 'Notes, people, meetings, ideas and docs, each with its fields.', target: cmd('open-note-type') },
  { id: 'docs', group: 'write', title: 'Docs', words: 'How something is set up and run, step by step.', target: cmd('new-doc') },
  { id: 'tables', group: 'write', title: 'Tables in notes', words: 'Tables you edit cell by cell, with rows and columns that move.', target: cmd('table') },
  { id: 'callouts', group: 'write', title: 'Callouts and quotes', words: 'Tinted panels for warnings and tips, quotes for feedback.', target: cmd('callout') },
  { id: 'maths', group: 'write', title: 'Maths (LaTeX)', words: 'Maths blocks that typeset themselves as you type.', target: cmd('math-block') },
  { id: 'diagrams', group: 'write', title: 'Diagrams (Mermaid)', words: 'Flowcharts and diagrams from a few typed lines.', target: cmd('insert-mermaid') },
  { id: 'code', group: 'write', title: 'Code blocks', words: 'Code with highlighting, fenced and copyable.', target: cmd('code-block') },
  { id: 'footnotes', group: 'write', title: 'Footnotes', words: 'Asides that gather at the foot of the note.', target: cmd('footnote') },
  { id: 'drawings', group: 'write', title: 'Drawings', words: 'Freehand, shapes, arrows and labels on a free page.', target: cmd('new-drawing') },
  { id: 'pdf-read', group: 'write', title: 'Read and highlight PDFs', words: 'Pages, zoom and find in the document; highlights and clips kept in a note beside the PDF.', target: cmd('open-pdf') },
  { id: 'embeds', group: 'write', title: 'Embeds', words: 'See another note, block or picture inside this one.', target: cmd('insert-asset') },
  { id: 'block-refs', group: 'write', title: 'Block references', words: 'Link to a heading or a block inside any note.', target: cmd('link') },
  { id: 'synced-blocks', group: 'write', title: 'Synced blocks', words: 'One block shown in several notes, changed everywhere at once.', target: cmd('synced-block') },
  // 3.1 wave A (listed in polish 2, 9 Dec 2026)
  { id: 'outline-mode', group: 'write', title: 'Outline mode', words: 'Every bullet a block: move it with what is under it, fold it, zoom in to it.', target: cmd('outline-mode') },
  { id: 'comments', group: 'write', title: 'Comments and mentions', words: 'Comment on words in a note, reply, resolve, and @name a person.', target: cmd('comment-add') },
  { id: 'write-in-place', group: 'write', title: 'Writing help in place', words: 'Rewrite, shorten, expand, fix or translate the words you select, and keep or undo it.', target: cmd('write-rewrite') },
  { id: 'mind-map', group: 'write', title: 'Mind map', words: 'See a note’s headings and bullets as a map, and change them there.', target: cmd('mind-map') },
  { id: 'media-embeds', group: 'write', title: 'Video and audio with time stamps', words: 'Play a video or recording inside a note; time stamps play from their moment.', target: cmd('media-timestamp') },
  { id: 'citations', group: 'write', title: 'Citations', words: 'Cite your sources as you write, and a bibliography that keeps up.', target: cmd('cite') },
  { id: 'page-columns', group: 'write', title: 'Columns on a page', words: 'Lay blocks side by side, two to four across.', target: cmd('new-note') },
  // Organise
  { id: 'folders', group: 'organise', title: 'Folders and files', words: 'Notes in folders, nested as deep as you like.', target: cmd('files') },
  { id: 'tags', group: 'organise', title: 'Tags', words: 'Tag notes, then rename, merge or retire tags in one place.', target: cmd('tags') },
  { id: 'areas', group: 'organise', title: 'Areas of life', words: 'Work, home and the rest, each with its folders.', target: cmd('areas') },
  { id: 'fold-area', group: 'organise', title: 'Move an area into another', words: 'Fold one area into another, every file and link moved, with one Undo after.', target: cmd('fold-area') },
  { id: 'people-page', group: 'organise', title: 'People and organisations', words: 'Everyone you know: what each of you owes, when you last met and when you usually would. One key for “Spoke today”.', target: cmd('people') },
  { id: 'canvases', group: 'organise', title: 'Canvases', words: 'Lay notes and ideas out on a free canvas.', target: cmd('new-canvas') },
  { id: 'whiteboards', group: 'organise', title: 'Canvas templates', words: 'Start from a workshop, a diagram or a plan, as on a whiteboard: sticky notes, shapes, frames, dot votes and a timer. Present it, or save it as PNG, SVG or PDF.', target: cmd('new-whiteboard') },
  { id: 'relations', group: 'organise', title: 'Relations between notes', words: 'The open note on the Map, with what it is linked to.', target: cmd('local-graph') },
  { id: 'backlinks', group: 'organise', title: 'Backlinks', words: 'Every note that links here, listed beside it.', target: cmd('backlinks') },
  { id: 'bookmarks-page', group: 'organise', title: 'Bookmarks', words: 'Pin notes, folders and searches where you can reach them.', target: cmd('bookmarks') },
  { id: 'assets-page', group: 'organise', title: 'Files and pictures', words: 'Logos, pictures and files, kept once: where each is used, and which are used nowhere.', target: cmd('assets') },
  { id: 'starters', group: 'organise', title: 'Starter templates', words: 'A CRM, habits, reading and seven more, each in one click.', target: cmd('starter-template') },
  { id: 'business-setups', group: 'organise', title: 'Set up for a business', words: 'Start with ready-made folders, templates, boards and checklists for your kind of business, with one Undo after.', target: cmd('business-setup') },
  { id: 'client-practice', group: 'organise', title: 'Run an accounting practice', words: 'A page for each client: what is due and when, the papers you’re waiting on and a polite request to copy. Tick a date off where it stands. The assistant gets you ready for each client.', target: cmd('open-clients') },
  { id: 'client-get-ready', group: 'organise', title: 'Get ready for a client', words: 'The assistant sums up a client before a meeting or call: their page, open items, documents still to come, recent meetings and next deadlines.', target: cmd('get-ready-client') },
  { id: 'start-team', group: 'organise', title: 'Work as a team', words: 'Invite people by email, share encrypted spaces next to your own notes, and edit the same note together.', target: cmd('start-team') },
  { id: 'join-team', group: 'organise', title: 'Join a team', words: 'Paste the invite link a colleague sent you and the spaces they share appear beside your notes.', target: cmd('join-team') },
  { id: 'weekly-tidy', group: 'organise', title: 'Tidy up', words: 'One tidy list a week. Duplicates merged, broken links fixed, empty notes taken out, each with Undo.', target: cmd('weekly-tidy') },
  // Views and databases
  { id: 'dashboard-library', group: 'views', title: 'Dashboards', words: 'Find a saved dashboard and reopen its canvas.', target: cmd('dashboards') },
  { id: 'dashboard-builder', group: 'views', title: 'Build a dashboard', words: 'Compose live widget dashboards for tasks, projects, budgets and notes, with filters, drill-downs and full-screen show mode.', target: cmd('build-dashboard') },
  { id: 'tables-view', group: 'views', title: 'Table views', words: 'Notes as a table by their properties, with sums.', target: cmd('new-view') },
  { id: 'boards-view', group: 'views', title: 'Board views', words: 'Drag notes between columns; the note keeps the move.', target: cmd('new-view-board') },
  { id: 'kanban-boards', group: 'views', title: 'Kanban boards', words: 'Move notes across columns and swimlanes, set column limits, filter cards and save presets.', target: cmd('new-board') },
  { id: 'calendars-view', group: 'views', title: 'Calendar views', words: 'Notes on a month grid by the day they hold.', target: cmd('new-view-calendar') },
  { id: 'cards-view', group: 'views', title: 'Cards and lists', words: 'The same notes as cards or a plain list.', target: cmd('new-view-cards') },
  { id: 'formulas', group: 'views', title: 'Formulas in views', words: 'New columns worked out from other properties.', target: cmd('new-view') },
  { id: 'rollups', group: 'views', title: 'Rollups in views', words: 'Totals across linked records, such as a project’s hours.', target: cmd('new-view') },
  { id: 'view-forms', group: 'views', title: 'Forms from views', words: 'A form from a view’s fields, each answer a new record.', target: cmd('new-view') },
  { id: 'saved-views', group: 'views', title: 'Saved views', words: 'Define text, number, date, checkbox and linked-record fields from New property. Each view is a file you own and can embed in a note or canvas.', target: cmd('open-views-folder') },
  { id: 'records-views', group: 'views', title: 'Views across projects', words: 'Build your own tables, boards, timelines and charts.', target: cmd('records-new') },
  { id: 'all-actions', group: 'views', title: 'Every action', words: 'All actions across projects, in one view.', target: cmd('records-actions') },
  { id: 'all-meetings-view', group: 'views', title: 'Every meeting', words: 'All meetings across projects, in one view.', target: cmd('records-meetings') },
  { id: 'people-across', group: 'views', title: 'Everyone across projects', words: 'All people across projects, in one view.', target: cmd('records-people') },
  { id: 'all-files', group: 'views', title: 'Every file', words: 'All files by what each is for, in one view.', target: cmd('records-files') },
  // Projects and tasks
  { id: 'projects-home', group: 'projects', title: 'Projects', words: 'Every project at a glance: how far along, whether that is on pace, what is next and who has it. As a list, a board, cards or over time.', target: cmd('projects') },
  { id: 'new-project', group: 'projects', title: 'New projects from shapes', words: 'Start from a shape with steps, dates and risks ready.', target: cmd('new-project') },
  { id: 'tasks-page', group: 'projects', title: 'Tasks', words: 'Every tick box in your notes, over the next fortnight, by person, by project or on a board. Tick it, move its day or hand it on where it stands.', target: cmd('tasks') },
  { id: 'today-page', group: 'projects', title: 'Today', words: 'The day hour by hour, what is late, what is due, and how every project is going.', target: cmd('today') },
  { id: 'notices', group: 'projects', title: 'Notices', words: 'What is late, due or running out across your notes and packs, the pressing first. Tick, put off or clear each one there.', target: cmd('notices') },
  { id: 'plan-my-day', group: 'projects', title: 'Plan my day', words: 'Pick today’s tasks, give each a rough length, and see if the day fits.', target: cmd('plan-my-day') },
  { id: 'shut-down', group: 'projects', title: 'Finish the day', words: 'Close it off: tick what got done and move the rest to tomorrow.', target: cmd('shut-down') },
  { id: 'find-tasks', group: 'projects', title: 'Find tasks in any note', words: 'The jobs in a note, a selection or pasted text, checked by you before they are added.', target: cmd('find-tasks-paste') },
  { id: 'project-timeline', group: 'projects', title: 'Project timelines', words: 'Every project’s dates on one line, dragged to move, with clashes called out.', target: cmd('timeline') },
  { id: 'week-review', group: 'projects', title: 'Weekly review', words: 'What was finished, what slipped and who to chase. Put it right, then set up next week.', target: cmd('weekly-review') },
  { id: 'workspace', group: 'projects', title: 'Project workspaces', words: 'A project’s actions, files, people and notes as views.', target: cmd('project-workspace') },
  { id: 'portfolio', group: 'projects', title: 'Portfolio board', words: 'Every project on one canvas.', target: cmd('portfolio-board') },
  { id: 'project-canvas', group: 'projects', title: 'Projects as canvases', words: 'A project’s pieces laid out to move by hand.', target: cmd('project-canvas') },
  // Meetings
  { id: 'meetings-page', group: 'meetings', title: 'Meetings', words: 'What is coming, what was agreed and is still open, and what was decided. As a list, a week or a month.', target: cmd('meetings') },
  { id: 'new-meeting', group: 'meetings', title: 'Meeting notes', words: 'Agenda, notes, decisions and actions, kept together.', target: cmd('new-meeting') },
  { id: 'record', group: 'meetings', title: 'Record meetings', words: 'Record from the note, with transcripts brought in. Voices are told apart as Speaker 1, Speaker 2 and so on, named once each.', target: cmd('record-meeting') },
  { id: 'series', group: 'meetings', title: 'Meeting series', words: 'Meetings that come round, each started from the last.', target: pack('meetings', 'series') },
  { id: 'prep', group: 'meetings', title: 'Prep packs', words: 'Before a meeting, what is open with the people coming.', target: pack('meetings', 'prep') },
  { id: 'event-to-note', group: 'meetings', title: 'Turn events into meeting notes', words: 'Any event becomes a meeting note with one click.', target: cmd('meetings') },
  // Find and ask
  { id: 'search-notes', group: 'find', title: 'Search everything', words: 'Inside notes too, with filters for kind and day.', target: cmd('search') },
  { id: 'replace-all', group: 'find', title: 'Find and replace in all notes', words: 'Every change shown first, ticked one by one, and one Undo.', target: cmd('replace-all') },
  { id: 'picture-words', group: 'find', title: 'Find words in pictures and PDFs', words: 'Photos of receipts, scanned pages and PDFs are read and searched, down to the page and the line.', target: cmd('ocr-settings') },
  { id: 'jump', group: 'find', title: 'Jump to any note', words: 'Find a note by its name, or start a new one.', target: cmd('switcher') },
  { id: 'graph-page', group: 'find', title: 'Map', words: 'Every note and how they link, drawn as one map: coloured by area or kind, with the way from one note to another.', target: cmd('graph') },
  { id: 'ask-help', group: 'find', title: 'Ask the assistant', words: 'Ask in plain words, with sources for every claim.', target: cmd('ask') },
  { id: 'chat-notes', group: 'find', title: 'Chat with notes', words: 'A longer talk with the vault beside you.', target: cmd('chat') },
  { id: 'notebooks', group: 'find', title: 'Research Notebook', words: 'Ask a whole folder with AI, with cited answers, study guides and audio briefings.', target: cmd('notebook') },
  { id: 'flashcards', group: 'find', title: 'Flashcards', words: 'Cards from a Research Notebook, back for review when due.', target: cmd('notebook') },
  { id: 'related', group: 'find', title: 'Related notes', words: 'Notes like this one, suggested beside it.', target: cmd('related-notes') },
  { id: 'autolink', group: 'find', title: 'Suggested links', words: 'Links this note should probably make.', target: cmd('autolink') },
  { id: 'outline', group: 'find', title: 'Headings', words: 'A long note’s headings, down its edge, to jump between.', target: cmd('outline') },
  // Capture and import
  { id: 'quick', group: 'capture', title: 'Quick capture', words: 'A note from anywhere, filed later from the Inbox.', target: cmd('quick-capture') },
  { id: 'capture-to', group: 'capture', title: 'Capture to a project', words: 'Straight into a project’s log, the Inbox or a note.', target: cmd('capture-to') },
  { id: 'inbox-page', group: 'capture', title: 'Inbox', words: 'What you caught, each with the place it most likely goes. Put one there with a key, or all of them at once.', target: cmd('inbox') },
  // 4.0: Outlook mail into a client's folder, as an email note with its attachments.
  { id: 'mail-to-file', group: 'capture', title: 'An email into a client’s file', words: 'Find an Outlook email and save it, attachments too, in the client’s folder.', target: cmd('mail-to-file') },
  { id: 'dictate', group: 'capture', title: 'Dictation', words: 'Speak and the words land where the cursor is.', target: cmd('dictate') },
  { id: 'read-aloud', group: 'capture', title: 'Read aloud', words: 'A note, or the words you select, read out in a natural voice (or this PC’s own).', target: cmd('read-aloud') },
  /* wave C */
  { id: 'voice-note', group: 'capture', title: 'Voice notes', words: 'Record while you type; each line marks its moment to play back.', target: cmd('voice-note') },
  { id: 'pop-out', group: 'write', title: 'Pop-out windows', words: 'Any note or page in its own window, back after a restart.', target: cmd('pop-out') },
  /* end wave C */
  { id: 'import-apps', group: 'capture', title: 'Import from other apps', words: 'Exports from popular note, outliner and read-later apps, with a repeat import that makes no copies.', target: cmd('import') },
  { id: 'import-csv', group: 'capture', title: 'Import spreadsheets', words: 'Each row a note, with a table of them.', target: cmd('import-csv') },
  { id: 'open-pc-file', group: 'capture', title: 'Open files from the PC', words: 'Markdown files from anywhere, opened where they sit.', target: cmd('open-file') },
  /* wave D */
  { id: 'book-highlights', group: 'capture', title: 'Book highlights', words: 'A Kindle’s or Kobo reader’s highlights and notes, one note per book; again adds only new ones.', target: cmd('book-highlights') },
  { id: 'highlights-library', group: 'find', title: 'Highlights library', words: 'Every highlight from notes, PDFs, books and web pages, by colour, place and tag.', target: cmd('highlights') },
  { id: 'notebook-binder', group: 'write', title: 'Write as a book', words: 'A folder of notes as a book: chapters and pages in the order you put them.', target: cmd('binder') },
  { id: 'sticky-notes', group: 'write', title: 'Sticky notes', words: 'Quick coloured sticky notes you can pop out into a floating window or turn into tasks and full notes.', target: cmd('stickies') },
  { id: 'rules-automations', group: 'projects', title: 'Rules and automations', words: 'When-then automations across tasks, new notes, property changes, meetings, filed emails and scans, with one-click Undo.', target: cmd('rules-page') },
  { id: 'reading-list', group: 'capture', title: 'Reading list', words: 'Pages to read later and new ones from sites you follow, in a clean reader, with how much you have read.', target: cmd('reading-list') },
  { id: 'follow-feeds', group: 'capture', title: 'Follow sites', words: 'A site’s new posts land in your reading list every couple of hours.', target: cmd('follow-feed') },
  { id: 'sketch-in-notes', group: 'write', title: 'Sketches in notes', words: 'A drawing inside any note, shown in place; draw with a pen’s pressure beside it.', target: cmd('insert-sketch') },
  { id: 'scanner', group: 'capture', title: 'Scan a page', words: 'Square up a photo of a page and file it as a PDF or picture.', target: cmd('scan-page') },
  /* end wave D */
  // Private and safe
  { id: 'private-notes', group: 'private', title: 'Private notes', words: 'Encrypted notes only this vault opens.', target: cmd('private') },
  { id: 'lock', group: 'private', title: 'Lock private notes', words: 'One click locks them until you return.', target: cmd('private-lock') },
  { id: 'secrets-page', group: 'private', title: 'Secrets', words: 'Keys and passwords in a locked store, never in notes.', target: cmd('secrets') },
  { id: 'secrets-scan', group: 'private', title: 'Find secrets in notes', words: 'Secrets pasted by accident, found and moved to safety.', target: cmd('secrets-scan') },
  { id: 'audit', group: 'private', title: 'Audit trail', words: 'Who read what, and when.', target: cmd('secrets-activity') },
  { id: 'privacy-levels', group: 'private', title: 'Privacy levels', words: 'Who reads each level: you, the helper, or an agent.', target: cmd('privacy-settings') },
  { id: 'versions', group: 'private', title: 'Earlier versions', words: 'Bring back how any note used to read.', target: cmd('recovery') },
  { id: 'bin-page', group: 'private', title: 'Recently deleted', words: 'Thirty days to change your mind. What comes back is named again in the notes that named it.', target: cmd('bin') },
  { id: 'backups', group: 'private', title: 'Backups and sync', words: 'Copies kept safe, and folders kept in step.', target: page('settings', 'backups') },
  { id: 'export-everything', group: 'private', title: 'Export everything', words: 'Every note, file and table in one zip you keep: no lock-in.', target: cmd('export-everything') },
  // AI and other apps
  { id: 'agents-page', group: 'spark', title: 'Agents', words: 'Your agents, what each may do, and what they ask.', target: cmd('ai-agents') },
  { id: 'locked', group: 'private', title: 'Keep private notes and secrets locked', words: 'One locked place on this PC: unlock once and both open. Nothing else reads them.', target: page('locked') },
  { id: 'shared-spaces', group: 'organise', title: 'Share a space with your household or team', words: 'A space you share with the people you choose: today’s shared dates, open tasks and who owes what, kept in one folder the bot looks after. Everything else stays private.', target: cmd('shared-spaces') },
  { id: 'change-sets', group: 'spark', title: 'Review changes waiting for you', words: 'Several edits the side chat or an agent proposed, waiting as one set: see each before and after, accept or reject.', target: cmd('changes') },
  { id: 'other-ai-apps', group: 'spark', title: 'Use the Vault from other AI apps', words: 'Claude Code, Claude Desktop, Cursor and VS Code read your notes, or change them with Undo, as far as you allow.', target: page('settings', 'agents') },
  { id: 'plugins', group: 'spark', title: 'Plugins', words: 'Small add-ons with a command and a Home card each, off until you switch them on.', target: page('settings', 'plugins') },
  { id: 'export-pdf', group: 'spark', title: 'Export to PDF', words: 'A note laid out as pages, saved where you say.', target: cmd('export-pdf') },
  { id: 'design-note', group: 'spark', title: 'Design', words: 'A note made into a report, one-pager, proposal, handout, poster or slides in your own brand, written to fit by your AI and checked page by page.', target: cmd('design') },
  { id: 'present', group: 'spark', title: 'Present as slides', words: 'A note as slides, straight from the page.', target: cmd('present') },
  { id: 'publish-site', group: 'spark', title: 'Publish as a website', words: 'Chosen pages as a finished site, in a folder or on your own host.', target: cmd('publish') },
  /* wave B */
  { id: 'journal', group: 'write', title: 'Journal with a prompt a day', words: 'A rotating prompt for the day note, a writing streak and a year of days as a heatmap. Kept on this PC.', target: cmd('journal') },
  /* end wave B */
  /* wave B2 */
  { id: 'look', group: 'organise', title: 'Your own look', words: 'Twelve looks to start from, by day and by night, then your own colours, letters, corners and space. Keep it, or give it to someone as a file.', target: cmd('look') },
  { id: 'query-blocks', group: 'organise', title: 'Query blocks', words: 'A live table, list, board or calendar of notes, tasks or typed lines inside any note, from a few plain rules.', target: cmd('insert-query') },
  { id: 'typed-lines', group: 'write', title: 'Typed lines', words: 'Any line can be a small record: “idea:: a herb shelf [cost:: 40]”, listed by query blocks across your notes.', target: cmd('insert-typed-line') },
  { id: 'ai-fields', group: 'spark', title: 'AI fields', words: 'A query column your AI fills from each note, like a 12-word summary or a category, only when you press Fill. Kept in the note.', target: cmd('insert-ai-field') },
  { id: 'buttons', group: 'organise', title: 'Buttons in notes', words: 'A button in a note that runs a command, starts a note from a template or adds a task.', target: cmd('insert-button') },
  { id: 'templates-gallery', group: 'write', title: 'Templates gallery', words: 'Every starting point with a picture of what it makes, and packs of templates to share or bring in.', target: cmd('templates-gallery') },
  /* end wave B2 */
];

/** One line per pack for the Packs group (the registry's own words; the packs' pages say the rest). */
const PACK_WORDS: Record<string, string> = {
  health: 'Training, sleep, food, habits and check-ins.',
  family: 'Who is where, milestones, rewards and albums.',
  finance: 'Bills, spending, accounts and budgets.',
  documents: 'Passports, licences and policies, each found fast.',
  house: 'Appliances, upkeep and warranty reminders.',
  vehicles: 'Cars with fuel, servicing and rego reminders.',
  career: 'Applications, interviews and follow-ups.',
  travel: 'Trips with bookings, budgets and reminders.',
  meetings: 'Agenda, notes, decisions and actions, kept together.',
  weekly: 'A short update each week, due when you say.',
  sites: 'Sites with rooms, devices and patch points.',
  vendors: 'Suppliers with quotes, orders and contracts.',
  business: 'Customers, campaigns, posts and support.',
  systems: 'Machines and services with runbooks and checks.',
  goals: 'Goals with habits, milestones and reviews.',
  lists: 'Shopping and other lists, on Today while open.',
  publications: 'Books and papers from draft to release.',
};

const PACK_ABILITIES: Ability[] = LIFE_MODULES.map((m) => ({
  id: `pack-${m.id}`,
  group: 'packs',
  title: m.name,
  words: PACK_WORDS[m.id] ?? m.name,
  target: pack(m.id),
}));

export const ABILITIES: Ability[] = [...ABILITIES_HEAD, ...PACK_ABILITIES];

/** The registry as the website's features page reads it (tools/export-abilities.mjs writes docs/abilities.json). */
export function abilitiesJson(): { groups: AbilityGroup[]; abilities: { id: string; group: AbilityGroupId; title: string; words: string }[] } {
  return { groups: ABILITY_GROUPS, abilities: ABILITIES.map((a) => ({ id: a.id, group: a.group, title: a.title, words: a.words })) };
}

const wordsOf = (a: Ability): string => {
  const group = ABILITY_GROUPS.find((g) => g.id === a.group)?.title ?? a.group;
  return `${a.title} ${a.words} ${group}`.toLowerCase();
};

/** The abilities matching plain words (every word must appear in the title, line or group). */
export function searchAbilities(query: string): Ability[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...ABILITIES];
  return ABILITIES.filter((a) => {
    const hay = wordsOf(a);
    return words.every((w) => hay.includes(w));
  });
}

// ── The guard: commands and pages that are deliberately not abilities ────────────────────────────────────────────
// Window chrome (tabs, panes, panels, keys, zoom), single-keystroke formatting, per-note upkeep (rename, move, merge)
// and the pack tours: all reached through the commands palette or where they are used, none of them a Vault ability
// the page needs to list. A command or page added later belongs here or in ABILITIES; the test fails otherwise.

/** Command ids (state/commands.ts, state/captureFlows.ts) that are not Vault abilities. */
export const NON_FEATURE_COMMANDS: string[] = [
  // The registry's own opener (More, the palette, Settings, Home): the page lists abilities, not itself.
  'abilities',
  // Window chrome
  'palette', 'home', 'settings', 'hotkeys', 'theme', 'zoom-in', 'zoom-out', 'zoom-reset', 'reveal-library', 'open-folder',
  // About and updates (components/about): the app's own version and updates, not a feature of your notes.
  'check-updates', 'whats-new', 'about-ironleaf', 'account-sign-in', 'account-plan',
  // Find assistant work (test version): reached from here and Settings › AI.
  'assistant-work',
  'new-tab', 'close-tab', 'reopen-tab', 'close-others', 'next-tab', 'prev-tab', 'split-right', 'pin-tab',
  /* wave C */ 'voice-mark', /* end wave C */
  'back', 'forward', 'toggle-left', 'new-chat',
  'toggle-mode', 'toggle-source', 'focus-writing', 'save', 'bookmark-search',
  // Single-keystroke writing (the Notes ability covers writing itself)
  'bold', 'italic', 'strike', 'highlight', 'inline-code', 'comment', 'task', 'format-bar',
  'heading-1', 'heading-2', 'heading-3', 'heading-4', 'heading-5', 'heading-6',
  'paragraph', 'bullets', 'numbers', 'quote', 'divider', 'date', 'time',
  'fold-all', 'unfold-all', 'cursor-above', 'cursor-below', 'move-line-up', 'move-line-down', 'copy-line-up',
  'copy-line-down', 'delete-line', 'select-line', 'find', 'replace', 'close-find',
  'table-row-below', 'table-row-above', 'table-col-right', 'table-col-left',
  'table-delete-row', 'table-delete-col', 'table-align-left', 'table-align-center', 'table-align-right', 'table-format',
  'suggestion-next', 'suggestion-prev', 'suggestion-keep', 'suggestion-discard',
  // Per-note upkeep (used where the note is)
  'rename', 'move', 'duplicate', 'delete', 'bookmark', 'reveal-explorer', 'reveal-system', 'open-default', 'copy-path',
  'merge', 'extract', 'add-property', 'history', 'insert-template', 'save-as-template',
  // Shortcuts to abilities listed above (the palette still runs each one)
  'open-team', 'new-note-tab', 'new-plain-note', 'new-person', 'new-resource', 'new-idea', 'new-note-from-template',
  'new-folder', 'random', 'unique-note', 'notes', 'brand-kit',
  'doc-canvas', 'doc-canvas-update', 'project-to-doc', 'doc-to-project',
  'capture-flow-1', 'capture-flow-2', 'capture-flow-3', 'capture-flow-4', 'capture-flow-5',
  'files-move-attachments',
  // Design for the open note (the Design entry covers it)
  'design-note',
  // Find tasks on the open note (the Find tasks entry covers it with pasted text)
  'find-tasks',
  // A helper of an ability above (the Synced blocks entry covers it; the palette still runs it on a selection)
  'make-synced-block',
  // The area move's Undo (the Move an area entry covers it; it rides on the message after the move)
  'fold-area-undo',
  // The guided tours (each pack's page offers its own)
  'tour-pack', 'tour-finance', 'tour-documents', 'tour-business', 'tour-vendors', 'tour-systems', 'tour-sites',
  'tour-publications', 'tour-career',
  // The packs chooser (8 Nov 2026, the quiet More): Settings › Packs, whose packs the registry lists above.
  'packs',
  // Wave A's helpers (3.1): each rides on an ability above (outline mode, comments, writing help, citations).
  'outline-zoom-in', 'outline-zoom-out', 'comments-panel', 'bibliography',
  'write-shorter', 'write-longer', 'write-spelling', 'write-translate', 'write-continue',
  'rules', // legacy palette alias for rules-page (covered by rules-automations)
];

/** ViewTypes (state/workspace.ts) that are not Vault abilities: each opens through its command, which the registry
 *  covers (a note, a canvas, a view, a file, the graph…), or is window furniture (an empty tab, the registry's own
 *  page). A page added later belongs here or in ABILITIES; the test fails otherwise. */
export const NON_FEATURE_PAGES: string[] = [
  'changes', // opened through its command, which the registry covers
  'shared-space', // one shared space's own page, opened from Shared spaces (the ability above)
  'shared-spaces', // opened through its command (8 Nov 2026, the quiet More), which the registry covers
  'note', 'canvas', 'view', 'media', 'graph', 'today', 'home', 'projects', 'templates', 'bin',
  'private', 'assets', 'review', 'timeline', 'tasks', 'type', 'notebook', 'records', 'drawing', 'loose', 'area',
  'inbox', 'people', 'secrets', 'module', 'meetings', 'dashboards', 'bookmarks', 'import', 'versions', 'tidy', 'empty', 'team',
  'project-file', // a file in a project's folder, opened from its row (t239) — a viewer, never a looked-for page
  'tag', // a tag's page (3.1 links), opened from any tag: the Tags ability covers it
  /* wave D */ 'highlights', 'reading', 'scan', // each opened through its command, which the registry covers
  'binder', 'stickies', 'rules', // each opened through its command, which the registry covers
  // The registry's own page: it lists abilities, not itself.
  'abilities',
  // The desk's own: the conversation, this list A to Z, and what a search found.
  'ask', 'index', 'find',
  'look', 'design', // each opened through its command, which the registry covers
];
