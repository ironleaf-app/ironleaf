// Consulting (Australian practice): clients, engagements with fees and due dates, proposals,
// meeting notes, findings and weekly and EOFY checklists. All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const engagementsDir = withExamples ? `${folder}/Examples/Engagements` : `${folder}/Engagements`;
  const clientsDir = withExamples ? `${folder}/Examples/Clients` : `${folder}/Clients`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the practice', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nEngagements are notes with a client, fee, stage and due day. Kickoff meetings feed them decisions and actions, and findings build straight into your final playback.\n\n## Next steps\n\n- [ ] Open the Engagements board to see Proposed, Doing and Done work with fees\n- [ ] Use the Proposal and engagement template in Templates for each new opportunity\n- [ ] Run the Weekly checklist every Friday afternoon before closing\n- [ ] Open the Advisory dashboard for active fees and upcoming milestones${withExamples ? '\n\nThe Examples folder holds made-up clients, engagements and findings so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Engagement template.md'),
      'client: ""\nstage: Proposed\nfee: 0\ndue: ""',
      `# Engagement title\n\n## Scope and deliverables\n\n## Fee schedule and milestones\n\nFixed fee or day rate (plus GST), deposit and completion dates.\n`,
    ),
    note(
      F('Templates/Finding note template.md'),
      'engagement: ""\nstatus: Draft',
      `# Finding headline\n\n## Evidence\n\n## Impact and recommendation\n`,
    ),
    // Examples
    note(
      X('Clients/Harbourline Signs.md'),
      'type: client\ncontact: "[[Liam Cole]]"\nemail: liam@harbourline.example\nphone: "0423 456 789"\nsponsor: "Liam Cole"',
      `# Harbourline Signs\n\nOperations review: quoting, scheduling and cash flow. Sponsor is Liam, decided at kickoff.\n`,
    ),
    note(
      X('Clients/Spice Room.md'),
      'type: client\ncontact: "[[Ava Reed]]"\nemail: ava@spiceroom.example\nphone: "0412 345 678"\nsponsor: "Ava Reed"',
      `# Spice Room\n\nMenu costing across three sites. Data lives in their point of sale, read only.\n`,
    ),
    note(
      X('Engagements/Harbourline operations review.md'),
      `client: "[[Harbourline Signs]]"\nstage: Doing\nfee: 18000\ndue: "${plusDays(today, 23)}"`,
      `# Harbourline operations review\n\nQuoting, scheduling and cash flow. Interviews done, numbers due next.\n\n## To do\n\n- [ ] Finish the cost model\n- [ ] Draft the findings\n- [ ] Playback with Liam\n`,
    ),
    note(
      X('Engagements/Spice Room menu costing.md'),
      `client: "[[Spice Room]]"\nstage: Proposed\nfee: 9500\ndue: "${plusDays(today, 40)}"`,
      `# Spice Room menu costing\n\nProposal sent, valid thirty days. Starts with two days on site.\n`,
    ),
    note(
      X('Engagements/Harbourline stocktake.md'),
      `client: "[[Harbourline Signs]]"\nstage: Done\nfee: 4200\ndue: "${plusDays(today, -15)}"`,
      `# Harbourline stocktake\n\nDelivered and paid. Findings fed this review.\n`,
    ),
    note(
      X('Meetings/Harbourline kickoff.md'),
      `type: meeting\ndate: "${plusDays(today, -9)}"\nattendees: ["Liam Cole"]`,
      `# Harbourline kickoff\n\n## Decisions\n\n- Scope is three areas: quoting, scheduling, cash.\n- Fortnightly playback, Fridays at 2.\n\n## Actions\n\n- [ ] Send the plan on a page\n- [ ] Book the team interviews\n`,
    ),
    note(
      X('Meetings/Spice Room scoping.md'),
      `type: meeting\ndate: "${plusDays(today, -3)}"\nattendees: ["Ava Reed"]`,
      `# Spice Room scoping\n\n## Decisions\n\n- Two sites first, the third follows.\n- Read only access to sales data.\n\n## Actions\n\n- [ ] Send the proposal\n`,
    ),
    note(
      X('Findings/Quoting takes too long.md'),
      `engagement: "[[Harbourline operations review]]"\nstatus: Draft`,
      `# Quoting takes too long\n\nAverage quote takes six days. Two approvals where one would do. Draft finding, to test at playback.\n`,
    ),
    // Checklists
    note(
      F('Weekly checklist.md'),
      'repeat: Weekly',
      `# Weekly checklist\n\nFridays, before closing.\n\n## To do\n\n- [ ] Hours, milestones and expenses logged\n- [ ] Next week client meetings and agendas confirmed\n- [ ] Stuck items named with their owner\n- [ ] Invoices issued for completed milestones\n`,
    ),
    note(
      F('Quarterly BAS and EOFY practice checklist.md'),
      'repeat: Quarterly',
      `# Quarterly BAS and EOFY practice checklist\n\nKeep GST, PAYG instalments and super current across the July to June Australian financial year (standard BAS dates: 28 Oct, 28 Feb, 28 Apr, 28 Jul; EOFY 30 June). Always check current dates and rules with the ATO.\n\n## Checklist\n\n- [ ] Client retainers and milestone invoices reconciled to bank deposits\n- [ ] BAS and PAYG instalment set aside ahead of due date (check with the ATO)\n- [ ] Super paid to reach the funds within 7 business days of each payday (check with the ATO)\n- [ ] Professional indemnity insurance renewal date checked\n`,
    ),
    // Views
    {
      path: F('Views/Engagements board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: engagementsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Proposed', 'Doing', 'Done'],
        cardProps: ['client', 'fee', 'due'],
      }),
    },
    {
      path: F('Views/Engagements calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: engagementsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'fee'],
      }),
    },
    {
      path: F('Views/Clients.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: clientsDir }, 'table'),
        columns: ['contact', 'email', 'sponsor'],
      }),
    },
    {
      path: F('Views/Advisory dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'consulting',
        title: 'Advisory dashboard',
        workFolder: engagementsDir,
        workLabel: 'Engagements',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'fee',
        moneyLabel: 'Engagement fees',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Engagements board.view.json'),
      }),
    },
  ];
}

export const consultingSetup: BizSetup = {
  id: 'consulting',
  name: 'Consulting',
  category: 'Client services',
  words: 'Clients, engagements with fees and due dates, meetings, findings and weekly and BAS checklists.',
  highlights: ['Engagements', 'Findings log', 'Fee pipeline', 'Live dashboard'],
  folder: 'Advisory',
  open: 'Views/Engagements board.view.json',
  files,
};
