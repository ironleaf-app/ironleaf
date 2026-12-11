// General team: the team directory, projects with next steps and dates, weekly meetings,
// decision log, onboarding and Friday checklists, and a live Team dashboard.
// A clean start for any Australian small business. All example names are made up.

import { emptyProject, serializeProject } from '../project-file';
import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const teamDir = withExamples ? `${folder}/Examples/Team` : `${folder}/Team`;
  const meetingsDir = withExamples ? `${folder}/Examples/Meetings` : `${folder}/Meetings`;

  const p = emptyProject('Spring fair stall');
  p.status = 'active';
  p.health = 'on track';
  p.progress = 20;
  p.owner = 'Mia Tran';
  p.started = today;
  p.due = plusDays(today, 35);
  p.updated = today;
  p.tags = ['team'];
  p.summary = 'Our stall at the spring fair: stock, roster and float, ready a week before.';
  p.next = [
    { what: 'Book the stall site', done: true, who: 'Mia', when: plusDays(today, -2) },
    { what: 'Order the stock', done: false, who: 'Tom', when: plusDays(today, 7) },
    { what: 'Roster the weekend', done: false, who: 'Mia', when: plusDays(today, 14) },
  ];
  p.dates = [{ when: longDay(plusDays(today, 35)), what: 'Fair day', status: 'planned' }];
  p.people = [
    { name: 'Mia Tran', role: 'Lead' },
    { name: 'Tom Reid', role: 'Stock' },
  ];
  p.risks = [{ level: 'Low', what: 'Wet weather plan is the marquee sides.' }];

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the team', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nProjects hold the next steps, dates and risks. Weekly meetings sit right beside them with clear decisions, and the Friday checklist keeps loose ends from rolling into Monday.\n\n## Next steps\n\n- [ ] Add each team member in Team with their role and area of ownership\n- [ ] Run weekly huddles using the Weekly meeting template in Templates\n- [ ] Tick off the Weekly checklist every Friday before closing\n- [ ] Open the Team dashboard for upcoming meetings, open tasks and recent changes${withExamples ? '\n\nThe Examples folder holds a made-up team, project and meeting so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Weekly meeting template.md'),
      'type: meeting\ndate: ""\nattendees: []',
      `# Weekly huddle\n\n## Wins and updates\n\n## Decisions\n\n## Actions\n\n- [ ] Confirm owners and due dates for each action\n`,
    ),
    note(
      F('Templates/Team member template.md'),
      'type: person\nrole: ""\nemail: ""\nphone: ""',
      `# Team member name\n\n## What they own\n\n## Working days and preferences\n`,
    ),
    // Examples
    note(
      X('Team/Mia Tran.md'),
      'type: person\nrole: Lead\nemail: mia@example.com',
      `# Mia Tran\n\nLeads the team, holds the roster. Prefers a call for anything urgent.\n`,
    ),
    note(
      X('Team/Tom Reid.md'),
      'type: person\nrole: Stock\nemail: tom@example.com',
      `# Tom Reid\n\nHolds stock and suppliers. Orders by Thursday for next week.\n`,
    ),
    { path: X('Projects/Spring fair stall.md'), text: serializeProject(p) },
    note(
      X('Projects/Goals.md'),
      'tags: [team]',
      `# Goals\n\nWhat good looks like this quarter, agreed together.\n\n- Fair stall booked and stocked.\n- No stock outages in December.\n- Every job has an owner.\n`,
    ),
    note(
      X('Meetings/Weekly huddle.md'),
      `type: meeting\ndate: "${plusDays(today, -2)}"\nattendees: ["Mia Tran", "Tom Reid"]`,
      `# Weekly huddle\n\n## Decisions\n\n- Fair stall is the priority until booked.\n- Tom orders stock monthly from now on.\n\n## Actions\n\n- [ ] Mia: book the stall site\n- [ ] Tom: price the stock order\n`,
    ),
    // Checklists
    note(
      F('Weekly checklist.md'),
      'repeat: Weekly',
      `# Weekly checklist\n\nFridays, before closing.\n\n## To do\n\n- [ ] Next steps all owned with due dates\n- [ ] Stuck items named aloud\n- [ ] Invoices, bills and payroll up to date (check BAS dates and payday super with the ATO)\n- [ ] Next week's meetings and priorities set\n`,
    ),
    note(
      F('New starter onboarding checklist.md'),
      'type: checklist',
      `# New starter onboarding checklist\n\nComplete in a new person's first week.\n\n## Checklist\n\n- [ ] Tax file number declaration, super choice form and Fair Work statement collected (check current forms with the ATO)\n- [ ] Email, vault access and tools set up\n- [ ] Walked through Start here, active projects and weekly meeting rhythm\n- [ ] First-week buddy and 30-day check-in booked\n`,
    ),
    // Views
    {
      path: F('Views/Team.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: teamDir }, 'table'),
        columns: ['role'],
      }),
    },
    {
      path: F('Views/Meetings.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: meetingsDir }, 'table'),
        columns: ['date', 'attendees'],
      }),
    },
    {
      path: F('Views/Meetings calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: meetingsDir }, 'calendar'),
        dateProp: 'date',
        cardProps: ['attendees'],
      }),
    },
    {
      path: F('Views/Team dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'general',
        title: 'Team dashboard',
        workFolder: meetingsDir,
        workLabel: 'Meetings',
        stageProp: 'type',
        dateProp: 'date',
        directoryFolder: teamDir,
        directoryLabel: 'Team',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Team.view.json'),
      }),
    },
  ];
}

export const generalSetup: BizSetup = {
  id: 'general',
  name: 'General team',
  category: 'Operations',
  words: 'The team, projects with next steps and dates, meetings, onboarding and a weekly checklist.',
  highlights: ['Projects', 'Huddles', 'Onboarding', 'Live dashboard'],
  folder: 'Team',
  open: 'Projects/Spring fair stall.md',
  files,
};
