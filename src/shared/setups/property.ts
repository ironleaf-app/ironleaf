// Property management (Australian rent roll): properties, owners/landlords, maintenance jobs
// with costs and approval limits, routine inspections and lease renewals.
// All example names, addresses and numbers are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const maintenanceDir = withExamples ? `${folder}/Examples/Maintenance` : `${folder}/Maintenance`;
  const propertiesDir = withExamples ? `${folder}/Examples/Properties` : `${folder}/Properties`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the rent roll', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nProperties link directly to their owners, maintenance jobs and routine inspections. The maintenance board tracks every repair from Reported to Booked and Done, and the calendar keeps inspections and due dates in plain sight.\n\n## Next steps\n\n- [ ] Open the Maintenance board to stay on top of every repair and quote\n- [ ] Add each managed property using the Property template in Templates\n- [ ] Take the Inspection checklist on routine visits and file reports under Inspections\n- [ ] Open the Rent roll dashboard for active repairs, costs and upcoming due dates${withExamples ? '\n\nThe Examples folder holds made-up properties, owners and maintenance jobs so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Property template.md'),
      'type: property\nbeds: 2\nrent: 0\nowner: ""\nmanager: ""\nlease end: ""',
      `# Property address\n\n## Key details\n\nBond reference, smoke alarm compliance date, strata contact and owner approval limit.\n`,
    ),
    note(
      F('Templates/Maintenance job template.md'),
      'property: ""\nstage: Reported\ncost: 0\ndue: ""',
      `# Maintenance issue\n\n## Reported details\n\n## Tradesperson quote and owner approval\n`,
    ),
    // Examples
    note(
      X('Properties/14 Baker Street.md'),
      `type: property\nbeds: 3\nrent: 720\nowner: "[[Marco Li]]"\nmanager: "Jess Carter"\nlease end: "${plusDays(today, 120)}"`,
      `# 14 Baker Street, Marrickville\n\nThree bed terrace, long term tenants. Hot water replaced last winter.\n`,
    ),
    note(
      X('Properties/2 King Street.md'),
      `type: property\nbeds: 2\nrent: 610\nowner: "[[Priya Nair]]"\nmanager: "Jess Carter"\nlease end: "${plusDays(today, 58)}"`,
      `# 2 King Street, Chatswood\n\nTwo bed unit, top floor. Strata meets quarterly, minutes in the file.\n`,
    ),
    note(
      X('Owners/Marco Li.md'),
      'type: owner\nemail: marco@example.com\nphone: "0412 345 678"\nprefers: Email',
      `# Marco Li\n\nOwns 14 Baker Street. Prefers email, approves repairs under 500 on the spot.\n`,
    ),
    note(
      X('Owners/Priya Nair.md'),
      'type: owner\nemail: priya@example.com\nphone: "0423 456 789"\nprefers: Phone',
      `# Priya Nair\n\nOwns 2 King Street. Phone for anything urgent.\n`,
    ),
    note(
      X('Maintenance/Oven element Baker Street.md'),
      `property: "[[14 Baker Street, Marrickville]]"\nstage: Booked\ncost: 280\ndue: "${plusDays(today, 4)}"`,
      `# Oven element, Baker Street\n\nElectrician booked Thursday between 9 and 12. Tenants told.\n`,
    ),
    note(
      X('Maintenance/Tap washer King Street.md'),
      `property: "[[2 King Street, Chatswood]]"\nstage: Reported\ncost: 120\ndue: "${plusDays(today, 10)}"`,
      `# Tap washer, King Street\n\nBathroom tap dripping. Plumber to quote with the next visit.\n`,
    ),
    note(
      X('Maintenance/Fence repair Baker Street.md'),
      `property: "[[14 Baker Street, Marrickville]]"\nstage: Done\ncost: 950\ndue: "${plusDays(today, -8)}"`,
      `# Fence repair, Baker Street\n\nDone and paid. Receipt filed.\n`,
    ),
    note(
      X('Inspections/Baker Street routine.md'),
      `property: "[[14 Baker Street, Marrickville]]"\ndate: "${plusDays(today, -5)}"`,
      `# Baker Street routine inspection\n\nFair wear throughout. Guttering to watch before winter.\n\n## To do\n\n- [ ] Send the report to Marco\n- [ ] Book the gutter clean\n`,
    ),
    // Checklists
    note(
      F('Inspection checklist.md'),
      `repeat: 'Each inspection'`,
      `# Inspection checklist\n\nTake it on every routine visit.\n\n## To do\n\n- [ ] Statutory entry notice served with required days\n- [ ] Photos of each room and exterior taken\n- [ ] Smoke alarms tested and compliance date checked\n- [ ] Taps, toilets, blinds and locks tried\n- [ ] Report sent to owner within two business days\n`,
    ),
    note(
      F('Lease renewal and EOFY statements checklist.md'),
      'repeat: Monthly',
      `# Lease renewal and EOFY statements checklist\n\nReview upcoming lease expiries 90 days out, and prepare annual owner income and expenditure statements right after 30 June (check state tenancy rules and ATO reporting timelines).\n\n## Checklist\n\n- [ ] Leases expiring within 90 days flagged for owner instructions\n- [ ] Rent review notice periods checked against state legislation\n- [ ] Smoke alarm and pool compliance certificates current\n- [ ] EOFY 30 June owner statements reconciled to trust ledger\n`,
    ),
    // Views
    {
      path: F('Views/Maintenance board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: maintenanceDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Reported', 'Booked', 'Done'],
        cardProps: ['property', 'cost', 'due'],
      }),
    },
    {
      path: F('Views/Maintenance calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: maintenanceDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'cost'],
      }),
    },
    {
      path: F('Views/Properties.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: propertiesDir }, 'table'),
        columns: ['beds', 'rent', 'owner', 'manager', 'lease end'],
      }),
    },
    {
      path: F('Views/Rent roll dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'property',
        title: 'Rent roll dashboard',
        workFolder: maintenanceDir,
        workLabel: 'Maintenance',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'cost',
        moneyLabel: 'Maintenance spend',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Maintenance board.view.json'),
      }),
    },
  ];
}

export const propertySetup: BizSetup = {
  id: 'property',
  name: 'Property',
  category: 'Trades and property',
  words: 'Properties and owners, maintenance jobs with costs, routine inspections and lease renewals.',
  highlights: ['Rent roll', 'Maintenance', 'Inspections', 'EOFY statements'],
  folder: 'Rentals',
  open: 'Views/Maintenance board.view.json',
  files,
};
