// Cafe or restaurant (Australian hospitality): supplier orders, par levels, menu costings,
// shift handovers, food safety and fridge temperature checks, opening/closing checklists and
// weekly payroll/super checks. All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const ordersDir = withExamples ? `${folder}/Examples/Orders` : `${folder}/Orders`;
  const suppliersDir = withExamples ? `${folder}/Examples/Suppliers` : `${folder}/Suppliers`;
  const menuDir = withExamples ? `${folder}/Examples/Menu` : `${folder}/Menu`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the venue', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nKeep suppliers, menu costings, daily orders and shift handovers in one calm place. The Orders board shows what needs ordering before supplier cut-off, what is booked and what has been checked into the coolroom.\n\n## Next steps\n\n- [ ] Open the Orders board before supplier cut-off each afternoon\n- [ ] Add your suppliers with order days, cut-off times and minimum orders\n- [ ] Run the Opening and closing checklist and Food safety log every service\n- [ ] Open the Venue dashboard to see upcoming deliveries and open tasks${withExamples ? '\n\nThe Examples folder holds made-up suppliers, menu items and orders so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Supplier order template.md'),
      'supplier: ""\nstage: "To order"\ncost: 0\ndue: ""',
      `# Supplier order\n\n## Items to order\n\n- Item and quantity against par level:\n\n## Delivery check\n\nCheck temperature, quality and invoice total against docket on arrival.\n`,
    ),
    note(
      F('Templates/Menu dish costing template.md'),
      'type: dish\nsection: Breakfast\nprice: 0\ncost: 0\nallergens: ""',
      `# Dish name\n\n## Ingredients and portion cost\n\nList weights and unit prices to keep food cost under target.\n\n## Plating and prep notes\n\nPrep ahead before service and allergen callouts for front of house.\n`,
    ),
    note(
      F('Templates/Shift handover template.md'),
      'shift: Morning\ndate: ""\nlead: ""',
      `# Shift handover\n\n## 86s and low stock\n\n## Bookings and large tables\n\n## Maintenance or equipment notes\n`,
    ),
    // Examples
    note(
      X('Suppliers/Suncoast Coffee Roasters.md'),
      'type: supplier\ncontact: "Orders"\nphone: "0412 110 220"\norder days: "Monday, Thursday"\ncutoff: "2 pm"',
      `# Suncoast Coffee Roasters\n\nHouse blend beans, decaf and single origin. Minimum 10 kg for free delivery.\n`,
    ),
    note(
      X('Suppliers/Riverbend Produce.md'),
      'type: supplier\ncontact: "Mina"\nphone: "0423 440 550"\norder days: "Daily"\ncutoff: "9 pm night before"',
      `# Riverbend Produce\n\nFresh fruit, veg and herbs. Early drop at 5:30 am to back lane coolroom.\n`,
    ),
    note(
      X('Suppliers/Bayview Dairy and Milk.md'),
      'type: supplier\ncontact: "Chris"\nphone: "0434 770 880"\norder days: "Monday, Wednesday, Friday"\ncutoff: "3 pm"',
      `# Bayview Dairy and Milk\n\nFull cream, oat, soy, cream and butter. Rotate crates first-in first-out.\n`,
    ),
    note(
      X('Menu/Avocado toast with poached eggs.md'),
      'type: dish\nsection: Breakfast\nprice: 22\ncost: 5.8\nallergens: "Gluten, egg"',
      `# Avocado toast with poached eggs\n\nSourdough, smashed avocado, dukkah, lemon, two poached eggs. Gluten-free bread available on request.\n`,
    ),
    note(
      X('Menu/Flat white regular.md'),
      'type: dish\nsection: Coffee\nprice: 5.2\ncost: 1.15\nallergens: "Dairy (alt milks available)"',
      `# Flat white regular\n\nDouble ristretto, 180 ml steamed milk. Check grind calibration every morning at 6:30 am.\n`,
    ),
    note(
      X('Orders/Produce Saturday market order.md'),
      `supplier: "[[Riverbend Produce]]"\nstage: "To order"\ncost: 460\ndue: "${plusDays(today, 1)}"`,
      `# Produce Saturday market order\n\nWeekend brunch prep: avocados 2 trays, baby spinach 4 kg, sourdough loaves 24, herbs.\n`,
    ),
    note(
      X('Orders/Coffee beans Thursday order.md'),
      `supplier: "[[Suncoast Coffee Roasters]]"\nstage: Ordered\ncost: 540\ndue: "${plusDays(today, 2)}"`,
      `# Coffee beans Thursday order\n\n16 kg house blend, 2 kg decaf, 2 kg filter roast. Confirmed by email.\n`,
    ),
    note(
      X('Orders/Dairy Wednesday delivery.md'),
      `supplier: "[[Bayview Dairy and Milk]]"\nstage: Received\ncost: 310\ndue: "${plusDays(today, -1)}"`,
      `# Dairy Wednesday delivery\n\nDelivered at 3 degrees C. All crates checked against invoice, zero shorts.\n`,
    ),
    note(
      X('Handovers/Friday brunch handover.md'),
      `shift: Morning\ndate: "${today}"\nlead: "Toby"`,
      `# Friday brunch handover\n\nBusy morning trade, ran low on oat milk. Group of 10 booked for 12:30 pm on the patio.\n`,
    ),
    // Checklists
    note(
      F('Opening and closing checklist.md'),
      'repeat: Daily',
      `# Opening and closing checklist\n\nSign off every day before doors open and before lock-up.\n\n## Checklist\n\n- [ ] Coolroom and display fridges at 5 degrees C or below, freezers at -18 degrees C or below\n- [ ] Espresso machine calibrated, milk steamed and water filter checked\n- [ ] Float counted in at open and till reconciled against POS at close\n- [ ] Food prep labelled with prep date and use-by date\n- [ ] Grease trap, benches, coffee group heads and floors cleaned\n- [ ] Gas isolated, ovens off, doors locked and alarm set\n`,
    ),
    note(
      F('Food safety and fridge log checklist.md'),
      'repeat: Daily',
      `# Food safety and fridge log checklist\n\nKeep daily temperature and hygiene checks ready for council inspections.\n\n## Checklist\n\n- [ ] Morning fridge and coolroom temperatures logged\n- [ ] Afternoon fridge and coolroom temperatures logged\n- [ ] Incoming chilled deliveries checked at 5 degrees C or below\n- [ ] Allergen guide checked against today's specials board\n- [ ] Sanitiser bottles topped up and handwash basins stocked\n`,
    ),
    note(
      F('Weekly venue and payroll checklist.md'),
      'repeat: Weekly',
      `# Weekly venue and payroll checklist\n\nRun every Monday morning. Check current award rates with Fair Work and payday super and BAS dates with the ATO.\n\n## Checklist\n\n- [ ] Timesheets approved and penalty rates checked against roster\n- [ ] Payroll and Single Touch Payroll (STP) lodged on pay day\n- [ ] Super guarantee set aside ahead of quarterly due dates (check with the ATO)\n- [ ] Weekly wastage and food cost percentage reviewed\n- [ ] Next week's roster published to staff\n`,
    ),
    // Views
    {
      path: F('Views/Orders board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: ordersDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['To order', 'Ordered', 'Received'],
        cardProps: ['supplier', 'cost', 'due'],
      }),
    },
    {
      path: F('Views/Deliveries calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: ordersDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['supplier', 'stage'],
      }),
    },
    {
      path: F('Views/Suppliers.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: suppliersDir }, 'table'),
        columns: ['contact', 'phone', 'order days', 'cutoff'],
      }),
    },
    {
      path: F('Views/Menu costings.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: menuDir }, 'table'),
        columns: ['section', 'price', 'cost', 'allergens'],
      }),
    },
    {
      path: F('Views/Venue dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'hospitality',
        title: 'Venue dashboard',
        workFolder: ordersDir,
        workLabel: 'Orders',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'cost',
        moneyLabel: 'Order spend',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Orders board.view.json'),
      }),
    },
  ];
}

export const hospitalitySetup: BizSetup = {
  id: 'hospitality',
  name: 'Cafe or restaurant',
  category: 'Hospitality and retail',
  words: 'Supplier orders, menu costings, shift handovers, food safety logs and venue checklists.',
  highlights: ['Orders & par', 'Food safety', 'Menu costings', 'Open & close'],
  folder: 'Venue',
  open: 'Views/Orders board.view.json',
  files,
};
