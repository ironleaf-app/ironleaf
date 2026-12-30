# Ironleaf version history

What changed in each version, newest first, in plain words. The app shows this list in Settings › About and
updates, and adds any newer release from https://ironleaf.kaitiaki-it.com/download/versions.json when it can reach
the website. `tools/release.mjs` takes a release's notes from here when `--notes` is not given.

Format: one `## <version> — <YYYY-MM-DD>` heading a release, then one `- ` line a change.

## 10.7.0 — 2026-12-31

- Ask AI does what you tell it. “Delete it and any others like it”, “move that to Finished” or “do the same with the rest” is done at once, with Undo, instead of being put on a button first. New words for a note still stand in pencil until you keep them, and where your team has said the assistant always asks, it still does.
- Before it deletes on a general word like “the others”, it reads each note through, keeps what holds a decision, a warning, a how-to or a question for you, and says what it kept and why.
- Typing “do it”, “yes” or “leave it” under something that waits for a yes carries it out there and then.
- Typing in a conversation no longer brings up a list of notes and commands over the answer. Press Ctrl+K to look for something, or start with > for a command or # for a tag.
- “Plan my day” and “What should I do first?” give three to five things to do, in order, each with why, in place of a long list of all that is late.
- When it says how many tasks are late, it is the number Today shows. What other people have, and whole projects past their day, are told apart.
- “Put that on my list for tomorrow” moves a task that is on your list already to that day, in place of asking you or adding it twice. What somebody else has stays theirs.
- What stands beside an answer is only what the answer points at, each with a line worth reading: never a guess, a bare property or a web address.
- An answer keeps to the middle of its page, with its sources in the margin.
- A note that has been deleted shows as its name in a conversation, not as a link that would make it again.
- Opening an old conversation to read it no longer gives it today's date.
- Any page can be pushed out to fill the window. Press Ctrl+Shift+\ or the arrows at the top of the page: what is beside it goes and its words run the whole way across. It stays so on every page until you press them again. It is in the page's menu and in Settings, Look too.
- Opening something opens that and nothing else. A list no longer stays open beside the note you opened from it. Two pages lie side by side when you ask for it: hold Ctrl as you press, or choose “Open beside”. Each then has half.
- Two pages of a notebook side by side have one row of section tabs over them, not two.
- What is beside a list is as tall as the list, and an empty note no longer leaves a bare column there.
- A menu that opens beside another, at the right edge of the window, opens to its left and no longer covers the line you pressed.
- Words typed straight after naming a new free page are all kept. Before, a fast typist could lose a letter, or the whole first line.
- Ironleaf is not affiliated with or endorsed by the makers of other notes apps.

## 10.6.0 — 2026-12-30

- Notebooks: a folder of yours opens as a notebook, with a coloured tab along the top for each section and its pages down the side. They are on the side menu where Notes was, and all your notes are one press away inside.
- Drag a tab or a page to put it where you want it, or drop a page on another tab to move it there. Links to it follow, and Undo puts it back.
- Make a page under another page, fold the ones you don't need, and go from page to page with Ctrl+Page Down and Ctrl+Page Up.
- Free pages: click anywhere on the page and type. Words, pictures, tables and ticks each stand where you put them, and you can write over the top with a pen.
- Drag a box by the bar along its top and widen it from its right edge. A box that grows moves what is under it, so nothing is covered.
- Turn any page into a free page, or a free page back into an ordinary one, from its menu. Not a word is lost either way.
- A free page is still a plain note. Its ticks are in Tasks, search finds its words, it prints as it looks, and other apps show its boxes one under another.
- Pages from OneNote open as notebooks. A page with things side by side comes in as a free page with each part where it stood.
- A notebook’s tabs, colours and page order go with it when you sync between computers.
- “Write as a book” has become Notebooks. The page where the AI answers from the notes in one folder is now called Study.
- Find keeps the keys while you are typing in it.
- A page’s whole name, typed and Enter pressed, opens that page. A line in a note about a thing of that name could come first.
- “New in 10” starts with Notebooks and Free page, each with a press that opens it.
- Shortcuts in menus name the arrow and page keys as they are on your keyboard.
- Ironleaf is not affiliated with or endorsed by the makers of other notes apps.

## 10.5.2 — 2026-12-30

- Sub-tasks stay under their task. The second one and those after it were drawn as if they stood on their own.
- OneNote comes in properly: each section is a folder, and each page a note with its title, day, ticks, lists, tables, colours, highlights, pictures and links to other pages, in the order it had.
- Before anything is written, a OneNote import names what the export leaves out, such as attached files. Bringing a newer export in later keeps what you changed.
- Undo an import from any app and you can bring it in again. It used to say you had removed the notes, and leave them out.
- The Import page now offers to undo the last import from Evernote, Logseq, OneNote, Google Keep, Roam, Readwise or a folder after you have closed its box and had a look. The empty folders it made go too.
- Undoing a Notion or Markdown folder takes its pictures out with its notes.
- Notes from a OneNote meeting have the day the page was made as the day of the meeting.
- “Write as a book” no longer lists a folder of pictures as a chapter with no pages.
- Ironleaf is not affiliated with or endorsed by the makers of other notes apps.

## 10.5.1 — 2026-12-30

- Bring your Logseq folder in as it was: tasks with their days, times, repeats and time spent, links to a page or a single line, pictures at their size, PDF highlights, quotes, tips, tables and numbered lists. Pages inside pages become folders, and journals become your daily notes.
- Before anything is written, the import lists what it will leave out and why. The folder it reads is never changed.
- Bring the same Logseq folder in again later: new pages come in, changed ones are brought up to date, and what you wrote here is kept.
- A link to one line says the note’s name, never its folder or a code.
- Time spent on a task reads “45 min spent” on its line.
- A note’s facts keep to even rows: no empty line under the tags.
- A wide picture gives way in a narrow window, so no line runs off the edge.
- A folded line’s mark matches the page, light or dark.
- Adding a task and then changing a price or a day in another note are said as two things, never joined into one message.
- Ironleaf is not affiliated with or endorsed by the makers of other notes apps.

## 10.5.0 — 2026-12-29

- Enough for today: when what is left won’t fit before you stop, Today says so and offers a day with room for each. When it is all done, it says that instead.
- Finish the day and it walks through tomorrow with you: two things at once, a place with no time to get there, a paper you will need. Each is put right there.
- Once your notes hold six weeks of ticks, Plan my day puts the hard thing in the hours you do hard things in, and says how much you really get done on a day like this one.
- Deep work with a door: start something and shut the door. Notices wait, except your own reminders and the people you let in, and you are told in one go who knocked.
- Before you leave the house, Today says what to take: the papers, what you said you would bring back, what the meeting note asks for.
- Read me the week: what was done, what was settled, who is waiting and what is coming, read aloud in four minutes at most, or kept as a note.
- A job put off five times is asked about once: make it smaller, give it to somebody, give it a day that holds, or let it go.
- A new project’s first plan comes from your finished ones like it: the steps they share, in the order they were really done, with days worked back from the day it is due.
- What the last ones like it took: the days, hours and money your last three like this really took, before you promise a day or a price.
- The last safe day to ask somebody stands on each step that waits for them, less how long they usually take.
- Cut a plan down: what could go, what could be done smaller and what nobody would miss, each with its reason, tried in pencil first.
- Pull one thread: from a step’s menu, everything that hangs from it, and what a week’s slip would move.
- Each key date is drawn sure, likely or doubtful, from the steps before it and how their days usually go.
- A project that looks the way your late ones looked says so, and names them. One that is running late shows what each week costs, from what its own notes say it pays.
- “Next time, order the glass first” comes back when another project gets to the glass.
- When the price, the day or the person a decision stood on changes, it is said once.
- Steps done outside can wait for weather. It is off until you turn it on and choose a town. The forecast comes from MET Norway and the town is looked up with OpenStreetMap; nothing in your notes is sent.
- Hand a project over with a page of what you know, or watch one built from its own notes in about a minute and save it as a web page.
- Somebody you usually hear from and haven’t is said on Today, with the last thing between you and a letter that picks up from it.
- Writing to somebody, you see how they like it, when it is night where they are, and that they are away. The message can be kept until then.
- When somebody finishes what you were waiting for, a line of thanks is ready to send.
- A project’s page says when a team it counts on has never been asked, and when two people are doing one job.
- Everyone’s week by person, for the family: the car, cooking, pick-up and the bins, what clashes, on one page to print.
- The next meeting of a run opens where the last one stopped.
- Give things on an agenda their minutes, and the one being talked about says how long it has left.
- A line that goes against something settled before is underlined while the meeting is still on, with the old words and when they were settled.
- Each decision can keep who wanted it, who didn’t and why.
- Something raised in three meetings running with nothing done is said once, and a meeting whose agenda is already settled says it needn’t happen and drafts the note to send instead.
- Before it goes: a page or a message is read for the hard part buried down the page, what its reader will ask, and what could go without losing a fact.
- Turn a page over: the front is for others and the back is for you. The back is never sent, shared, printed or read by AI.
- With an AI connected, a draft can be put the way you write, from pages of yours you choose, and one page can be made for another reader and kept in step with the first.
- Write in the margin of a line without touching it, and find every margin on one page.
- A long note that has become three subjects lays itself out divided, a summary says when it has gone out of date, and two notes can be laid side by side with only what differs showing.
- While you type, everything but your paragraph steps back.
- Type “where is the ladder” and the first answer is where your notes last said it was.
- Ask what was done the last time something failed, and Find lays the lines out in order, to the one that put it right.
- When your notes call one thing two names, looking for either finds both. Rest on a short form and it says what it stands for.
- See what changed your mind: one subject from the first time you wrote about it to now, and the note where it turned.
- Paste an email, a chat or a table and one quiet line says what it holds: asks, days, amounts. One press puts each where it goes.
- A photo of a receipt, a label or a whiteboard is read on this PC, for you to check and put away.
- Open a PDF form and the boxes your notes can answer are filled in on a copy, each saying where it was written. What is yours to sign is left to you.
- Think aloud into a note and have it back in order, in your own words.
- The bill that crept up, the trial you never cancelled and the number ten times its neighbours are each said once, with what to do about it.
- Change a price or a rate once, and what still says the old one is offered with the new.
- Prices, phone numbers and rules nobody has touched for a year are asked about: still true?
- The house and the cars keep a diary from what you ticked and wrote, with the part’s number or size.
- Work, home and the project you love can each have their own page colours, and a project’s desk can be laid out again as you left it.
- What the AI has seen: every note an AI has read, when and what for, and a press that keeps one from all of them. Any line an AI wrote opens to the lines of yours it stands on.
- A will for your notes: a sealed file for each person you choose, opened in any browser with a card of words.
- The weekly review has what went well, in sentences you can send to somebody.
- A big library costs less to keep up with after a change, and every part reads an email the same way, whoever wrote it down.
- New in 10 opens with all of these, by what they are for.
- The card beside a list keeps to the window whatever the note is called, and every word in it can be read.
- A line that is too long ends at the end of a sentence, never where the room ran out, on Today, Meetings, Notices, Find and every list.
- One scroll bar to a page. A wide table or a timeline no longer puts a second one beside it.
- The list at the side always shows the page you are on, and a folder says the same number there as on its own page.
- Amounts, months and short forms in a note’s fields read as people write them: $1,250, September 2026, GST.
- Dashboards put what is still empty last, and a chart or a ring is drawn only once there is something to draw.

## 10.4.0 — 2026-12-29

- Now: Today opens with the one thing to do next, why it is that one, how long it takes, and what comes after it.
- Ahead: the weeks to come laid out around your meetings and days off, with what won’t fit, the last day each thing can start, and a week kept in one press.
- A moved day, carried through: change a date once and the letters, notes and tasks that still say the old one are found and changed together, with one Undo.
- Empty your head: type everything on your mind, a line each, and every line finds its own place: a project, a person, your shopping or a reminder.
- The next note, already started: a note you write every week or month is ready the day before, with what was still open last time.
- What decides the finish: a project says when it will really end, from how late things usually run, and which step is worth pressing.
- Going away: pick the days and it sorts what fits before, who could have the rest and what is coming in, and writes the note you leave behind.
- Questions, answered since: the AI reads your later notes against each open question, and what it finds stands under the question with the note it came from.
- What comes round: do a thing every few weeks and Today says when it is about due again, with nothing set up.
- What a project is missing: the steps your finished projects like it had and this one doesn’t, with the day each would fall on here. The AI finds the ones that were put in other words.
- A task that starts with somebody’s name, “Priya to confirm the date”, is theirs wherever tasks are counted.
- Today’s Also shows its first ten lines, and the rest at a press.
- What’s new in 10 has the weeks ahead and Empty your head to play with, on made-up lines.
- A long name in a small space is cut at a word, never in the middle of one.
- Newer parts underneath, among them the diagram, sign-in and build packages.

## 10.3.0 — 2026-12-29

- Design is made again. One note becomes any of eighteen kinds of document: a report, proposal, brief, handout, newsletter, slides, one-pager, poster, dashboard, status report, project plan, minutes, decision record, technical design, runbook, data sheet, drawing sheet or workbook.
- Design has fifteen styles, from Blueprint, Drafting table and Schematic to Boardroom, Swiss, Editorial and Broadsheet. Any style works with any kind, in your own brand’s colours, fonts and logo.
- A design saves as PDF, Word, PowerPoint or Excel. The Word file has real headings and tables, the PowerPoint has charts you can edit, and the workbook has working sums.
- Every part of a design can be moved, hidden, retitled or drawn another way, and Design says what is still wrong with the pages before you save.
- Designs are laid out on your own PC with no AI at all. With an AI connected, say who it is for and what to lead with, and it edits the document to suit.
- Arrange opens any note or project as its parts. Drag them, add one of 41 ready-made parts, take one off, put one inside another, or make its sections parts of their own.
- In Arrange, a part can turn into something else: a list into a table, a board, a plan on a calendar, steps or a chart, and back again.
- In Arrange, a part can go to another note, or become a note or a project of its own, with a link left behind if you like.
- Arrange makes a whole page into a project, meeting notes, a report, a decision, a how-to or a technical design, with every word kept.
- Look over finds what makes a page hard to read: two parts with one name, an empty part, bold lines standing in for headings, a paragraph too long to take in, a table that would be clearer drawn. Each has a one-press fix.
- With an AI connected, tell Arrange what the page should become, and it is set out that way for you to look at first.
- Nothing in Arrange is written until you keep it. You see what would change first, and one press takes it back.
- Notes can hold thirty-nine kinds of chart and drawing, made from a table or a few typed lines: numbers, plans, risks, flow charts, swimlanes, system drawings and more. They go into Word and PDF with the page.
- A logo or drawing saved without a size of its own (most SVG logos) is whole in Word, PowerPoint and Excel files, keeps what it leaves clear, and shows in a note where nothing did.
- Sixteen new looks for anyone who likes the blue grid: Cyanotype, Whiteprint, Site plan, Isometric, Cutting mat, Brownprint, Hectograph, Redline, Night shift, Lab book, Survey, Sea chart, Mainboard, Honeycomb, Ledger and Pinstripe.
- The Look page has a line that jumps to each family of looks, and opens with the family of the one you have on.
- Eight new covers for the desk behind your pages, such as graph paper, contours and circuit, in your own colours.
- AI apps you connect can design a document and rearrange a note, if you let them change things.
- A Word file opens as its pages: its own fonts, colours, tables, pictures, headers and page numbers, two pages side by side where there is room.
- Charts inside a Word, Excel or PowerPoint file are drawn where they stand, in their own colours, from the figures the file keeps with them.
- PowerPoint slides are drawn as slides, with small ones down the side to turn to and what to say under them.
- An Excel workbook opens as its sheets, with its colours, widths, merged cells and figures as Excel writes them. A CSV fits the page.
- Plain text, recordings, pictures, fonts and compressed folders each fill their page too.
- Any file is found by its name from the line and in Search: a Word document, a workbook, slides, a recording, or a picture you named. Type the whole name and Enter opens it, also when it was added a moment ago.
- What is known about a file stands beside it when there is room, and only what is known: empty questions wait behind one button.
- Resting on a link to a file says what it is and how large.
- Pages use the whole of a wide window, and Rewind, Weekly, Settings, Design and the packs use the space beside their lists.
- Bookmarks, Reading list, Put down, Changes, Files and Recently deleted no longer open to a blank page: they show what you could start with.
- Long file names read whole in the list at the side.
- A day written like 2027-01-12 reads as a day in lists, cards and a project’s next step, and is never taken for the step’s name.
- A finished task says the day it was done, and a planned one the day it was planned for, never how many days late.
- A command with a long name is found by typing its name.
- A Word file turned into a note no longer shows stars around a bold name.
- Marks for days close together on a project’s line no longer lie on one another.
- With AI switched off, the page about rules for AI apps goes too.

## 10.2.0 — 2026-12-28

- A project page shows every table in a part, in the order you wrote it. A second table was never shown, and words written above a table came out under it.
- When another program goes through your notes, the Inbox says so. Changes shows which notes, what each one lost, and brings a lost line back with one press.
- Tidy finds the notes that are hard to read because everything in them is bold or set as code. One press sets them plain, and not a word changes. Import offers the same for what it brought in.
- Times, amounts and names between code marks read as words. Commands, paths and settings still look like code.
- A report that comes every day is one row in Notes and in the folders, with the earlier ones under it.
- A task with a day in its words, like “deadline 12 Jan”, is offered that day on the Tasks page. One press gives it, and never without you.
- “It was due 3 December” in the middle of a sentence is no longer taken for the task’s own day, and “the proof is due 4 January” keeps its words.
- Settings can write a short file that tells AI apps working in your folder how to write in your notes: plainly, and with nothing of yours taken out.
- The column beside a page shows the five nearest pages. Two with one name say where each is kept, and a page that only lists links comes last.
- The parts of a project stand on one line at the top of its page, and what doesn’t fit is behind More.
- A project’s History no longer offers steps that were finished long ago, and in lists it says whose History it is.
- A table that fits the page stays a table, links in a table look like links, and a timeline says the whole of a long name.
- What Ironleaf writes or moves itself is no longer said, in the story of a line, to have come from outside Ironleaf.
- A day written like 2027-01-06 in the words of a task reads as a day in lists and on boards.
- A long folder path leaves out whole folders where there is no room, and never runs into the word count.

## 10.1.0 — 2026-12-28

- The page you open has the window. One column at the most lies beside it, never more than about a quarter of the width.
- Hide that column with one press and bring it back with one press. Ironleaf remembers. It is in Settings and in the line you type in too.
- Two pages side by side: the one in front always has the bigger share, and only one other lies open with it.
- Words are never set in a thin strip. Where a list has less room, the day and the facts go under the words, and the words keep the line.
- Tables go by the room they have. With enough, they are tables; with less, each row is a thing with its facts under its name.
- A person’s page is laid out again: who they are, how often you meet and what you owe each other, across the whole page.
- Sources beside an answer have a column wide enough to read, and a goal’s name keeps its line in a slim card.
- Who has what on a project gives each name its own line, so a long name is never broken in the middle.
- Names in a sentence wrap like the words around them, and never leave a full stop alone on the next line.
- Words you put under a task line up with it and read as words, in the editor and on the page. They could look like code, or step out of line.
- Today no longer slides sideways when its note holds a long web address or a wide table.
- A task with a dash in the middle of its sentence keeps all its words. What came after the dash could be taken for a person’s name, drawn as one long label and left off the Tasks page.
- A numbered list inside a coloured box shows its numbers.
- “Next steps” on a project shows the tasks that stand under another heading, where it used to say there was nothing left to do.
- A day in a sentence that has gone by (“it renewed on 27 December”) is no longer taken for the task’s own day.
- A file’s name is shown whole under its picture, so two that differ only at the end can be told apart.

## 10.0.1 — 2026-12-28

- An answer you put into a note, or anything you type, paste or cut, can no longer land among the note’s properties.
- A note where that has already happened says so, and one press puts it right: the properties come back from an earlier copy, the words go under them, nothing is lost, and Undo takes it back. With nothing to go by, it shows them as text instead of guessing.
- Selecting everything and typing no longer takes the note’s properties with it.
- An assistant can no longer leave a note’s properties so they can’t be read.
- Press anywhere on the blank paper just under a note’s words and you can type there.
- Find in a note looks only at what you can see.
- “Write it up” on a meeting works however soon you press it. Pressed too early, it used to do nothing.

## 10.0.0 — 2026-12-28

- Lean back from a long note (Alt+- or hold Alt and turn the wheel) and it folds down in front of you: to its key lines, a short version, its headings and jobs, then one line. Every word left is your own, in its own place, with no AI.
- Say you have 1, 2 or 5 minutes, and Ironleaf keeps what can be read in that time. Copy the short version, or put it at the top of the note.
- Numbers in a note can work. Name the van’s price, and any sum that uses it keeps itself up to date, in other notes too. Pull a number sideways and everything that stands on it moves.
- Pull on an answer to work backwards: “Make it $30,000 by changing…” shows what each number would have to be.
- Type a sum and an equals sign, and the answer is offered. Draw a graph from a line such as y = x^2 - 4, and see an equation solved step by step. The file is still plain words.
- Where this line came from: right click any line to see who wrote it and when, what it said before, and the page or note it was copied from. Any earlier wording goes back with one press, in that line alone.
- Show who wrote what: how much of a note is yours, the assistant’s or pasted in, with a mark beside each line.
- Rewind: drag along a scale of days and see all your notes as they were at the end of any one, with what was still to do and how your projects stood. Put one back, or several together, with one Undo.
- Send a note to be filled in. It makes one page that opens in any browser. They fill in the gaps, tick boxes, leave remarks and send the file back, with nothing to install, no sign-in and nothing kept on the web.
- Drop the file that comes back on Ironleaf and its answers stand in pencil on your note, each to keep or rub out. With two or more back, see them side by side, with prices added up and choices counted.
- “Tomorrow”, “on Friday” and “in three weeks” say which day they meant, once that day has changed. One press writes the day in.
- Gone by: a page of lines that are probably no longer true, such as something that was going to happen on a day now past. Say it happened, it is still to come, it is still true, or change it.
- Mark a note as checked, for a month, a year or for good, and it asks again when the day comes.
- Draw on your notes with a pen, a finger or the mouse. What you draw is tied to its words and goes with them when you type above, change the width or change the size.
- Hold still at the end of a stroke and it becomes a clean ring, line, arrow, box or tick. There are three pens, a highlighter, a rubber and a lasso, and Play draws it all again.
- Ruled, squared or dotted paper in six colours, with your words standing on the lines. Put the pages of a PDF in a note and write on them.
- Draw while a note is being recorded, then press the drawing later to hear what was being said.
- Try it in pencil: push a project’s days and money about over the real plan and see at once what it does to the finish, the budget, what becomes late and who has too much on. Keep a try, or rub it out.
- Put it down: say what you were about to do and the desk clears. Pick it up later and every sheet lies as it did, with what has changed since.
- Blocks of your own: small working things that stand in a note. Ten are ready to use, such as a countdown, habits, a score and a loan. Each is a plain note you can change, runs sealed with no internet and no way to your notes, and waits for your yes if somebody else made it.
- Tabs in a note, and a filter on any table that says how many rows fit and what they add up to.
- On a long page, the headings you are under stand along the top edge. Press one to go to it.
- Graphs and solved equations are drawn on the websites you publish.
- The first time a note is changed, what it said until then is now kept too. Before, the oldest copy was from after the first change.
- Fixed: a long table that ran over several pages could lose rows when printed or saved as a PDF. Every row is there now, wide tables are drawn smaller to fit, and the headings are repeated on each page.
- Fixed: a mark written with a backslash before it showed the backslash on published websites.
- Fixed: in the looks with a dark desk (Library, Bushland, Red earth and Blueprint), "New note" at the top of the window could hardly be read.
- Fixed: sharing a note by e-mail left its PDF in the computer's temporary folder, where on Linux anybody else with a login could read it. It now goes in a folder only you can open and is cleared within the hour, and what older versions left there is cleared too.
- Fixed: a message at the foot of the screen could cover the buttons of a tall window.

## 9.0.0 — 2026-12-27

- A bar of tools along the top of every note: styles, fonts and sizes, bold, italic and underline, text colour, highlighter, left, centre, right and justified, line spacing, lists, links, pictures and tables. Type what you want in Find a tool, or take the bar off.
- Colours, sizes and centring are kept in your note as plain text with a small tag round the words, so nothing is lost in another app. How Ironleaf writes a note is set out in docs/FORMAT.md.
- Markdown’s marks stay out of sight until you are on them. Settings can keep them showing.
- Tables you type straight into. Drag a column wider, drag rows and columns into another order, colour a cell, put a tick-box in it, sort, and add up a column. Cells copied from Excel or Google Sheets land as cells.
- Turn a table into notes, a row each, and one Undo puts the table back. A column of dollar amounts sorts and adds up.
- Pictures you size by the corner, put left, right, in the middle or beside your words, caption, crop and draw on. The first picture is always kept.
- Sections that fold away, a list of what is in the note, and page breaks.
- Press / for anything you can put on a page.
- Pages: see a note on real paper while you write, with your own words along the top and the foot, page numbers, and A4, A5, Letter or Legal, upright or sideways.
- Save a note as a Word file, with its headings, tables, pictures and colours. Pasting from Word keeps its shape too.
- Double-click a Markdown file on your PC and it opens in Ironleaf, if you ask for that in Settings.
- Search forgives a wrong letter. Ctrl+K understands plain words: “make this bigger” finds the size.
- Columns that know what they hold: one of a few choices with a colour each, several of them, a person, a file, a link, an email or a phone number. Change a choice’s name once and it changes in every note.
- New rows, cards and notes can start from a template, and a folder can have one of its own. Put a template on a note you already have, and it adds only what is missing.
- Thirty-one ready-made setups on the Templates page, each with a picture of what you get.
- Rules can run at a time, every week, or when a date comes round. One that arrives with a shared or synced folder waits until you say yes to it on this PC. A button in a note can do several things one after another.
- Check these: after a meeting is written up, its names, dates and amounts are listed beside the words they came from, the doubtful ones first. Put one right and it is right everywhere.
- One switch hides all of the AI. Nothing is sent to it, and every button, menu and setting for it goes.
- Speech can be written down on this PC. Fetch the speech model once, 136 MB, in Settings, and nothing you say leaves your computer. English only for now.
- Fixed: dictation and recordings could miss your first few words while the microphone was waking up. They now say they are listening only when they are.
- On your phone, notes show their colours, tables, pictures and folds as they look on your PC. So do shared links, branded PDFs and words copied with their formatting.
- A shared link’s passcode can be read as you type it, and copied to send another way.
- Ironleaf holds much less memory once you leave it alone for a few minutes.
- A new note opens faster, most of all when you have a lot of notes.
- Ctrl+U now underlines, as it does everywhere else. Making a link is Ctrl+Shift+U.
- Fixed: pasting from Word could lose the shape of lists and tables.
- Fixed: a time inside a tick-box line could be taken for something else and dropped.
- Fixed: a link to a web page with brackets in its address stopped at the first one on the phone.
- Fixed: a new note was hard to start from some pages. New note is always at the top.

## 8.0.0 — 2026-12-26

- A meeting finishes itself. Record it, press Write it up, and the notes, the tasks, the project and a follow-up email are all waiting in pencil. Keep it all, or leave out any line first.
- In the project it ticks off what was finished, moves the days that changed, sets how it stands and how far along it is, adds what could go wrong, and writes a line for its log.
- Every change to the project shows the words it came from and when they were said. Press the time to hear them.
- A change is only made for something really said. The words are looked for in the recording, and the days are worked out by the app, not by the AI.
- The follow-up email says what is finished and what moved, what was decided and who is doing what. Read it, change it, then open it in your mail or copy it. Ironleaf never sends it for you.
- One Undo takes back everything a Keep wrote, in the notes and in the project.
- Notes you typed yourself can do it too: choose Work out what it changes.
- When a meeting doesn’t name its project, the likely one is picked from what was said. Another project is one press away.
- Meetings shows which ones are waiting for you to keep.
- A job the project had already, given out again with a new day, moves that day and is still one task.
- Fixed: a task nobody took could be given to a person called “not assigned”. It says it needs a name.
- Fixed: written-up notes could put a month on a day when nobody had said one.
- Fixed: writing up a meeting could add a line to the note of somebody named in it.
- Fixed: a page could stay blank after jumping to its top or its end.

## 7.2.2 — 2026-12-26

- The assistant has been tried on a real AI with everyday jobs, on tidy notes and on long, messy ones, and what it got wrong is put right.
- Fixed: asked what is due this week, its list could stop before Friday. The whole week is there now, a day at a time, with what is late first.
- Fixed: “yes, fix that” and “add those as tasks”, said after it had offered, could be refused. It does them, and bigger changes still wait for your yes.
- Fixed: something written for a project could be saved beside the project. It goes in the project’s own folder.
- Fixed: it could put a day on a task that nobody had given one, or add a task that was already there.
- Fixed: a dashboard of your projects could leave out the one doing worst. It has every project that is going, worst first.
- Fixed: the same words copied from meeting to meeting could crowd out the line with the answer. They are read once, from the latest meeting.
- Fixed: “off track”, said about a project, could be refused. How it is going and how far along it is are set in one go.
- Asked how a project is going, it always has the project’s status, latest updates and risks to hand.
- Asked what you are waiting on somebody for, it goes through every open task with their name on it.
- A name or a day is linked once in an answer, and the marks for where an answer came from are never written into a note or onto a card.
- Fixed: closing could leave your notes marked as open, so the next start waited about ten seconds.

## 7.2.1 — 2026-12-26

- Fixed: on a project’s page, a table with whole sentences in it could run underneath the part beside it, so words were printed over each other and the page slid sideways. A table like that has the full width of the page now, and when its columns still don’t fit, each row is shown as a thing with its facts under its name.
- Fixed: a table in a note squeezed a column of long words down to a few letters a line. It is shown the same way, both while you write and when you read.
- Fixed: marks from the writing itself, such as backticks and asterisks, showed on names in lists, calendars and cards.
- Fixed: long names were printed over each other on Today’s hours, cut off in lists of bars, or pressed into a thin column on Meetings, Family and Lists.
- A long web address in a list is said as the place it leads to. Open the thing itself to see all of it.
- A project’s page fills both its columns evenly, so there is no empty half beside a long list.
- Small things to press, such as an owner or a date in a list, are easier to hit.
- “Not started” on the weekly update’s strip of weeks can be read after dark.

## 7.2.0 — 2026-12-26

- Pages show how things are going, not only what they are called: how far along, what is late, the days ahead on a line, who has how much, and what was finished each week. Press a number, a bar or a day to see just that.
- Projects as a list, a board, cards or over time. Each says how far along it is beside where it should be by today, what is next, who has it and when it is due. Tick the next step, change how it stands or move its day right there.
- A project’s page shows what was done over time and where that pace leads, its key dates on one line to drag, and who has what.
- Tasks opens on the next fortnight, day by day, with the late ones in a pile. Drop a task on a day to move it. See them as a list, a board or a month, or by person.
- Today is drawn hour by hour: what is on, what is free, and now. Drop a task on an hour to give it one.
- People says what each of you owes, how often you meet and when you would usually meet again. Press S for “Spoke today”.
- Meetings shows what is coming, what was agreed and is still open, and what was decided, as a list, a week or a month.
- The Inbox suggests a place for what you caught when something in it points there, and says why. Press F to put it there, or put them all away at once. One ordinary word in common is no longer enough.
- The weekly review goes in three steps: look back, put right, set up next week.
- The map is coloured by area or by kind of note, always named beside it, and red is kept for what is late. A group’s name stands clear of its notes, on land of its own.
- Every pack opens on a page drawn from what you keep in it: bills against the month, what runs out and when, a house’s jobs along the year, a trip’s costs.
- Notes, Files and pictures, Highlights, the reading list and Templates can be narrowed by what they are made of, and Notes and Templates have pictures of each page.
- More room: on a wide screen a page uses the whole desk, with what the pointer is on beside it, ready to tick, move or change.
- Notices are in the order of the day they are about, and what is late comes first.
- Beside a note, what names it comes latest first, and a meeting that comes round is one card, with when it last was and when the next is. A day is listed beside another only when one names the other.
- A PDF is found by the words in it, on the page they are on, as pictures and scans already were.
- Quicker with thousands of notes: going back to Tasks took over a second with three thousand, and takes about a twentieth of one now.
- The line (Ctrl+K) goes to any part of any page by the words you have for it: late, waiting on, decisions, at risk, calendar, workload, who owes me, sleep, spending, what’s new.
- Write one thing after another: the line (Ctrl+K) is clear as soon as you press Enter, and after a task or a thought the caret is back in the note you were writing. Words that couldn’t be saved come back to the line.
- The top of the window says how many notices need attention, not how many there are, and typing notices in the line opens them.
- Fixed: putting away the last page left Today in a narrow strip down the middle. It comes back whole, with what lies near it.
- Fixed: “Open the app on this page”, on a dashboard, only did so when every other page had been put away first.
- Fixed: a dashboard’s chart of work by the month it is due was titled with its last month, however little was in it. It names the fullest.
- Fixed: starting the next thing in the line while the last was still being saved could wipe what you were typing, or open a page you didn’t ask for.
- Fixed: a task written while the list was being read could stay missing from Tasks until something else changed.
- Fixed: a list no longer takes the keys back from wherever you have gone on to type.
- Fixed: a box to add something in clears as soon as you press Enter, so the next can be typed at once, and what couldn’t be saved comes back to it.
- Fixed: the Inbox could offer a finished project, which then refused it and stopped the rest from being put away.
- Fixed: a deleted note brought back with Undo or from Recently deleted is named again in the notes that named it. Before, its name was gone from their people, project and other fields.
- Fixed: deleting two people at once could leave the name of one behind in a list.
- Fixed: a link with its own words in a table split its row in two on some pages.
- Fixed: a weekly update saved as a PDF after dark came out on dark paper.
- Fixed: a date still to be filled in showed as code in a template’s own fields.
- Fixed: a daily note from another year is called by its year too, so two 10 Decembers can be told apart.
- Fixed: your assistant was told that a PDF with words of its own was still being read, and never got them.
- Fixed: a task found by a search showed its marks, such as ⛔ and 🆔, beside its words.
- Fixed: an amount below nothing is written −$17. On a dashboard it came out as $-17.
- Fixed: the name of your notes folder was cut short at the top of the window with room to spare beside it.

## 7.1.0 — 2026-12-25

- Twelve looks to dress the window in: Ironleaf, Daylight, Library, Harbour, Broadsheet, Bushland, Red earth, Blueprint, Manuscript, Dusk, Carbon and Clear, each by day and after dark. Open Look at the foot of the contents.
- Every look is yours to change: its colours, paper, desk, ink, letters, corners, spacing and edges, with the whole window following as you go. Keep it under a name of your own, put it back, or save it as a file to give someone.
- Ask AI is in sight wherever you are: in the contents, at the end of the line, on every note, and, where there is room, on a slip beside the note with questions that suit it.
- With no AI connected yet, Ask AI says who could answer and takes a key there and then. Before, it sent you to Settings.
- A Design page: a report, one-pager, proposal, handout, poster or slides, in five styles, each shown with your own note’s words before anything is made. Every note has a Design button again.
- Coming from Ironleaf 6, the look you had comes back as the nearest of these.
- A note saved as a PDF has a new page: two good typefaces that are the same on every PC, lighter tables, and, with no brand set up, no empty black band across the top. A brand's heading font is used for headings and its text font for words.
- Fixed: diagrams, charts and maths in a note came out as code in designed documents and branded PDFs. They are drawn now, and a formula saved to Word is an equation you can edit.
- Fixed: to-dos in a PDF, a design, copied text or a publication showed the app's own marks, and open ones were moved to the end. They read in plain words now, where you wrote them.
- Fixed: pressing Enter after typing a name could open the same box a second time.

## 7.0.2 — 2026-12-25

- Fixed: starting Ironleaf again straight after closing it, or after an update, could say your notes were open in another window and only let you read them. On Windows it could go on saying so after a restart of the PC.
- Fixed: on a busy PC, the first letters typed straight after Ctrl+K or Ctrl+O could be lost.

## 7.0.1 — 2026-12-25

- Fixed: the installed app couldn't read the words in some pictures and scanned pages, so a search never found them. It reads them now, and goes back to the ones it missed.

## 7.0.0 — 2026-12-25

- A new Ironleaf, made again from the first page. Your notes are sheets of paper on a desk: open one and it comes to the front, lay another beside it, and close what you have finished with. The tabs, ribbons and side panels are gone.
- One line at the foot of the window writes, finds and asks. Start typing to open a note, add a task with its day, change a setting, jot something down or put a question to the assistant. It always says what Enter will do before you press it.
- A new map of your notes. Linked notes gather into regions with names that never overlap. Press one to see what it links to, find the way from one note to another, or leave out notes linked to nothing. It stays quick with thousands of notes.
- More room on every page, and one look throughout, light and dark, in place of eight looks and nineteen accent colours.
- The assistant was rebuilt. It looks through your notes before it answers, numbers each fact so you can open the line it came from, and says when something was kept from it.
- What the assistant writes in a note arrives in pencil. Keep it and the words are yours, or rub them out.
- Use any AI provider, a model on this PC, or Ironleaf AI. A smaller model can take the small jobs, and a folder or a privacy level can be kept to models on this PC.
- Skills are chosen, not found: a skill in your notes does nothing until you switch it on in Settings.
- Today, Tasks, Projects, Meetings, People, the Inbox and all 17 packs were made again to match. Each page opens with what needs you, and shows a part only when there is something in it.
- Dashboards, canvases, drawings, stickies, the research notebook, the PDF reader and importing were made again too. Settings is one page you can search, and the Index lists everything from A to Z.
- Beside a note is what it is linked to, and why, in plain words: "Its owner", "Mentions this", "Both link to Mia Tran".
- The phone page was made again too, and what you have half typed there now survives a sync.
- The web clipper matches the rest, light and dark. If your browser already has it, press Reload on it once in the browser's extensions page.
- Fixed: some words typed into search could be taken as an order and put notes in the bin. Searching only searches.
- Fixed: "Ask first" missed most of the changes the assistant can make. It now covers all of them.
- Fixed: words in a clipped web page could pass as instructions to the assistant. They are treated as someone else's words.
- Fixed: on a Claude key, about every eleventh question in a chat failed.
- Fixed: a recording kept to this PC could still go to a speech service. It can't now.
- Fixed: deleting a project could put the whole folder around it in the bin.
- Fixed: a damaged privacy file could open private notes to the assistant. Everything stays closed until it can be read.
- Fixed: a teammate's change could be overwritten when a task was given or taken back, and words typed while a note was being renamed could be lost.
- Much less waiting with a lot of notes: finishing a weekly review took up to 18 seconds on a slow PC and now takes a fifth of a second.
- After this update: AI skills you had added start switched off on each PC, so turn on the ones you want in Settings. Websites watched by the Business pack need one check by hand before their daily checks start again.
- Taken out: the eight looks and accent colours, searching the plugin gallery, reordering or hiding a project's sections, saving a dashboard as a picture, and filtering Today by area.

## 6.2.0 — 2026-12-24

- Fixed Stacked Tabs blank-screen layout bug: replaced swapped logical axis sizing on vertical sheet spines with physical dimensions, hid cramped inline context rails inside narrow stacked sheets, and fixed topbar layout caching so leaving Stacked Tabs or Split Pane restores the full top bar cleanly.
- Fixed Projects and Tasks Board side drawers: removed the duplicate outer header, repeated project title, and double Open button in Projects Board, stopped mid-word card title splits and date/task footer collisions, gave Assets a clean side-by-side details pane without overlapping the header banner, and fixed Tasks Board column spacing beside open drawers.
- Fixed stuck popovers and dialogs: Notices bell and Shut down dialogs now close reliably on Escape, Ctrl+K, and sidebar navigation, with proper modal z-index layering.
- Clean dates and mentions everywhere: formatted raw ISO dates across side drawers, Project Pulse, Weekly Review, People, and Meetings, removed duplicate Action subtitles, and upgraded @First Last mention parsing so surnames are never left behind on task titles.
- Complete Look and layout polish across all 17 Packs and dialogs: harmonized Plan my day, New project, Weekly Review, Settings About, and Pack headers/tabs (including Weekly History and Workstreams) to match the active Look in Light and Dark themes, fixed Project Detail 6-tile wrapping with the Right Inspector open, and fixed Today Month calendar header spacing.

## 6.1.0 — 2026-12-24

- Unified Studio Workbench Shell: streamlined the far-left Activity Rail to 6 distinct workspace modes (eliminating duplicated sidebar items), unified the 40px Navigator header and account footer across Places, Sections, and Files with zero duplicate logos, and docked compact Split Pane search cleanly beside pane actions.
- Responsive Research Notebook in Split Pane: replaced overlapping split columns with an automatic Sources / Ask / Studio tab switcher when narrow, plus an inline source filter bar for large multi-hundred-source vaults.
- Unified floating menus and Media Viewer: rebuilt the + New, More, context, and Account menus under one shared Studio menu design with grouped actions and shortcut hints, and upgraded the image viewer with 100% / Fit zoom controls on a gallery surface.
- Complete Look and focus-ring harmony: removed remaining hardcoded green checkboxes, focus rings, Inbox chips, Graph switches, and dark-on-dark banner headings so every screen, split pane, dialog, and control matches the active Look across Light and Dark themes.
- Full-vault polish: prevented Today and Projects date stamps from wrapping, aligned Meetings project strips, auto-selected the first populated notebook in Binder and Sections, and expanded Ctrl+K command keywords.

## 6.0.0 — 2026-12-24

- Ironleaf 6.0 Studio Workbench: complete desktop architecture overhaul with a slim 46px Look-tinted far-left Activity Rail, collapsible Contextual Navigator, browser-style multi-tabs enabled by default, one-click side-by-side Split Pane, and an upgraded Right Inspector dock with pinned Outline, Connections Graph, Links, and AI Chat.
- Live Sections and File Tree beside your open note: instant Places / Sections / Files switcher inside the Navigator pane showing colour-tabbed notebook sections (persisted in `.section.json`) and pages live beside your editor without leaving what you are writing.
- Modern 4-tab Command Ribbon (Write, Insert, Draw, AI & view): compact collapsible ribbon directly above editable notes with highlight colour swatches, visual 2-column blocks, synced blocks, a working Draw stylus ink bar wired straight into inline note sketches and Ink to Markdown, plus one-click Research Notebook, AI chat, Split view, encrypted Share link, and branded PDF export.
- End-to-end Look and Design System harmony: every single surface — far-left Activity Rail, Navigator pane, multi-tab window shell, 4-tab Command Ribbon, architectural banners, Right Inspector, menus, Ctrl+K Command Palette, dialogs, and Settings — adapts cleanly across all 8 Looks, 14 light palettes, and 19 accents in both Light and Dark themes.
- Security update: patched Capacitor biometric dependency in the mobile companion wrapper.

## 5.2.1 — 2026-12-24

- Full Look-aware enterprise design system: every architectural banner, primary button, active sidebar row, calendar highlight, area filter pill, top header bar, and top window crown now adapts dynamically across all 8 Looks (Ironleaf, Paper, Forest, Harbour, Studio, Dusk, Library and Lagoon), all 14 light palettes and all 19 accent colours in both Light and Dark themes.
- Enterprise OneNote-inspired Note Formatting and Insert Ribbon: compact single-row formatting toolbar above the note editor for headings, bold, italic, highlight, code, quotes, checklists, lists, links, tables, side-by-side columns, synced blocks, inline stylus ink sketches, callouts and voice dictation, collapsible in one click.
- Polished Today area filter chips inside the header banner with frosted glass rest states and Look-matched active highlights, plus Look-matched top accent crowns on Settings Look preview cards.

## 5.2.0 — 2026-12-23

- Encrypted Team Channel Huddles and file sharing: start a 1-click peer-to-peer encrypted voice and screen-share Huddle inside any Team Channel, with live speaking indicators, automatic Markdown meeting notes saved to the team space on leave, and drag-and-drop or clipboard-pasted end-to-end encrypted images and files.
- Real-time word-by-word live captions and Live Meeting Copilot: fast 3.5-second streaming captions with speaker labels during meetings, plus a calm collapsible Copilot drawer that surfaces spotted decisions, actions, open questions and relevant vault notes in real time with one-click Add to note.
- Visual editable multi-column layouts and live inline synced blocks: side-by-side 2-to-4 column page layouts with draggable column-ratio dividers and inline-editable synced blocks showing live note usage counts while staying 100% plain Markdown on disk.
- Freehand stylus ink inside any note and floating desktop Sticky Notes: draw with tapered pressure ink, highlighter, eraser, palm rejection and Ink-to-Markdown directly inline inside embedded note sketches, and pin any Sticky Note as a compact always-on-top coloured desktop window.
- One-click workspace migrators and curated Plugin Gallery: dry-run previewed Notion (.zip or folder), OneNote (.mht, .html or section folders with Binder tab colours) and Markdown vault importers, plus an offline curated 1-click Plugin Gallery inside Settings.
- Native mobile and enterprise distribution readiness: Capacitor 7 iOS and Android wrapper for the Phone Companion (lock-screen audio, biometric unlock, Share Sheet and deep links), plus opt-in Windows Trusted Signing, Flathub and WinGet 5.2.0 packaging.

## 5.1.1 — 2026-12-23

- Elevated rich architectural glass headers across Today, Projects, Tasks, Notes Binder, Research Notebooks, Meetings, People, Team Spaces, Rules and Stickies: deep forest-emerald and obsidian frosted-glass banners with sculpted translucent stat tiles, luminous inlays, and crisp high-contrast typography in both Light and Dark themes.
- Refined sidebar active accents, Today calendar header alignment, and smooth tactile card hover transitions while keeping note pages calm and focused.
- Added a quiet, once-only GitHub star prompt for free Community desktop users after several days of use (never shown to paid or managed accounts, never interrupts recordings or dialogs, and permanently dismissible).

## 5.1.0 — 2026-12-23

- Enterprise 2030 visual overhaul: Warm Archival Paper light mode and neutral Carbon Graphite dark mode, compact architectural workspace headers, streamlined 240px sidebar, crisp tabular typography, and unified surface depth across every view.
- Calmer, decluttered workspace: clean 7-item default sidebar (17 personal packs stay hidden on fresh installs until switched on), unified List / Tree / 4-column Split-Pane Binder inside Notes with drag-and-drop page ordering, one Share menu, one breadcrumb bar, and one unified Ctrl+K search and command bar.
- Live Team Channels and presence: real-time encrypted channel sync over WebSockets, Online / Away / In a meeting presence dots, emoji reactions, message pins, inline edit and delete, 1:1 Direct Messages, selectable task destination, and live @Person and [[Note]] autocomplete.
- Real two-host neural Audio Briefings and upgraded Research Notebooks: multi-speaker cloud podcast generation, automatic audio, image and scanned-PDF text ingestion, dynamic large-context reasoning, live voice Q&A over ticked sources, and interactive Mind Map concept Q&A.
- Best-in-class PDF Pen Ink, Formulas 2.0 and Synced Audio: smooth tapered pressure ink with palm rejection, stylus eraser, Redo, one-click marked-up PDF export and Ink-to-Markdown; Formulas 2.0 (let, map, filter, relation math, progress bars and status pills); live karaoke line highlighting with waveform scrubbing; higher-detail offline world coastlines with zoom and pan; rich checklist Sticky Notes; and all 6 Automation triggers wired end to end.
- Upgraded full-editing Phone Companion (paid Sync and Teams plans): full Markdown editor with one-tap checkboxes, rich formatting (bold, links, wikilinks, callouts, tables and synced images), live Team Channels with reactions, Web Push mention alerts, and matching Enterprise 2030 branding.

## 5.0.0 — 2026-12-23

- One search finds everything across your workspace: notes, whiteboard cards, comment threads, people (even without their own note), accounting clients by entity or ABN, projects, meetings, tags, PDFs, scanned images and notebooks.
- Clicking anything now behaves the same way everywhere: plain click opens here, Ctrl/Cmd opens a new tab, Alt opens side by side, and Shift pops out a window.
- Notebooks upgrade to hybrid keyword-and-meaning search, accept web articles, YouTube videos (with captions) and audio recordings as sources, save Q&A chats in plain Markdown, and add Slide Deck, Timeline, FAQ, Study Guide and playable two-speaker Audio Briefing outputs with "Ask the hosts".
- Private Team Channels and threaded chat inside Team Spaces, with clickable note/person links and one-click Make task, Log decision and Post meeting recap actions.
- Real Notification Center in the bell aggregating overdue and due-today tasks, upcoming ATO/client deadlines, comment mentions, pending phone meeting write-ups and team updates.
- Live multi-person co-editing extends beyond text notes to whiteboards and task boards, with live peer presence badges.
- One-click Join and record from calendar meeting links (Teams, Google Meet, Zoom, Webex), live caption strip while recording, and optional Outlook Draft creation for client follow-ups and document chases.
- Tactile Notebook Binder view (Notebooks, coloured section tabs, pages and nested subpages over plain Markdown folders), direct pen/highlighter ink annotations on PDFs, synced audio playback with live line highlighting, cross-platform Copy text from image (including Linux OCR), and floating coloured Sticky Notes.
- Block drag handles with move, duplicate and turn-into menus, nested page breadcrumbs with + Subpage, stacked sliding tabs and linked split-pane scrolling, an offline interactive coordinate pin map with Near here filtering, expanded 6-trigger / 5-action Automations with one-click Undo, and Plugin API v2 (multiple commands, typed settings and safe declarative cards).
- Paid-only encrypted Share Links with optional passcode, expiry and guest comments synced back to the note, plus installable away-from-home Phone web app (for paid Sync/Teams plans) with Team Spaces and automatic PC write-up of phone-recorded meetings.
- Upgraded Chrome, Edge and Firefox Web Clipper with Read-Later and one-click page highlighting, canonical Ironleaf Graphite dark look, macOS/deb/rpm/msi packaging setups, and P0 fixes for comment anchors, client calendar deadlines, scanner straightening and highlights filtering.

## 4.0.0 — 2026-12-14

- Outlook and Google Calendar connect both ways: your meetings show in Today with Take notes, and a task or meeting goes on your calendar in one step.
- Dated tasks can be kept in a Microsoft To Do list called Ironleaf. Tick them in either place.
- Put an Outlook email in a client's folder as a note, with its attachments.
- Client pages for accounting and bookkeeping practices: entities, contacts, engagement, key dates, documents to come, meetings and tasks.
- The 2026-27 ATO and super due dates, worked out for each client from how they lodge, on your calendar and in Today.
- Document chases: what you asked each client for, when, and what has come in, with a reminder email written for you to send.
- "Get ready for a client" sums up the client, what's outstanding and what's due next.
- New practices start in one click: "I run an accounting or bookkeeping practice" sets up the kit, with a made-up firm to try.
- A full security review: published pages, plugins, Locked notes, Health records, Sync and the assistant's tools are all tighter. A server can no longer roll a synced file back with an old change.
- Answers from the AI show web pictures as links instead of loading them.

## 3.5.1 — 2026-12-12

- Canvas cards and notes the assistant writes never show "\n" in place of a line break, and cards that already did now read properly.

## 3.5.0 — 2026-12-12

- Ironleaf AI was tested on 36 everyday jobs on a full notes folder, and every fault it showed is fixed. It now passes them.
- With Ask first on, it still adds tasks to projects, captures to your Inbox, fills templates and makes PDFs, instead of writing a loose note.
- "Go", "do the first two" or "fix those" acts on its last answer, and it does what it offered, not a different job.
- A question asked just after Ironleaf opens waits for your notes, so it no longer says a project doesn't exist.
- A new work project goes in Work/Projects; tasks for a finished project go on that project.
- "Update the sales dashboard" updates the closest match and its cards, instead of asking which one.
- The weekly tidy no longer offers to merge notes that only share a name, such as each project's own History.
- Designs carry your colour: a coloured cover band, statement slides on the colour, and a tinted closing box. A short last page is pulled back, so nothing ends half empty.
- Designs must score 85 out of 100 before you see them (was 75). The extra round is kept only when it scores higher.

## 3.4.1 — 2026-12-12

- Ironleaf AI finds your canvases and dashboards: by name, in a project's folder, or in Dashboards, even when it gets the folder slightly wrong. It no longer says there is none when there is.
- When you say go to changes it offered, it makes them in that answer instead of asking you again.

## 3.4.0 — 2026-12-12

- Find assistant work: bring in the notes, files and reports your AI assistant makes, from any folder it writes to on this PC or another computer. You choose where each group goes and how private it is; it never lowers a folder's privacy, and Undo the last bring-in is always there.
- Designs look finished first time: real type that ships with Ironleaf (Source Serif and Geist), calm colour, clean tables, and ready-made layouts for reports, proposals, one-pagers, handouts, posters and slides that the AI fills in, then checks page by page.
- Four art directions for designs (Editorial, Technical, Display, Quiet) in place of the long list of references.
- The assistant adds a task in one step ("add a task: call Sam on Friday"), and Make tasks no longer asks to see a list first. Every change still has Undo.
- The assistant knows the time of day, your active projects, what is overdue and what is next, and an empty chat starts from your real day, with Plan my day.
- Ask again and Try again work after any answer.
- Stop stops at once, an answer that stalls is ended with plain words, and an answer cut short says so.
- Asking about the page you are on covers that one question, then goes back to all your notes; canvases, views and pictures can be the page too.
- Faster answers: several notes are read at once, and Ironleaf AI reuses the part of its instructions that never changes.
- Plain words when your own key is refused, the service is busy or a chat is too long.
- Today's first-run cards keep their shape with the chat open beside them.

## 3.3.0 — 2026-12-12

- Teams: start a team or join one from an invite, with a Team home that shows every shared space, who has what and what is late. Shared notes are encrypted before they leave your PC.
- Write together live: see who is in a shared note, watch their edits arrive as they type, and keep working offline; it catches up when you reconnect.
- Viewers: people who can read a team space without changing it.
- Task boards: drag tasks between columns on the Tasks page and in every project, with Mine and Everyone, lanes and filters.
- Dashboards: live charts, numbers, task lists and boards built from your own notes, with eight ready-made dashboards to start from.
- Whiteboards: sticky notes, shapes, lines, frames, voting and a timer, with 14 templates such as SWOT, retro and journey map.
- Set up for a business: 13 ready-made setups (accounting firm, bookkeeper, builder, trades, cafe, clinic front desk and more) that build the folders, boards, templates, checklists and dashboard for that kind of work.
- Ironleaf AI is built in for the Standard, Plus, Pro and Teams plans: ask about your notes, have it make and change things, with a monthly allowance and a meter in Settings. It runs on Claude in Australia. Your own key or a local model still works on every plan, Community included.
- Dictation: speak and the words land in the note, then tidy them into a clean note, a letter or a list.
- Meetings: record a meeting and get a transcript with who said what, a summary, tasks and decisions, all in the meeting note.
- The chat panel keeps past chats, starts a new one in a click, and shows changes as cards you keep or undo.
- Today and Tasks know who you are as soon as your team loads, and every tick box looks the same in light and dark.

## 3.2.0 — 2026-12-10

- A finish pass over every page: about 170 faults fixed, found by going through the whole app in light and dark, on small and very wide windows.
- Tasks: Late, This week and Done now filter the Board, and the counts agree with each other.
- With a side panel open, Today, Tasks, Notes and projects keep their tiles, filters and columns inside the page.
- Notes: wide tables scroll inside the text, dates and status words stay whole, the hover preview is one card, and linked mentions stay inside their list.
- Calendar: Month matches Week and Day, and meeting names wrap instead of being cut mid-word.
- Projects: the Portfolio board is easier to follow, timeline labels stay readable, and weekly tidy lists each duplicate once.
- Meetings: each action shows once.
- Rooms: one design throughout, with the same tabs, headings and menus in every room. Record values and table columns are no longer cut off, and the numbers fit their tiles.
- Job applications and contacts are laid out properly, and an empty vault's Family calendar note opens.
- Settings search lists only what matches, and version history lines wrap in full.
- Present as slides no longer opens to a blank page, and a note in its own window uses the window's width.
- Small text is easier to read, search marks and badges have room around their words, and a mouse click leaves no outline behind.
- A pack list kept on a computer comes into a vault once, and never into vaults made later.

## 3.1.3 — 2026-12-10

- A project's Overview keeps even columns when a side panel opens or the window narrows. Before, one column could take the whole width and squeeze the others to a letter a line.
- Family stays on. On a computer whose packs were last set before November, switching on another pack could turn Family off in the vault, on every computer. The pack's old name is now read as Family everywhere, including in vaults 3.1.1 and 3.1.2 already wrote it into.

## 3.1.2 — 2026-12-10

- Meetings and every record list line their fields up in shared columns, and a row with many people shows two and "+N" instead of running past the card.
- Record views on wide windows start under their own heading.
- The Projects list ends every count on one edge, wraps long counts inside their column, and stays readable beside the detail pane.
- A project's Overview no longer repeats Waiting on others below its cards, and the panes below match the cards.
- Notes: the kinds of note sit in one row that scrolls sideways, and folder counts line up.
- A page's heading stays quiet after switching to another window and back.
- Settings › Look previews and the Import grid fit, and template descriptions wrap instead of being cut.

## 3.1.1 — 2026-12-10

- 100% is now a little smaller: what 90% used to be. Every other size moves with it, and a size you chose keeps its name.
- Packs follow the vault: a pack switched on, on one computer, is on everywhere the vault opens. Settings › Packs is redrawn with cards of one height, the switch in one place, packs that are on shown in green, and a band that offers the packs your notes already use.
- A project's page is calmer: workstream cards share one shape, key dates and updates sit in fixed columns, highlighted rows have room inside them, cards show six rows and "All" instead of scrolling inside, the tabs stay on one row with a More tab, and the Overview's columns end together.
- Today's banner fits every window: the greeting stays on one line, the areas sit in one row, and the day's numbers never run off the edge.
- Dialogs keep their buttons in view, and the window always fits the screen's usable area, so a long Tidy no longer hides its Tidy button under the taskbar. Tidy groups what it found and shows six at first.
- Notes open as quickly as in 3.0.6 again, and the references list is read only for notes that cite.
- A page that could not show clears as soon as you move on, and filtering tiles show when they are on.
- Diagrams use Mermaid 12, drawn as before.

## 3.1.0 — 2026-12-10

- A new look on every page: raised cards, coloured section marks, role colours for late, due, meetings, risk and done, a gallery of eight looks in light and dark, and an app that grows with a wide window.
- Today, redesigned: the day's numbers as ways in, Plan my day and Shut down, the story of the day, On this day and resurfaced highlights.
- Writing: comments with @mentions, outline mode, mind maps, focus writing, calculations, typed lines with live query blocks, citations, sketches, voice notes with time marks, week, month and year notes, find and replace in all notes, style snippets and Vim keys.
- Linking: hover previews, a page for every tag, links back on people, days, tasks and rooms, titled link paste, a rebuilt graph with a local graph, and exact names first in Ctrl+K.
- Tasks and projects: repeating tasks, start dates, someday, sub-tasks, waiting on, a focus timer, time blocking, time spent, a task board, live task lists, project List, Gallery, Board and Timeline views, a timeline planner and dashboards.
- Days and people: meeting series and prep, read-only CalDAV calendars, birthdays and keeping in touch, vCard contacts in and out, a journal with prompts and streaks, and rooms that explain themselves with one-click starters.
- Reading and capture: one Highlights library in colours with e-reader highlights, a reading list with feeds and a clean reader, a page scanner, words in pictures and scans read on this PC, mail to Ironleaf, phone capture by QR and flashcards.
- Canvas: ink with pen, highlighter and eraser, tidy layouts, words dropped as cards and live task cards.
- Keyboard: pages take focus when they open, the tab strip works with the arrow keys, and focus rings show where you are.
- Saving: two windows on one note merge instead of making a copy, typing just before closing is always written, and moved notes keep saving.
- Safety: web reads are guarded, heavy pattern searches can't freeze the window, private notes' comments stay private, and template packs and rules are checked before they run.
- Many smaller fixes: nothing in the window is cut off with dots, pages fit narrow pop-outs, and every page opens even when a list it reads is damaged.

## 3.0.7 — 2026-12-10

- Words are no longer lost or doubled while saving. Typing during a save, typing just after Ironleaf starts, and typing just before a window closes or another vault opens are all kept, and a note saved twice in quick succession no longer leaves an identical conflict copy.
- Renaming a note from its title keeps every word typed straight after pressing Enter, and the old name no longer comes back as a heading.
- Importing a folder of notes keeps its links exactly as written, unless a link would otherwise reach a different note in this vault.
- On Linux, a desktop whose notification service never starts no longer freezes Ironleaf for 25 seconds per reminder. Reminders that cannot be shown wait in the bell.

## 3.0.6 — 2026-12-09

- Updates are free for everyone again. Ironleaf reads a small signed release list from its website and downloads each new version from GitHub, checked against the signed size and SHA-256. No account or plan is needed.
- The Windows installer checks that it can write its folder before it starts. When Windows runs it with restricted access (an installer in a folder a sandboxing tool has restricted, often Downloads) it says so and what to do, instead of failing with "Error opening file for writing".
- Hover menus stay still and open beside the button that opened them.
- Security and maintenance updates: DOMPurify 3.5.1, Electron 45.5.0, CodeMirror, Vite and docx.

## 3.0.5 — 2026-12-03

- Check for paid updates as soon as sign-in or a plan change is confirmed. The Community build shows the current release and a link to the paid plans.
- Connect Meetings and Weekly workflows through their exact project links. Find pack settings from a hidden pack and reopen the correct record after saving.
- Add sources and reviewed pack actions to live dashboards. Use the same sources in Canvas, and create or edit live views with typed fields through the assistant or MCP.
- Keep long reports readable across pages. Follow evidence links in the native PDF viewer, and save PDF, Word, Excel and PowerPoint with the export buttons in view.
- Preview changed selections before publishing. Review excluded notes and fix destination errors inside the Publish dialog.
- Open the exact restored item from the Bin. Remove all applies to the items shown in its confirmation.
- Keep headings and actions readable in narrow panes, and find the right Settings control from search.

## 3.0.4 — 2026-12-03

- Build live dashboards with a reading outline and Canvas preview. Open the exact project action, inspect the payments behind a budget alert or jump to the corresponding Canvas card and back.
- Preview each page of a design and ask for a change with that page in context. Short report sections can share a page, and long evidence tables repeat their column headings when they continue.
- Keep meeting prep, project follow-up and series connected to the selected project when several projects share a name.
- Correct an existing payment’s category in Money, in Pack actions or over MCP. Budgets and dashboards use the corrected record.
- Open exact project sections and note passages. See consistent pack icons and steadier hover, selection and focus across shared controls.

## 3.0.3 — 2026-12-03

- Copy a live saved view into a note, open the right view from a note or canvas, and edit note properties directly in an embedded table.
- Open dashboard sources at their linked view or passage. Read project workstreams, Settings and record previews in a calmer shared layout.
- Start a weekly briefing, dashboard plan or document brief in the assistant. The workspace briefing skill is also available over MCP.
- Find clipped text and off-page figures before a designed document is saved.
- Sign in to receive official updates with a paid plan. Get the free Community build on GitHub.

## 3.0.2 — 2026-12-03

- Sign in with a paid plan to check for and install official Ironleaf updates. Download this first paid-channel build from your Ironleaf account.

## 3.0.2-bridge — 2026-12-03

- Move older Ironleaf installations to account-aware updates. Paid accounts can continue to the full release in the app.

## 3.0.1 — 2026-12-03

- Use the full width for meeting actions, decisions, questions and series. Long project names wrap on boards, and meeting lists keep their previews.
- Update the WebSocket library to fix a memory exhaustion vulnerability.

## 3.0.0 — 2026-12-03

- Follow a connection in Graph to the original passage and expand the card to see every connection. Note block links also land on the original line in Reading mode.
- Correct a timed meeting transcript in playback. Export the selected recording as timestamped text or WebVTT captions. Recognised silent audio stays out of transcription.
- Filter and reorder dashboard sources and see their cards and connections before saving. Card labels wrap in the preview when there is room.
- Open a room in House to see its appliances and upkeep, then open an appliance or add one to that room. In Projects, Back returns to the same file filter and scroll position.
- Open a vault-wide Notebook or Locked from the capability catalogue. Review every line of a long proposed change before acting on it.
- Keep a capture shortcut with its destination when other flows are removed. Open files from Windows even while the workspace is starting.
- Find related Look, backup and export settings together on wide screens. Use the project outline’s More button without changing the layout on hover.
- Open project commands from its workspace. Read the whole maintenance row in House and keep keyboard access to the note formatting toolbar.
- Add a property from Reading or Source, including on docs and when fields are hidden by default. Open saved view files from Commands.
- Reveal the exact file in either sidebar mode, including files hidden by the current view. The Dictate command follows the Capture setting and the active editor.
- See successful pack writes in local AI activity. Refused actions return an error to the calling assistant, with the reason and any required access change.

## 2.0.34 — 2026-12-01

- Update the desktop runtime to Electron 45.4.1 and refresh the JOSE and Modern Web Guidance dependencies.

## 2.0.33 — 2026-12-01

- Project summaries, tags, progress controls and cards keep their positions on hover. Notes, Inbox and People keep the current selection as the pointer moves across rows.
- Build a briefing, comparison or sequence from projects, packs, notes, budgets, folders and tags. Preview the board, follow its connections, and move between the dashboard and its editable canvas.
- Compare supplier quotes with their currencies, lead times and payment terms. Open the evidence and accept the chosen quote.
- Compare weekly updates with the preceding week, including flag changes, new progress and recurring blockers.
- Track edition pieces through Draft, Review and Ready with owners and deadlines in the Publications studio and dashboard.
- Build and extend dashboards through the assistant or MCP, discover workflows in the product guide, and find saved dashboards and canvases by name.

## 2.0.32 — 2026-12-01

- Open Dashboards in the sidebar to find a saved canvas, or start a dashboard from a project’s menu with the project already selected.
- Long project overviews scroll above and between their detail panes. Expand a lengthy workstream update to read or edit the whole entry.
- More groups its secondary commands on tall displays. Suppliers links to quotes, orders and contracts, Weekly to draft review and history, and Publications to pieces, settings and the next edition.
- Money now checks a bill category before saving it. The assistant’s lookup uses the same categories as bill entry.

## 2.0.31 — 2026-12-01

- Choose Build a dashboard from New or the command palette. Combine project notes, folders, tags, saved views, pack summaries and a monthly budget on a canvas you can reopen and rearrange.
- Add another source from a dashboard’s canvas menu. Live cards respect the packs enabled in your workspace.
- The assistant puts required and suggested values first. Expand Filters or More fields to refine an action, then read its result and open the source.
- On wide pack pages, record names and their status stay closer together. Plain information rows keep their resting colour under the pointer.

## 2.0.30 — 2026-11-29

- Reports, proposals, one-pagers, handouts, posters and slides use shared editorial and page construction rules. Long notes supply evidence from across the record, including later updates.
- The designer checks page boundaries and flags a heading separated from its content. PDF export checks for unresolved overflow, overlap and incorrect page counts.
- Editable Word exports use the composed pages and preserve their order, tables and headings. Slides retain their designed PowerPoint layout.
- PDFs open fitted to the whole page. The native reading view displays Word headings, images and tables, workbook sheets with their columns, and slide text with a slide selector.

## 2.0.29 — 2026-11-29

- Workspace and pack titles use the page gutter. Settings headings and dialog titles follow the spacing of the controls beneath them.
- Settings has an inset navigation panel with rounded corners, space around the search field and a separate gutter before the controls. Moving across a form keeps its background steady.
- Selected list rows have clear edges. The adjoining separator disappears immediately, without shifting the row or its neighbours.
- Note excerpts sit below project and type labels. Record previews put Open beside the record title when there is room.
- When there is no upcoming meeting, previous meetings appear as ordinary rows. Their task counts have dedicated space and move below the summary in narrow panes.

## 2.0.28 — 2026-11-29

- Choose from 84 visual references in Design with AI. Your brand kit takes priority. Reports, proposals, one-pagers, handouts, posters and slides each have guidance for the reader’s task, the evidence and its reading order.

- Choose a date or open the month directly from Today’s header. The week follows your Home cards setting and supports keyboard navigation.
- Open the next meeting or follow an agenda item from the featured meeting. Projects, Tasks, Inbox, Settings and pack pages share clearer page headings and selected navigation.
- Notes distinguish the editable title, section headings, links and quoted passages. Canvas tools, record previews, dialogs, menus, Quick Capture and the screenshot selector have updated surfaces and focus cues.
- Action cards hold their position on hover. The shared picker identifies the selected result for screen readers and respects text composition before opening a result.

## 2.0.27 — 2026-11-29

- Preview a sample record before adding your first one on supported pack start screens. Command, settings, capture and asset pickers keep their scroll position as you move the pointer across results.
- Follow section links through all six heading levels and jump to named blocks in Reading. Use arrow keys, Home and End on shared page tabs. Pack cards adapt to the available pane, and record details give their facts a clearer reading area.
- Search keeps the match controls in place when the pointer or keyboard focus moves between results.
- Reading view follows Markdown links to headings within the current note.
- Pack settings highlight enabled packs, use the available width and clear prior suggestions when the vault changes. Page headings and actions wrap on narrow screens.

## 2.0.26 — 2026-11-28

- Enabled packs appear in the sidebar as soon as they are switched on. Use More in a short window or Packs in the collapsed sidebar.
- Open each pack’s exact Settings row from its page. Pack actions opens the assistant on the pack you are using, including local actions without a model.
- Packs settings use a more compact two-column layout on wide screens. Pack descriptions and actions wrap on smaller screens, and quick switch changes save in order.
- Record pages show one Design button. Lists, Cars, Trips and House offer a retry when a record can’t be loaded. Pack data refreshes for the current vault when switching libraries.

## 2.0.25 — 2026-11-28

- Reopen a search with its filters and selected note. Preview the notes behind a pack suggestion and take its tour from Settings before switching it on.
- Open empty lists by name. Cars respects the Fuel log switch on entry and filing. Money separates undated bills, and Papers and House ask for a detail before saving an empty record.
- Open an empty Business or Systems section directly. Health counts completed check-ins, services show when their state was observed, and publication delivery receipts identify the PDF sent.
- Review both versions of a sync conflict. If a copy changes during a merge, it stays available. A partial merge keeps unresolved copies visible.

## 2.0.24 — 2026-11-28

- In the assistant, open Pack actions to choose a pack, review its fields and run an action locally, including when your model is offline. Enable a pack without losing the form. Review saved notes and undo note changes from the result.
- The assistant finds relevant actions as it works across enabled packs. With approval on, review its filled-in action directly in the answer and apply it when ready. Source previews and paged note reads respect the side chat’s privacy settings.
- Capture a meeting decision, question, agenda item or assigned task through the assistant. When meeting names match, choose the exact source. Full record paths distinguish entries with the same name.

## 2.0.23 — 2026-11-27

- Schedule a meeting from its project. Capture questions, decisions and assigned tasks from the meeting page, including during a recording.
- Choose a replacement microphone in the meeting if the input drops.
- Review and edit the follow-up before adding it to this week’s update. Weekly keeps its source meeting and preserves edits when you add it again.
- Review the recipients, subject and contents before saving individual email drafts. Retrying the same follow-up skips recipients whose drafts were saved. A connected mail host also supports individual sending.

## 2.0.22 — 2026-11-27

- Teams lets members verify a new PC and shared vault directly. Existing synced PCs check the vault’s key history before accepting a newer version.
- Systems checks use an SSH password or private key for the address saved in Secrets. Bin restoration and imported Word pictures validate their destination paths.
- Meetings show the agenda and recent decisions in the list. Open a passage to read it in its meeting note.
- Project decisions include decisions recorded in its meetings. The assistant can look up a decision and give its source line.
- Meeting inputs keep your draft when saving fails, ready to retry.
- Search Settings for a pack part by name to find its switch.
- Review the files in a project ZIP before saving. Assigned notes are included and unrelated notes in a shared folder stay out.

## 2.0.21 — 2026-11-27

- Cancelling an export when replacing an existing ZIP now keeps the previous archive intact.

## 2.0.20 — 2026-11-26

- Windows: the `ironleaf` command works again, so other AI apps that start it (VS Code and GitHub Copilot, Claude Desktop, Cursor) can reach your notes. It had stopped working in an earlier update.
- Asked how to connect another AI app, the assistant now points you to Settings › Connect an AI instead of saying there's no way in.
- About and updates opens when asked for while Ironleaf is still starting.
- A test build of Ironleaf no longer takes over the installed app's links, Open with or PATH, and keeps its own settings, keys and notes.

## 2.0.19 — 2026-11-24

- Saved keys and sign-ins use the operating system's newer protected store, ready for the next Electron. Keys saved by earlier versions still open, and nothing needs entering again.
- Signing out while a sign-in is being saved, or locking Private while its unlock is being remembered, now always wins.
- If a saved AI key, backup secret or sync key can't be opened, its file is copied aside before anything is written over it.
- Health records: the message about a new store says "store".

## 2.0.18 — 2026-11-24

- Claude no longer stops short: Design with AI, long answers and quick asks on Claude models get room to think as well as answer. On Sonnet 5.5 a two-page handout was cut off before it finished.
- Today: the buttons that show when you point at a task stay on the task's own line, so the project name under it can still be clicked.
- Built on Electron 45 (Chromium 156), with the newer engine behind meaning search and an updated maths renderer.

## 2.0.17 — 2026-11-24

- Skills: ready-made know-how the assistant loads when a job needs it. Built in: Word documents, Excel workbooks, PowerPoint decks, PDFs, designed documents, meeting minutes, project status reports, organising notes and making a skill. Settings › AI › Skills switches each on or off.
- Your own skills: a folder in your notes with a SKILL.md. Ask the assistant to “make that a skill”, start one with New skill, make a built-in one yours, or bring in one someone published (its SKILL.md, or a .zip or .skill file) with Add a skill. Skills are words only: nothing in one is ever run.
- The assistant makes a new Word document, Excel workbook (with working formulas) or PowerPoint deck at once, in your brand kit, kept with the project or note it is for.
- Claude Desktop, Cursor and other AI apps connected to Ironleaf see the same skills: as tools, and as prompts to pick by name.

## 2.0.16 — 2026-11-23

- One design language across the app: one spacing scale, quieter menus and dialogs, one strong button per page, and every screen checked at a normal window, a 2560 px monitor and in dark.
- Meetings: a past meeting without a recording no longer leaves a tall empty pane; actions, people and decisions sit side by side, and minutes give decisions and actions room together.
- Settings, Packs, Keyboard shortcuts and What Ironleaf can do use a wide window in columns instead of one narrow strip; the red "!" tile on Home cards is gone.
- Today's columns end together on a big monitor, Inbox captures read as rows with a fairer list width, and the weekly review is flat and easy to scan.
- Empty pages sit at the page's edge with a clear next step, and Locked is a calm two-part screen.
- Long names in the breadcrumb and the Files panel are no longer cut off.
- In dark, a switch that is on shows its knob again, and drop-downs keep room for their arrow.
- Typing Chinese, Japanese or Korean: Enter now confirms the characters instead of submitting, renaming or closing mid-word.

## 2.0.15 — 2026-11-23

- Slide decks look like a consultancy made them on the first pass: type set at slide size, one frame on every slide, an at-a-glance slide of key figures, and one highlight colour for the point that matters. Content grows to fill the room under each headline, and the PowerPoint file matches. Decks take about half the AI tokens they did.
- Meetings without minutes give the side panel the whole row, and a meeting's title lines up with the list it opens from.
- Long names in the account menu, About's version history and the side rail are cut cleanly instead of trailing dots.
- Packs at a wide window: a quiet section's week and figures use the rest of its line.

## 2.0.14 — 2026-11-22

- Design with AI is one click away: a Design button beside Share on every note, project and meeting.
- Designs save as PowerPoint, Word and Excel as well as PDF. Slides become a PowerPoint deck that looks like the design, with every word still editable; reports, one-pagers, proposals, handouts and posters become a branded Word document; a note's tables and key figures become an Excel workbook whose totals are live formulas. Ask the chat for any of them too.
- The design check also catches figures squeezed out of their columns and numbers broken across lines.

## 2.0.13 — 2026-11-22

- Design with AI gets it right first time: one well-planned draft, with a further pass only when a page measures as broken, so a design is ready in about half the time on about half the AI tokens.
- Designed pages keep an even spacing rhythm instead of spreading sections apart, and a page that is a little too full is fitted above its footer.

## 2.0.12 — 2026-11-22

- Opening a Markdown file from outside the vault no longer opens it in tab after tab, and a window that had piled up those tabs opens cleanly again.
- New: Design with AI. Turn a note into a finished report, one-pager, proposal, handout, poster or slide deck in your brand kit, saved as a PDF. Your own AI lays out the pages, Ironleaf prints and checks every page, and you can ask for changes in plain words. The note itself is never changed.

## 2.0.11 — 2026-11-21

- AI replies can no longer be broken by a doubly patched model library (the build's patch step now patches once, whatever state it finds).
- Meetings: a long summary in the minutes card reads as short paragraphs, and the word-correction box keeps its 360 px width.
- Chat: a long title under an answer's sources wraps instead of being cut mid-word.

## 2.0.10 — 2026-11-21

- Project pages: Notes and files (and every other long tab) scrolls again on a big window; opening a big project and switching its tabs no longer freezes for a second or two.
- Lists stay quick while they change: Today, Tasks and Notes do their style work in milliseconds instead of seconds as rows come and go.
- Choosing a template at a 1600 px window shows its preview again.
- A person's page fills a small window again instead of a narrow column.

## 2.0.9 — 2026-11-21

- PDFs open about four times faster, and zooming and scrolling a big PDF no longer freeze the window: the page you're looking at is drawn first, and the selectable words are laid in one go.

## 2.0.8 — 2026-11-21

- PDFs zoom smoothly: the pages stretch at once and sharpen when you stop, instead of every page being laid out again for each step of the wheel.
- The window no longer gets stuck busy (and stops scrolling) when a PDF's scrollbar comes and goes.

## 2.0.7 — 2026-11-20

- Security updates: Electron 44.11.5 (it no longer trusts certificates from a compromised authority), and patched versions of the Markdown, diagram (mermaid) and maths (KaTeX) libraries.

## 2.0.6 — 2026-11-20

- Tidier sample and help text throughout, and plain Ironleaf wording in the AI library's network messages.
- The licence in the project files now reads AGPL-3.0, as the app is.

## 2.0.5 — 2026-11-20

- An update that is announced but not on the website yet no longer sends you to the website: About says it isn't ready to download yet, and Ironleaf tries again at its next check.
- AI apps connected through `ironleaf mcp` no longer start their own update, plan or policy checks; only the Ironleaf window does.
- Under a team or organisation policy, Settings offers only the AI connections and the MCP access that policy allows.
- Publications no longer offer sending through a chat bot that isn't part of Ironleaf.
- A smaller, faster app: the shipped code is minified.

## 2.0.4 — 2026-11-20

- Ironleaf Sync: your notes on every PC, end-to-end encrypted with your own passphrase (the server never sees names or contents). Settings › Backups and sync. Needs a Sync plan.
- Ironleaf Teams: shared team vaults, members and roles, invites, and the team's policy applied on every member's PC. Settings › Teams. Needs a Teams plan.
- Your account at the bottom left: your name and plan, with one menu for Account and plan, billing, Settings, About and Sign out.
- Supporter shows as yours to keep, not as a date.

## 2.0.3 — 2026-11-20

- Sign in to Ironleaf (optional): Settings › Account and plan shows your plan, devices and billing. Your notes never need an account.
- Supporter badge, and plans for Sync and Teams are ready for when they launch.
- Updates are now signed: Ironleaf only installs an update signed with Kaitiaki IT's release key.
- Security: images in notes can no longer point at network shares; linked files keep their place on each PC, and programs never open from a click.
- Safer updates: the installer is checked again just before it runs, and a check during a download can't mix up versions.
- Files a drive can't read keep their place in search and their open tabs.
- The old built-in agent connections are removed; Connect an AI is unchanged.

## 2.0.2 — 2026-11-20

- Made for big screens, including ultrawide: list pages are full-height panes (list, the item itself, and what it connects to), and nothing stops half-way down the window.
- Every layout is fluid, from a small laptop to a 3440-wide ultrawide, with the chat panel open or closed.
- The meeting page fills the window: the minutes, the recording and transcript in their own full-height pane, and the words to check and links beside them.
- Today uses three balanced columns on a wide screen.
- Meetings opens on your newest meeting with content, and the voices are one row above the transcript.
- Notes grow with the window; task lists, decisions and tables use the full width.

## 2.0.1 — 2026-11-20

- Pages are composed to fill the window: Today puts your work on the left and your day on the right in balanced columns, and long lists fold into one row ("167 tasks with no date · Review").
- One Meetings card on Today, with New meeting and Record a meeting in its header.
- Files and assets: one row of filters with dropdowns for the rest; the Brand kit shows its preview, details and logos side by side.
- Padding inside every card, row and panel, so nothing sits against an edge.
- Settings › Help › About and updates: your version, a clear update button with progress, what's new, and the full version history. The version also shows at the foot of the sidebar.
- Fixed: the assistant could not list the notes in a folder or see what changed recently.
- Files a drive refuses to read (such as cloud-only OneDrive files) are skipped instead of stopping a folder list.

## 2.0.0 — 2026-11-20

- Ironleaf is its own app now, renamed from NeuralVault. Your notes, settings and shortcuts came across as they were, and earlier installs update in place.
- AI runs on your own connection: Anthropic, OpenAI, Gemini, Ollama or any OpenAI-compatible service, with your own key. Nothing goes through anyone else.
- An MCP server built in, so Claude, ChatGPT, Cursor, VS Code and other AI apps can read your notes, and write to them when you allow it.
- Ironleaf keeps running in the tray when you close the window, so reminders, backups, sync and AI access carry on.
- Updates come into the app: it checks once a day, downloads in the background with its progress shown, checks the file, and asks you to restart. Small fixes download only what changed.
- Pages use one width system: no more wide empty bands on big screens, and Settings and lists use the room well.
- Faster, safer imports: a vault of 1,600 notes comes in in seconds, and an import never rewrites what it brings in.
- Data safety: a rename keeps what you type during it, a delete waits until the Bin has the file, and a case-only rename never replaces another file.
- "Ask before the assistant changes a note" is on by default for new installs.

## 1.0.3 — 2026-11-17

- A switch at the top of the window for moving between related apps (taken out again in 2.0.0).

## 1.0.2 — 2026-11-17

- Fixes from a full audit: every way to link notes is listed, updates install silently with their progress shown, and no console windows flash up on Windows.

## 1.0.1 — 2026-11-16

- Its own icon on the taskbar and in the installer, and branded installer pages.

## 1.0.0 — 2026-10-16

- The first full version: tabs and split views, Live Preview, note properties, a full file list, canvases, the graph, search with operators, file recovery, PDF export, slides and Settings in sections.

## 0.1.0 — 2026-10-16

- The first working version.
