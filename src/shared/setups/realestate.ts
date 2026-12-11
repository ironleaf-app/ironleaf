// Real estate agent (Australian residential sales): appraisals and listings pipeline, vendor
// reports, open home register and buyer feedback, marketing schedule and settlement checklists.
// All example names, addresses and numbers are made up.

import { defaultView, writeView } from '../views';
import { longDay, plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const listingsDir = withExamples ? `${folder}/Examples/Listings` : `${folder}/Listings`;
  const buyersDir = withExamples ? `${folder}/Examples/Buyers` : `${folder}/Buyers`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the listings', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nEvery appraisal and listing moves across the sales board from Appraisal to Listed, Under offer, Unconditional and Settled. Buyer feedback, open home notes and vendor reports link straight back to the property.\n\n## Next steps\n\n- [ ] Open the Listings board to view every campaign by stage and price guide\n- [ ] Track active buyers in the Buyers table with budget, suburbs and finance status\n- [ ] Run the Pre-listing, Open home and Settlement checklists on every campaign\n- [ ] Open the Sales dashboard for active pipeline value and upcoming key dates${withExamples ? '\n\nThe Examples folder holds made-up listings and buyers so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Listing campaign template.md'),
      'address: ""\nvendor: ""\nstage: Appraisal\nguide: 0\nmethod: "Private treaty"\ndue: ""',
      `# Property address\n\n## Campaign summary\n\nBeds, baths, parking, land size, comparable sales and agency agreement dates.\n\n## Marketing schedule\n\n- Photography and floor plan:\n- Portal launch:\n- Open homes:\n- Auction or offer closing date:\n`,
    ),
    note(
      F('Templates/Vendor report template.md'),
      'listing: ""\nweek: 1\ndate: ""',
      `# Weekly vendor report\n\n## Enquiries and open home groups\n\n## Buyer price feedback\n\n## Recommended next step\n`,
    ),
    note(
      F('Templates/Buyer profile template.md'),
      'type: buyer\nphone: ""\nbudget: 0\nfinance: "Pre-approved"\nsuburbs: ""',
      `# Buyer name\n\n## What they want\n\nProperty type, must-haves, timeframe and properties inspected so far.\n`,
    ),
    // Examples
    note(
      X('Listings/24 Wattle Street Balmain.md'),
      `address: "24 Wattle Street, Balmain"\nvendor: "[[Graham and Sue Ross]]"\nstage: Listed\nguide: 1850000\nmethod: Auction\ndue: "${plusDays(today, 14)}"`,
      `# 24 Wattle Street, Balmain\n\nThree-bed renovated terrace. 18 groups through first Saturday open, 4 contract requests sent to solicitors.\n`,
    ),
    note(
      X('Listings/11 Ocean View Terrace Coogee.md'),
      `address: "11 Ocean View Terrace, Coogee"\nvendor: "[[David Chen]]"\nstage: "Under offer"\nguide: 1420000\nmethod: "Private treaty"\ndue: "${plusDays(today, 5)}"`,
      `# 11 Ocean View Terrace, Coogee\n\nTwo-bed apartment with balcony. Cooling-off period ends ${longDay(plusDays(today, 5))}, pest and strata reports ordered.\n`,
    ),
    note(
      X('Listings/88 Park Road Eastwood.md'),
      `address: "88 Park Road, Eastwood"\nvendor: "[[Anita Sharma]]"\nstage: Appraisal\nguide: 2150000\nmethod: Auction\ndue: "${plusDays(today, 10)}"`,
      `# 88 Park Road, Eastwood\n\nFour-bed family home on 680 sqm. Appraisal delivered, vendor comparing timing for autumn launch.\n`,
    ),
    note(
      X('Listings/3 Harbour Close Drummoyne.md'),
      `address: "3 Harbour Close, Drummoyne"\nvendor: "[[Kate Miller]]"\nstage: Unconditional\nguide: 1680000\nmethod: Auction\ndue: "${plusDays(today, 28)}"`,
      `# 3 Harbour Close, Drummoyne\n\nSold under the hammer with 10% deposit held in trust. Pre-settlement inspection due week prior.\n`,
    ),
    note(
      X('Listings/15 Myrtle Lane Marrickville.md'),
      `address: "15 Myrtle Lane, Marrickville"\nvendor: "[[Luke and Tessa Shaw]]"\nstage: Settled\nguide: 1560000\nmethod: "Private treaty"\ndue: "${plusDays(today, -6)}"`,
      `# 15 Myrtle Lane, Marrickville\n\nSettled cleanly online. Keys handed over, vendor review received.\n`,
    ),
    note(
      X('Buyers/Rachel and Omar Haddad.md'),
      'type: buyer\nphone: "0412 667 889"\nbudget: 1950000\nfinance: "Pre-approved"\nsuburbs: "Balmain, Rozelle"',
      `# Rachel and Omar Haddad\n\nLoved 24 Wattle Street backyard. Solicitor reviewing contract before auction day.\n`,
    ),
    note(
      X('Buyers/Benji Foster.md'),
      'type: buyer\nphone: "0423 119 228"\nbudget: 1480000\nfinance: "Cash buyer"\nsuburbs: "Coogee, Randwick"',
      `# Benji Foster\n\nDownsizer, flexible settlement. Back-up interest on 11 Ocean View Terrace.\n`,
    ),
    note(
      X('Open homes/24 Wattle Street Saturday open.md'),
      `listing: "[[24 Wattle Street Balmain]]"\ndate: "${plusDays(today, -2)}"\ngroups: 18`,
      `# 24 Wattle Street Saturday open\n\nStrong turnout despite light rain. Three buyers asked about rear lane access and council approval for attic.\n`,
    ),
    // Checklists
    note(
      F('Pre-listing checklist.md'),
      `repeat: 'Each listing'`,
      `# Pre-listing checklist\n\nFinish every step before launching online.\n\n## Checklist\n\n- [ ] Agency agreement signed and vendor ID verified\n- [ ] Contract for sale received from vendor's solicitor or conveyancer\n- [ ] Styling, photography, floor plan and copywriting approved\n- [ ] Signboard ordered and portal listing proofed\n- [ ] Open home dates confirmed with vendor or tenant\n`,
    ),
    note(
      F('Open home checklist.md'),
      'repeat: Weekly',
      `# Open home checklist\n\nBefore, during and right after each inspection.\n\n## Checklist\n\n- [ ] Directional pointers placed and front entry unlocked 15 minutes early\n- [ ] Lights on, blinds open, property aired and brochures on the table\n- [ ] Every attendee registered with phone and email\n- [ ] Doors locked, lights off and pointers collected at close\n- [ ] Callback notes sent to vendor the same afternoon\n`,
    ),
    note(
      F('Settlement checklist.md'),
      `repeat: 'Each sale'`,
      `# Settlement checklist\n\nTrack from exchange through to keys handover.\n\n## Checklist\n\n- [ ] Deposit receipted into trust account and copies sent to both solicitors\n- [ ] Cooling-off or finance conditions cleared in writing\n- [ ] Pre-settlement inspection completed with buyer\n- [ ] Order on the agent received from vendor's conveyancer\n- [ ] Keys, remotes and welcome card handed over after settlement clears\n`,
    ),
    // Views
    {
      path: F('Views/Listings board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: listingsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['Appraisal', 'Listed', 'Under offer', 'Unconditional', 'Settled'],
        cardProps: ['vendor', 'guide', 'due'],
      }),
    },
    {
      path: F('Views/Campaign calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: listingsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['method', 'stage'],
      }),
    },
    {
      path: F('Views/Buyers.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: buyersDir }, 'table'),
        columns: ['phone', 'budget', 'finance', 'suburbs'],
      }),
    },
    {
      path: F('Views/Sales dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'realestate',
        title: 'Sales dashboard',
        workFolder: listingsDir,
        workLabel: 'Listings',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'guide',
        moneyLabel: 'Price guide total',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Listings board.view.json'),
      }),
    },
  ];
}

export const realestateSetup: BizSetup = {
  id: 'realestate',
  name: 'Real estate agent',
  category: 'Trades and property',
  words: 'Appraisals and listings pipeline, buyer profiles, open homes, vendor reports and settlements.',
  highlights: ['Listings', 'Open homes', 'Buyers', 'Settlements'],
  folder: 'Listings',
  open: 'Views/Listings board.view.json',
  files,
};
