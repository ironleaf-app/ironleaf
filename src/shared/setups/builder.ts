// Builder (Australian residential and commercial): builds by stage, tenders and quotes,
// contract variations, progress claims, subcontractor register, site diary, defects list and
// WHS checklists. All example names, addresses and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const buildsDir = withExamples ? `${folder}/Examples/Builds` : `${folder}/Builds`;
  const subsDir = withExamples ? `${folder}/Examples/Subcontractors` : `${folder}/Subcontractors`;
  const varsDir = withExamples ? `${folder}/Examples/Variations` : `${folder}/Variations`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the builds', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nEvery build moves through standard Australian progress stages (Tender, Base, Frame, Lock-up, Fixing, Handover). Variations, site diary entries and subcontractor licences sit right beside the builds so nothing slips between site and office.\n\n## Next steps\n\n- [ ] Open the Builds board to track every project by stage and contract value\n- [ ] Log every client change as a Variation note with signed approval before starting extra work\n- [ ] Record licences, public liability and workers comp expiry dates in Subcontractors\n- [ ] Open the Builder dashboard for contract value, active builds and upcoming claims${withExamples ? '\n\nThe Examples folder holds made-up builds, variations and subcontractors so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Build project template.md'),
      'client: ""\naddress: ""\nstage: Tender\nvalue: 0\nsupervisor: ""\ndue: ""',
      `# Project address or name\n\n## Contract summary\n\nFixed price or cost plus, building permit number, warranty insurance certificate and target completion.\n\n## Progress claim schedule\n\n- Deposit:\n- Base stage:\n- Frame stage:\n- Lock-up stage:\n- Fixing stage:\n- Practical completion:\n`,
    ),
    note(
      F('Templates/Variation template.md'),
      'build: ""\nstatus: Quoted\namount: 0\nextension days: 0\ndue: ""',
      `# Variation description\n\n## Scope change\n\nWhat was added, removed or substituted, and why.\n\n## Client sign-off\n\nWritten approval date and time extension agreed before ordering materials.\n`,
    ),
    note(
      F('Templates/Site diary template.md'),
      'build: ""\ndate: ""\nweather: Fine\ncrew on site: ""',
      `# Site diary\n\n## Work completed today\n\n## Deliveries and inspections\n\n## Delays, safety or client instructions\n`,
    ),
    note(
      F('Templates/Subcontractor template.md'),
      'type: subcontractor\ntrade: ""\ncontact: ""\nphone: ""\nlicence: ""\ninsurance expiry: ""',
      `# Subcontractor name\n\n## Compliance\n\nABN, trade licence, public liability certificate, workers compensation and SWMS on file.\n`,
    ),
    // Examples
    note(
      X('Builds/18 Banksia Crescent extension.md'),
      `client: "[[Claire and Ben Reid]]"\naddress: "18 Banksia Crescent, Balgowlah"\nstage: Frame\nvalue: 385000\nsupervisor: "Dan"\ndue: "${plusDays(today, 90)}"`,
      `# 18 Banksia Crescent extension\n\nSecond-storey addition and rear kitchen extension. Steel beams craned in, frame inspection booked with certifier.\n`,
    ),
    note(
      X('Builds/42 Wharf Road townhouse.md'),
      `client: "[[Harbourview Developments]]"\naddress: "42 Wharf Road, Gladesville"\nstage: Lock-up\nvalue: 640000\nsupervisor: "Dan"\ndue: "${plusDays(today, 45)}"`,
      `# 42 Wharf Road townhouse\n\nWindows installed, roof complete, bricklayers finishing courtyard wall. Lock-up claim ready next Friday.\n`,
    ),
    note(
      X('Builds/7 Cedar Lane duplex.md'),
      `client: "[[Nadia Morris]]"\naddress: "7 Cedar Lane, Caringbah"\nstage: Tender\nvalue: 890000\nsupervisor: "Liam"\ndue: "${plusDays(today, 14)}"`,
      `# 7 Cedar Lane duplex\n\nTender pack priced from engineering drawings. Waiting on hydraulic and electrical quotes before submitting.\n`,
    ),
    note(
      X('Builds/91 Ridge Street renovation.md'),
      `client: "[[Peter and Mei Wu]]"\naddress: "91 Ridge Street, Gordon"\nstage: Fixing\nvalue: 245000\nsupervisor: "Liam"\ndue: "${plusDays(today, 21)}"`,
      `# 91 Ridge Street renovation\n\nJoinery installed, bathroom tiling underway. Stone benchtop template booked.\n`,
    ),
    note(
      X('Builds/5 Acacia Court deck and studio.md'),
      `client: "[[Tessa Grant]]"\naddress: "5 Acacia Court, Miranda"\nstage: Base\nvalue: 165000\nsupervisor: "Dan"\ndue: "${plusDays(today, 75)}"`,
      `# 5 Acacia Court deck and studio\n\nFootings excavated, piers inspected, concrete pour confirmed for Monday 7 am.\n`,
    ),
    note(
      X('Builds/29 Gumtree Avenue kitchen.md'),
      `client: "[[Simon Ward]]"\naddress: "29 Gumtree Avenue, Miranda"\nstage: Handover\nvalue: 118000\nsupervisor: "Dan"\ndue: "${plusDays(today, -4)}"`,
      `# 29 Gumtree Avenue kitchen\n\nPractical completion signed. Two minor paint touch-ups on the defects list, final claim issued.\n`,
    ),
    note(
      X('Variations/Banksia skylight upgrade.md'),
      `build: "[[18 Banksia Crescent extension]]"\nstatus: Approved\namount: 6850\nextension days: 3\ndue: "${plusDays(today, 8)}"`,
      `# Banksia skylight upgrade\n\nUpgrade two fixed skylights to motorised rain-sensor units. Signed by Claire on ${longDay(plusDays(today, -2))}.\n`,
    ),
    note(
      X('Variations/Wharf Road stone benchtop.md'),
      `build: "[[42 Wharf Road townhouse]]"\nstatus: Quoted\namount: 4200\nextension days: 5\ndue: "${plusDays(today, 5)}"`,
      `# Wharf Road stone benchtop\n\nSwitch kitchen island to waterfall edge porcelain slab. Awaiting written sign-off before ordering.\n`,
    ),
    note(
      X('Subcontractors/Kestrel Plumbing and Gas.md'),
      `type: subcontractor\ntrade: Plumbing\ncontact: "Mark Ellis"\nphone: "0411 334 556"\nlicence: "Licence 44821"\ninsurance expiry: "${plusDays(today, 140)}"`,
      `# Kestrel Plumbing and Gas\n\nRough-in, fit-off and stormwater. Reliable on certifier inspection dates.\n`,
    ),
    note(
      X('Subcontractors/Coastline Electrical.md'),
      `type: subcontractor\ntrade: Electrical\ncontact: "Jodie Tan"\nphone: "0422 778 990"\nlicence: "Licence 99104"\ninsurance expiry: "${plusDays(today, 95)}"`,
      `# Coastline Electrical\n\nFull wiring, switchboard upgrades and solar pre-wire. SWMS on file.\n`,
    ),
    note(
      X('Site diary/Banksia site diary.md'),
      `build: "[[18 Banksia Crescent extension]]"\ndate: "${today}"\nweather: Fine\ncrew on site: "3 carpenters, crane operator"`,
      `# Banksia site diary\n\nRidge beam landed and bolted by 10:30 am. Roof trusses stacked in front setback clear of driveway.\n`,
    ),
    // Checklists
    note(
      F('Pre-start and WHS checklist.md'),
      `repeat: 'Each build'`,
      `# Pre-start and WHS checklist\n\nComplete before any crew starts on site.\n\n## Checklist\n\n- [ ] Development consent, construction certificate and home warranty insurance filed\n- [ ] Site fence, signage, toilet and temporary power in place\n- [ ] Dial Before You Dig / Before You Dig Australia plans checked\n- [ ] Site-specific WHS management plan and SWMS signed by every trade\n- [ ] White cards and current public liability certificates verified\n- [ ] Neighbour dilapidation photos taken and stored\n`,
    ),
    note(
      F('Practical completion and handover checklist.md'),
      `repeat: 'Each build'`,
      `# Practical completion and handover checklist\n\nWalk the site with the client before handing over keys.\n\n## Checklist\n\n- [ ] Final certifier / occupation certificate inspections passed\n- [ ] Waterproofing, glazing, electrical and plumbing compliance certificates collected\n- [ ] Defects list walked, photographed and dated with client\n- [ ] Appliance manuals, paint codes and keys handed over\n- [ ] Final progress claim and retention release dates noted\n`,
    ),
    note(
      F('EOFY and TPAR builder checklist.md'),
      'repeat: Yearly',
      `# EOFY and TPAR builder checklist\n\nBuilding and construction businesses generally lodge a Taxable Payments Annual Report (TPAR) for payments to subcontractors by 28 August each year, alongside 30 June year end and quarterly BAS and payday super checks. Always check current requirements and dates with the ATO.\n\n## Checklist\n\n- [ ] All subcontractor ABNs and total annual payments reconciled for TPAR (check due date with the ATO)\n- [ ] Work in progress and unbilled variations valued at 30 June\n- [ ] Subcontractor retentions and defect liability dates reviewed\n- [ ] Quarterly BAS and super guarantee reconciled (check dates with the ATO)\n`,
    ),
    // Views
    {
      path: F('Views/Builds board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: buildsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Tender', 'Base', 'Frame', 'Lock-up', 'Fixing', 'Handover'],
        cardProps: ['client', 'value', 'due'],
      }),
    },
    {
      path: F('Views/Build schedule calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: buildsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'supervisor'],
      }),
    },
    {
      path: F('Views/Variations.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: varsDir }, 'table'),
        columns: ['build', 'status', 'amount', 'extension days', 'due'],
      }),
    },
    {
      path: F('Views/Subcontractors.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: subsDir }, 'table'),
        columns: ['trade', 'contact', 'phone', 'licence', 'insurance expiry'],
      }),
    },
    {
      path: F('Views/Builder dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'builder',
        title: 'Builder dashboard',
        workFolder: buildsDir,
        workLabel: 'Builds',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'value',
        moneyLabel: 'Contract value',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Builds board.view.json'),
      }),
    },
  ];
}

export const builderSetup: BizSetup = {
  id: 'builder',
  name: 'Builder',
  category: 'Trades and property',
  words: 'Builds by progress stage, variations, subcontractor licences, site diary, WHS and TPAR.',
  highlights: ['Progress stages', 'Variations', 'Site diary', 'TPAR & WHS'],
  folder: 'Builds',
  open: 'Views/Builds board.view.json',
  files,
};
