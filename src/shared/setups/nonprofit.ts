// Not-for-profit (Australian community organisation): members and committee, grants with
// acquittals and due dates, committee meetings, fundraising events, volunteer roster and
// AGM/EOFY compliance checklists. All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const grantsDir = withExamples ? `${folder}/Examples/Grants` : `${folder}/Grants`;
  const membersDir = withExamples ? `${folder}/Examples/Members` : `${folder}/Members`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the organisation', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nMembers, committee minutes, grants and fundraising events live as notes. The Grants board tracks every application from Researching to Applied and Received so no acquittal or closing date is missed.\n\n## Next steps\n\n- [ ] Open the Grants board to track applications, funding amounts and due dates\n- [ ] Record committee decisions and actions using the Committee meeting template\n- [ ] Run the Volunteer checklist before each event and the AGM and annual reporting checklist after 30 June\n- [ ] Open the Organisation dashboard for grant totals and upcoming deadlines${withExamples ? '\n\nThe Examples folder holds made-up members, grants and events so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Grant application template.md'),
      'funder: ""\namount: 0\nstage: Researching\ndue: ""',
      `# Grant name\n\n## Eligibility and purpose\n\n## Budget summary and acquittal requirements\n`,
    ),
    note(
      F('Templates/Committee meeting template.md'),
      'type: meeting\ndate: ""\nattendees: []',
      `# Committee meeting\n\n## Treasurer report\n\n## Decisions\n\n## Actions\n\n- [ ] Confirm minutes and circulate to committee\n`,
    ),
    // Examples
    note(
      X('Members/Jess Carter.md'),
      'type: member\nrole: Chair\nemail: jess@example.com\nphone: "0412 345 678"\nsince: 2022',
      `# Jess Carter\n\nChair since 2023. Signs grants and the annual report.\n`,
    ),
    note(
      X('Members/Tom Reid.md'),
      'type: member\nrole: Treasurer\nemail: tom@example.com\nphone: "0434 567 890"\nsince: 2023',
      `# Tom Reid\n\nTreasurer. Holds the budget, reports monthly.\n`,
    ),
    note(
      X('Grants/Community shed grant.md'),
      `funder: "Harbour Foundation"\namount: 20000\nstage: Applied\ndue: "${plusDays(today, 30)}"`,
      `# Community shed grant\n\nTools and benches for the Saturday shed. Applied last week, outcome in six weeks.\n`,
    ),
    note(
      X('Grants/Summer fair grant.md'),
      `funder: "Council"\namount: 5000\nstage: Researching\ndue: "${plusDays(today, 55)}"`,
      `# Summer fair grant\n\nStalls, power and first aid. Guidelines read, eligibility looks good.\n`,
    ),
    note(
      X('Grants/Winter appeal.md'),
      `funder: "Donors"\namount: 8300\nstage: Received\nreceived: "${plusDays(today, -12)}"\ndue: "${plusDays(today, -12)}"`,
      `# Winter appeal\n\nReceived. Thank you letters sent, acquittal due in March.\n`,
    ),
    note(
      X('Meetings/Committee May.md'),
      `type: meeting\ndate: "${plusDays(today, -6)}"\nattendees: ["Jess Carter", "Tom Reid"]`,
      `# Committee May\n\n## Decisions\n\n- Summer fair goes ahead, capped at forty stalls.\n- Shed grant outcome decides the tool order.\n\n## Actions\n\n- [ ] Lodge the fair application\n- [ ] Write the acquittal plan\n`,
    ),
    note(
      X('Fundraising/Summer fair.md'),
      `date: "${plusDays(today, 60)}"\nbudget: 4000`,
      `# Summer fair\n\nForty stalls, sausage sizzle, raffle. Permit applied, power booked.\n\n## To do\n\n- [ ] Stall map drawn\n- [ ] Volunteers rostered\n- [ ] Float organised\n`,
    ),
    // Checklists
    note(
      F('Volunteer checklist.md'),
      `repeat: 'Each event'`,
      `# Volunteer checklist\n\nBefore and after each event.\n\n## To do\n\n- [ ] Roles named with a backup each\n- [ ] Working with Children Checks and inductions confirmed where required\n- [ ] Sign in sheet and first aid kit ready\n- [ ] Thank you notes written and volunteer hours recorded\n`,
    ),
    note(
      F('AGM and EOFY 30 June compliance checklist.md'),
      'repeat: Yearly',
      `# AGM and EOFY 30 June compliance checklist\n\nComplete after the 30 June financial year end. Reporting thresholds and non-charitable NFP self-review return rules can change, so check with the ATO and the ACNC.\n\n## Checklist\n\n- [ ] Financial statements prepared and audited or reviewed as required\n- [ ] AGM notice sent to members within constitution timeframe\n- [ ] ACNC Annual Information Statement or state association return lodged\n- [ ] NFP self-review return and GST/BAS checks confirmed (check with the ATO)\n- [ ] Public liability and volunteer accident insurance renewed\n`,
    ),
    // Views
    {
      path: F('Views/Grants board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: grantsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Researching', 'Applied', 'Received'],
        cardProps: ['funder', 'amount', 'due'],
      }),
    },
    {
      path: F('Views/Grants calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: grantsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'amount'],
      }),
    },
    {
      path: F('Views/Members.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: membersDir }, 'table'),
        columns: ['role', 'email', 'since'],
      }),
    },
    {
      path: F('Views/Organisation dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'nonprofit',
        title: 'Organisation dashboard',
        workFolder: grantsDir,
        workLabel: 'Grants',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'amount',
        moneyLabel: 'Grant funding',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Grants board.view.json'),
      }),
    },
  ];
}

export const nonprofitSetup: BizSetup = {
  id: 'nonprofit',
  name: 'Not-for-profit',
  category: 'Operations',
  words: 'Members, grants with due dates, committee meetings, fundraising, volunteers and AGM checklists.',
  highlights: ['Grants', 'Committee', 'Volunteers', 'AGM & ACNC'],
  folder: 'Community',
  open: 'Views/Grants board.view.json',
  files,
};
