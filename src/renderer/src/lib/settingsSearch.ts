// Finding a setting: every setting by its name as shown (a setting's row is found by it: data-setting), its section, what
// it says and other words people use for it. The box at the top of Settings and the find line both search this.
// tests/settings-search.test.mjs checks every setting on the page is here.

import { LIFE_MODULES } from '../../../shared/life-modules';

export type SettingsSectionId = 'general' | 'writing' | 'look' | 'home' | 'quick-add' | 'models' | 'packs' | 'backups' | 'privacy' | 'keys' | 'account' | 'about';

/** The sections, in the order Settings lists them. */
export const SETTINGS_GROUPS: { id: SettingsSectionId; label: string }[] = [
  { id: 'general', label: 'Notes and files' },
  { id: 'writing', label: 'Writing' },
  { id: 'look', label: 'Look' },
  { id: 'home', label: 'Today and calendars' },
  { id: 'quick-add', label: 'Capture' },
  { id: 'models', label: 'AI' },
  { id: 'packs', label: 'Packs' },
  { id: 'backups', label: 'Backup and sync' },
  { id: 'privacy', label: 'Privacy and secrets' },
  { id: 'keys', label: 'Keys' },
  { id: 'account', label: 'Account and plan' },
  { id: 'about', label: 'About' },
];

/** Every older section's id, and the one it is in now: old links from menus, notices and the palette keep working. */
export const LEGACY_SECTIONS: Record<string, SettingsSectionId> = {
  general: 'general',
  appearance: 'look',
  editor: 'writing',
  files: 'general',
  search: 'general',
  daily: 'home',
  types: 'general',
  templates: 'general',
  capture: 'quick-add',
  recovery: 'backups',
  backup: 'backups',
  keys: 'keys',
  models: 'models',
  ai: 'models',
  agents: 'models',
  privacy: 'privacy',
  publish: 'privacy',
  modules: 'packs',
  plugins: 'packs',
  updates: 'about',
  plan: 'account',
  teams: 'account',
};

/** Sections that became one part of another: a link to one lands on that part. */
export const SETTINGS_FOLDED: Record<string, string> = { agents: 'Let AI apps use your notes', plugins: 'Plugins', publish: 'Your sites', teams: 'Team', types: 'Your note types', templates: 'Templates', search: 'Search inside project files', recovery: 'Earlier versions' };

/** An id from anywhere (a menu, the palette, a notice, an old link) as the group to show. */
export function resolveSection(id: string | undefined): SettingsSectionId {
  if (id && (SETTINGS_GROUPS.some((g) => g.id === id) || id in LEGACY_SECTIONS)) return (LEGACY_SECTIONS[id] ?? id) as SettingsSectionId;
  return 'general';
}

/** The 14 doors from the former host app's own Settings, each with the setting it lands on. */
export const SETTINGS_REVEAL: Record<string, { section: SettingsSectionId; row: string }> = {
  general: { section: 'general', row: 'Where your notes are kept' },
  modules: { section: 'packs', row: 'Packs' },
  files: { section: 'general', row: 'Files you add to a note go' },
  types: { section: 'general', row: 'Your note types' },
  templates: { section: 'general', row: 'Templates' },
  capture: { section: 'quick-add', row: 'Quick capture' },
  editor: { section: 'writing', row: 'Notes open for' },
  daily: { section: 'home', row: 'Day notes go' },
  privacy: { section: 'privacy', row: 'Who may read what' },
  search: { section: 'general', row: 'Search inside project files' },
  recovery: { section: 'backups', row: 'Earlier versions' },
  backup: { section: 'backups', row: 'Git backup' },
  keys: { section: 'keys', row: 'Every command' },
  agents: { section: 'models', row: 'Let AI apps use your notes' },
};

export interface SettingEntry {
  section: SettingsSectionId;
  /** The row's title exactly as shown (or a heading's, for a part of a group with no row of its own). */
  title: string;
  /** What the row says under its title, or a short description of it. */
  hint?: string;
  /** The enabling control or heading when the named row is hidden in this state. */
  fallbackTitle?: string;
  /** Other words people look for it by. */
  words?: string;
  aliases?: readonly string[];
  /** A command in Settings › Keys (its id): choosing it shows that command's keys. */
  command?: string;
}

/** Other words two packs are looked for by (what the old hard-coded rows had); every other pack is found by its own line. */
const MODULE_EXTRA: Record<string, string> = {
  health: 'fitness training gym workout food water sleep weight body habits streaks gp doctor appointments results check-in',
  family: 'family kids children school activities events calendar milestones rewards photos albums',
};


export const SETTINGS_INDEX: SettingEntry[] = [
  { section: 'about', title: 'About and updates', hint: 'The version you have, updates and the version history.', words: 'about version update' },
  { section: 'account', title: 'Your account', hint: 'Optional: sign in with Kaitiaki ID for Sync, Teams or to support Ironleaf.', words: 'account sign in log in login sign out kaitiaki id profile email' },
  { section: 'account', title: 'Team', fallbackTitle: 'Your account', hint: 'Shared spaces for a few people, and who is in them.', words: 'team teams members invite roles seats shared vault space policy colleagues' },
  { section: 'account', title: 'Your plan', fallbackTitle: 'Your account', hint: 'Your plan and what it includes; Manage billing opens the billing portal.', words: 'plan subscription billing licence license supporter sync teams invoice payment cancel' },
  { section: 'account', title: 'Upgrade', fallbackTitle: 'Your account', hint: 'Sync, Teams or Supporter, bought in your browser.', words: 'upgrade buy purchase checkout pro paid' },
  { section: 'account', title: 'AI usage', fallbackTitle: 'Your account', hint: 'Ironleaf AI’s monthly allowance: credits used, when it resets, recent use, Top up and Change plan.', words: 'ai usage credits allowance meter quota top up topup after-hours lane standard plus pro reset' },
  { section: 'account', title: 'Devices', fallbackTitle: 'Your account', hint: 'The PCs and phones on your account: rename or remove them.', words: 'devices computers phones remove rename' },
  { section: 'about', title: 'Check for updates automatically', hint: 'Once a day from ironleaf.kaitiaki-it.com. Nothing about you or your notes is sent.', words: 'about version update upgrade new release check now latest' },
  { section: 'about', title: 'Updates', hint: 'Whether there is a newer Ironleaf, and getting it.', words: 'update upgrade check now new version restart download latest' },
  { section: 'about', title: 'Download updates automatically', hint: 'A new version downloads in the background; you choose when to restart.', words: 'update download background install restart' },
  { section: 'about', title: 'What’s new in this version', hint: 'The notes for the version you have.', words: 'whats new release notes changes changelog version' },
  { section: 'about', title: 'Version history', hint: 'Every release, newest first, each with its notes.', words: 'history changelog releases versions old earlier notes' },
  { section: 'about', title: 'What Ironleaf can do', hint: 'Every ability, grouped, each with its Open.', words: 'abilities features help guide what can tour' },
  { section: 'general', title: 'Where your notes are kept', hint: 'The folder your notes are in, and whether it syncs: move it, or show it in its folder.', words: 'vault library folder location move onedrive sync where vault is these notes are' },
  { section: 'general', title: 'Your vaults', hint: 'Every vault on this PC, and which is open.', words: 'vaults switch open home documents' },
  { section: 'general', title: 'Export vault', fallbackTitle: 'Your vaults', hint: 'The whole vault in one zip, to keep or to open on another PC.', words: 'export zip copy whole vault move new computer' },
  { section: 'backups', title: 'Your PCs', fallbackTitle: 'This PC’s sync', hint: 'The PCs sharing this vault, and what each has done.', words: 'pcs devices sync' },
  { section: 'general', title: 'Your vault is somewhere else?', hint: 'Open its folder, and Ironleaf keeps your notes there from now on.', words: 'vault another folder usb drive sync' },
  { section: 'general', title: 'Another folder of notes', hint: 'Open a folder of Markdown notes that lives somewhere else, without making it your vault.', words: 'open folder markdown' },
  { section: 'general', title: 'New notes go', hint: 'At the top of your notes, in the open note’s folder, or a folder you choose.', words: 'new note location folder' },
  { section: 'general', title: 'Folder for new notes', fallbackTitle: 'New notes go', hint: 'Where new notes go, when you choose a folder.', words: 'new note folder' },
  { section: 'general', title: 'Files you add to a note go', hint: 'Beside the note, in its Files folder (with where each came from and its versions), or all in one folder.', words: 'attachments images paste drop folder files beside record versions' },
  { section: 'general', title: 'That folder', fallbackTitle: 'Files you add to a note go', hint: 'The one folder files go in, when they don’t go beside their note.', words: 'attachments folder' },
  { section: 'general', title: 'Files already in one folder', hint: 'Moves the files in the attachments folder beside the notes that link to them, with a safety copy and Undo.', words: 'attachments move migrate tidy files beside notes' },
  { section: 'general', title: 'Tidy up', hint: 'This week’s small fixes, each with its own fix button, opened in full.', words: 'weekly tidy fixes duplicates broken links empty notes misplaced reminders review approve merge' },
  { section: 'general', title: 'Your assets are kept in', hint: 'A folder in your notes for logos, pictures, icons and documents (the Assets page).', words: 'assets logos brand folder' },
  { section: 'general', title: 'When a note is renamed or moved', hint: 'Links to it in other notes are changed to match, so they keep working.', words: 'rename move update links' },
  { section: 'general', title: 'Write new links as [[Note name]]', hint: 'Off writes standard Markdown links.', words: 'wikilinks markdown links brackets' },
  { section: 'general', title: 'A new link names its note by', hint: 'The shortest name, the path from the note, or the path from the top.', words: 'link format path relative absolute shortest' },
  { section: 'general', title: 'Folders left out of search, the graph and suggestions', hint: 'They stay in the file list and open as usual.', words: 'exclude excluded ignore hide folders' },
  { section: 'general', title: 'Kept out of view', fallbackTitle: 'Folders left out of search, the graph and suggestions', hint: 'Hidden from Notes, Today, the graph, Related and the chat. Search still finds them.', words: 'hide quiet folders show bring back out of view archive reference noise' },
  { section: 'general', title: 'Show pictures, PDFs and other files', hint: 'Off shows only notes and canvases.', words: 'file list all files images pdf' },
  { section: 'general', title: 'Ask before deleting', hint: 'Folders, pictures and other files. A note goes at once with Undo on the message; everything deleted goes to Recently deleted either way.', words: 'confirm delete recycle bin trash' },
  { section: 'about', title: 'Keep Ironleaf running in the tray when I close the window', hint: 'Reminders, AI access, sync and backup keep going with the window closed.', words: 'tray background close minimise minimize hide system tray notification area quit running' },
  { section: 'about', title: 'Start Ironleaf when I sign in', hint: 'Ironleaf starts in the tray when you sign in.', words: 'start with windows startup start-up autostart boot sign in login launch' },
  { section: 'general', title: 'Links that change notes', hint: 'A ironleaf:// link that would make a note or add to one asks first, unless you allow that kind.', words: 'uri url scheme ironleaf:// links allow list confirm ask other apps' },
  { section: 'general', title: 'The ironleaf command', hint: 'Ironleaf from a terminal: open, read, search, create, append, daily:append, property:set and tasks.', words: 'cli command line terminal powershell script shell' },
  { section: 'general', title: 'Open Markdown files with Ironleaf', hint: 'Double-click a .md file in File Explorer or your file manager and it opens here. default app' },
  { section: 'general', title: 'Markdown files from outside your notes', hint: 'Open with › Ironleaf, drag a .md file onto the window, or Open a Markdown file from this PC.', words: 'open with file association loose md markdown outside vault explorer' },
  { section: 'general', title: 'Search inside project files', hint: 'Find words inside the Word, Excel, PowerPoint, PDF, text and CSV files in your projects’ folders.', words: 'index documents office pdf word excel full text' },
  { section: 'general', title: 'What is read', hint: 'Which files are read inside, and how big.', words: 'limits size pages index' },
  { section: 'general', title: 'Read words in pictures and PDFs', hint: 'Photos, scanned pages and PDFs are read, and search finds their words with where each line sits.', words: 'ocr pictures scans photos receipts recognise recognised text images language read again' },
  { section: 'general', title: 'Language', fallbackTitle: 'Read words in pictures and PDFs', hint: 'The language Windows reads.', words: 'ocr pictures scans reading language recognise recognised' },
  { section: 'writing', title: 'Notes open for', hint: 'Writing, reading, or every mark showing.', words: 'mode view live preview source reading default' },
  { section: 'writing', title: 'What it learns from', hint: 'Your last letters, or up to six pages you choose, so drafts are put the way you write.', words: 'how you write my voice style tone put it my way sound like me ai draft letters learn' },
  { section: 'writing', title: 'What it has learnt', hint: 'How you write, in a few lines you can change.', words: 'my voice style tone put it my way description' },
  { section: 'writing', title: 'The bar along the top of a note', hint: 'Styles, font, size, colour, alignment and the rest; right-click it to choose what it shows.', words: 'toolbar ribbon tools formatting buttons font size colour align hide show' },
  { section: 'writing', title: 'The small bar over chosen words', hint: 'The same tools, by the words you have chosen.', words: 'format bar floating bubble selection tools formatting' },
  { section: 'writing', title: 'Tools in the right-click menu', hint: 'Formatting and things to insert, beside cut, copy and paste.', words: 'context menu right click tools formatting insert' },
  { section: 'writing', title: 'The list that / opens', hint: 'Type / in a note for headings, tables, pictures and more.', words: 'slash menu commands insert blocks' },
  { section: 'writing', title: 'Offer to make a task', hint: 'A line with a day in it offers to be one.', words: 'reminder date time natural language quick add plain words' },
  { section: 'writing', title: 'Say which day was meant', hint: 'Tomorrow, read next month, says the day it was.', words: 'yesterday tomorrow friday date dotted line written day words stale' },
  { section: 'writing', title: 'Answers after an =', hint: 'A sum typed in a note shows what it comes to; Tab or Space takes it.', words: 'calculator maths sums numbers equals working numbers napkin' },
  { section: 'writing', title: 'Paper', hint: 'What a note is printed on, and what its pages look like.', words: 'a4 letter legal page size print printing pages margins' },
  { section: 'writing', title: 'How many words', hint: 'The count at the top of a note.', words: 'word count words counter length' },
  { section: 'writing', title: 'Show the Markdown marks', hint: 'The ** and ## round your words, where the cursor is.', words: 'markdown marks symbols asterisks hashes hide show source syntax' },
  { section: 'writing', title: 'Vim keys', hint: 'Type with Vim’s keys and modes in the editor; :w saves.', words: 'vim vi modal editing keys normal insert visual hjkl keyboard' },
  { section: 'writing', title: 'Focus writing', hint: 'The paragraph you are writing stays bright, the rest eases back, and the line you type stays mid-window.', words: 'focus mode typewriter scroll dim distraction free zen writing' },
  { section: 'writing', title: 'Quieter as you write', hint: 'What lies around your words eases back while you are writing, and is back when you stop.', words: 'fade dim distraction free calm hide toolbar while typing zen' },
  { section: 'look', title: 'Comfortable line length', hint: 'Keeps lines to a width that is easy to read, however wide the window.', words: 'readable width line length wide' },
  { section: 'writing', title: 'The note’s name as its title', hint: 'Shown above the note; type there to rename it.', words: 'inline title heading rename' },
  { section: 'writing', title: 'Name pasted links', hint: 'A pasted web address takes its page’s title: [Title](address).', words: 'paste url link title web address unfurl auto link plain' },
  { section: 'writing', title: 'Check spelling', hint: 'Marks words spelt wrong as you type.', words: 'spellcheck spelling dictionary' },
  { section: 'writing', title: 'Close brackets and marks', hint: 'Typing ( [ { or a quote adds its pair.', words: 'auto pair brackets quotes' },
  { section: 'writing', title: 'Fold headings', hint: 'An arrow beside each heading folds what is under it.', words: 'collapse fold headings' },
  { section: 'writing', title: 'Line numbers', hint: 'Numbers down the side of a note.', words: 'gutter numbers' },
  { section: 'writing', title: 'A note’s properties', hint: 'Its details at the top (tags, status, dates…).', words: 'frontmatter yaml metadata properties' },
  { section: 'writing', title: 'One Enter starts a new line in Reading too', hint: 'Off: lines run together until a blank line, as Markdown has it.', words: 'line breaks strict markdown newline' },
  { section: 'writing', title: 'Indent with tabs', hint: 'Off indents with spaces.', words: 'tabs spaces indent' },
  { section: 'writing', title: 'Indent width', hint: '2, 4 or 8.', words: 'tab size indent spaces' },
  { section: 'general', title: 'Your note types', hint: 'What a note can be: its icon, fields, folder and a page of every note of that type. Rename, hide or reorder them.', words: 'types people person contacts meetings resources ideas docs projects rename hide reorder kinds categories' },
  { section: 'general', title: 'Add a type of your own', hint: 'A recipe, a client site, a supplier: its own icon, colour, fields and folder.', words: 'custom type new kind category fields template folder' },
  { section: 'general', title: 'Templates', hint: 'Starting points for notes, the shape of a new project, and how reports are laid out.', words: 'templates page meeting notes report' },
  { section: 'general', title: 'Set up for a business', hint: 'Ready-made starts: clients, jobs, views and checklists.', words: 'business setup setups starter small business clients jobs views checklist firm shop clinic agency' },
  { section: 'general', title: 'Templates folder', hint: 'Every note in it is a template.', words: 'templates folder' },
  { section: 'general', title: 'Date', hint: 'How {{date}} is written in a template.', words: 'date format template' },
  { section: 'general', title: 'Time', hint: 'How {{time}} is written in a template.', words: 'time format template' },
  { section: 'look', title: 'Style snippets', hint: 'Your own CSS files in the snippets folder, each switched on here. They only change looks.', words: 'css snippet snippets custom style stylesheet theme tweak override' },
  { section: 'look', title: 'Look', hint: 'Twelve looks to start from, and every colour, letter, corner and gap yours to change.', words: 'theme themes template skin appearance customise customize colour color accent paper desk background corners rounded space compact dense' },
  { section: 'look', title: 'Theme', hint: 'Light, dark, or matching Windows.', words: 'dark mode light mode colour scheme night' },
  { section: 'look', title: 'Names and buttons', hint: 'The font for names, lists and buttons.', words: 'font typeface interface window menus letters' },
  { section: 'look', title: 'Words in notes', hint: 'The font for the words in your notes.', words: 'font typeface reading notes text letters' },
  { section: 'look', title: 'Text size in notes', hint: 'The size of the words in your notes.', words: 'font size bigger smaller text' },
  { section: 'look', title: 'Interface size', hint: 'The whole window larger or smaller: the contents, menus, pages and words.', words: 'zoom scale bigger smaller size of everything magnify' },
  { section: 'look', title: 'Grow with the window', hint: 'A wide window gets bigger words and spacing, on top of the interface size.', words: 'auto size ultrawide wide screen bigger scale grow window width zoom' },
  { section: 'look', title: 'Every page pushed out', hint: 'Pages fill the window: nothing beside them, and words run the whole way across. The arrows at the top of a page do the same.', words: 'full width wide fullscreen full screen fill gaps stretch expand push out' },
  { section: 'look', title: 'What is beside a page', hint: 'One column at the right, where there is room: what a note is linked to, or the row under the pointer in a list.', words: 'side column panel nearby right wide full width hide show' },
  { section: 'look', title: 'Preview links on hover', hint: 'Rest the pointer on a link to see the note it leads to in a small card.', words: 'hover preview popover link card ctrl' },
  { section: 'look', title: 'Questions to ask the AI', hint: 'A few that suit the day or the note, beside it and in an empty conversation.', words: 'chat suggested suggestions prompts assistant slip' },
  { section: 'look', title: 'Code', hint: 'The font for code blocks and Source view.', words: 'font monospace typeface' },
  { section: 'home', title: 'Meetings', fallbackTitle: 'On Today', hint: 'From your calendars, and the ones you have notes for.', words: 'meetings today calendar show hide' },
  { section: 'home', title: 'Tasks', fallbackTitle: 'On Today', hint: 'What is due, what is late, and the next seven days.', words: 'tasks today show hide due late' },
  { section: 'home', title: 'What was noticed', fallbackTitle: 'On Today', hint: 'Things worth a look in your notes that nothing else says.', words: 'brief morning noticed today show hide' },
  { section: 'home', title: 'Waiting on others', fallbackTitle: 'On Today', hint: 'Who you are waiting for, and what for.', words: 'waiting others today show hide' },
  { section: 'home', title: 'Projects at risk', fallbackTitle: 'On Today', hint: 'Projects that may miss their day.', words: 'risk projects today show hide' },
  { section: 'home', title: 'The day’s note', fallbackTitle: 'On Today', hint: 'The page beside the plan, open for writing.', words: 'day note today show hide daily' },
  { section: 'home', title: 'On this day', fallbackTitle: 'On Today', hint: 'What you wrote on this day before.', words: 'on this day memories past today show hide activity' },
  { section: 'home', title: 'Buttons at the top', fallbackTitle: 'On Today', hint: 'Plan my day, Record a meeting.', words: 'quick actions buttons today show hide' },
  { section: 'home', title: 'Day notes go', hint: 'Where each day’s note goes.', words: 'daily note today journal folder day' },
  { section: 'home', title: 'Journal prompts', fallbackTitle: 'Day notes go', hint: 'The prompts the journal shows, one a day in turn.', words: 'journal prompt prompts writing streak diary reflect question daily' },
  { section: 'home', title: 'Prompt in each new day note', fallbackTitle: 'Day notes go', hint: 'Each new day note starts with the day’s prompt as a heading.', words: 'journal prompt daily day note template diary' },
  { section: 'home', title: 'Rules', fallbackTitle: 'Day notes go', hint: 'Small rules that run when you tick a task or make a note, with an off switch.', words: 'rules automation automate when then trigger button buttons tag ticked folder template capture' },
  { section: 'home', title: 'Days found elsewhere', fallbackTitle: 'Day notes go', hint: 'Day-shaped notes found in another folder, pointed at in one click.', words: 'daily note folder elsewhere move found another app days' },
  { section: 'home', title: 'Day note names', hint: 'How each day’s note is named (YYYY-MM-DD…).', words: 'daily note date format name day' },
  { section: 'home', title: 'Day notes start with', hint: 'A note whose words start each day’s note.', words: 'daily note template day' },
  { section: 'home', title: 'Week notes', hint: 'Where each week’s note goes, its name and what it starts with.', words: 'weekly note week plan periodic folder format template' },
  { section: 'home', title: 'Month notes', hint: 'Where each month’s note goes, its name and what it starts with.', words: 'monthly note month plan periodic folder format template' },
  { section: 'home', title: 'Microsoft 365 / Outlook', hint: 'Sign in to see your Outlook calendar on Today, put tasks and meetings on it, keep To Do in step and file emails.', words: 'microsoft 365 office outlook exchange calendar sign in connect account graph to do todo tasks email mail client file meetings two way sync entra azure client id' },
  { section: 'home', title: 'Google Calendar', hint: 'Sign in with Google to see your calendar on Today and put tasks and meetings on it.', words: 'google calendar gmail workspace sign in connect account events meetings tasks two way sync client id' },
  { section: 'home', title: 'Calendar links', hint: 'Add a calendar’s iCal link or an .ics file: its events show on Today.', words: 'calendar ics ical webcal google outlook icloud events meetings subscribe link feed' },
  { section: 'home', title: 'CalDAV calendars', hint: 'Show a calendar account’s calendars (iCloud, Fastmail, Nextcloud) on Today, read only.', words: 'caldav calendar account icloud fastmail nextcloud radicale app password server events meetings' },
  { section: 'home', title: 'Year notes', hint: 'Where each year’s note goes, its name and what it starts with.', words: 'yearly note year annual plan periodic folder format template' },
  { section: 'home', title: 'Weather for outside jobs', hint: 'Says when a job done outside falls on a wet or windy day. Off until you turn it on.', words: 'weather forecast rain wind outside outdoors met norway' },
  { section: 'home', title: 'Your town', fallbackTitle: 'Weather for outside jobs', hint: 'The town the forecast is for, by name or by latitude and longitude.', words: 'weather forecast town place location city latitude longitude position openstreetmap' },
  { section: 'home', title: 'Weekly review reminder', hint: 'The weekly review’s reminder, on the day and time you choose.', words: 'weekly review reminder friday' },
  { section: 'home', title: 'Keep dated tasks in Microsoft To Do', fallbackTitle: 'Microsoft 365 / Outlook', hint: 'Tasks with a due day, both ways: a tick in either place ticks the other.', words: 'to do todo microsoft tasks sync' },
  { section: 'home', title: 'Put an email in a client’s file', fallbackTitle: 'Microsoft 365 / Outlook', hint: 'An Outlook email kept as a note in their folder.', words: 'email mail outlook file client' },
  { section: 'home', title: 'Your own app for Outlook', hint: 'An organisation’s own registration for signing in.', words: 'client id azure entra oauth registration' },
  { section: 'home', title: 'Your own app for Google', hint: 'Your own Google app for signing in.', words: 'client id secret oauth google' },
  { section: 'home', title: 'When', hint: 'The day and time of the weekly review’s reminder.', words: 'weekly review day time' },
  ...moduleEntries(),
  { section: 'quick-add', title: 'Quick capture', hint: 'A small box over whatever you’re doing: note something down, add a next step, or take a screenshot.', words: 'capture inbox screenshot snip quick note add' },
  { section: 'quick-add', title: 'Its keys', fallbackTitle: 'Quick capture', hint: 'The keys that open Quick capture from anywhere.', words: 'shortcut hotkey capture keys' },
  { section: 'quick-add', title: 'Capture flows', hint: 'A line sent to a project’s log, the Inbox, today’s note or a note, with the time (Ctrl+Shift+J).', words: 'send line log flow append project inbox' },
  { section: 'quick-add', title: 'With no project', hint: 'Where a note or task filed under No project goes.', words: 'capture inbox daily no project' },
  { section: 'quick-add', title: 'Pictures and files go to your assets', hint: 'Whether captured pictures and files go to your assets.', words: 'capture screenshot assets pictures' },
  { section: 'quick-add', title: 'Mail to Ironleaf', hint: 'Forward mail to a mailbox of your own and it lands in your Inbox, attachments and all.', words: 'email mail forward imap inbox capture gmail outlook icloud attachments' },
  { section: 'quick-add', title: 'Last look', fallbackTitle: 'Mail to Ironleaf', hint: 'When the mailbox was last looked in, and how often.', words: 'mail check every imap mailbox server password' },
  { section: 'quick-add', title: 'Folder to watch', fallbackTitle: 'Mail to Ironleaf', hint: 'The folder or label mail is taken from.', words: 'email folder label imap inbox watch' },
  { section: 'quick-add', title: 'After it’s in your Inbox', fallbackTitle: 'Mail to Ironleaf', hint: 'Mark the message read, or move it to another folder.', words: 'email mark read move folder archive' },
  { section: 'quick-add', title: 'Capture from your phone', hint: 'A small page on your home Wi-Fi: notes, tasks and photos from your phone into the Inbox.', words: 'phone mobile qr code wifi capture photo camera pair lan local' },
  { section: 'quick-add', title: 'Today on the phone', fallbackTitle: 'Capture from your phone', hint: 'The phone page also shows today’s tasks and agenda, to read.', words: 'phone today tasks agenda calendar read companion lan' },
  { section: 'quick-add', title: 'Web clipper', hint: 'Clip pages from Chrome or Edge into your notes. It talks only to this PC.', words: 'load unpacked get the extension clipper extension browser chrome edge web clip article bookmark screenshot' },
  { section: 'quick-add', title: 'Pairing code', hint: 'The code the browser extension asks for once.', words: 'clipper pair code extension connect browser' },
  { section: 'writing', title: 'Dictation microphone', hint: 'Speak instead of typing, in a note, the chat or quick capture.', words: 'voice typing speech microphone dictate clean' },
  { section: 'writing', title: 'Clean up fillers as you dictate', fallbackTitle: 'Dictation microphone', hint: 'Drops um, ah and repeated words, and applies spoken punctuation and lists.', words: 'dictation clean fillers speech punctuation' },
  { section: 'writing', title: 'Push-to-talk key', fallbackTitle: 'Dictation microphone', hint: 'Hold a key to dictate into whichever note or text box you are in.', words: 'dictation push to talk shortcut hotkey key' },
  { section: 'quick-add', title: 'Meeting microphone', hint: 'The microphone meetings are recorded with.', words: 'meeting recording microphone mic headset input device record' },
  { section: 'quick-add', title: 'After notes are made', hint: 'Keep a meeting’s recording, or send it to Recently deleted, once its notes are made.', words: 'meeting recording record audio delete keep recycle bin transcript' },
  { section: 'quick-add', title: 'Record the PC’s sound too', fallbackTitle: 'Meeting microphone', hint: 'A meeting recorded on Windows takes the other people on a call too, not only your microphone.', words: 'meeting recording system audio speakers call loopback microphone' },
  { section: 'backups', title: 'Git backup', hint: 'A Git history of your notes, copied to a remote you choose.', words: 'backup git github gitea history commit push remote repository version' },
  { section: 'backups', title: 'Repository', fallbackTitle: 'Git backup', hint: 'Where the Git backup is copied.', words: 'git remote github gitea url folder nas' },
  { section: 'backups', title: 'Encrypted copy', hint: 'A sealed copy of your notes in OneDrive, Dropbox, a NAS or a USB drive.', words: 'encrypted sync folder passphrase copy onedrive dropbox nas usb both ways' },
  { section: 'backups', title: 'Last copy', fallbackTitle: 'Encrypted copy', hint: 'When the encrypted copy last ran, how often, and what went wrong.', words: 'sync now last encrypted copy how often' },
  { section: 'backups', title: 'This PC’s sync', hint: 'How these notes stand on this PC and the others.', words: 'onedrive dropbox status paused up to date conflict copies two pcs' },
  { section: 'backups', title: 'Sync these notes', hint: 'Ironleaf Sync: the same notes on all your PCs, sealed before they leave this one.', words: 'ironleaf sync cloud devices passphrase recovery key end to end encrypted' },
  { section: 'backups', title: 'PCs that sync', fallbackTitle: 'Sync these notes', hint: 'Each PC that syncs these notes, and the storage used.', words: 'devices storage remove pc' },
  { section: 'backups', title: 'Folders left out', fallbackTitle: 'Sync these notes', hint: 'Not synced to or from this PC.', words: 'exclude folder sync' },
  { section: 'backups', title: 'Signing in', fallbackTitle: 'Git backup', hint: 'How the Git backup signs in to its remote: a token.', words: 'git token sign in github password' },
  { section: 'backups', title: 'Last backup', fallbackTitle: 'Git backup', hint: 'When the Git backup last ran, and what went wrong.', words: 'backup last run error now' },
  { section: 'backups', title: 'Keep a copy of a changed note every', hint: 'How often a copy is kept as notes change.', words: 'backup snapshot recovery history interval' },
  { section: 'backups', title: 'Keep copies for', hint: 'How many days copies are kept.', words: 'backup recovery days history' },
  { section: 'backups', title: 'Earlier versions', hint: 'Bring back a copy, including notes you deleted.', words: 'restore recover recovery undelete version history backup' },
  { section: 'backups', title: 'Recently deleted', hint: 'What you delete waits here for 30 days.', words: 'bin trash deleted restore recycle recently' },
  { section: 'backups', title: 'Import', hint: 'Spreadsheets, Markdown files and folders of notes, brought in.', words: 'import csv markdown folder notion evernote merge' },
  { section: 'backups', title: 'Keep Notion in step', hint: 'Notion pages here, changes going both ways.', words: 'notion sync token connect both ways' },
  { section: 'backups', title: 'Keep Todoist in step', hint: 'Todoist tasks here, changes going both ways.', words: 'todoist sync token connect tasks both ways' },
  { section: 'backups', title: 'Brought in before', fallbackTitle: 'Import', hint: 'Notes from other apps, each brought in again or taken back.', words: 'paired sources import again undo evernote notion keep' },
  { section: 'backups', title: 'Export everything', hint: 'One zip with every note, file and table, saved where you choose.', words: 'export zip portable markdown csv backup takeaway move leave other app' },
  { section: 'backups', title: 'Include my private notes', hint: 'Private notes, secrets and health records as plain words, only after unlocking.', words: 'export private secrets health unlocked decrypted include' },
  { section: 'backups', title: 'Tidy my vault into the new shape', hint: 'One task list for each project, tried on a copy first.', words: 'tidy tasks shape migrate new' },
  { section: 'backups', title: 'Where settings are kept', hint: 'What each PC shares with the others, and what stays put.', words: 'settings shared vault pc personal' },
  { section: 'keys', title: 'Every command', hint: 'The keys for every command, changed to your own.', words: 'shortcuts hotkeys keyboard bindings keys' },
  { section: 'models', title: 'Use AI', hint: 'All of it, on or off: off, nothing is sent to one and its buttons go away.', words: 'no ai without ai turn off disable hide remove switch off artificial intelligence privacy assistant' },
  { section: 'models', title: 'Connections', hint: 'Your own AI connections: Anthropic, OpenAI, Google Gemini, Ollama, or any OpenAI-compatible address.', words: 'ai model provider claude gpt gemini ollama lm studio openrouter groq chat llm key api local connection add' },
  { section: 'models', title: 'Add connection', hint: 'Connect a provider with your own key, or a model running on this PC.', words: 'ai add connection key api provider anthropic openai google gemini ollama custom local' },
  { section: 'models', title: 'Model for chat', fallbackTitle: 'Connections', hint: 'Which model the chat, Ask and suggestions use.', words: 'ai model default choose chat claude gpt gemini llm brain fields' },
  { section: 'models', title: 'What it may read', hint: 'The levels the assistant reads.', words: 'assistant access levels privacy read' },
  { section: 'models', title: 'Small jobs', fallbackTitle: 'Connections', hint: 'The model that writes titles, summaries and properties.', words: 'small model helper titles summaries cheap fast haiku mini' },
  { section: 'models', title: 'What it remembers about you', hint: 'Every fact it keeps, to take out or put back.', words: 'memory remember forget facts about me personal assistant' },
  { section: 'models', title: 'Skills', hint: 'How you like a job done, written once.', words: 'skill skills know-how instructions prompt' },
  { section: 'models', title: 'What they did', fallbackTitle: 'Let AI apps use your notes', hint: 'Every change other AI apps made, with Undo.', words: 'agents activity log undo changes' },
  { section: 'models', title: 'Set up an app', fallbackTitle: 'Let AI apps use your notes', hint: 'What to paste into Claude, ChatGPT, Cursor or VS Code.', words: 'mcp connect claude chatgpt cursor code setup json' },
  { section: 'models', title: 'Thinking', fallbackTitle: 'Connections', hint: 'How much the chosen model thinks before it answers.', words: 'reasoning effort thinking level' },
  { section: 'models', title: 'Read aloud', fallbackTitle: 'Transcription', hint: 'Read a note or a selection aloud in Ironleaf AI’s voice (with a plan) or this PC’s own voice.', words: 'read aloud speak voice tts text to speech listen narrate' },
  { section: 'models', title: 'Speech model', fallbackTitle: 'Transcription', hint: 'Writes speech down on this PC, with nothing sent anywhere: download it, or take it off.', words: 'speech to text on this pc offline private local transcribe dictation recording download parakeet' },
  { section: 'models', title: 'Transcription', hint: 'What writes recordings and dictation down: this PC, or a connection.', words: 'offline this pc private speech to text transcribe transcription whisper dictation recording meeting voice' },
  { section: 'models', title: 'Ask before the assistant changes a note', hint: 'Whether its changes to a note wait in the note, each to keep or discard, or go in straight away with Undo.', words: 'approve suggestions proposals keep discard review edits assistant ai changes' },
  { section: 'models', title: 'Let AI apps use your notes', hint: 'Other AI apps use your notes through Ironleaf, as far as you allow.', words: 'mcp claude chatgpt cursor vscode other apps ai local server url http token setup connector notion connect' },
  { section: 'models', title: 'Local URL', fallbackTitle: 'Let AI apps use your notes', hint: 'A Streamable HTTP address on this PC, with a token, for apps that connect by URL.', words: 'mcp http url token streamable' },
  { section: 'models', title: 'Port', fallbackTitle: 'Let AI apps use your notes', hint: 'The local URL’s port: 47731 unless another program needs it.', words: 'mcp http url port 47731' },
  { section: 'models', title: 'What they may do', fallbackTitle: 'Let AI apps use your notes', hint: 'Read only, or Read and write.', words: 'mcp permission read write level other apps' },
  { section: 'models', title: 'Rules for writing in your notes', hint: 'A file that tells programs working in the folder how to write in your notes.', words: 'agents.md claude.md rules assistant folder messy import write' },
  { section: 'models', title: 'Find assistant work', hint: 'Bring in the notes, files and reports your own assistant saved in a folder.', words: 'hermes bot agent import reports sort assistant folder ssh' },
  { section: 'privacy', title: 'What the AI has seen', hint: 'Every note it has read, when and for what, and a press to keep one from it.', words: 'ai read history trail log which notes seen assistant never private keep out' },
  { section: 'privacy', title: 'Who may read what', hint: 'The levels each AI app reads.', words: 'sensitivity levels access agents chat bots work confidential personal family health open privacy' },
  { section: 'privacy', title: 'Only on your own computer', fallbackTitle: 'Who may read what', hint: 'Levels and folders read only by a model on this PC.', words: 'local model only offline ollama own computer private cloud never leaves' },
  { section: 'privacy', title: 'Family-private photos', hint: 'Used only with your OK each time, or never.', words: 'photos pictures kids consent family private' },
  { section: 'privacy', title: 'Areas and folders', hint: 'The level each area of life gives everything inside it.', words: 'sensitivity folder area default level health family work' },
  { section: 'privacy', title: 'Stay unlocked for', hint: 'How long Locked stays open after one unlock: 1, 4 or 8 hours, until you sign out, or the stricter minutes.', words: 'remember unlock once hours sign out windows lock locked secrets private notes' },
  { section: 'privacy', title: 'Ask again after', fallbackTitle: 'Stay unlocked for', hint: 'In the stricter way, they lock after this long with no use.', words: 'strict lock minutes unused timeout secrets private' },
  { section: 'privacy', title: 'Lock when this PC locks or sleeps', hint: 'Off unless you turn it on: locking the PC or sleep leaves them open. Signing out always locks them.', words: 'windows lock screen sleep suspend sign out secrets private notes' },
  { section: 'privacy', title: 'Secrets', hint: 'Passwords, passcodes, licence keys and ID numbers, locked in your vault.', words: 'passwords passcodes pins keys licence vault locked secrets' },
  { section: 'privacy', title: 'Find secrets in notes', hint: 'Passwords, passcodes, card numbers and keys already written in notes, moved into Secrets.', words: 'scan scanner passwords card numbers find' },
  { section: 'privacy', title: 'Private notes', hint: 'Health, family and money notes, locked on this PC.', words: 'private notes encrypted locked open' },
  { section: 'privacy', title: 'Activity', hint: 'Who or what read or changed which sensitive item, and when.', words: 'audit trail log activity history who read export' },
  { section: 'privacy', title: 'Your sites', hint: 'Every website kept: what is in it, where it goes, when it went.', words: 'publish website site static hosting netlify cloudflare github pages server' },
  { section: 'packs', title: 'Plugins', hint: 'Small add-ons, each with a command of its own.', words: 'plugin plugins add-on extension script your own folder' },
  { section: 'packs', title: 'Plugins to add', fallbackTitle: 'Plugins', hint: 'More plugins, each added with a press.', words: 'plugin gallery install more' },
];

/** Each command (state/commands.ts) as something to find: its keys are in Settings › Keys. Aliases
 *  (8 Nov 2026, the quiet More) are left out: the survivor names the keys once. */
export function commandEntries(commands: { id: string; name: string; aliasOf?: string }[]): SettingEntry[] {
  return commands.filter((c) => !c.aliasOf).map((c) => ({ section: 'keys', title: c.name, hint: 'Its keys, in Keys.', words: 'shortcut hotkey keys command', command: c.id }));
}

/** Every pack's row in Settings › Packs, in the catalogue's own words, with each pack's earlier names as well: an old
 *  name ("Health and Fitness") still finds the pack. The index's packs rows come from here, so there is one copy. */
export function moduleEntries(): SettingEntry[] {
  return LIFE_MODULES.map((m) => ({ section: 'packs', title: m.name, hint: m.words, aliases: m.aliases, words: `pack module ${m.id} switch on off ${MODULE_EXTRA[m.id] ?? ''} ${(m.aliases ?? []).join(' ')}` }));
}

export const PACK_PART_ENTRIES = LIFE_MODULES.flatMap((m) => m.parts.map((part): SettingEntry => ({
  section: 'packs', title: part.name, hint: `${m.name} · ${part.words}`, words: m.name,
})));

/** Lower case, without accents, with typographic quotes as plain ones: "Note’s" is found by "notes" and "note's". */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase();
const wordsOf = (text: string): string[] => plain(text).replace(/'/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

export interface SettingHit {
  entry: SettingEntry;
  score: number;
}

/**
 * The settings a search finds, best first: every word typed scores where it begins a word of the setting's title,
 * what it says, its other words or its group's name. A word in the title counts most, the group's name next. A word
 * nothing matches scores nothing but excludes nothing (9.2 uplift F24): an extra or slightly-off word ranks the
 * setting below, instead of the search finding nothing. At most `limit`.
 */
/** Said while the AI is switched off: its switch, what writes speech down on this PC, and nothing elsewhere about it. */
const ABOUT_AI = new Set(['Questions to ask the AI', 'Who may read what', 'Family-private photos', 'AI usage']);
export const withoutAi = (entries: readonly SettingEntry[]): SettingEntry[] => entries.filter((e) => (e.section === 'models' ? ['Use AI', 'Transcription', 'Speech model'].includes(e.title) : !ABOUT_AI.has(e.title)));

export function searchSettings(query: string, entries: SettingEntry[], sectionLabels: Partial<Record<SettingsSectionId, string>>, limit = 30): SettingHit[] {
  const asked = wordsOf(query);
  if (!asked.length) return [];
  const whole = plain(query).replace(/'/g, '').trim();
  const hits: SettingHit[] = [];
  entries.forEach((entry, order) => {
    const title = wordsOf(entry.title);
    const section = wordsOf(sectionLabels[entry.section] ?? entry.section);
    const rest = wordsOf(`${entry.hint ?? ''} ${entry.words ?? ''}`);
    let score = 0;
    let matched = 0;
    for (const w of asked) {
      const inTitle = title.some((t) => t.startsWith(w));
      const inSection = section.some((t) => t.startsWith(w));
      const inRest = rest.some((t) => t.startsWith(w));
      if (inTitle || inSection || inRest) {
        matched++;
        score += inTitle ? (title.includes(w) ? 12 : 9) : inSection ? 4 : 2;
        continue;
      }
      // Word forms (W5-15): "notes" and "deleting" find "note" and "delete" by
      // their stem, scored below any exact-prefix word.
      const stem = w.replace(/(ing|ed|es|s)$/, '');
      if (stem.length >= 3 && stem !== w) {
        const sTitle = title.some((t) => t.startsWith(stem));
        const sSection = section.some((t) => t.startsWith(stem));
        const sRest = rest.some((t) => t.startsWith(stem));
        if (sTitle || sSection || sRest) {
          matched++;
          score += sTitle ? 5 : sSection ? 2 : 1;
        }
      }
    }
    if (!matched) return;
    const t = plain(entry.title).replace(/'/g, '');
    if (t === whole) score += 40;
    else if (entry.aliases?.some((alias) => plain(alias) === whole)) score += 20;
    else if (t.startsWith(whole)) score += 20;
    else if (t.includes(whole)) score += 10;
    // How many words matched outranks how well (F24's tiers): an entry matching every word always stands above
    // one matching fewer, however well; within a tier the points decide.
    score += matched * 1000000;
    // A command's keys come after every setting its words also found, unless the command was named in full; among equals,
    // the order Settings shows them in.
    hits.push({ entry, score: score - (entry.command ? (t === whole ? 3 : 1000) : 0) - order / 10000 });
  });
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

const LABELS = Object.fromEntries(SETTINGS_GROUPS.map((g) => [g.id, g.label])) as Record<SettingsSectionId, string>;

/** The settings the find line offers for some words: only those every word of it finds. */
export function settingsFor(query: string, ai = true): { section: SettingsSectionId; name: string; place: string; named: boolean; whole: boolean }[] {
  // "AI settings", "settings for backup": the page of Settings with those words, before the settings that have them.
  const bare = query.replace(/\b(?:settings?|preferences|options)\b(?:\s+(?:for|about|of)\b)?/gi, ' ').trim();
  const said = bare !== query.trim();
  const asked = wordsOf(bare);
  if (!asked.length) return [];
  const has = (name: string) => asked.every((w) => wordsOf(name).some((t) => t.startsWith(w)));
  const pages = said ? SETTINGS_GROUPS.filter((g) => has(g.label)).map((g) => ({ section: g.id, name: g.label, place: 'Settings', named: true, whole: true })) : [];
  const rows = searchSettings(bare, ai ? SETTINGS_INDEX : withoutAi(SETTINGS_INDEX), LABELS, 6)
    .filter((h) => h.score >= asked.length * 1000000)
    .map(({ entry }) => ({ section: entry.section, name: entry.title, place: `Settings, ${LABELS[entry.section]}`, named: said || has(entry.title), whole: wordsOf(entry.title).join(' ') === asked.join(' ') }));
  return [...pages, ...rows];
}
