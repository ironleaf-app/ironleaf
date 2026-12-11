// Creative agency (Australian studio): clients, retainers, active projects, a content pipeline
// with publishing days, creative brief template, meeting notes and retainer checklists.
// All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const pipelineDir = withExamples ? `${folder}/Examples/Pipeline` : `${folder}/Pipeline`;
  const clientsDir = withExamples ? `${folder}/Examples/Clients` : `${folder}/Clients`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the studio', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nClients, retainers and their projects live as notes. The content pipeline board tracks every deliverable by stage while the publishing calendar shows what goes live and when.\n\n## Next steps\n\n- [ ] Open the Content board to move deliverables from Idea to Published\n- [ ] Use the Creative brief template in Templates when kicking off a new campaign\n- [ ] Work the Retainer checklist before monthly billing on the first\n- [ ] Open the Studio dashboard to see live pipeline status and upcoming publish dates${withExamples ? '\n\nThe Examples folder holds made-up clients, projects and pipeline pieces so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Creative brief template.md'),
      'client: ""\nstage: "To do"\nbudget: 0\ndue: ""',
      `# Campaign or project brief\n\n## Goal and audience\n\n## Deliverables and channels\n\n## Sign-off dates and budget\n`,
    ),
    note(
      F('Templates/Content piece template.md'),
      'client: ""\nchannel: Social\nstatus: Idea\npublish: ""',
      `# Content title\n\n## Hook and copy\n\n## Visual notes and client approval\n`,
    ),
    // Examples
    note(
      X('Clients/Harbourline Signs.md'),
      'type: client\ncontact: "[[Liam Cole]]"\nemail: liam@harbourline.example\nphone: "0423 456 789"\nretainer: 2500',
      `# Harbourline Signs\n\nSignwriting studio. Monthly retainer: social posts and the blog, billed on the first.\n`,
    ),
    note(
      X('Clients/Spice Room.md'),
      'type: client\ncontact: "[[Ava Reed]]"\nemail: ava@spiceroom.example\nphone: "0412 345 678"\nretainer: 1800',
      `# Spice Room\n\nRestaurant group, three sites. Seasonal menus, needs photos each quarter.\n`,
    ),
    note(
      X('Projects/Harbourline rebrand.md'),
      `client: "[[Harbourline Signs]]"\nstage: Doing\ndue: "${plusDays(today, 30)}"\nbudget: 12000`,
      `# Harbourline rebrand\n\nNew mark, van livery, shopfront. Words approved ${longDay(plusDays(today, -3))}, visuals due next.\n\n## To do\n\n- [ ] Van mockups\n- [ ] Shopfront proofs\n- [ ] Handover pack\n`,
    ),
    note(
      X('Projects/Spice Room winter menu.md'),
      `client: "[[Spice Room]]"\nstage: "To do"\ndue: "${plusDays(today, 44)}"\nbudget: 6000`,
      `# Spice Room winter menu\n\nMenu design, table cards and social tiles. Photos booked, recipes with the chef.\n`,
    ),
    note(
      X('Pipeline/Winter menu launch.md'),
      `client: "[[Spice Room]]"\nchannel: Blog\nstatus: Draft\npublish: "${plusDays(today, 5)}"`,
      `# Winter menu launch\n\nThree dishes, one story each. Photos Thursday.\n`,
    ),
    note(
      X('Pipeline/Price rise letter.md'),
      `client: "[[Harbourline Signs]]"\nchannel: Newsletter\nstatus: Scheduled\npublish: "${plusDays(today, 2)}"`,
      `# Price rise letter\n\nGoes to the mailing list Tuesday morning. Proofread once more.\n`,
    ),
    note(
      X('Pipeline/Shop tour video.md'),
      `client: "[[Harbourline Signs]]"\nchannel: Social\nstatus: Idea\npublish: "${plusDays(today, 12)}"`,
      `# Shop tour video\n\nSixty seconds, morning prep. Ask Liam if he will film.\n`,
    ),
    note(
      X('Pipeline/Seasonal hours.md'),
      `client: "[[Spice Room]]"\nchannel: Social\nstatus: Published\npublish: "${plusDays(today, -9)}"`,
      `# Seasonal hours\n\nWent out on both accounts. Pinned for the week.\n`,
    ),
    note(
      X('Meetings/Harbourline weekly.md'),
      `type: meeting\ndate: "${plusDays(today, -2)}"\nattendees: ["Liam Cole"]`,
      `# Harbourline weekly\n\n## Decisions\n\n- Van livery in cream, not white.\n- Blog goes out Thursdays.\n\n## Actions\n\n- [ ] Send the van mockups\n- [ ] Book the photo day\n`,
    ),
    // Checklists
    note(
      F('Retainer checklist.md'),
      'repeat: Monthly',
      `# Retainer checklist\n\nRun it before billing on the first. Check quarterly BAS (28 Oct, 28 Feb, 28 Apr, 28 Jul) dates and payday super with the ATO.\n\n## To do\n\n- [ ] Hours logged against each client retainer\n- [ ] Scheduled posts checked and queued\n- [ ] Monthly performance summary sent with the invoice\n- [ ] Next month topics and shoot days agreed\n`,
    ),
    note(
      F('Campaign launch checklist.md'),
      `repeat: 'Each launch'`,
      `# Campaign launch checklist\n\nCheck every piece before it goes live.\n\n## Checklist\n\n- [ ] Written client sign-off saved on the project note\n- [ ] Spelling, prices, GST notes and links proofread\n- [ ] Print bleed or social crop sizes verified\n- [ ] Tracking links and post schedule confirmed\n`,
    ),
    // Views
    {
      path: F('Views/Content board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: pipelineDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'status',
        groupOrder: ['Idea', 'Draft', 'Scheduled', 'Published'],
        cardProps: ['client', 'channel', 'publish'],
      }),
    },
    {
      path: F('Views/Publishing calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: pipelineDir }, 'calendar'),
        dateProp: 'publish',
        cardProps: ['channel', 'status'],
      }),
    },
    {
      path: F('Views/Clients.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: clientsDir }, 'table'),
        columns: ['contact', 'email', 'retainer'],
      }),
    },
    {
      path: F('Views/Studio dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'agency',
        title: 'Studio dashboard',
        workFolder: pipelineDir,
        workLabel: 'Content',
        stageProp: 'status',
        dateProp: 'publish',
        directoryFolder: clientsDir,
        directoryLabel: 'Clients',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Content board.view.json'),
      }),
    },
  ];
}

export const agencySetup: BizSetup = {
  id: 'agency',
  name: 'Agency',
  category: 'Client services',
  words: 'Clients, retainers, active projects, content pipeline, publishing calendar and launch checklists.',
  highlights: ['Content pipeline', 'Retainers', 'Creative briefs', 'Live dashboard'],
  folder: 'Studio',
  open: 'Views/Content board.view.json',
  files,
};
