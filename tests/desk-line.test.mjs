// What the line does with words, said before Enter is pressed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { load } from './desk-load.mjs';

const { intentWords, matchName, readDayOnly, readLine } = await load('src/renderer/src/desk/line/intent.ts');

const now = new Date(2026, 11, 24, 9, 0); // a Thursday
const note = (title, folder = '', at = 0, aliases = []) => ({ path: `${folder ? `${folder}/` : ''}${title}.md`, title, folder, at, aliases });
const ctx = (extra = {}) => ({
  notes: [note('Northside wholesale', 'Projects'), note('Roast log', 'Notes'), note('Mara Whitlock', 'People', 0, ['Mara']), note('Tasks we never finish', 'Notes')],
  places: [{ id: 'today', name: 'Today' }, { id: 'tasks', name: 'Tasks' }],
  commands: [{ id: 'theme-dark', name: 'Switch to dark' }, { id: 'new-canvas', name: 'New canvas' }],
  tags: ['roasting', 'suppliers'],
  recent: ['Notes/Roast log.md'],
  now, canEdit: true, canAsk: true, ...extra,
});
const first = (t, extra) => readLine(t, ctx(extra))[0];

test('an empty line offers what was open lately', () => assert.equal(first('').title, 'Roast log'));
test('a name opens the note, by its other names too', () => {
  assert.equal(first('north').path, 'Projects/Northside wholesale.md');
  assert.equal(first('mara').path, 'People/Mara Whitlock.md');
  assert.equal(first('wholesale').path, 'Projects/Northside wholesale.md');
});
test('a file’s own name opens its note, and so does the way to it', () => {
  assert.equal(first('Roast log.md').path, 'Notes/Roast log.md');
  assert.equal(first('notes/roast log').path, 'Notes/Roast log.md');
  assert.equal(first('Projects\\Northside wholesale.md').path, 'Projects/Northside wholesale.md');
  assert.deepEqual(readLine('Tide times.md', ctx()).find((i) => i.kind === 'new'), { kind: 'new', title: 'Tide times' }, 'a new note is called by the name alone');
  assert.equal(readLine('Roast log.md', ctx()).some((i) => i.kind === 'new'), false);
});
test('a place said whole beats a note that starts with it', () => assert.deepEqual(first('tasks'), { kind: 'go', place: 'tasks', name: 'Tasks' }));
test('a command said by its whole name is done, whatever else it sounds like', () => {
  const commands = [{ id: 'plan-my-day', name: 'Plan my day' }, { id: 'shut-down', name: 'Finish the day' }];
  assert.equal(first('Plan my day', { commands }).command, 'plan-my-day', 'not a question for the assistant');
  assert.equal(first('finish the day', { commands }).command, 'shut-down', 'not a task');
  assert.equal(first('finish the invoice', { commands }).kind, 'task');
  assert.equal(readLine('finish the day', ctx({ commands })).filter((i) => i.kind === 'do').length, 1, 'said once');
});
test('a command is found by a word of its name and a word it is known by', () => {
  const commands = [{ id: 'new-whiteboard', name: 'New canvas from a template…', words: 'whiteboard canvas board draw' }, { id: 'new-canvas', name: 'New canvas' }];
  assert.equal(first('new whiteboard', { commands }).command, 'new-whiteboard');
  assert.equal(first('new canvas', { commands }).command, 'new-canvas', 'its whole name still wins');
  assert.equal(readLine('new roaster', ctx({ commands })).some((i) => i.kind === 'do'), false, 'one word of the two is not enough');
});
test('a note’s own name opens it, though it starts as an ask does', () => {
  const called = { notes: [note('List catch-up for June', 'Meetings'), note('Plan the summer menu', 'Notes')] };
  assert.deepEqual([first('List catch-up for June', called).kind, first('plan the summer menu', called).kind], ['open', 'open']);
  assert.equal(readLine('Plan the summer menu', ctx(called))[1].kind, 'ask', 'and asking is next');
  assert.equal(first('Plan the summer menu?', called).kind, 'ask');
  assert.equal(first('Plan the summer menu for me', called).kind, 'ask');
});
test('a question asks', () => {
  assert.equal(first('what did we agree with Northside').kind, 'ask');
  assert.equal(first('is the roaster booked?').kind, 'ask');
  assert.equal(first('? grinder settings').text, 'grinder settings');
  assert.equal(first('what did we agree with Northside', { canAsk: false }).kind !== 'ask', true, 'no assistant, no promise of one');
});
test('something to do becomes a task, with its day', () => {
  const t = first('call Sam Friday');
  assert.equal(t.kind, 'task');
  assert.equal(t.text, 'Call Sam');
  assert.equal(t.due, '2026-12-25');
  assert.equal(intentWords(t).aside, 'for Friday 25 December');
  assert.deepEqual([first('todo water the plants').kind, first('todo water the plants').text], ['task', 'Water the plants']);
  assert.equal(first('remind me to renew the lease by 3 Feb').due, '2027-02-03');
});
test('a day goes to that day', () => {
  assert.equal(readDayOnly('tomorrow', now), '2026-12-25');
  assert.equal(readDayOnly('3 dec 2026', now), '2026-12-03');
  assert.equal(readDayOnly('roast log', now), null);
  assert.equal(first('tomorrow').kind, 'day');
});
test('a day’s own note is that day, and "today’s" is not a due date', () => {
  for (const t of ['Today’s note', "today's note", 'today note']) assert.deepEqual([first(t).kind, first(t).iso], ['day', '2026-12-24'], t);
  assert.equal(first('Tomorrow’s page').iso, '2026-12-25');
  assert.deepEqual(first('10 December 2025'), { kind: 'day', iso: '2025-12-10', name: 'Wednesday 10 December 2025' }, 'a day alone is no task');
  assert.ok(!readLine('10 December', ctx()).some((i) => i.kind === 'task'));
  assert.deepEqual([first('Check today’s specials').kind, first('Check today’s specials').due], ['task', null]);
});
test('boards and files open by name, a note of the same name before a picture', () => {
  const file = (path, after) => ({ path, title: path.replace(/^.*\/|\.[^.]+$/g, ''), folder: '', at: 9, aliases: [], ...(after ? { after } : {}) });
  const notes = [file('Harbour Street plan.canvas'), file('Assets/Harbour Street front.jpg', true), note('Harbour Street front', 'Notes')];
  assert.equal(first('Harbour Street plan', { notes }).path, 'Harbour Street plan.canvas');
  assert.equal(first('Harbour Street front', { notes }).path, 'Notes/Harbour Street front.md');
});
test('marks in front say what is meant', () => {
  assert.equal(first('>dark').command, 'theme-dark');
  assert.equal(first('#roast').tag, 'roasting');
});
test('a long thought is written down, not searched for', () => {
  assert.equal(first('the new Ethiopian lot tastes flat after nine days so keep the bags smaller').kind, 'jot');
  assert.equal(first('two lines\nof something').kind, 'jot');
});
test('nothing is offered that cannot be done', () => {
  const kinds = readLine('buy more filters tomorrow', ctx({ canEdit: false, canAsk: false })).map((i) => i.kind);
  assert.ok(!kinds.includes('task') && !kinds.includes('jot') && !kinds.includes('new') && !kinds.includes('ask'));
  assert.ok(kinds.includes('find'));
});
test('in a conversation, words go to it', () => assert.equal(first('and the invoice', { talking: true }).kind, 'ask'));
test('an exact name scores highest', () => assert.ok(matchName('roast log', 'Roast log') > matchName('roast', 'Roast log')));
test('"open the…" opens what is named after it', () => {
  const places = [{ id: 'reading-list', name: 'Reading list' }, { id: 'tasks', name: 'Tasks', aliases: ['to do'] }, { id: 'people', name: 'People', aliases: ['crm', 'clients'] }];
  assert.equal(first('open the reading list', { places }).place, 'reading-list');
  assert.equal(first('go to tasks', { places }).place, 'tasks');
  assert.equal(first('show me my tasks', { places }).place, 'tasks', 'not a question');
  assert.equal(first('open mara', { places }).path, 'People/Mara Whitlock.md');
  assert.equal(first('show me what we owe Northside', { places }).kind, 'ask');
  assert.equal(first('crm', { places }).place, 'people', 'by what else it is called');
  assert.ok(!readLine('open the reading list', ctx({ places })).some((i) => i.kind === 'new'), 'and no note is offered by that name');
  const notes = [{ ...note('Harbour Street cafe', 'Sites'), at: 99 }, note('Open the Harbour Street cafe', 'Projects')];
  assert.equal(first('Open the Harbour Street cafe', { notes, recent: ['Sites/Harbour Street cafe.md'] }).path, 'Projects/Open the Harbour Street cafe.md', 'a title that starts with the word, typed in full');
});
test('what people call things finds them, misspelt too', async () => {
  const { PLACES, SAME } = await load('src/renderer/src/desk/line/places.ts');
  const source = readFileSync(new URL('../src/renderer/src/state/commands.ts', import.meta.url), 'utf8');
  const commands = [...source.matchAll(/\{ id: '([\w-]+)', (?:outward: true, )?name: '([^']*)',(?: keywords: '([^']*)',)?/g)].map(([, id, name, words]) => ({ id, name, words, place: SAME.has(id) }));
  const places = PLACES.map(([id, name, ...aliases]) => ({ id, name, aliases }));
  const found = (t) => readLine(t, ctx({ notes: [], commands, places })).map((i) => i.place ?? i.command).filter(Boolean);
  for (const [typed, id] of Object.entries({ kanban: 'new-view-board', kanben: 'new-view-board', whitebord: 'new-whiteboard', invite: 'open-team', sso: 'account-sign-in', help: 'abilities', features: 'abilities', dashboard: 'dashboards', chart: 'build-dashboard', calender: 'new-view-calendar', gantt: 'timeline', crm: 'people', clients: 'people', todo: 'tasks', 'to do': 'tasks', reminder: 'plan-my-day', meeting: 'meetings', forms: 'new-view', invoice: 'starter-template', trash: 'bin', spreadsheet: 'import-csv' }))
    assert.ok(found(typed).includes(id), `${typed} finds ${id}, not ${found(typed)}`);
  assert.deepEqual(found('xyzzy'), []);
});

test('a setting is found by its name, and by the other words for it when nothing else goes by them', async () => {
  const { settingsFor } = await load('src/renderer/src/lib/settingsSearch.ts');
  const settings = (w) => settingsFor(w).map((x) => ({ ...x, id: `${x.section}\n${x.name}` }));
  assert.deepEqual(first('theme', { settings }), { kind: 'set', setting: 'look\nTheme', name: 'Theme', place: 'Settings, Look' });
  assert.ok(readLine('dictation', ctx({ settings })).some((i) => i.kind === 'set'), 'by a word of what it is called');
  assert.equal(readLine('roast', ctx({ settings })).some((i) => i.kind === 'set'), false, 'a note by the name is what is meant');
  assert.equal(readLine('how do I change the theme', ctx({ settings })).some((i) => i.kind === 'set'), false, 'a question is asked');
  assert.equal(intentWords(first('theme', { settings })).does, 'Change');
});

test('a folder is gone to by its name, after a page, a note or a board of the same name', () => {
  const folder = (path, within = 'Folder') => ({ id: `folder:${path}`, name: path.split('/').pop(), folder: within });
  const places = [{ id: 'today', name: 'Today', aliases: ['home'] }, { id: 'tasks', name: 'Tasks' }, folder('Boards'), folder('Home'), folder('Home/House', 'Folder in Home'), folder('Roast curve')];
  const note = (path, title) => ({ path, title, aliases: [], folder: '', at: 1 });
  const over = { places, notes: [note('Menu boards hung.md', 'Menu boards hung'), note('Roast curve.view', 'Roast curve'), note('Roast curve notes.md', 'Roast curve notes')] };
  assert.deepEqual(first('Boards', over), { kind: 'go', place: 'folder:Boards', name: 'Boards', folder: 'Folder' });
  assert.equal(first('open boards', over).place, 'folder:Boards');
  assert.equal(intentWords(first('house', over)).aside, 'Folder in Home');
  const same = readLine('roast curve', ctx(over));
  assert.deepEqual(same.slice(0, 3).map((i) => i.path ?? i.place), ['Roast curve.view', 'folder:Roast curve', 'Roast curve notes.md'], 'what has the name first, then the folder');
  assert.equal(first('home', over).place, 'today', 'a page by its other name comes before a folder');
});

test('a line cut from the middle of a page reads as words', async () => {
  const { sayWords } = await load('src/renderer/src/desk/words.ts');
  assert.equal(sayWords('Wipe grinders down; settings live in the [[Grinder dial-in log|log'), 'Wipe grinders down; settings live in the log');
  assert.equal(sayWords('Grinder dial-in log|log]] is kept by the bar'), 'log is kept by the bar');
  assert.equal(sayWords('blend | 198 C | 8:35 | 11:10 | Locked at the tasting |'), 'blend, 198 C, 8:35, 11:10, Locked at the tasting');
  assert.equal(sayWords('Lot | Share | --- | --- | Guji | 60%'), 'Lot, Share, Guji, 60%');
  assert.equal(sayWords('Agree the first workstream — by {{date+1w:D MMM YYYY}}'), 'Agree the first workstream', 'what a template fills in later is not said');
  assert.equal(sayWords('Doors open, {{date+2w:D MM…'), 'Doors open,');
  assert.equal(sayWords('# {{title}} — {{date}}'), '', 'and nothing is said when that was all of it');
  assert.equal(sayWords('One bar | alone is left as it is'), 'One bar | alone is left as it is');
  assert.equal(sayWords('Quiet heater. | Date | Cost | | --- | -…'), 'Quiet heater. Date, Cost…', 'cut in the middle of a table’s rule');
});

test('a line of a note is shown with its days said and its dated notes called by name, links still in place', async () => {
  const { dayLine, plainLine, sayWords } = await load('src/renderer/src/desk/words.ts');
  const year = new Date().getFullYear();
  assert.equal(dayLine(`Moved to ${year}-03-04, see [[${year}-12-09 Harbour planning]]`), `Moved to 4 Mar, see [[${year}-12-09 Harbour planning|Harbour planning]]`);
  assert.equal(dayLine('See [[Meetings/2026-12-09 Harbour planning]] and [[2026-12-09 Harbour planning|the plan]]'), 'See [[Meetings/2026-12-09 Harbour planning|Harbour planning]] and [[2026-12-09 Harbour planning|the plan]]');
  assert.equal(dayLine(`[the file](notes/${year}-03-04.pdf)`), `[the file](notes/${year}-03-04.pdf)`, 'an address is never reworded');
  assert.equal(dayLine(`[[${year}-03-04]]`), `[[${year}-03-04]]`, 'a day note keeps its link');
  // Every mark a tick box can hold, not only the empty and the ticked one.
  assert.equal(plainLine('- [/] Price the power points'), 'Price the power points');
  assert.equal(sayWords('Jobs - [-] Order tiles - [>] Book the van'), 'Jobs, Order tiles, Book the van');
});
test('a day goes to the next line whole', async () => {
  const { wholeDays } = await load('src/renderer/src/desk/words.ts');
  assert.equal(wholeDays('Store, order printer, Mon 7 Dec 2026'), 'Store, order printer, Mon\u00a07\u00a0Dec\u00a02026');
  assert.equal(wholeDays('from 18 Nov, 3 bags'), 'from 18\u00a0Nov, 3 bags');
});
test('a command with a long name is found by it, and a long sentence is still a sentence', () => {
  const commands = [{ id: 'design-note', name: 'Make a report, slides or a poster of this note' }];
  assert.equal(first('Make a report, slides or a poster of this note', { commands }).command, 'design-note');
  assert.ok(readLine('make a report, slides or a poster', ctx({ commands })).some((i) => i.kind === 'do'));
  assert.ok(!readLine('make a report of what the roofers said on the phone this morning', ctx({ commands })).some((i) => i.kind === 'do'));
});
test('the beginning of a command that starts as a question does is the command, and a question is still a question', () => {
  const commands = [{ id: 'went-well', name: 'What went well this week' }, { id: 'ai-seen', name: 'What the AI has seen' }];
  assert.equal(first('What went well', { commands }).command, 'went-well');
  assert.equal(readLine('what went well', ctx({ commands })).filter((i) => i.kind === 'do' && i.command === 'went-well').length, 1, 'said once');
  assert.equal(first('what went well?', { commands }).kind, 'ask');
  assert.equal(first('what went wrong with the roast', { commands }).kind, 'ask');
});
