// Bookkeeper (Australian practice): client ledger, bank reconciliations, BAS and IAS prep,
// payroll and STP runs, payday super, supplier bills, debtor chasing, month end
// close and EOFY checklists. Dates follow the Australian July to June financial year; where a
// date can change, notes say to check with the ATO. All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const runsDir = withExamples ? `${folder}/Examples/Runs` : `${folder}/Runs`;
  const clientsDir = withExamples ? `${folder}/Examples/Clients` : `${folder}/Clients`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the books', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nEvery client has its own note with entity type, BAS cycle, payroll frequency and software. Regular runs (reconciliations, BAS, IAS, payroll and super) sit in Runs and move across the board from To do to Lodged.\n\n## Next steps\n\n- [ ] Open the Bookkeeping board to see every run by stage\n- [ ] Check the BAS and super checklist for Australian lodgement dates (always check with the ATO)\n- [ ] Add your first client using the Client template in Templates\n- [ ] Open the Bookkeeping dashboard for a live view of active runs and upcoming due dates${withExamples ? '\n\nThe Examples folder holds made-up clients and runs so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Note templates
    note(
      F('Templates/Client template.md'),
      'type: client\ncontact: ""\nemail: ""\nphone: ""\nentity: Company\nbas: Quarterly\npayroll: Fortnightly\nsoftware: ""\nyear end: "30 June"',
      `# Client name\n\n## Bookkeeping scope\n\nBank feeds, supplier bills, payroll and STP, quarterly BAS prep and payday super checks.\n\n## Bank accounts and feeds\n\n- Operating account:\n- Savings or GST holding account:\n- Business card:\n\n## Notes and preferences\n\nPreferred day for chasing missing receipts and who approves payments.\n`,
    ),
    note(
      F('Templates/Reconciliation and BAS run.md'),
      'client: ""\nkind: BAS\nperiod: ""\nstage: "To do"\nowner: ""\ndue: ""',
      `# Client period run\n\n## Missing papers\n\nList any missing bank statements, loan schedules or supplier tax invoices.\n\n## Checks before review\n\n- GST collected and paid reconciled against the general ledger\n- Payroll wages and PAYG withholding matched to STP reports\n- Super guarantee payable tallied (check due dates with the ATO)\n`,
    ),
    note(
      F('Templates/Payroll and STP run.md'),
      'client: ""\nkind: Payroll\nperiod: ""\nstage: "To do"\ndue: ""',
      `# Payroll run\n\n## Summary\n\nTimesheets checked, leave balances updated, STP lodged on or before payday, super paid to reach the funds within 7 business days.\n`,
    ),
    // Example records (only included when withExamples is true)
    note(
      X('Clients/Wattle Creek Roasters.md'),
      'type: client\ncontact: "[[Hannah Bell]]"\nemail: accounts@wattlecreek.example\nphone: "0412 223 344"\nentity: Company\nbas: Quarterly\npayroll: Fortnightly\nsoftware: Cloud ledger\nyear end: "30 June"',
      `# Wattle Creek Roasters\n\nWholesale coffee roaster, nine staff. Fortnightly payroll with STP, monthly IAS for PAYG withholding, quarterly BAS.\n`,
    ),
    note(
      X('Clients/Bayside Physio Group.md'),
      'type: client\ncontact: "[[Samira Patel]]"\nemail: admin@baysidephysio.example\nphone: "0423 556 677"\nentity: Trust\nbas: Quarterly\npayroll: Weekly\nsoftware: Cloud ledger\nyear end: "30 June"',
      `# Bayside Physio Group\n\nTwo clinics, weekly payroll. Receipts uploaded to the inbox folder every Monday morning.\n`,
    ),
    note(
      X('Clients/Owen Clark Electrical.md'),
      'type: client\ncontact: "[[Owen Clark]]"\nemail: owen@clarkelectrical.example\nphone: "0434 889 900"\nentity: "Sole trader"\nbas: Quarterly\npayroll: None\nsoftware: Cloud ledger\nyear end: "30 June"',
      `# Owen Clark Electrical\n\nSole trader electrician. Quarterly cash BAS, fuel tax receipts sent by photo.\n`,
    ),
    note(
      X('Runs/Wattle Creek Q2 BAS.md'),
      `client: "[[Wattle Creek Roasters]]"\nkind: BAS\nstage: "Waiting on papers"\ndue: "${plusDays(today, 12)}"`,
      `# Wattle Creek Q2 BAS\n\nBank feeds reconciled to month end. Chased Hannah on ${longDay(plusDays(today, -2))} for two equipment finance invoices.\n`,
    ),
    note(
      X('Runs/Bayside monthly IAS.md'),
      `client: "[[Bayside Physio Group]]"\nkind: IAS\nstage: Reconciling\ndue: "${plusDays(today, 6)}"`,
      `# Bayside monthly IAS\n\nPAYG withholding matched to weekly STP submissions. Ready for final check.\n`,
    ),
    note(
      X('Runs/Owen Clark Q2 BAS.md'),
      `client: "[[Owen Clark Electrical]]"\nkind: BAS\nstage: "To do"\ndue: "${plusDays(today, 18)}"`,
      `# Owen Clark Q2 BAS\n\nAwaiting December bank statement and vehicle logbook percentages.\n`,
    ),
    note(
      X('Runs/Wattle Creek fortnightly payroll.md'),
      `client: "[[Wattle Creek Roasters]]"\nkind: Payroll\nstage: "Ready to lodge"\ndue: "${plusDays(today, 3)}"`,
      `# Wattle Creek fortnightly payroll\n\nTimesheets signed off, leave entered, bank payment file ready for client approval and STP filing.\n`,
    ),
    note(
      X('Runs/Bayside November close.md'),
      `client: "[[Bayside Physio Group]]"\nkind: "Month end"\nstage: Lodged\ndue: "${plusDays(today, -5)}"`,
      `# Bayside November close\n\nAll accounts reconciled, debtors statement sent, super batch paid ahead of cut-off.\n`,
    ),
    // Repeating checklists with Australian dates
    note(
      F('Month end close checklist.md'),
      'repeat: Monthly',
      `# Month end close checklist\n\nRun for every active client at the start of the new month.\n\n## Checklist\n\n- [ ] All bank, credit card and loan accounts reconciled to statement balance\n- [ ] Clearing accounts (wages, super, GST, petty cash) checked back to zero\n- [ ] Supplier bills entered with valid tax invoices and ABN checks\n- [ ] Aged receivables over 14 and 30 days flagged for follow-up\n- [ ] Monthly IAS PAYG withholding checked if client lodges monthly (check due dates with the ATO)\n- [ ] Profit and loss scanned for coding mistakes and sent to client\n`,
    ),
    note(
      F('BAS and super checklist.md'),
      'repeat: Quarterly',
      `# BAS and super checklist\n\nAustralian quarters run July to June. Standard self-lodged BAS due dates are 28 October (Q1 Jul to Sep), 28 February (Q2 Oct to Dec), 28 April (Q3 Jan to Mar) and 28 July (Q4 Apr to Jun). Super is no longer quarterly: since 1 July 2026 it must reach each person's fund within 7 business days of every payday. BAS agent concessions and payment rules can change, so always check with the ATO.\n\n## Checklist\n\n- [ ] Sales and GST collected reconciled to bank deposits and POS summaries\n- [ ] Purchases and GST credits backed by valid tax invoices\n- [ ] Wages (W1) and PAYG withheld (W2) matched to STP payroll reports\n- [ ] Super for every payday this quarter reached the funds within 7 business days (check with the ATO)\n- [ ] Client signed off written BAS authority\n- [ ] BAS lodged and payment details sent to client\n`,
    ),
    note(
      F('EOFY 30 June bookkeeping checklist.md'),
      'repeat: Yearly',
      `# EOFY 30 June bookkeeping checklist\n\nComplete after 30 June each year before handing workpapers to the tax agent. Deadlines and thresholds can change, so check with the ATO.\n\n## Checklist\n\n- [ ] Finalise Single Touch Payroll (STP) for all employees by 14 July (check with the ATO)\n- [ ] Reconcile all bank, credit card, loan and chattel mortgage balances to 30 June statements\n- [ ] Review trade debtors and write off confirmed bad debts before 30 June\n- [ ] Collect stocktake figures and fixed asset purchase invoices over the threshold\n- [ ] Prepare TPAR (Taxable Payments Annual Report) where required by 28 August (check with the ATO)\n- [ ] Pack year-end workpapers for the client's accountant\n`,
    ),
    // Views
    {
      path: F('Views/Bookkeeping board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: runsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['To do', 'Reconciling', 'Waiting on papers', 'Ready to lodge', 'Lodged'],
        cardProps: ['client', 'kind', 'due'],
      }),
    },
    {
      path: F('Views/Due dates calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: runsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['client', 'stage'],
      }),
    },
    {
      path: F('Views/Clients.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: clientsDir }, 'table'),
        columns: ['contact', 'entity', 'bas', 'payroll', 'year end'],
      }),
    },
    {
      path: F('Views/Bookkeeping dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'bookkeeper',
        title: 'Bookkeeping dashboard',
        workFolder: runsDir,
        workLabel: 'Runs',
        stageProp: 'stage',
        dateProp: 'due',
        directoryFolder: clientsDir,
        directoryLabel: 'Clients',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Bookkeeping board.view.json'),
      }),
    },
  ];
}

export const bookkeeperSetup: BizSetup = {
  id: 'bookkeeper',
  name: 'Bookkeeper',
  category: 'Finance',
  words: 'Client ledger, bank reconciliations, BAS, IAS, payroll and STP, payday super and EOFY close.',
  highlights: ['BAS & IAS', 'Payroll & STP', 'EOFY 30 June', 'Live dashboard'],
  folder: 'Bookkeeping',
  open: 'Views/Bookkeeping board.view.json',
  files,
};
