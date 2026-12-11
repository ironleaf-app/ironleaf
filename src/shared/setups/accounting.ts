// Accounting firm (Australian practice): clients with entity type and due dates, BAS, IAS,
// super guarantee, tax returns, trust resolutions before 30 June, workpapers, file notes,
// month end, BAS quarterly and EOFY checklists. Quarters run July to June; where a date or
// threshold can change, notes say to check with the ATO. All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const jobsDir = withExamples ? `${folder}/Examples/Jobs` : `${folder}/Jobs`;
  const clientsDir = withExamples ? `${folder}/Examples/Clients` : `${folder}/Clients`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the accounting practice', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nClients live as notes with entity type, BAS cycle and due dates, linked directly to their jobs, workpapers, document requests and file notes. Move a job across the board and its note updates automatically.\n\n## Next steps\n\n- [ ] Open the Jobs board view to see every BAS, IAS, super and tax return by stage\n- [ ] Review the BAS quarterly checklist and Trust resolution checklist (always check dates with the ATO)\n- [ ] Add your first client using the Client template in Templates\n- [ ] Open the Practice dashboard for live job counts, stages and upcoming lodgement dates${withExamples ? '\n\nThe Examples folder holds made-up clients, jobs and workpapers so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Client template.md'),
      'type: client\ncontact: ""\nemail: ""\nphone: ""\nentity: Company\nbas: Quarterly\nias: None\nyear end: "30 June"\ndue: ""',
      `# Client entity name\n\n## Entity and lodgement details\n\nStructure (Company, Family Trust, Unit Trust, Sole trader, Partnership or SMSF), ABN, GST basis (Cash or Accrual) and tax agent lodgement program tier.\n\n## Key notes\n\nFee agreement, preferred contact method and related entities.\n`,
    ),
    note(
      F('Templates/Job and workpapers template.md'),
      'client: ""\nkind: Tax\nperiod: ""\nstage: "To do"\nowner: ""\ndue: ""',
      `# Client job title\n\n## Workpapers checklist\n\n- Trial balance and general ledger locked to period end\n- Bank, loan and credit card reconciliations tied to statements\n- Fixed asset register, depreciation and instant write-off checked (check limits with the ATO)\n- Wages, PAYG withholding and super guarantee reconciled to STP\n- Division 7A loans, director loans and trust distributions reviewed\n\n## Queries for client\n\nList open questions and missing source documents.\n`,
    ),
    note(
      F('Templates/Trust resolution template.md'),
      'client: ""\nkind: "Trust resolution"\nfinancial year: ""\nstage: "To do"\ndue: ""',
      `# Trust distribution resolution\n\nTrust distribution minutes must generally be made and signed on or before 30 June each year in line with the trust deed. Always review the deed and check current rules with the ATO.\n\n## Key items\n\n- Trust deed streaming clauses and definition of trust income checked\n- Beneficiaries eligible and TFNs reported where required\n- Estimated distributable income drafted and reviewed with trustee\n- Resolution signed and dated on or before 30 June\n`,
    ),
    note(
      F('Templates/File note template.md'),
      'client: ""\ndate: ""\nmethod: Phone',
      `# Client file note\n\n## What was discussed\n\n## Advice or assumptions noted\n\n## Agreed next steps\n`,
    ),
    // Examples
    note(
      X('Clients/Harbour Bakery Pty Ltd.md'),
      `type: client\ncontact: "[[Jess Carter]]"\nemail: accounts@harbourbakery.example\nphone: "0412 345 678"\nentity: Company\nbas: Quarterly\nyear end: "30 June"\ndue: "${plusDays(today, 14)}"`,
      `# Harbour Bakery Pty Ltd\n\nWholesale bakery, twelve staff. Quarterly BAS, monthly IAS for PAYG withholding, annual company tax return. Papers usually arrive in the second week.\n`,
    ),
    note(
      X('Clients/Northside Dental Trust.md'),
      `type: client\ncontact: "[[Priya Nair]]"\nemail: reception@northsidedental.example\nphone: "0423 456 789"\nentity: Trust\nbas: Quarterly\nyear end: "30 June"\ndue: "${plusDays(today, 21)}"`,
      `# Northside Dental Trust\n\nDiscretionary trust operating two dental chairs, four staff. Quarterly BAS, annual trust return and 30 June trust distribution resolution.\n`,
    ),
    note(
      X('Clients/Tom Reid Architect.md'),
      `type: client\ncontact: "[[Tom Reid]]"\nemail: tom@tomreid.example\nphone: "0434 567 890"\nentity: "Sole trader"\nbas: Quarterly\nyear end: "30 June"\ndue: "${plusDays(today, 28)}"`,
      `# Tom Reid Architect\n\nSole trader, works from home. Annual individual return, quarterly BAS and a June tax planning meeting before 30 June.\n`,
    ),
    note(
      X('Jobs/Harbour Bakery tax return.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nkind: Tax\nstage: Doing\ndue: "${plusDays(today, 14)}"`,
      `# Harbour Bakery tax return\n\nWorkpapers drafted, depreciation updated, waiting on the final June bank statement and equipment chattel mortgage schedule before partner review.\n`,
    ),
    note(
      X('Jobs/Northside Q2 BAS and super.md'),
      `client: "[[Northside Dental Trust]]"\nkind: BAS\nstage: "Waiting on client"\ndue: "${plusDays(today, 21)}"`,
      `# Northside Q2 BAS and super\n\nPayroll figures reconciled to STP, missing two lab invoices. Asked Priya on ${longDay(plusDays(today, -2))}.\n`,
    ),
    note(
      X('Jobs/Northside trust resolution.md'),
      `client: "[[Northside Dental Trust]]"\nkind: "Trust resolution"\nstage: "To do"\ndue: "${plusDays(today, 32)}"`,
      `# Northside trust resolution\n\nReview trust deed streaming clauses and prepare draft distribution minutes well ahead of 30 June (check rules with the ATO).\n`,
    ),
    note(
      X('Jobs/Harbour Bakery monthly IAS.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nkind: IAS\nstage: Review\ndue: "${plusDays(today, 6)}"`,
      `# Harbour Bakery monthly IAS\n\nPAYG withholding matched to payroll summary. Ready for partner sign-off and lodgement.\n`,
    ),
    note(
      X('Jobs/Harbour Bakery May books.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nkind: Bookkeeping\nstage: Done\ndue: "${plusDays(today, -6)}"`,
      `# Harbour Bakery May books\n\nReconciled and closed. Two supplier doubles fixed.\n`,
    ),
    note(
      X('Workpapers/Harbour Bakery year end workpapers.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\nkind: Workpapers\ndate: "${plusDays(today, -3)}"`,
      `# Harbour Bakery year end workpapers\n\n## Balances checked\n\n- Operating bank tied to 30 June statement\n- GST clearing reconciled to Q4 BAS\n- Super payable reconciled to June quarter clearing house receipt\n- Division 7A loan schedule verified against minimum yearly repayment\n`,
    ),
    note(
      X('Document requests/Harbour Bakery June.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\ndue: "${plusDays(today, 7)}"`,
      `# Harbour Bakery papers, June\n\nAsked ${longDay(plusDays(today, -1))}. Tick each as it comes in.\n\n## To do\n\n- [ ] June bank statement\n- [ ] Supplier invoices for June\n- [ ] New oven finance schedule\n- [ ] Payroll and STP summary\n`,
    ),
    note(
      X('Meetings/Harbour Bakery planning.md'),
      `type: meeting\ndate: "${plusDays(today, -4)}"\nattendees: ["Jess Carter"]`,
      `# Harbour Bakery planning\n\nYear end planning, at their office.\n\n## Decisions\n\n- Review equipment timing and super cut-off before 30 June. Check current thresholds and dates with the ATO before advising.\n- Jess sends the June bank file by Friday.\n\n## Actions\n\n- [ ] Send the meeting summary\n- [ ] Chase the June bank file\n`,
    ),
    note(
      X('File notes/Harbour Bakery call.md'),
      `client: "[[Harbour Bakery Pty Ltd]]"\ndate: "${plusDays(today, -1)}"`,
      `# Harbour Bakery call\n\nJess rang about the June file. The flour supplier changed, so invoices come from a new address from July.\n\nAgreed: Jess forwards the first new invoice to check it lands. Otherwise the file is on track for Friday.\n`,
    ),
    // Checklists with Australian dates
    note(
      F('Month end checklist.md'),
      'repeat: Monthly',
      `# Month end checklist\n\nWork it top to bottom, then copy this note for next month.\n\n## To do\n\n- [ ] Bank, credit card and loan accounts reconciled\n- [ ] Monthly IAS PAYG withholding prepared where required (check due date with the ATO)\n- [ ] Payroll posted and super sent to reach the funds within 7 business days of payday (check with the ATO)\n- [ ] Supplier doubles checked and missing tax invoices chased\n- [ ] BAS figures drafted where due\n- [ ] Debtors over 30 days chased\n`,
    ),
    note(
      F('BAS quarterly checklist.md'),
      'repeat: Quarterly',
      `# BAS quarterly checklist\n\nFor each quarterly client. Australian financial quarters run July to June:\n- Q1 (Jul to Sep): standard due date 28 October\n- Q2 (Oct to Dec): standard due date 28 February\n- Q3 (Jan to Mar): standard due date 28 April\n- Q4 (Apr to Jun): standard due date 28 July\n\nTax agent and BAS agent lodgement concessions and dates can change, so always check with the ATO.\n\n## Checklist\n\n- [ ] Sales and GST collected reconciled to the general ledger\n- [ ] Purchases and GST paid backed by valid tax invoices\n- [ ] Wages (W1) and PAYG withholding (W2) matched to STP reports\n- [ ] PAYG and fringe benefits tax instalments checked\n- [ ] Super for every payday reached the funds within 7 business days (check with the ATO)\n- [ ] Client signed off the figures before lodgement\n- [ ] Lodged and ATO receipt filed beside the client note\n`,
    ),
    note(
      F('EOFY 30 June and trust resolutions checklist.md'),
      'repeat: Yearly',
      `# EOFY 30 June and trust resolutions checklist\n\nStart in May so every trust resolution and super payment clears before 30 June. Deadlines, caps and concessions can change, so check with the ATO.\n\n## Checklist\n\n- [ ] Trust distribution resolutions reviewed against each trust deed and signed on or before 30 June\n- [ ] Super guarantee and concessional contributions paid early enough to clear before 30 June (check caps with the ATO)\n- [ ] Division 7A minimum yearly repayments and loan agreements checked before lodgement day\n- [ ] Stocktake and bad debt write-offs documented before 30 June\n- [ ] STP finalisation completed by 14 July (check with the ATO)\n- [ ] TPAR due 28 August checked for eligible industries (check with the ATO)\n`,
    ),
    note(
      F('New client checklist.md'),
      'type: checklist',
      `# New client checklist\n\nFinish this before the first job starts.\n\n## Checklist\n\n- [ ] Engagement letter signed, scope and fees agreed\n- [ ] Client identity verified and ethical clearance sent to previous accountant\n- [ ] Client note made with contact, entity type, ABN, BAS cycle and 30 June year end\n- [ ] Added to tax agent portal and lodgement program due dates checked with the ATO\n- [ ] Accounting software access set up and opening balances agreed\n- [ ] Billing cycle agreed and first invoice planned\n`,
    ),
    note(
      F('Engagement letter checklist.md'),
      'type: checklist',
      `# Engagement letter checklist\n\nCheck each line before the client signs.\n\n## Checklist\n\n- [ ] Services listed one by one (BAS, IAS, tax returns, trust minutes, advisory), with what is excluded\n- [ ] Fee and billing cycle stated in plain words\n- [ ] Client responsibilities for timely source documents stated\n- [ ] Annual review date set for next financial year\n- [ ] Signed copy filed beside the client note\n`,
    ),
    // Views
    {
      path: F('Views/Jobs board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['To do', 'Doing', 'Waiting on client', 'Review', 'Done'],
        cardProps: ['client', 'kind', 'due'],
      }),
    },
    {
      path: F('Views/Jobs calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['kind', 'stage'],
      }),
    },
    {
      path: F('Views/Clients.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: clientsDir }, 'table'),
        columns: ['contact', 'entity', 'bas', 'year end', 'due'],
      }),
    },
    {
      path: F('Views/Practice dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'accounting',
        title: 'Practice dashboard',
        workFolder: jobsDir,
        workLabel: 'Jobs',
        stageProp: 'stage',
        dateProp: 'due',
        directoryFolder: clientsDir,
        directoryLabel: 'Clients',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Jobs board.view.json'),
      }),
    },
  ];
}

export const accountingSetup: BizSetup = {
  id: 'accounting',
  name: 'Accounting firm',
  category: 'Finance',
  words: 'Clients with entity types and due dates, BAS, IAS, super, tax returns, trust resolutions and workpapers.',
  highlights: ['BAS & IAS', 'Trust resolutions', 'Workpapers', 'EOFY 30 June'],
  folder: 'Accounts',
  open: 'Views/Jobs board.view.json',
  files,
};
