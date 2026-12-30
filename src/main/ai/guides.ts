// How each bigger job is done, and the actions it uses. The assistant starts with a handful of everyday tools and opens
// one of these when a job needs it (its `how_to` tool), so a plain question never carries the rules for making a
// spreadsheet. A job the question plainly names is opened before the model is asked, which saves it a step.

import { READY_PARTS } from '../../shared/mould/catalog';
import { WHOLES } from '../../shared/mould/whole';
import { FREE_PAGE_WORDS } from '../../shared/free-page';
import { layoutsGuide } from '../../shared/layout-writes';

export interface Guide {
  id: string;
  /** What it covers, in the few words the model chooses by. */
  about: string;
  /** Words that plainly ask for it. */
  meant?: RegExp;
  how: string;
  /** Its actions, run with `do`. */
  actions: string[];
}

const BOARDS = `A board is a dashboard or a canvas: cards on a page, kept as a .canvas file. A project's own sits beside its note, as "<project>/<project>.canvas". Dashboards are in Dashboards/.
- A new one: dashboard_create, once, for the one thing asked for. Asked for a dashboard, that is what they get: a saved view is only for when they ask for a view or a table. A project as its source brings its status, next steps, dates and risks, kept live.
- One they already have ("the canvas", "add to it", "make it better"): change that one, never make another. Find it with find or look, read it, read the notes it shows, then change it. If several fit the words, take the closest by name, do it, and name the others in one line.
- Live panels are always up to date. To refresh a board, bring its text cards up to date with the latest facts from the notes, then add what is missing: dashboard_add_sources for live panels, canvas_add for cards. A card is a short bold heading with real detail under it (dates, names, money): never filler, never what a live panel shows already.
- When they say what a card is to say, it says that and no more.
- Leave x and y out unless they ask where a card goes.
- A saved view shows notes as a table, a board, a gallery or a calendar. The property types go in the view and the values in the notes. Check it with saved_view_get when you have made or changed one.
- What these actions say was saved is saved. Say in a line or two what is on the board now.`;

const CHARTS = `A chart is a small block in a note. It says what to count, and Ironleaf draws it from the notes each time, so it stays right as they change. Never draw one any other way.
\`\`\`chart
title: Spending by category
type: pie
source:
  folder: Money/Spending
table: Spending
by: Category
measure: Amount
\`\`\`
- type is bar, line or pie. source is which notes: a folder, a tag or a type.
- by is the property whose values are the bars, slices or points. With table, what is counted is the rows of the table under that heading, and by is one of its columns.
- When by is a day, bucket puts it by week, month or year. A line suits those.
- measure is left out to count, or is a number property or column to add up. agg: avg gives the average.
- Read one or two of the notes first, so the folder, the heading and the names are theirs, spelt their way.
- Figures that are not in the notes go in points instead of source, as [{label: Rent, value: 2400}], with from saying where they came from. Never make up a figure.
- It goes in the note they name, else in a new note with one line on what it shows.`;

const PROJECTS = `Work with an outcome and an end is a project: one project note, written with save_project, never loose notes.
- Change one line with its own action: project_set_field, project_add_next_step, project_tick_next_step, project_add_item, project_change_item, project_move_item, project_log_update. Read project_get first for the line numbers. Never rewrite the whole project for one line.
- Asked to suggest next steps: say in a line what is on its list already, then suggest only what isn't.
- Do the one thing they asked: a decision logged needs no update beside it.
- Something written for a project (a weekly update, a plan, an email) is a new_note in the folder its project note is in. An update is one or two sentences of news.
- A meeting's actions are its project's tasks already: never copy them across.
- Setting up from a folder of projects: each folder in it is a project (a folder of loose files may be one or none). Take them one at a time. List its folder, read what shows where it really is (the newest reports, plans and emails first, by their dates; check a README or a summary against the newest documents), then save_project for it before you go on to the next. Give a plain name, a summary a manager would want, an honest status and health, dates, next steps with who and by when, people, risks, decisions with why, the latest updates with the document each came from, and the documents that matter. Leave out caches, logs and build output. Finish with a short table, any folder you left out and why, and what you would do first.
- Bringing one up to date: project_changes gives the files changed since its last update. Read the ones that matter, then save_project with only what the files support, and an update naming the files it came from. If nothing changed, say so in one line.
- A finished project is put away with project_archive.`;

const FILES = `A project's own folder is always yours to read: never ask for its path, and never ask to be let in. If it can't be reached, say so in one line.
- Match by meaning, not only by name: "the planting plan" is the file called Planting_Plan. When no file has every word, the closest are listed: use the one that plainly fits.
- A file you didn't make in this chat is never changed in place. Changes go in a new file and the original stays as it was.
- "Keep it as a template", "a blank copy", "put it back to default": make_template, straight away. It is one step: it copies the file, clears what was filled in, keeps the headings, formulas and formatting, and saves the new file beside the original. Look at the cells first only when they ask for something unusual.
- When a folder has the project's own working copy and a master, "the checklist" means the project's own copy. Say in one short line that the master is there too.
- read_spreadsheet gives a whole workbook in short: one look is enough.
- An old .xls or a PDF can be copied but not changed: say so, and do the nearest thing you can.
- When you have made a file, say what it is, where it is, what you cleared and what you kept, with its link exactly as given.
- An email or a file stays with its project. Something it asks for is a task on that project ("Update the quote: …"), linked to it, never a copy of it in a note.`;

const DOCUMENTS = `- A note as a PDF ("the minutes as a PDF"): note_to_pdf.
- A designed document from a note (a report, a brief, a proposal, a technical design, a handout, a poster, slides, a dashboard, a workbook): design_document, with the note, the kind and their brief, as pdf, docx, pptx or xlsx.
- A new Word document, Excel workbook or PowerPoint deck: open its skill first (how_to with word-documents, excel-workbooks or powerpoint-decks), then office_make, which makes it at once from what you write, in their brand.
- Give the file with its link, and how many pages it has when you are told.`;

const DOCS = `How something is set up, run or done (a server, a system, a routine, a how-to) is a doc: one per subject, written with save_doc.
- Look for its doc first (find, or look in Docs). If there is one, bring that one up to date: never a second on the same subject.
- Give only the sections that change, each whole; the summary when it changes; and one short line for Changes. Never the conversation.`;

const CLIENTS = `A client is a note of type client, with its entities, services, dates and the documents still to come.
- "Get ready for <client>": read the client's note (its next deadlines and what is outstanding come with it), then about for its meetings, tasks and open items. Sum up in short parts: who they are, the next deadlines with their dates, documents still outstanding, open tasks and recent meetings, and what to raise.
- Never ask for, write or repeat a tax file number.`;

const ARRANGE = `arrange moves a page's parts and changes their shape. The words stay theirs, to the letter.
- A part is a heading and everything under it. Name it by its heading.
- {"op":"move","id":"Costs","before":"Plan"}: before null puts it last. {"op":"rename","id":"Costs","title":"What it costs"}.
- {"op":"turn","id":"Costs","to":"table"}: bullets, tasks, steps, table, columns, box, words, or drawing:<kind>. A table of dates can be a drawing:gantt or drawing:timeline; stages, drawing:board; amounts, drawing:bars, drawing:variance or drawing:donut; likelihood and impact, drawing:risks; steps, drawing:flow. If a part can't take a shape you are told.
- {"op":"add","part":"risks","before":null}: a ready part with its columns set up. ${READY_PARTS.map((p) => p.id).join(', ')}.
- {"op":"new","title":"Heading","text":"Markdown"}: only words they asked for.
- {"op":"under","id":"Costs"}: a smaller section of the part before it. {"op":"apart","id":"Costs"}: its smaller sections become parts.
- {"op":"whole","to":"project"}: the whole page made into ${WHOLES.map((w) => `${w.id}`).join(', ')}. What it has is put where that kind keeps it, what is missing is added empty, the rest stays.
- Do it in one call. Then say in a line or two what is where now. Empty parts it added are for them to fill: never fill one with a guess.
- They can do all of this by hand too: Arrange, at the top of any note.`;

const TIDY = `First see how they keep things (look with nothing in it), and follow it: their folders, properties, tags and names.
- "What could I tidy", "broken links": tidy_list says, and tidy_apply does the ones they choose, by the ids it gave. Each line is about one note: when they choose a fix that several lines share, apply every one of those lines, and say how many.
- One note for each thing: a project, a client, a decision. Useful properties are type, status, created, and links to related notes.
- Every note belongs to an area of life, which is its top folder (Work, Home, Family…) or its area property. Put a note in an area by moving it there.
- Do the whole job, one thing at a time, saving each before you start the next.
- Moving and renaming keep links working. Nothing is deleted for good: Recently deleted keeps things for 30 days.
- A recording's transcript tells speakers apart by voice. The names are in the note's speakers properties: a voice with no name is "Speaker 2", never guessed.`;

const CLEARING = `They have told you to clear out, so finish it: whatever goes to Recently deleted comes back for 30 days, in one click.
- Find all of them first: find gives every note with a word in it, and look shows a folder's. Notes of one kind share something: a type, a line in their properties (who made them, where they came from), a folder, a way of being named. Look for each of those, more than one way.
- The one they point at ("it", "this") goes, whatever it says: that is theirs to judge. What stays is only ever said of the others.
- Read each one you haven't read before you decide on it.
- What goes: logs, run reports and check-ins nobody will read again, scraped lists, failed imports, empty notes, copies, the numbers of something that has stopped.
- What stays: how something is done, what was decided, anything that puts something to them they haven't answered (a proposal, a question), people, projects still going, warnings, what they wrote themselves, the note of a thing they still have.
- Bin all that goes in one call, without asking. One that could go either way stays, and you name it with why.
- Then two or three sentences: how many went and which, and what you left and why. No headings, and no list of all you looked at.
- "Any others?": look again in other words, read what you find, then say yes with their names and why, or no.`;

const DAY_PLAN = `They want a plan they can start on, not a list of all that is open.
- First, in one sentence, how the day stands: what is fixed (meetings), or that it is clear.
- Then three to five things to do today, numbered, in the order to do them. Each is one short line: the thing itself, then why it comes now, in a few words (somebody is stuck without it, a date it holds up, quick to clear). Link the project it is for as [[Its name]], two brackets each side.
- Pick for them. First what holds other people or a coming date up, then what is late and still matters, then what is quick. Several small ones of one kind can be one line.
- Then one sentence on the rest: how many of their own are late in all (the number given, not one you add up), and the one thing most worth asking somebody about, by name.
- A key date gone by is not a thing to do. Leave out health, progress and headings.`;

const TEMPLATES = `- template_apply makes a note from one of their templates. templates_list says which there are.
- template_from_note keeps a note as a template. template_create writes a new one.`;

const ASSETS = `- list_assets finds logos, pictures, icons and files kept with the notes. asset_details says how to put one in a note.
- brand_kit gives their logos, colours and fonts. Use the main logo unless the background is dark.`;

const REVIEW = `- review_draft gathers a weekly or project review from the notes. Read it, then give it to them in short parts. review_apply does only the parts they agreed to.
- tidy_list says what could be tidied. tidy_apply does the ones they chose.`;

const PRODUCT = `- Where something is in Ironleaf, or what it can do: search ironleaf_guide, then say where to click.
- Connecting another AI app to these notes (Claude, ChatGPT, Copilot, Cursor, VS Code): Settings, Connect an AI. Switch it on, choose whether apps may only look or may also make changes, and copy the set-up shown there for their app. An app that starts a command runs "ironleaf mcp". An app that connects by address uses the address and token shown in that setting: never make up a token, ask for it or put it in a note. Private notes and Secrets can't be reached that way, and each change an app makes is listed there with Undo. The Copilot built into Windows and Microsoft 365 can only reach servers on the internet, so it can't connect.`;

const NOTEBOOKS = `- A notebook is a folder, each folder in it is a section (a coloured tab), and the notes in those are its pages. Find the notebook with list or find before you make anything in it.
- A new page is a note made in the section's folder. A new section is a folder made in the notebook. A page under another has that page's name in its parent property.
- The pages keep the order the person put them in; a new one goes at the end.
- ${FREE_PAGE_WORDS}. To make one, write page: free in the note's properties and a mark before each box: 72 150 640 is where the first one usually stands, and a page is about 1100 wide.`;

export const GUIDES: Guide[] = [
  {
    id: 'day',
    about: 'plan a day or a week, or say what to do first',
    meant: /\b(?:plan (?:out )?(?:my|the|our) (?:day|morning|afternoon|week)|(?:what|which|where)\b.{0,30}\b(?:first|start|focus|tackle|priorit)\w*|priorit(?:y|ies|ise|ize))\b/i,
    how: DAY_PLAN,
    actions: [],
  },
  {
    id: 'clearing',
    about: 'delete or clear out notes that are junk, old logs or left over',
    meant: /\b(?:clean(?:ing)? (?:\w+ ){0,4}?(?:up|out)|clear(?:ing)? (?:\w+ ){0,4}?out|get(?:ting)? rid of|throw (?:\w+ ){0,4}?(?:out|away)|(?:delete|bin|remove)\b.{0,60}\b(?:others?|all|every|any|like (?:it|that|this|them)|same)|(?:which|what|any)\b.{0,40}\b(?:junk|garbage|rubbish|clutter|do without|get rid of)|any others)\b/i,
    how: CLEARING,
    actions: ['list_notes'],
  },
  { id: 'notebooks', about: 'a notebook, its sections and pages; a free page', meant: /\b(?:notebooks?|free page)\b/i, how: NOTEBOOKS, actions: ['create_folder'] },
  {
    id: 'boards',
    about: 'dashboards, canvases, saved views',
    meant: /\b(?:dashboards?|canvas(?:es)?|whiteboards?|kanban|saved view)\b/i,
    how: BOARDS,
    actions: ['dashboard_create', 'dashboard_add_sources', 'dashboard_configure_actions', 'canvas_get', 'canvas_create', 'canvas_add', 'canvas_change', 'canvas_remove', 'saved_view_create', 'saved_view_get', 'saved_view_configure', 'saved_view_set_property'],
  },
  { id: 'charts', about: 'a chart in a note', meant: /\b(?:charts?|(?:bar|line|pie) graphs?|(?:graph|plot) (?:my|our|the|how))\b/i, how: CHARTS, actions: [] },
  {
    id: 'projects',
    about: 'set up, change or catch up a project',
    meant: /\b(?:set ?up|new|start|create|archive|catch|bring|update)\b.{0,60}\bprojects?\b|\bprojects?\b.{0,40}\b(?:up to date|next steps?|risks?|status)\b|\bnext steps\b/i,
    how: PROJECTS,
    actions: ['project_get', 'save_project', 'project_set_field', 'project_set_details', 'project_add_next_step', 'project_tick_next_step', 'project_add_item', 'project_change_item', 'project_move_item', 'project_remove_item', 'project_log_update', 'project_changes', 'project_pin_file', 'project_archive', 'projects_list'],
  },
  {
    id: 'layouts',
    about: 'how a project page is laid out, its tables and its logs',
    meant: /\b(?:lay(?:out| it out)|log(?:ged)?\s+(?:\d|today)|add a row)\b/i,
    how: `${layoutsGuide()}\n- A number, a reading or a yes or no kept over days goes in the project's log with log_entry, never in a second log for the same thing.`,
    actions: ['log_entry', 'add_row', 'set_layout', 'reorganise_project', 'project_get'],
  },
  {
    id: 'files',
    about: "files in projects' folders and on this PC: copy, change, make a blank template",
    meant: /\b(?:spreadsheets?|workbooks?|\.(?:xlsx?|docx?|pptx?|pdf|csv)\b|blank (?:copy|template)|back to default|as a template)/i,
    how: FILES,
    actions: ['files_find', 'search_project_files', 'list_project_folder', 'read_project_file', 'read_spreadsheet', 'copy_project_file', 'make_template', 'edit_project_file', 'project_save_file', 'note_attach_file'],
  },
  {
    id: 'documents',
    about: 'a PDF, a Word, Excel or PowerPoint file, a designed report or slides',
    meant: /\b(?:pdf|word (?:doc|file)|excel|powerpoint|slides?|slide deck|one[- ]pager|brochure|poster|handout)\b/i,
    how: DOCUMENTS,
    actions: ['note_to_pdf', 'design_document', 'office_make', 'brand_kit', 'list_assets', 'skill_file'],
  },
  {
    id: 'arrange',
    about: 'move, reshape or add parts of a page; turn a note into a project, a report, a plan',
    meant: /\b(?:re-?arrange|re-?order|restructure|re-?structure|lay (?:it|this) out|split (?:it|this|the)|break (?:it|this) (?:up|apart|down)|into (?:a |an )?(?:table|check ?list|project|report|plan|timeline|gantt|board|how-to|one[- ]page brief)|as (?:a |an )(?:table|check ?list|timeline|gantt|board))\b/i,
    how: ARRANGE,
    actions: [],
  },
  { id: 'docs', about: 'write down how something is set up, run or done', meant: /\b(?:how[- ]to|runbook|write (?:up|down) how|document how)\b/i, how: DOCS, actions: ['save_doc'] },
  { id: 'clients', about: 'get ready for a client of a practice', meant: /\bget ready for\b/i, how: CLIENTS, actions: [] },
  { id: 'tidy', about: 'organise notes and folders', meant: /\b(?:tidy|organi[sz]e|reorgani[sz]e|sort out|clean up|file (?:these|my|the))\b/i, how: TIDY, actions: ['create_folder', 'tidy_list', 'tidy_apply'] },
  { id: 'templates', about: 'make or use a note template', how: TEMPLATES, actions: ['templates_list', 'template_apply', 'template_create', 'template_from_note'] },
  { id: 'assets', about: 'logos, pictures, brand colours', how: ASSETS, actions: ['list_assets', 'asset_details', 'asset_add', 'asset_update', 'brand_kit', 'brand_kit_set'] },
  { id: 'review', about: 'the weekly review', meant: /\b(?:weekly|project) review\b/i, how: REVIEW, actions: ['reviews_list', 'review_draft', 'review_apply', 'tidy_list', 'tidy_apply'] },
  { id: 'ironleaf', about: 'where things are in this app, connecting another AI app', meant: /\bconnect\b.{0,40}\b(?:claude|chatgpt|copilot|cursor|vs ?code|ai)\b|\bhow do i\b.{0,60}\b(?:ironleaf|settings?|app)\b/i, how: PRODUCT, actions: ['ironleaf_guide'] },
];

export const guideNamed = (name: string): Guide | undefined => {
  const key = name.trim().toLowerCase();
  return GUIDES.find((g) => g.id === key) ?? GUIDES.find((g) => key.startsWith(g.id) || g.id.startsWith(key.replace(/s$/, '')));
};

/** The jobs a question plainly asks for: two at most, so a question is never buried in rules. */
export const guidesMeant = (question: string): Guide[] => GUIDES.filter((g) => g.meant?.test(question)).slice(0, 2);
