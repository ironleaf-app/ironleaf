// What is new, in words: the newest first. The command opens the real one; `where` says how to start when nothing is open to do it on.

export type NewId = 'ahead' | 'head' | 'design' | 'arrange' | 'draw' | 'lean' | 'sums' | 'story' | 'send' | 'days' | 'pen' | 'trial' | 'make';

export interface NewThing {
  id: NewId;
  name: string;
  words: string;
  /** Said only where a search of other apps found none that does it, and said that way. */
  first?: string;
  command: string;
  go: string;
  where: string;
}

/** Only about the one bit no other notes app was found to do, and never more than that. */
const none = (bit: string) => `${bit}: as far as we could find, no other notes app does this.`;

export const NEW_THINGS: readonly NewThing[] = [
  { id: 'ahead', name: 'The weeks ahead, laid out', words: 'Everything with a day on it, laid into the hours you really have, around your meetings and days off. It says what won’t fit, and the last day each thing can be started. Keep the week in one press.', command: 'ahead', go: 'Open Ahead', where: 'Type “ahead” in the line below.' },
  { id: 'head', name: 'Empty your head', words: 'Type everything that’s on your mind, a line each. Every line finds its own place: a project, a person, your shopping, a reminder. One press puts it all away, and one takes it back.', command: 'head', go: 'Empty your head', where: 'Type “empty your head” in the line below.' },
  { id: 'design', name: 'Designed, from the note you have', words: 'Pick what it should be and how it should look. Your headings, tables and lists become finished pages with real charts and drawings, and save as PDF, Word, PowerPoint or Excel. Eighteen kinds, fifteen styles, and it works without an AI.', command: 'design', go: 'Open Design', where: 'Type “design” in the line below.' },
  { id: 'arrange', name: 'Take a page apart and put it back together', words: 'Every part of a note is a card. Drag it, turn a list into a table or a drawing, send it to another note, or make the whole page into a project. It looks the page over for you too, and says what would tidy it. It counts every line, says when one is missing, and one press puts it all back.', command: 'arrange', go: 'Open Arrange', where: 'Open a note, then Arrange at the top.' },
  { id: 'draw', name: 'A table that draws itself', words: 'Plans, charts, networks, org charts, risk maps: thirty-nine kinds. It stays a small table in your note that any other app can read, so change a word and the drawing changes.', command: 'figure:add', go: 'Add a drawing', where: 'Type /drawing in a note, or right click a table.' },
  { id: 'lean', name: 'Lean back from a long note', words: 'Draw back and it folds to its key lines, then to one. Every word left is yours, in its place, and leaning in opens it again where you were looking.', first: none('A long note that folds down in place, in its own words'), command: 'lean-back', go: 'Lean back from a note', where: 'Open a long note, then hold Alt and scroll.' },
  { id: 'sums', name: 'Numbers that work', words: 'Drag a number in a sentence and every number that depends on it moves, in other notes too. Pull on the answer and choose which one gives way.', first: none('Pulling on the answer'), command: 'sums:number', go: 'Make a number work', where: 'Right click a number in a note.' },
  { id: 'story', name: 'Every line has a story', words: 'Press a line to see when it was written, by you or by an AI, what it said before and where it was pasted from. Rewind takes all your notes back to any day.', first: none('Every line’s own story'), command: 'rewind', go: 'Open Rewind', where: 'Right click a line in a note.' },
  { id: 'send', name: 'Send it, and get it back', words: 'One file that anybody can fill in, in any browser, with no app, account or internet. It comes back in pencil on your note, and eight of them make one table.', first: none('A page that comes back as answers on the note'), command: 'send-out', go: 'Send this note', where: 'Open a note, then Share.' },
  { id: 'days', name: 'Notes that stay true', words: '“Tomorrow” in an old note says which day it meant. One page holds up the lines that have stopped being true, for you to put right with a key.', first: none('Day words that keep the day they meant'), command: 'gone-by', go: 'See what has gone by', where: 'Type “gone by” in the line below.' },
  { id: 'pen', name: 'Write on it with a pen', words: 'Circle a word, draw an arrow, scribble in the margin. The ink belongs to its lines and moves with them. There is ruled, squared and dotted paper too.', command: 'pen', go: 'Take the pen', where: 'Open a note, then press the pen at the top.' },
  { id: 'trial', name: 'Try it in pencil', words: 'What if the electrician is a week late? Push the days and the money about on a copy, and see what it does to the finish, the budget and your other projects.', command: 'try-in-pencil', go: 'Try a change', where: 'Open a project first.' },
  { id: 'make', name: 'Blocks of your own', words: 'A countdown, a score, a wheel to choose with. Ten come ready, and you can make more. Each is a plain note, run in a sealed box that can’t reach your notes or the internet.', command: 'blocks', go: 'See the blocks', where: 'Type “blocks” in the line below.' },
];

/** What came last, by what it is for: each is said by the Index's own entry, so it reads the same in both and opens the same. */
export const NEW_NOW: readonly { id: string; label: string; of: readonly string[] }[] = [
  { id: 'notebooks', label: 'Pages and notebooks', of: ['push-out', 'notebook-binder', 'free-page', 'import-apps'] },
  { id: 'day', label: 'Your day', of: ['enough', 'tomorrow-walk', 'good-hours', 'alike', 'door', 'before-leaving', 'read-week', 'moving'] },
  { id: 'projects', label: 'Projects', of: ['first-plan', 'last-day', 'cut-down', 'pull-thread', 'how-sure', 'took', 'bad-sign', 'delay-cost', 'lesson', 'reason-changed', 'weather', 'done-when', 'hand-over', 'watch-built'] },
  { id: 'people', label: 'People', of: ['quiet', 'their-week', 'they-like', 'thanks', 'not-asked', 'two-of-one', 'everyones-week'] },
  { id: 'meetings', label: 'Meetings', of: ['start-there', 'agenda-clock', 'not-what-we-said', 'who-spoke-for-it', 'three-times', 'needless-meeting'] },
  { id: 'writing', label: 'Writing', of: ['hard-part', 'they-ask', 'half-long', 'my-way', 'turn-over', 'to-the-back', 'one-for', 'margins', 'split-note', 'summary-true', 'two-notes', 'quiet-page'] },
  { id: 'finding', label: 'Finding', of: ['last-seen', 'last-time', 'same-thing', 'short-forms', 'how-it-changed', 'no-page', 'stands-on'] },
  { id: 'capture', label: 'Bringing in', of: ['take-apart', 'email-asks', 'picture-says', 'talk-in-order', 'fill-form'] },
  { id: 'home', label: 'Money and home', of: ['crept', 'uncancelled', 'odd-number', 'carry-figure', 'still-true', 'diary'] },
  { id: 'trust', label: 'Looks and trust', of: ['life-paper', 'left-desk', 'ai-seen', 'will'] },
];

export const SMALL_THINGS: readonly { name: string; words: string; command: string }[] = [
  { name: 'Now', words: 'Today opens with the one thing to do next, why it’s that one, and how long it takes.', command: 'today' },
  { name: 'A moved day, carried through', words: 'Change a date once. Every note, letter and task that still says the old one is found and changed with it.', command: 'carry' },
  { name: 'Going away', words: 'Pick the days. It sorts what fits before, who could have the rest, and writes the note you leave behind.', command: 'away' },
  { name: 'Questions, answered since', words: 'The AI reads your later notes against each open question, and shows the line that answers it.', command: 'open-questions' },
  { name: 'The next note, already started', words: 'A note you write every week or month is ready the day before, with what was still open last time.', command: '' },
  { name: 'What decides the finish', words: 'A project says when it will really end, and which steps that hangs on. It’s near the top of the project’s page.', command: '' },
  { name: 'What a project is missing', words: 'The steps your finished ones like it all had, and this one doesn’t. They’re on the project’s page.', command: '' },
  { name: 'What comes round', words: 'You do it every three weeks and never wrote that down. Today says when it’s about due.', command: '' },
  { name: 'Put it down, pick it up', words: 'When the phone goes, one line clears the desk. Later it all comes back as it lay.', command: 'put-down' },
  { name: 'I have 2 minutes', words: 'Keeps what you can read of a long note in the time you have.', command: 'lean-2' },
  { name: 'Who wrote what', words: 'How much of a note is yours, the AI’s or pasted in, with a mark beside each line.', command: 'who-wrote-what' },
  { name: 'Checked until', words: 'Mark a note as checked, for three months or a year. It asks again when the day comes.', command: 'mark-checked' },
  { name: 'Answers as you type', words: 'Write 12 * 9.50 = in a note and the answer is offered. Tab takes it.', command: 'sums:answer' },
  { name: 'Graphs and equations', words: 'Draw y = x^2 - 4 and slide its letters, or have an equation solved step by step.', command: 'sums:graph' },
  { name: 'Tabs in a note', words: 'Three quotes, or three versions, behind three tabs. Paper and Word show all of them.', command: 'insert-tabs' },
  { name: 'Filter any table', words: 'Type words, or press the head of a column. It says how many rows fit and what they add up to.', command: 'table-filter' },
  { name: 'Lines and coloured paper', words: 'Ruled, squared or dotted, in white, cream, yellow, green, blue or grey.', command: 'paper-look' },
  { name: 'A PDF to write on', words: 'Its pages go into the note, and the pen works on them.', command: 'pdf-to-write-on' },
  { name: 'Headings that stay in sight', words: 'On a long page the headings you are under stand along the top. Press one to go to it.', command: '' },
  { name: 'Long tables on paper', words: 'A long, wide table now prints with every row, whole words and its headings on each page.', command: '' },
];
