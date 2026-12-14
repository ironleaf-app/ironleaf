// SPDX-License-Identifier: AGPL-3.0-or-later
// The starter firm (4.0 client practice kit): a made-up practice, Wattle Lane Accounting, with five made-up clients, so
// someone can try the client pages, the Clients view, the deadlines and the document chase straight away. It arrives
// as the accounting setup's examples (src/shared/setups/accounting.ts), inside the one Examples folder, and goes when
// that folder is deleted. Every name, email, phone number and ABN is made up: the ABNs fail the ABN check digit, so none
// of them can belong to a real business, and there is never a tax file number. Dates sit around `today`.

import { CLIENT_TEMPLATE } from '../client-practice';
import { plusDays } from '../starter-templates';
import type { BizSetupFile } from '../biz-setups';
import { note } from './helpers';

export const STARTER_FIRM = 'Wattle Lane Accounting';

/** The Client template a setup writes in its Templates folder (the same shape as the Client note type's). */
export function clientTemplateNote(path: string): BizSetupFile {
  return note(
    path,
    'type: client\ncontact: ""\nemail: ""\nphone: ""\nservices: []\nfee: \nengagement: "To send"\nlodges: "Tax agent"\npayroll: "No"\nias: None\npayg: None\nfbt: "No"\ntpar: "No"',
    `# Client name\n\n${CLIENT_TEMPLATE}`,
  );
}

interface StarterClient {
  name: string;
  front: string;
  about: string;
  entities: string[];
  contacts: string[];
  engagement: string;
  documents: string[];
  notes?: string;
}

function clientText(c: StarterClient): string {
  return [
    `# ${c.name}`,
    '',
    c.about,
    '',
    '> Never write a tax file number here or anywhere in your notes. Keep TFNs in your practice software and the ATO’s systems.',
    '',
    '## Entities',
    '',
    '| Name | ABN | Type | GST | BAS | Return |',
    '| --- | --- | --- | --- | --- | --- |',
    ...c.entities,
    '',
    '## Contacts',
    '',
    '| Name | Role | Email | Phone |',
    '| --- | --- | --- | --- |',
    ...c.contacts,
    '',
    '## Engagement',
    '',
    c.engagement,
    '',
    '## Documents',
    '',
    '| Document | Asked | Received |',
    '| --- | --- | --- |',
    ...c.documents,
    '',
    ...(c.notes ? ['## Notes', '', c.notes, ''] : []),
  ].join('\n');
}

/** The starter firm's five clients, under `clientsDir`, dated around `today`. */
export function starterClients(clientsDir: string, today: string): BizSetupFile[] {
  const d = (n: number) => plusDays(today, n);
  const clients: StarterClient[] = [
    {
      name: 'Harbour Bakery Pty Ltd',
      front: 'type: client\ncontact: "[[Jess Carter]]"\nemail: accounts@harbourbakery.example\nphone: "0412 345 678"\nservices: [BAS, IAS, Payroll, Company tax return]\nfee: 6400\nengagement: Signed\nlodges: "Tax agent"\npayroll: "Yes"\nias: Monthly\npayg: "On the BAS"\nfbt: "No"\ntpar: "No"',
      about: 'Wholesale bakery with twelve staff. Quarterly BAS, a monthly IAS for PAYG withholding and the company return. Papers usually arrive in the second week.',
      entities: ['| Harbour Bakery Pty Ltd | 12 345 678 901 | Company | Registered | Quarterly | 15 May |'],
      contacts: ['| Jess Carter | Director | jess@harbourbakery.example | 0412 345 678 |', '| Leo Marsh | Bookkeeper | accounts@harbourbakery.example | 0412 345 679 |'],
      engagement: 'Quarterly BAS, monthly IAS, payroll and STP, and the company tax return. Year end planning in May. Not included: grant applications.',
      documents: [`| Bank statement for November | ${d(-9)} |  |`, `| Supplier invoices for November | ${d(-9)} | ${d(-3)} |`, `| New oven finance schedule | ${d(-6)} |  |`, `| Payroll summary for November | ${d(-9)} | ${d(-5)} |`],
    },
    {
      name: 'Northside Dental Trust',
      front: 'type: client\ncontact: "[[Priya Nair]]"\nemail: reception@northsidedental.example\nphone: "0423 456 789"\nservices: [BAS, Trust tax return, Individual tax return, Trust resolution]\nfee: 5200\nengagement: Signed\nlodges: "Tax agent"\npayroll: "Yes"\nias: None\npayg: None\nfbt: "No"\ntpar: "No"',
      about: 'Discretionary trust running two dental chairs with four staff, and the dentist’s own return. The trust resolution is made before 30 June each year.',
      entities: ['| Northside Dental Trust | 27 006 432 118 | Trust | Registered | Quarterly | 15 May |', '| Priya Nair | | Individual | Not registered | None | 31 March |'],
      contacts: ['| Priya Nair | Trustee director | priya@northsidedental.example | 0423 456 789 |'],
      engagement: 'Quarterly BAS, the trust return, Priya’s individual return and the 30 June trust resolution. Not included: SMSF work.',
      documents: [`| Two lab invoices for October | ${d(-12)} |  |`, `| Equipment lease schedule | ${d(-4)} |  |`],
    },
    {
      name: 'Tom Reid Architect',
      front: 'type: client\ncontact: "[[Tom Reid]]"\nemail: tom@tomreid.example\nphone: "0434 567 890"\nservices: [BAS, Individual tax return]\nfee: 2200\nengagement: Sent\nlodges: "Tax agent"\npayroll: "No"\nias: None\npayg: "By notice"\nfbt: "No"\ntpar: "No"',
      about: 'Sole trader working from home. Quarterly BAS, PAYG instalments paid by notice, and a tax planning meeting before 30 June.',
      entities: ['| Tom Reid | 64 239 870 412 | Sole trader | Registered | Quarterly | 15 May |'],
      contacts: ['| Tom Reid | Owner | tom@tomreid.example | 0434 567 890 |'],
      engagement: 'Quarterly BAS and the individual return. The new engagement letter went out for signing.',
      documents: [`| Signed engagement letter | ${d(-5)} |  |`],
    },
    {
      name: 'Kestrel Freight Pty Ltd',
      front: 'type: client\ncontact: "[[Ana Silva]]"\nemail: finance@kestrelfreight.example\nphone: "0445 678 901"\nservices: [Monthly BAS, Payroll, FBT, Company tax return]\nfee: 11800\nengagement: Signed\nlodges: "Tax agent"\npayroll: "Yes"\nias: None\npayg: "On the BAS"\nfbt: "Yes"\ntpar: "No"',
      about: 'Regional freight business with 30 drivers and six utes on salary packages. Monthly BAS, FBT and a company return due in March.',
      entities: ['| Kestrel Freight Pty Ltd | 39 512 004 287 | Company | Registered | Monthly | 31 March |'],
      contacts: ['| Ana Silva | Finance manager | finance@kestrelfreight.example | 0445 678 901 |', '| Ben Okafor | Managing director | ben@kestrelfreight.example | 0445 678 902 |'],
      engagement: 'Monthly BAS, payroll review, the FBT return and the company tax return. Logbooks for every packaged vehicle are collected in April.',
      documents: [`| Fuel card statements for November | ${d(-2)} |  |`, `| Vehicle logbooks | ${d(-20)} | ${d(-11)} |`],
    },
    {
      name: 'Coastline Building Co Pty Ltd',
      front: 'type: client\ncontact: "[[Mia Thompson]]"\nemail: office@coastlinebuilding.example\nphone: "0456 789 012"\nservices: [BAS, Payroll, TPAR, Company tax return]\nfee: 7900\nengagement: "To send"\nlodges: "Tax agent"\npayroll: "Yes"\nias: Monthly\npayg: "On the BAS"\nfbt: "No"\ntpar: "Yes"',
      about: 'Residential builder using subcontractors, so a taxable payments annual report every August. Quarterly BAS and a monthly IAS.',
      entities: ['| Coastline Building Co Pty Ltd | 45 118 302 774 | Company | Registered | Quarterly | 15 May |'],
      contacts: ['| Mia Thompson | Office manager | office@coastlinebuilding.example | 0456 789 012 |'],
      engagement: 'Quarterly BAS, monthly IAS, payroll, the TPAR and the company return. Engagement letter still to send for this year.',
      documents: [`| Subcontractor payments list | ${d(-1)} |  |`, `| Bank statement for November | ${d(-1)} |  |`],
    },
  ];
  return clients.map((c) => note(`${clientsDir}/${c.name}.md`, c.front, clientText(c)));
}
