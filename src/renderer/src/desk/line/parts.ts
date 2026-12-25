// The parts of the app's pages and of the packs, and the words people have for them. Typed in the line, each opens its
// page at that part. One whose tab has a word many pages use ("History", "Contacts") is given a name of its own here.
// Pure; Line.tsx opens them.

export interface PagePart {
  /** The page and its part: "tasks/late", "pack/finance/bills". */
  id: string;
  name: string;
  /** The page it is on, said beside it. */
  of: string;
  /** The pack it needs, and the pack's own switch for it. */
  needs?: readonly [pack: string, part?: string];
  /** What else it is asked for by. Each counts only when it is all that is typed. */
  called: readonly string[];
}

/** What else people call a pack. */
export const PACK_CALLED: Readonly<Record<string, readonly string[]>> = {
  health: ['fitness'],
  finance: ['finances', 'my money'],
  documents: ['documents', 'passports', 'id'],
  house: ['home maintenance'],
  vehicles: ['vehicles', 'car'],
  career: ['job hunt', 'job search'],
  travel: ['holidays', 'holiday'],
  vendors: ['vendors', 'procurement'],
  publications: ['newsletter', 'newsletters', 'newspaper'],
};

type Named = [id: string, name: string, ...called: string[]];
const on = (of: string, page: string, parts: readonly Named[]): PagePart[] => parts.map(([id, name, ...called]) => ({ id: `${page}/${id}`, name, of, called }));
/** A pack's parts. A part with a switch of its own has the switch's name after a colon: "sleep:sleep". */
const pack = (of: string, id: string, parts: readonly Named[]): PagePart[] =>
  parts.map(([part, name, ...called]) => {
    const [at, sw] = part.split(':');
    return { id: `pack/${id}/${at}`, name, of, called, needs: sw ? [id, sw] : [id] };
  });

export const PAGE_PARTS: readonly PagePart[] = [
  ...on('Tasks', 'tasks', [
    ['late', 'Late tasks', 'late', 'overdue', "what's late", 'what is late', 'overdue tasks'],
    ['today', 'Due today', "today's tasks", 'tasks today', 'tasks for today'],
    ['week', 'Due this week', 'this week', "this week's tasks", 'tasks this week'],
    ['none', 'Tasks with no date', 'no date', 'undated', 'undated tasks'],
    ['others', 'Waiting on others', 'waiting', 'waiting on', 'waiting for', 'who am i waiting on', 'who am i waiting for', 'what am i waiting on', 'what am i waiting for'],
    ['done', 'Finished tasks', 'done', 'finished', 'completed', 'done tasks', 'completed tasks', 'what have i done', 'what did i do'],
    ['board', 'Tasks as a board', 'board', 'kanban', 'task board'],
    ['month', 'Tasks by month', 'task calendar', 'tasks calendar'],
    ['person', 'Tasks by person', 'by person', 'who has what', 'workload', "everyone's tasks", 'team tasks'],
  ]),
  ...on('Projects', 'projects', [
    ['risk', 'Projects at risk', 'at risk', 'behind', 'projects behind', 'off track', 'late projects', 'what needs a look'],
    ['due', 'Projects due soon', 'projects due'],
    ['done', 'Finished projects', 'done projects', 'completed projects', 'archived projects', 'old projects'],
    ['board', 'Projects as a board', 'project board', 'portfolio'],
    ['timeline', 'Projects over time', 'project timeline', 'projects timeline'],
  ]),
  ...on('Meetings', 'meetings', [
    ['agreed', 'Agreed at meetings', 'agreed', 'actions', 'action items', 'follow ups', 'follow-ups', 'what did we agree'],
    ['decisions', 'Decisions', 'decided', 'decision log', 'what did we decide', 'what was decided'],
    ['questions', 'Questions from meetings', 'questions', 'open questions', 'unanswered questions'],
    ['week', 'Meetings by week', 'week view', 'next week'],
    ['month', 'Meetings by month', 'calendar', 'my calendar', 'month', 'month view'],
  ]),
  { id: 'meetings/regular', name: 'Regular meetings', of: 'Meetings', needs: ['meetings', 'series'], called: ['regular', 'recurring meetings', 'meeting series', 'standing meetings'] },
  ...on('People', 'people', [
    ['owe', 'What you owe people', 'what do i owe', 'i owe', 'owe'],
    ['owed', 'What people owe you', 'who owes me', 'what am i owed', 'owes me', 'owed'],
    ['meet', 'Who you meet soon', 'who am i meeting'],
    ['quiet', 'Who has gone quiet', 'gone quiet', 'lost touch', 'catch up', 'keep in touch'],
    ['orgs', 'Organisations', 'companies', 'orgs', 'organizations'],
  ]),
  { id: 'settings/about', name: 'What’s new', of: 'Settings', called: ['release notes', 'changelog', 'version', 'new features', 'what changed'] },
  ...pack('Health', 'health', [
    ['training:training', 'Training', 'workouts', 'workout', 'exercise', 'gym', 'runs'],
    ['food:food', 'Food and water', 'food', 'meals', 'water', 'calories', 'nutrition', 'diet'],
    ['sleep:sleep', 'Sleep'],
    ['body:body', 'Body', 'weight', 'measurements'],
    ['habits:habits', 'Habits'],
    ['appointments:appointments', 'Appointments', 'doctor', 'check-ups', 'test results'],
    ['trends', 'Health trends', 'trends'],
  ]),
  ...pack('Family', 'family', [
    ['overview', 'The family’s week', 'birthdays', "who's where"],
    ['milestones:milestones', 'Milestones'],
    ['rewards:rewards', 'Rewards', 'reward chart', 'chores', 'pocket money'],
    ['documents:documents', 'Family documents'],
    ['albums:albums', 'Albums', 'photos', 'photo albums'],
    ['creative:creative', 'Creative projects'],
  ]),
  ...pack('Money', 'finance', [
    ['bills:bills', 'Bills', 'subscriptions', 'upcoming bills'],
    ['spending:spending', 'Spending', 'budget', 'budgets', 'expenses', 'what have i spent'],
    ['lookahead:bills', 'Next 90 days', 'cash flow', 'cashflow', 'money ahead'],
    ['accounts:accounts', 'Accounts', 'balances', 'bank accounts', 'net worth'],
  ]),
  ...pack('House', 'house', [
    ['maintenance:maintenance', 'Maintenance', 'house jobs'],
    ['appliances', 'Appliances', 'warranties'],
    ['house', 'The house'],
  ]),
  ...pack('Cars', 'vehicles', [
    ['fuel:fuel', 'Fuel', 'petrol', 'fuel log'],
    ['service', 'Car service', 'servicing'],
    ['distance', 'Distance', 'mileage', 'odometer'],
  ]),
  ...pack('Career', 'career', [
    ['applications', 'Applications', 'job applications'],
    ['interviews', 'Interviews'],
    ['letters', 'Letters and CVs', 'cv', 'resume', 'cover letters'],
    ['contacts', 'Career contacts'],
  ]),
  ...pack('Trips', 'travel', [
    ['trips', 'All trips', 'past trips'],
    ['itinerary', 'Itinerary'],
    ['expenses', 'Trip expenses', 'trip costs', 'travel expenses'],
  ]),
  ...pack('Weekly', 'weekly', [
    ['history', 'Past weekly updates', 'past updates'],
    ['workstreams', 'Workstreams'],
  ]),
  ...pack('Sites', 'sites', [
    ['inventory', 'Inventory', 'devices', 'equipment'],
    ['patch:patch', 'Patch schedule', 'patching', 'patch points'],
    ['lifecycle:lifecycle', 'Warranty and end of life', 'end of life'],
  ]),
  ...pack('Suppliers', 'vendors', [
    ['quotes', 'Quotes'],
    ['orders:orders', 'Purchase orders', 'orders'],
    ['contracts:contracts', 'Contracts', 'renewals'],
  ]),
  ...pack('Business', 'business', [
    ['customers', 'Customers'],
    ['support:support', 'Support', 'tickets', 'support tickets'],
    ['releases', 'Release log', 'releases'],
    ['campaigns', 'Campaigns', 'marketing'],
    ['sites:sites', 'Website health', 'uptime'],
  ]),
  ...pack('Systems', 'systems', [
    ['services', 'Services'],
    ['runbooks:runbooks', 'Runbooks'],
    ['health:monitoring', 'Monitoring'],
  ]),
  ...pack('Goals', 'goals', [
    ['habits:habits', 'Habits', 'streaks', 'habit tracker'],
    ['review:review', 'Goals review'],
  ]),
  ...pack('Lists', 'lists', [['items', 'Every item']]),
  ...pack('Publications', 'publications', [
    ['items', 'Pieces'],
    ['puzzles:puzzles', 'Puzzles', 'crossword'],
  ]),
];
