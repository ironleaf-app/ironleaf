// Trades and building (Australian): quotes, jobs with values and due dates, variations,
// site diary, safety checklist (SWMS and white cards), invoices and money owed.
// All example names, addresses and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const jobsDir = withExamples ? `${folder}/Examples/Jobs` : `${folder}/Jobs`;
  const clientsDir = withExamples ? `${folder}/Examples/Clients` : `${folder}/Clients`;
  const varsDir = withExamples ? `${folder}/Examples/Variations` : `${folder}/Variations`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the jobs', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nEvery quote and job is a note with its client, value, stage and due day. Variations, site diary notes and unpaid invoices link directly to the job so nothing gets lost between the ute and the office.\n\n## Next steps\n\n- [ ] Open the Jobs board to see everything Quoted, Booked, Doing, Invoiced and Paid\n- [ ] Record every scope change in Variations and get written client sign-off before doing extra work\n- [ ] Keep a daily note in Site diary with access codes, photos and deliveries\n- [ ] Open the Trades dashboard for active job value, upcoming bookings and overdue tasks${withExamples ? '\n\nThe Examples folder holds made-up clients, jobs, variations and site notes so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Quote and job template.md'),
      'client: ""\nstage: Quoted\nvalue: 0\ninvoice: ""\ndue: ""',
      `# Job title\n\n## Scope of works\n\nMaterials, labour, inclusions and exclusions (quote valid 30 days).\n\n## Site and access\n\nParking, keys, power isolation and client hours.\n`,
    ),
    note(
      F('Templates/Variation template.md'),
      'job: ""\nstatus: Quoted\namount: 0\ndue: ""',
      `# Variation title\n\n## Extra work requested\n\n## Price and written client approval\n`,
    ),
    note(
      F('Templates/Site diary template.md'),
      'job: ""\ndate: ""\naccess: ""\nweather: Fine',
      `# Site diary entry\n\n## Work done today\n\n## Materials used and deliveries\n\n## Safety notes or client instructions\n`,
    ),
    // Examples
    note(
      X('Clients/Harbour Bakery Pty Ltd.md'),
      'type: client\ncontact: "[[Jess Carter]]"\nemail: accounts@harbourbakery.example\nphone: "0412 345 678"\naddress: "14 Baker Street, Marrickville"',
      `# Harbour Bakery Pty Ltd\n\nShopfit and maintenance. Pays in seven days when photos are attached to the invoice.\n`,
    ),
    note(
      X('Clients/Northside Dental.md'),
      'type: client\ncontact: "[[Priya Nair]]"\nemail: reception@northsidedental.example\nphone: "0423 456 789"\naddress: "2 King Street, Chatswood"',
      `# Northside Dental\n\nFitout plus ongoing repairs. Parking out the back, access after 5 pm.\n`,
    ),
    note(
      X('Jobs/Bakery oven bay.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nstage: Doing\nvalue: 14500\ninvoice: "Invoice 245"\ndue: "${plusDays(today, 9)}"`,
      `# Bakery oven bay\n\nNew bay for the second oven: slab, gas run, stainless splashback. Slab poured, gas booked Thursday.\n`,
    ),
    note(
      X('Jobs/Dental waiting room.md'),
      `client: "[[Northside Dental]]"\nstage: Booked\nvalue: 8200\ninvoice: ""\ndue: "${plusDays(today, 16)}"`,
      `# Dental waiting room\n\nNew reception counter and bench seats. Starts when the stone arrives.\n`,
    ),
    note(
      X('Jobs/Bakery coolroom quote.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nstage: Quoted\nvalue: 6300\ninvoice: ""\ndue: "${plusDays(today, 6)}"`,
      `# Bakery coolroom quote\n\nSent last week, valid thirty days. Follow up Friday if nothing heard.\n`,
    ),
    note(
      X('Jobs/Dental repairs invoice.md'),
      `client: "[[Northside Dental]]"\nstage: Invoiced\nvalue: 1480\ninvoice: "Invoice 241"\ndue: "${plusDays(today, -4)}"`,
      `# Dental repairs invoice\n\nInvoice 241, sent with photos. Seven day terms.\n`,
    ),
    note(
      X('Jobs/Bakery shelving.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nstage: Paid\nvalue: 2400\ninvoice: "Invoice 238"\ndue: "${plusDays(today, -18)}"`,
      `# Bakery shelving\n\nPaid on completion. Receipt filed.\n`,
    ),
    note(
      X('Variations/Bakery extra stainless splashback.md'),
      `job: "[[Bakery oven bay]]"\nstatus: Approved\namount: 1650\ndue: "${plusDays(today, 9)}"`,
      `# Bakery extra stainless splashback\n\nExtend splashback along side wall to exhaust hood. Approved by Jess on ${longDay(plusDays(today, -1))}.\n`,
    ),
    note(
      X('Site diary/Bakery oven bay diary.md'),
      `job: "[[Bakery oven bay]]"\ndate: "${today}"\naccess: "Side gate, code 4410"\nweather: Fine`,
      `# Bakery oven bay site diary\n\nPower isolated at the main board before the gas run. Dust sheets laid over mixers at 4 pm.\n`,
    ),
    note(
      X('Money owed.md'),
      `updated: "${today}"`,
      `# Money owed\n\nChecked weekly, chased politely.\n\n| Who | Invoice | Amount | Since | Note |\n| --- | --- | --- | --- | --- |\n| Northside Dental | Invoice 241 | 1480 | ${plusDays(today, -4)} | Due now |\n`,
    ),
    // Checklists
    note(
      F('Safety checklist.md'),
      `repeat: 'Each job'`,
      `# Safety checklist\n\nBefore starting on any site.\n\n## To do\n\n- [ ] White cards checked for the crew\n- [ ] SWMS reviewed and signed for high-risk work\n- [ ] Power and gas isolated where we cut or drill\n- [ ] Ladders footed and tied, safety switch tested on leads\n- [ ] Dust and noise plan told to the client\n- [ ] First aid kit and fire extinguisher in the ute\n`,
    ),
    note(
      F('Invoice and BAS weekly checklist.md'),
      'repeat: Weekly',
      `# Invoice and BAS weekly checklist\n\nRun every Friday afternoon so cash keeps moving. Quarterly BAS (28 Oct, 28 Feb, 28 Apr, 28 Jul) dates can change, and super is due within 7 business days of each payday, so check with the ATO.\n\n## Checklist\n\n- [ ] All completed jobs and approved variations invoiced with job photos\n- [ ] Overdue invoices over 7 and 14 days followed up\n- [ ] Supplier dockets matched to jobs and GST tax invoices filed\n- [ ] GST and super set aside in holding account (check dates with the ATO)\n`,
    ),
    // Views
    {
      path: F('Views/Jobs board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Quoted', 'Booked', 'Doing', 'Invoiced', 'Paid'],
        cardProps: ['client', 'value', 'due'],
      }),
    },
    {
      path: F('Views/Jobs calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'value'],
      }),
    },
    {
      path: F('Views/Clients.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: clientsDir }, 'table'),
        columns: ['contact', 'phone', 'address'],
      }),
    },
    {
      path: F('Views/Variations.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: varsDir }, 'table'),
        columns: ['job', 'status', 'amount', 'due'],
      }),
    },
    {
      path: F('Views/Trades dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'trades',
        title: 'Trades dashboard',
        workFolder: jobsDir,
        workLabel: 'Jobs',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'value',
        moneyLabel: 'Job value',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Jobs board.view.json'),
      }),
    },
  ];
}

export const tradesSetup: BizSetup = {
  id: 'trades',
  name: 'Trades and building',
  category: 'Trades and property',
  words: 'Quotes, jobs with values, variations, site diary, safety checklist and invoices.',
  highlights: ['Quotes & jobs', 'Variations', 'Site diary', 'Safety & WHS'],
  folder: 'Jobs',
  open: 'Views/Jobs board.view.json',
  files,
};
