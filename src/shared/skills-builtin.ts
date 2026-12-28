// SPDX-License-Identifier: AGPL-3.0-or-later
// The skills built into Ironleaf (24 Nov 2026, phase 3; src/shared/skills.ts has the shape and how they load). Written
// for Ironleaf, in its own words, from what its tools really do: the Office files, PDFs, designed documents, meetings,
// project reports, keeping notes in order, and writing a skill of the person's own. Tool names are the catalogue's
// (src/shared/vault-tools.ts); each AI reads them in its own names (wordsFor). Tools only Ironleaf's own chat has are
// said as such, so an outside AI knows to use what it has instead.

import type { Skill } from './skills';

type BuiltIn = Omit<Skill, 'source' | 'files' | 'path'> & { texts?: Record<string, string> };

const WORD = `# Word documents

Use this for any job with a Word document: making a new one, changing one in a project's folder, or reading one.

## Making a new Word document
1. Decide what it is for and who reads it. Write the whole text first, in Markdown: a title line (#), headings (##, ###)
   in a clear order, short paragraphs, lists where things are a list, and a table (| pipes |) where things compare.
2. Make the file with office_make (kind docx), kept with the project or note it belongs to. It is a real Word document:
   real heading styles (so Word's navigation pane and a table of contents work), real lists and tables, in the brand kit's
   fonts and colour when there is one.
3. When the person wants it designed (a report with a cover, a proposal, minutes, a technical design), make or find the
   note with the words, then design_document with format docx instead: the same words with a cover, contents and drawings.
4. Hand it over with its link as the tool gives it, and say in a line what is in it.

## Writing it well
- Lead with the point: a first paragraph a busy reader could stop after.
- Headings say what the section tells ("Costs rise 12% in March"), not just its topic ("Costs").
- One idea per paragraph, at most five or six lines. Plain words; Australian English.
- Numbers: units, dates written out ("3 March 2027"), the source of any figure. Never make a figure up.
- Tables for comparisons and figures; keep them to what fits a page's width (five or six columns at most).
- A page break is a line with only \`---\`. Tick-box lines (\`- [ ]\`) become ☐ in Word.

## Changing a Word document in a project's folder
- In Ironleaf's own chat: read it with file_read, then change words with edit_project_file (formatting is kept). A file
  you didn't make in this chat is never changed in place: the changes go into a new copy beside it.
- Bigger rewrites: write the new text and make a new document with office_make, naming it as the next version
  ("… v2.docx"); the original stays as it was.

## Reading one
- file_read gives its words (headings, lists, tables). Quote what it says with the file's link; never guess at a part
  that didn't come through.
`;

const EXCEL = `# Excel workbooks

Use this for any job with a spreadsheet: making a new workbook, reading one, or changing one in a project's folder.

## Making a new workbook
1. Work out the sheets first: one sheet per kind of thing (Budget, Transactions, Assumptions), the first row of each the
   headings.
2. Use real formulas for anything worked out, never a number you added up yourself: \`=SUM(C2:C20)\`, \`=B2*C2\`,
   \`=IF(D2>0,"Over","OK")\`. Put inputs (rates, prices, dates) in their own cells and point formulas at them, so the
   person can change one number and see everything follow.
3. Dates as dates (YYYY-MM-DD), numbers as numbers (no "$" or "," inside the value), percentages as decimals with a
   heading that says % (0.12 under "Growth %").
4. Make it with office_make (kind xlsx), kept with the project or note it is for. Headings come bold and frozen with a
   filter, columns sized to fit.
5. Check before you hand it over: every total's range covers every row; no formula points at an empty or wrong cell;
   no #REF!, #DIV/0! or #VALUE! can come from the formulas you wrote (guard a division with IF).
6. Say in a line what is on each sheet and which cells the person changes.

## Reading a workbook
- In Ironleaf's own chat, read_spreadsheet gives the whole workbook in short in one call: every sheet, its headings,
  which columns hold entries, its first rows. One look is enough; ask for a range only for something unusual.
- Elsewhere, file_read gives its sheets as text.
- Answer with the figures as they are in the cells, the sheet and cell they came from, and the file's link.

## Changing a workbook in a project's folder (Ironleaf's own chat)
- edit_project_file sets cells, clears ranges, or resets a filled-in sheet; formulas, formatting, merged cells and lists
  to pick from are kept. A file you didn't make in this chat is never changed in place: the change goes into a copy.
- "Keep it as a template", "a blank copy": make_template in one step, as the chat's instructions say.

## Good spreadsheet habits
- One table per sheet, starting at A1, no blank rows inside it.
- No merged cells inside data; totals in a row below the data or a column to its right, labelled "Total".
- Name sheets plainly (at most 31 characters).
`;

const POWERPOINT = `# PowerPoint decks and slides

Use this when the person wants slides, a deck or a presentation.

## Which way to make it
- A designed deck from a note (the plan, a report, minutes): design_document with kind slides. It saves as a PDF; give
  format pptx when they want PowerPoint: real text, tables and charts to change, with the note's full words under each
  slide. This is the best-looking result: prefer it when there is a note to start from.
- A quick deck from an outline you write (a talk, a training session, a draft to work on in PowerPoint): office_make with
  kind pptx and the slides. It is made at once, in a calm theme in the brand kit's colour and fonts, every slide's text
  editable, with speaker notes.

## Writing the slides
1. Start from the one thing the audience should leave with; the deck argues it.
2. Every slide's title is its takeaway, as a short sentence ("Sales recovered in Q3"), not a topic ("Q3").
3. Three to five short bullets a slide, at most about eight words each; the detail goes in the speaker notes.
4. Shape: a title slide, an agenda only when it runs past eight slides, section slides between parts, one slide per
   idea, and a last slide with the ask or the next steps.
5. Numbers: one figure per slide that matters, said plainly with its source. Never make a figure up.
6. Layouts in office_make: title, section, bullets, two-column (a comparison: before and after, options), quote (a
   customer's or a decision's words).

## Hand it over
Give the file with its link as the tool gives it, its slide count, and one line on how it runs.
`;

const PDF = `# PDFs

Use this for any job with a PDF: making one from a note, a designed PDF, or reading what one says.

## Making a PDF
- The note as it is, in the brand kit ("make this a PDF", "the minutes as a PDF"): note_to_pdf with the note. It is the
  same document Export to PDF prints, kept in the note's Files as a new version.
- A designed document (a report with a cover, a proposal, a project plan, a technical design, a dashboard, a poster,
  slides): design_document with the note, the kind and the brief in the person's words (who it is for, what to lead with).
- No note yet: write one with the words first (note_create, in the right place), then make the PDF from it.
- Only when the person asks for a PDF; a meeting or a note never needs one by default.

## Reading a PDF
- file_read gives a PDF's words (scanned pages are read too, when reading words in pictures is on in Settings).
- Answer with what it says (figures, dates, names) and the file's link; say which page when it matters.
- A form to fill in, a signature or changes inside a PDF can't be made here: say so in one line and offer the nearest
  thing (the answers as a note, or a Word document with office_make).
`;

const DESIGN = `# Designed documents

Use this when the person wants something that looks designed: a report, a proposal, a plan, a technical design, a data
sheet, a dashboard, a poster, slides and more, from a note, in their brand or in one of the ready styles.

## How
1. Read the source with note_read. Find linked evidence with connected_to and read the parts that support material claims.
   Identify the audience, decision, date range and source of each figure. Keep approvals, proposals and open decisions separate.
2. Plan the read before laying out the pages. Give each page a question to answer. Put the decision and primary evidence first,
   detailed evidence after it, and the next step with an owner and date where known. Preserve every source block for a report.
   For a short format, choose the evidence that serves the decision and keep the full material in the linked source note.
3. Call design_document with the note, kind and a brief that gives the reader, decision and evidence priority.
   A good brief: "For the board. Lead with the funding ask, then compare the options on one table. Mark pending figures."
   Attach the result to the source note. For multiple sources, use a synthesised note with links if saving a new note is requested.
4. Draw what is a drawing. A schedule, a set of parts that talk to each other, steps with a choice in them, options scored
   against each other or numbers that compare belong in a table or a \`\`\`figure block in the note, not in sentences: the
   document draws them. Name the kind after the word figure (gantt, network, flow, matrix, risks, bars, waterfall) and
   write a plain table under it, or let a table with dates or numbers in it be read as it stands.
5. Match the style to the reader: Blueprint, Drafting table and Schematic for engineers, Boardroom and Annual report for a
   board, Technical and Data sheet for dense detail, Editorial and Quiet for reading, Display for a room.
6. Use pdf for distribution, pptx for editable slides and docx for editable documents. Use xlsx for the note's tables and figures.
   A plain print of the note is a different tool. Use it when the person asks for a plain export.
7. Treat the design tool’s layout errors as work to fix. Revise the brief to give content room, group a heading with its evidence,
   or use a format that can hold the detail. Give the attachment link, format and reported page count only after the save succeeds.

## Which kind
- report: a designed cover, then every word, with headings, figures and tables.
- one-pager: the essentials on one page: the point, three to five facts, the ask.
- proposal: the problem, the offer, the price and terms, the next step.
- handout: two pages to give out at a meeting or a class.
- poster: one big message, a few facts, where and when.
- slides: a 16:9 deck, one idea per slide.

## What makes it good (tell the brief, when it helps)
- One clear point per page; the biggest type for the most important thing.
- Keep a heading with its first supporting item, a chart with its caption, and a number with its unit and date.
- Give tables room to wrap, repeat headers at page breaks and keep content clear of the footer. Add a page before shrinking type.
- A few colours from the brand kit, used for meaning (one accent for what matters), never decoration.
- Generous, even spacing; aligned edges; no boxes inside boxes; no stripes down the side of cards.
- Real figures with their source; never invented numbers or stock phrases.
- Without a brand kit it comes out plain and neutral; a brand kit (Settings, or brand_kit_set) puts their logo, colours
  and fonts on everything.
`;

const WORKSPACE_BRIEFING = `# Workspace briefing

Use this for a weekly review, handover, or a linked briefing across projects, meetings, people and packs.

1. Establish the scope and period from the request. Use vault_overview or projects_list for a workspace request, or vault_search
   and note_read to resolve a named source. Use ironleaf_guide and the current tool list for other packs. Read only the relevant
   records in the available scope. A pack being listed in the guide does not grant access to its records.
2. Use project_get and connected_to for owners, risks, workstreams, key dates and their relationships. Use tasks_list and
   meeting_items for open actions and decisions. A task already filed from a meeting is one action, with two sources.
3. Lead with what changed, what needs a decision and what happens next. Group actions by owner and due date. Mark missing
   owners, unclear dates and conflicting sources explicitly. Link the source next to each consequential finding using its returned path.
4. For a read-only briefing, return it in the conversation. If asked to save a briefing, use note_create or note_append as appropriate.
   If asked for a live dashboard or a document, load the matching skill before building it. Keep existing records intact unless a
   specific edit was requested and allowed in this connection.
5. Read a saved note or board back before reporting success. Say what was actually created or changed, with its link, and flag
   anything that still needs review. Keep an outgoing message as a draft until its send was explicitly requested and allowed.
`;

const MINUTES = `# Meeting minutes

Use this when the person wants a meeting written up, minutes taken, or actions and decisions pulled out of a meeting.

## Where things go in Ironleaf
- A meeting is one note of type meeting (in its project's or area's Meetings folder), named with the date and what it
  was, as Ironleaf names meetings. Find it first (meetings_list, vault_search) and bring it up to date rather than making
  a second.
- What it decided and asked for lives in the meeting's own note, linked both ways to its project: never copied into
  other notes, never a companion note ("Actions", "Summary").
- Its actions are the project's tasks already: don't copy them anywhere else.

## Writing the minutes
1. Who was there (each person linked as [[Name]] when they have a note), the date, and the project.
2. Summary: three to five lines on what the meeting was for and where it landed.
3. Decisions: each one line, with why when it was said ("Go with Rhino Ovens: cheaper install, same warranty").
4. Actions: tick-box lines with who and when, as said: \`- [ ] Send the revised quote — @Sam — Friday\`. An action
   nobody took stays without an owner; never guess one. A date never said stays out.
5. Open questions: what was asked and not answered.
6. Notes from the discussion only when they matter later; skip the back-and-forth.

## From a recording
- A recorded meeting's transcript calls voices You, Speaker 1, Speaker 2…; their names are on the meeting's page when
  the person set them. Never guess who a numbered voice is.
- Quote decisions and figures as they were said; leave out filler, side talk and anything said off the record.

## After
- A follow-up that would change another document ("this changes the lighting plan") becomes a task on the project
  ("Update the lighting plan: …") linked to that document, not an edit to it.
- When Weekly is on, show the follow-up words for review, then call weekly_add_meeting_review with the exact meeting path and the approved text. Reopen the draft to check the source link.
- A PDF of the minutes only when asked (note_to_pdf).
`;

const STATUS = `# Project status reports

Use this when the person wants a status report, an update for someone, or "where is this project at".

## Gather
1. project_get for the project: its summary, status, health, next steps, risks, decisions, dates, people and documents.
2. What changed lately: in Ironleaf's own chat, project_changes gives the files in its folder changed since it was last
   updated; read the ones that matter (newest and most telling first). Meetings since the last report: meetings_list.
3. What's due or late: today_get and timeline_get.

## Write it (one page; the reader is busy)
- Status in one word with health: On track, At risk or Off track, and one line on why. Be honest: if a date has slipped
  or a risk is live, say so. Never paint a project green.
- Since last time: three to five things done, each with where it came from (a meeting, a document's link).
- Next: the next steps with who and by when.
- Risks and issues: each with how much it matters and what is being done about it.
- Decisions needed: what you need from the reader, plainly, with a date.
- Key dates: the next milestones, and any that moved (from → to).

## Keep the project right
- Bring the project itself up to date as you go (project_log_update for the update, project_set_field for status and
  health), so the project page and the report say the same thing. A judgement call is proposed, not written straight in.
- Save the report where the person asks: a note in the project, a PDF (note_to_pdf), a designed one-pager
  (design_document), or a Word document (office_make). Default: a note in the project.
`;

const RESHAPE = `# Reshaping a page

Use this when the person wants a note, a project page or a pasted document put into better order, or made into another
kind of page: a project, meeting notes, a report, a plan, a checklist.

## Look first
1. note_read the page. List its parts (each ## heading) and say to yourself what each one is: a list, a table, a decision,
   things to do.
2. Ask what the page is for only if it isn't clear from the page or the request.

## Reshape it
- note_arrange does all of it in one call: move, rename, turn, add, under, apart, and whole (the page made into a project,
  report, meeting, plan, guide, design, decision, brief, programme or checklist).
- Whole first, then the finer moves. Whole puts what is there where that kind of page keeps it, and adds the parts that are
  missing with their columns ready and nothing in them.
- The words stay the person's. Never drop a line, never shorten one, never fill an empty part with a guess.
- Turn a part only when the shape helps: things compared are a table, work with days in it is a drawing:gantt, steps that
  must go in order are steps, things somebody has to do are tasks.

## Say what you did
- One or two lines: what is where now, and which parts are empty and waiting for them.
- They can do the same by hand with Arrange at the top of the note, and undo it there.
`;

const ORGANISE = `# Organising notes

Use this when the person wants their notes set up, organised, tidied or filed.

## Look first
- vault_overview and notes_list show how the notes are kept now: their areas (Work, Home, Family, Health, Me…: the
  folders at the top), folders, note types, properties, tags and naming. Follow what is there; don't impose a new system.

## Principles
- One note per thing: a project, a person, a meeting, a decision, a how-to. Find the note before making another.
- Every note belongs to an area; things for a project live in or link to the project.
- Notes of a type (person, meeting, resource, idea) go in that type's folder with type: and its fields as properties.
- Link generously with [[Title]]: people to their meetings, meetings to their projects, decisions to where they were made.
- How something is set up or done is a doc: one per subject, kept up to date in place.
- Quick thoughts go in the Inbox or today's note; filing them is a weekly job, not a reason to stop.

## Doing a big tidy
1. Say what you will change before changing much: the folders, what moves where, what merges.
2. Move and rename with note_move (links keep working), one group at a time.
3. Never delete to tidy: duplicates merge (keep every line), empty notes go to Recently deleted only when the person agrees.
4. The weekly tidy (tidy_list, tidy_apply) already finds duplicates, broken links, empty notes and notes in the wrong
   place: use its lines first.
5. End with what moved, what merged and what needs their call.
`;

const SKILL_MAKER = `# Making a skill

Use this when the person wants to teach the assistant a way of doing something ("always do my minutes like this",
"make that a skill", "remember how I write status reports") or wants to write or improve a skill.

## What a skill is
A folder in their notes holding <name>/SKILL.md: two lines of front matter and the instructions below. Ironleaf's assistant, and
every AI connected to Ironleaf, sees each skill's name and description, and reads its instructions when a job matches.

\`\`\`
---
name: board-report
description: Monthly board report for the bakery. Use when asked for the board report, a board update or the monthly numbers for the board.
---

# Board report
1. …
\`\`\`

## Writing one well
1. Name: a few words, lower case, joined with hyphens (board-report, client-onboarding).
2. Description: the most important line, because it decides when the skill is used. Say what it does **and** when to use
   it, with the words the person would really say. Under about 300 characters.
3. Instructions: numbered steps for the job as the person does it, what good looks like, and what to avoid. Concrete
   beats general: their headings, their order, their tone, where the result is saved, who it goes to.
4. An example of a finished result, short, when the shape matters.
5. Keep it short (under about 500 lines). Long reference material goes in other files in the skill's folder (for
   example reference.md or template.md), named in the instructions so they are read only when needed.
6. Never put passwords, keys or private details in a skill.

## Saving it
- skill_save with the name, description and instructions writes Library/Skills/<name>/SKILL.md (or Skills/<name>/ when
  the notes aren't kept by area). Saving again with the same name brings it up to date.
- A skill needs a name of its own: a built-in skill's name can't be taken. To do a built-in's job their way, save it under
  another name (my-pdfs); they can switch the built-in one off in the same list.
- A new or changed skill isn't used until the person looks it over and switches it on in Settings › AI › Skills.
- After saving, say that in one line, and when it will be used.
`;

/** The skills built into Ironleaf, by name. */
export const BUILT_IN_SKILLS: readonly BuiltIn[] = [
  {
    name: 'workspace-briefing',
    title: 'Workspace briefing',
    about: 'Reviews linked work across projects, meetings, people and packs.',
    description: 'Use for a weekly review, a handover, or a briefing across the workspace. Finds what changed, what needs a decision and what is next, with sources.',
    body: WORKSPACE_BRIEFING,
  },
  {
    name: 'dashboards-and-canvases',
    title: 'Dashboards and canvases',
    about: 'Builds a live briefing, compares projects and connects stages of a workflow.',
    description: 'Use when someone wants to create or extend a dashboard, compare projects, monitor a budget or follow work across packs on a canvas.',
    body: `# Dashboards and canvases
1. Identify the decision the dashboard supports. Use projects_list and vault_search to resolve actual source names and paths. Use ironleaf_guide to find workflows and inspect the tools available on this connection. In side chat open the extended tool catalogue when a dashboard or canvas tool is needed.
2. Choose briefing for a lead source with supporting evidence, comparison for parallel projects, or sequence for a handover. Choose a project source for live status, open actions, dates and risks. Use a budget source for spending against limits. Use a pack source for an on-demand insight; its optional metric must be a read-only operation for that pack with no required arguments.
3. Use dashboard_create for a new board. A comparison of two projects needs two project sources. For an existing board use canvas_get first, then dashboard_add_sources to preserve its arrangement (a project already on it gets the panels it is missing) and canvas_add for cards of real detail. Use canvas_change to move a card or canvas_add to label a relationship. Use links between sources only when their meaning is known.
4. Read the saved board with canvas_get. Check its path, ordered source sections, panel IDs, linked passages and connections. For a briefing, follow the sources with the project, note and pack tools before reporting any figures or decisions. Report what was saved and how to open it from Dashboards. The reader and the canvas open the same file. Financial figures and private pack summaries stay at their sources.
5. For follow-up work in a pack, use the enabled pack's own tools and read the result back. A meeting decision, a paid bill and an edition ready to print are different states. Report an external delivery only when its own action confirms it.`,
  },
  {
    name: 'word-documents',
    title: 'Word documents',
    about: 'Makes, changes and reads Word documents: reports, letters, procedures.',
    description: 'Make, change or read Word documents (.docx): reports, letters, procedures, any written document as a Word file. Use when the person asks for a Word document or a .docx, or to change or read one.',
    body: WORD,
  },
  {
    name: 'excel-workbooks',
    title: 'Excel workbooks',
    about: 'Makes, reads and changes spreadsheets, with working formulas.',
    description: 'Make, read or change Excel workbooks (.xlsx): budgets, trackers, lists, models with working formulas. Use when the person asks for a spreadsheet, an Excel file or a workbook, or for figures from one.',
    body: EXCEL,
  },
  {
    name: 'powerpoint-decks',
    title: 'PowerPoint decks',
    about: 'Makes slides: designed from a note, or quickly from an outline.',
    description: 'Make slides, decks and presentations, designed from a note or quickly from an outline, as PowerPoint (.pptx) or PDF. Use when the person asks for slides, a deck, a presentation or a PowerPoint.',
    body: POWERPOINT,
  },
  {
    name: 'pdfs',
    title: 'PDFs',
    about: 'Makes PDFs from your notes, plain or designed, and reads what a PDF says.',
    description: 'Make a PDF from a note (plain or designed) and read what a PDF says. Use when the person asks for a PDF, or asks about a PDF in their notes or a project’s folder.',
    body: PDF,
  },
  {
    name: 'designed-documents',
    title: 'Designed documents',
    about: 'Turns a note into a report, plan, technical design, dashboard, poster or slides, in your brand or a ready style.',
    description: 'Turn a note into a designed document: a report with a cover, a proposal, a project plan, a technical design, a data sheet, a dashboard, a poster or slides, with real charts and drawings. Use when the person wants something to look designed or professional.',
    body: DESIGN,
  },
  {
    name: 'meeting-minutes',
    title: 'Meeting minutes',
    about: 'Writes minutes with decisions, actions, owners and dates, from notes or a recording.',
    description: 'Write meeting minutes the Ironleaf way: attendees, summary, decisions, actions with owners and dates, open questions, from notes or a recording. Use for minutes, a meeting write-up, or actions and decisions from a meeting.',
    body: MINUTES,
  },
  {
    name: 'project-status-report',
    title: 'Project status reports',
    about: 'Writes an honest status report from the project, its files and its meetings.',
    description: 'Write an honest project status report from the project, its recent files and meetings: health, what was done, what is next, risks, decisions needed. Use when asked for a status report, a project update or where a project is at.',
    body: STATUS,
  },
  {
    name: 'reshape-a-page',
    title: 'Reshaping a page',
    about: 'Puts a page in better order, or makes it into a project, report, plan or checklist, with every word kept.',
    description: 'Rearrange a note or make it into another kind of page (a project, report, meeting notes, plan, checklist), turn lists into tables or drawings, with every word kept. Use when asked to restructure, reorder, reshape or convert a page.',
    body: RESHAPE,
  },
  {
    name: 'organise-notes',
    title: 'Organising notes',
    about: 'Sets up and tidies your notes: areas, folders, types, links and duplicates.',
    description: 'Set up, organise or tidy the person’s notes: areas, folders, note types, links, merging duplicates and filing. Use when asked to organise, tidy, file, restructure or set up notes.',
    body: ORGANISE,
  },
  {
    name: 'skill-maker',
    title: 'Making a skill',
    about: 'Writes a skill of your own, so the assistant does a job your way every time.',
    description: 'Write or improve a skill of the person’s own, so the assistant does a job their way every time. Use when they say "make that a skill", "always do X like this", or ask to write or change a skill.',
    body: SKILL_MAKER,
  },
];

/** The built-in skills as skills. */
export function builtInSkills(): Skill[] {
  return BUILT_IN_SKILLS.map((s) => ({ ...s, source: 'built-in' as const, files: Object.keys(s.texts ?? {}) }));
}
