// SPDX-License-Identifier: AGPL-3.0-or-later
// Every ready-made part: what it is called, what it is for, and the words it starts with. Each is plain Markdown under a
// heading of its own, written the way a project's page reads it where a project has such a part (docs/PROJECTS.md). Pure.

import { figureBlock } from '../figure/block';
import { DAY } from '../figure/spec';
import { isoDay } from '../timeline';

export type PartShelf = 'aim' | 'work' | 'people' | 'control' | 'think' | 'write';
export const PART_SHELVES: readonly { id: PartShelf; name: string }[] = [
  { id: 'aim', name: 'What it is for' },
  { id: 'work', name: 'The work' },
  { id: 'people', name: 'Who' },
  { id: 'control', name: 'Keeping it on course' },
  { id: 'think', name: 'Working something out' },
  { id: 'write', name: 'Setting it down' },
];

export interface ReadyPart {
  id: string;
  title: string;
  shelf: PartShelf;
  say: string;
  /** Other names people give it, to find it by and to see it is already there. */
  also: RegExp;
  body(today: string): string;
}

const days = (today: string, n: number): string => isoDay(Math.floor(Date.parse(`${today}T00:00:00Z`) / DAY) + n);
const table = (head: string, ...rows: string[]): string => {
  const n = head.split('|').length;
  const row = (r: string) => `| ${[...r.split('|'), ...Array(n)].slice(0, n).map((c) => c?.trim() || ' ').join(' | ')} |`;
  return [row(head), `| ${Array(n).fill('---').join(' | ')} |`, ...rows.map(row)].join('\n');
};

export const READY_PARTS: readonly ReadyPart[] = [
  { id: 'summary', title: 'Summary', shelf: 'aim', say: 'What this is, in three sentences', also: /^(?:summary|about(?: this project)?|overview|in short|background|introduction)$/i, body: () => 'What it is, who it is for, and what will be different when it is done.' },
  { id: 'goal', title: 'Goal', shelf: 'aim', say: 'One sentence that says when it is finished', also: /^(?:goals?|objectives?|aims?|purpose|why)$/i, body: () => 'By the end of the quarter, everyone can do this without asking.' },
  { id: 'scope', title: 'Scope', shelf: 'aim', say: 'What is in, what is out', also: /^(?:scope|in and out(?: of scope)?|boundaries)$/i, body: () => table('In | Out', 'What this covers | What it leaves for later', ' | ') },
  { id: 'measures', title: 'How we will know', shelf: 'aim', say: 'Measures with a now and a target', also: /^(?:how we will know|measures?(?: of success)?|success(?: criteria| measures)?|kpis?|metrics|outcomes)$/i, body: () => table('Measure | Now | Target | Status', 'Requests answered in a day | 60% | 90% | At risk', 'People trained | 4 | 20 | On track') },
  { id: 'benefits', title: 'What it gives', shelf: 'aim', say: 'Who gains, and how much', also: /^(?:what it gives|benefits?|value)$/i, body: () => table('Who gains | What changes | Worth', 'The front desk | Two hours a week back | ') },

  { id: 'next', title: 'What’s next', shelf: 'work', say: 'Things to do, with a name and a day', also: /^(?:what['’]s next|next(?: steps?)?|to ?do|actions?(?: items| points)?|tasks)$/i, body: (d) => `- [ ] The first thing to do — due ${days(d, 7)}\n- [ ] The one after it` },
  { id: 'dates', title: 'Key dates', shelf: 'work', say: 'The days that can’t move', also: /^(?:key dates|dates|milestones|deadlines)$/i, body: (d) => table('Date | Milestone | Status', `${days(d, 14)} | Work starts | `, `${days(d, 60)} | Half way | `, `${days(d, 90)} | Finished | `) },
  { id: 'plan', title: 'Plan', shelf: 'work', say: 'The work drawn on a calendar', also: /^(?:plan|schedule|programme|timeline|gantt|work plan)$/i, body: (d) => figureBlock('gantt', table('Work | Start | End | Who', `Prepare | ${days(d, 7)} | ${days(d, 21)} | `, `Do the work | ${days(d, 21)} | ${days(d, 63)} | `, `Hand over | ${days(d, 63)} | ${days(d, 77)} | `)) },
  { id: 'streams', title: 'Workstreams', shelf: 'work', say: 'The pieces it is run in, each with a lead', also: /^(?:work ?streams?|streams|work packages?)$/i, body: (d) => table('Workstream | Lead | Status | Due', `First stream |  | On track | ${days(d, 60)}`, `Second stream |  | Not started | ${days(d, 90)}`) },
  { id: 'board', title: 'Board', shelf: 'work', say: 'Work in columns by where it stands', also: /^(?:board|kanban)$/i, body: () => figureBlock('board', table('What | Status | Who', 'The first piece | To do | ', 'The second piece | Doing | ', 'The third piece | Done | ')) },
  { id: 'roadmap', title: 'Roadmap', shelf: 'work', say: 'Now, next and later', also: /^road ?map$/i, body: () => figureBlock('roadmap', table('What | When', 'What is being done | Now', 'What follows | Next', 'What can wait | Later')) },
  { id: 'steps', title: 'Steps', shelf: 'work', say: 'A method, in order', also: /^(?:steps|method|process|procedure|how to(?: do it)?)$/i, body: () => '1. Do this first\n2. Then this\n3. Check it worked' },
  { id: 'checklist', title: 'Checklist', shelf: 'work', say: 'Tick each one off', also: /^(?:check ?list|before (?:you|we) (?:start|go live))$/i, body: () => '- [ ] The first check\n- [ ] The second check\n- [ ] The last check' },
  { id: 'waiting', title: 'Waiting on', shelf: 'work', say: 'What somebody else has to do first', also: /^(?:waiting(?: on| for)?|dependenc(?:y|ies)|blocked(?: by)?)$/i, body: (d) => table('What | From | Asked | Needed by', `The signed form |  | ${d} | ${days(d, 10)}`) },

  { id: 'people', title: 'People', shelf: 'people', say: 'Who is on it, and what for', also: /^(?:people|team|contacts?|attendees|present)$/i, body: () => '- Name — what they look after\n- Name — what they look after' },
  { id: 'raci', title: 'Who does what', shelf: 'people', say: 'Who does it, who answers for it, who is asked and told', also: /^(?:who does what|raci|responsibilities|roles(?: and responsibilities)?)$/i, body: () => figureBlock('raci', table('Work | Lead | Team | Sponsor', 'Agree the plan | R | C | A', 'Do the work | A | R | I', 'Sign it off | C | I | A')) },
  { id: 'stakeholders', title: 'Who it matters to', shelf: 'people', say: 'What each wants, and how they are kept in the picture', also: /^(?:who it matters to|stakeholders?(?: map| analysis)?)$/i, body: () => table('Who | What they need | How we tell them | How often', 'The front desk | To know what changes for them | A short talk | Each month') },
  { id: 'comms', title: 'Who hears what', shelf: 'people', say: 'What is said, to whom, when and by whom', also: /^(?:who hears what|comm(?:s|unications?)(?: plan)?)$/i, body: (d) => table('What | To | How | When | Who sends it', `What is changing | Everybody | Email | ${days(d, 7)} | `) },

  { id: 'status', title: 'How it stands', shelf: 'control', say: 'A line for each thing that matters, with its state', also: /^(?:how it stands|status(?: report)?|health|scorecard)$/i, body: () => figureBlock('scorecard', table('Measure | Now | Target | Status', 'Time | On plan | 90 days | On track', 'Money | $42k | $50k | On track', 'People | One short | 5 | At risk')) },
  { id: 'risks', title: 'Risks and issues', shelf: 'control', say: 'What could go wrong, and what is done about it', also: /^(?:risks?(?: and issues| & issues| register)?|issues)$/i, body: () => table('Risk | Impact | Owner | Status', 'What might happen | What it would do |  | Watching') },
  { id: 'matrix', title: 'Risk matrix', shelf: 'control', say: 'The same risks placed by how likely and how bad', also: /^risk matrix$/i, body: () => figureBlock('risks', table('Risk | Likelihood | Impact | Response', 'What might happen | Possible | Major | What we will do', 'Something smaller | Unlikely | Minor | Keep an eye on it')) },
  { id: 'budget', title: 'Budget', shelf: 'control', say: 'Planned and spent, with the difference drawn', also: /^(?:budget|costs?|money|spend(?:ing)?|finance)$/i, body: () => figureBlock('variance', table('Item | Plan | Actual', 'People | $20,000 | $18,500', 'Equipment | $12,000 | $13,100', 'Everything else | $4,000 | $2,900')) },
  { id: 'decisions', title: 'Decisions', shelf: 'control', say: 'What was settled, when and by whom', also: /^(?:decisions?(?: log| made)?|agreed)$/i, body: (d) => `- ${d}: What was decided, and why` },
  { id: 'updates', title: 'Updates', shelf: 'control', say: 'A dated line each time something moves', also: /^(?:updates?|progress|log|activity(?: log)?|history)$/i, body: (d) => `- ${d}: What happened` },
  { id: 'changes', title: 'Changes asked for', shelf: 'control', say: 'What was asked, what it costs, and the answer', also: /^(?:changes asked for|change (?:requests?|log|control))$/i, body: () => table('What was asked | By | What it adds | Answer', 'One more branch |  | Two weeks | Waiting') },
  { id: 'signoff', title: 'Signed off', shelf: 'control', say: 'Who said yes, and when', also: /^(?:signed off|sign.?off|approvals?|acceptance)$/i, body: () => table('What | Who | When | Said', 'The plan |  |  | ') },
  { id: 'lessons', title: 'What we learned', shelf: 'control', say: 'Keep, change, stop', also: /^(?:what we learned|lessons(?: learned)?|retro(?:spective)?|review)$/i, body: () => '**Keep:** what worked\n\n**Change:** what nearly did\n\n**Stop:** what got in the way' },

  { id: 'questions', title: 'Open questions', shelf: 'think', say: 'What nobody knows yet', also: /^(?:(?:open )?questions?|unknowns|to find out)$/i, body: () => table('Question | Who can answer | By', 'What we don’t know |  | ') },
  { id: 'options', title: 'Options', shelf: 'think', say: 'Scored against what matters', also: /^(?:options?(?: considered)?|choices|alternatives)$/i, body: () => figureBlock('decision', table('What matters | Weight | First option | Second option', 'Cost | 40% | 3 | 5', 'Time | 35% | 5 | 2', 'Risk | 25% | 4 | 3')) },
  { id: 'proscons', title: 'For and against', shelf: 'think', say: 'Two columns, side by side', also: /^(?:for and against|pros (?:and|&) cons)$/i, body: () => '<!-- columns:2 -->\n\n**For**\n\n- A reason to\n\n<!-- column -->\n\n**Against**\n\n- A reason not to\n\n<!-- end columns -->' },
  { id: 'assumptions', title: 'What we are taking as read', shelf: 'think', say: 'If one is wrong, the plan changes', also: /^(?:what we are taking as read|assumptions?(?: and constraints)?|constraints)$/i, body: () => '- What we believe, and how we would find out it isn’t so' },
  { id: 'quadrant', title: 'Effort and return', shelf: 'think', say: 'Ideas placed by what they take and what they give', also: /^(?:effort and (?:return|impact)|priorit(?:y|ies|isation)|2x2)$/i, body: () => figureBlock('quadrant', `axes: Little effort, A lot of effort, Little return, A lot of return\n\n${table('What | Effort | Return', 'The quick one | 2 | 8', 'The big one | 8 | 9', 'The one to drop | 7 | 2')}`) },
  { id: 'swot', title: 'Strengths and weaknesses', shelf: 'think', say: 'Four short lists', also: /^(?:strengths and weaknesses|swot(?: analysis)?)$/i, body: () => table('Strong at | Weak at | Could gain | Could lose', 'What we do well | What we don’t | What is opening up | What is closing in') },

  { id: 'agenda', title: 'Agenda', shelf: 'write', say: 'What will be talked about, and for how long', also: /^(?:agenda|topics)$/i, body: () => table('What | Who | Minutes', 'How it stands |  | 10', 'What needs deciding |  | 20', 'What happens next |  | 5') },
  { id: 'notes', title: 'Notes', shelf: 'write', say: 'Room for your own words', also: /^(?:notes|my notes|discussion|minutes)$/i, body: () => 'Anything worth keeping.' },
  { id: 'system', title: 'How it fits together', shelf: 'write', say: 'The systems, and what talks to what', also: /^(?:how it fits together|architecture|system(?:s)?(?: diagram)?|design)$/i, body: () => figureBlock('network', 'Outside: People, Partner\nInside: Website, Service, Records\n\nPeople -> Website\nPartner -> Service: every night\nWebsite -> Service\nService -> Records') },
  { id: 'needs', title: 'What it has to do', shelf: 'write', say: 'Needs, ranked, each one that can be checked', also: /^(?:what it has to do|requirements?|needs|user stories)$/i, body: () => table('It has to | So that | Must or nice | Checked by', 'Work without the internet | Nobody is stuck | Must | Turning it off') },
  { id: 'tests', title: 'How it was checked', shelf: 'write', say: 'What was tried and what happened', also: /^(?:how it was checked|tests?(?: plan| results)?|testing)$/i, body: () => table('What was tried | What should happen | What did | Passed', 'Unplug the main link | The spare takes over |  | ') },
  { id: 'glossary', title: 'Words used here', shelf: 'write', say: 'What each term means', also: /^(?:words used here|glossary|definitions|terms)$/i, body: () => table('Word | What it means', 'Core | The one place every branch joins') },
  { id: 'documents', title: 'Documents', shelf: 'write', say: 'Links to files and pages', also: /^(?:documents|key (?:files|documents)|files|links|references|sources)$/i, body: () => '- [[A note]]\n- [A page](https://example.com)' },
  { id: 'faq', title: 'Questions people ask', shelf: 'write', say: 'Each answer folded under its question', also: /^(?:questions people ask|faqs?|q ?(?:and|&) ?a)$/i, body: () => '> [!question]- What changes for me?\n> The answer, in two sentences.\n\n> [!question]- When?\n> The day it starts.' },
];

export const readyPart = (id: string): ReadyPart | undefined => READY_PARTS.find((p) => p.id === id);
/** The ready part a heading stands for, whatever it is called. */
export const partNamed = (title: string): ReadyPart | undefined => {
  const t = title.replace(/^[\d.)\s]+/, '').replace(/[*_`:]+/g, '').trim();
  return READY_PARTS.find((p) => p.also.test(t));
};
