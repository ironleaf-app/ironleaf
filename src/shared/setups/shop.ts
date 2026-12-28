// Shop (Australian retail): products with SKU, price and stock, suppliers with order days,
// purchase orders with due dates, shift notes, open/close and stocktake checklists.
// All example names and numbers are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const ordersDir = withExamples ? `${folder}/Examples/Orders` : `${folder}/Orders`;
  const productsDir = withExamples ? `${folder}/Examples/Products` : `${folder}/Products`;
  const suppliersDir = withExamples ? `${folder}/Examples/Suppliers` : `${folder}/Suppliers`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the shop', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nProducts carry their SKU, price, stock on hand and reorder point; suppliers carry their order days. The Orders board tracks every restock from To order to Ordered and Received.\n\n## Next steps\n\n- [ ] Open the Orders board to check what needs ordering today\n- [ ] Add your product lines in Products and supplier schedules in Suppliers\n- [ ] Run the Open and close checklist daily and the Weekly stocktake checklist on Mondays\n- [ ] Open the Shop dashboard for active orders and upcoming deliveries${withExamples ? '\n\nThe Examples folder holds made-up products, suppliers and orders so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Product template.md'),
      'type: product\nsku: ""\nprice: 0\nstock: 0\nreorder: 0\nsupplier: ""',
      `# Product name\n\n## Reorder and shelf notes\n\nShelf life, pack size and supplier minimum order.\n`,
    ),
    note(
      F('Templates/Purchase order template.md'),
      'supplier: ""\nstage: "To order"\ncost: 0\ndue: ""',
      `# Purchase order\n\n## Lines ordered\n\n## Delivery check\n`,
    ),
    // Examples
    note(
      X('Products/Sourdough 800g.md'),
      'type: product\nsku: BREAD-001\nprice: 8.5\nstock: 24\nreorder: 12\nsupplier: "[[Harbour Mill]]"',
      `# Sourdough 800g\n\nBaked daily, ordered Monday and Thursday. Keeps two days.\n`,
    ),
    note(
      X('Products/Milk 2L.md'),
      'type: product\nsku: DAIRY-014\nprice: 4.2\nstock: 9\nreorder: 12\nsupplier: "[[Valley Dairy]]"',
      `# Milk 2L\n\nBelow reorder: add to the next dairy order.\n`,
    ),
    note(
      X('Products/Free range eggs 12.md'),
      'type: product\nsku: DAIRY-022\nprice: 9.8\nstock: 30\nreorder: 12\nsupplier: "[[Valley Dairy]]"',
      `# Free range eggs 12\n\nSells steady. Date check Fridays.\n`,
    ),
    note(
      X('Suppliers/Harbour Mill.md'),
      'type: supplier\ncontact: "Orders desk"\nemail: orders@harbourmill.example\nphone: "0412 345 678"\norder days: "Monday, Thursday"',
      `# Harbour Mill\n\nBread and flour. Order by 2 pm the day before.\n`,
    ),
    note(
      X('Suppliers/Valley Dairy.md'),
      'type: supplier\ncontact: "Driver Sam"\nemail: orders@valleydairy.example\nphone: "0423 456 789"\norder days: "Tuesday, Friday"',
      `# Valley Dairy\n\nMilk, eggs, cheese. Minimum order 150.\n`,
    ),
    note(
      X('Orders/Dairy Friday order.md'),
      `supplier: "[[Valley Dairy]]"\nstage: "To order"\ncost: 245\ndue: "${plusDays(today, 3)}"`,
      `# Dairy Friday order\n\nMilk is below reorder, eggs steady.\n\n## To do\n\n- [ ] Milk 2L: 24\n- [ ] Eggs 12: 12\n- [ ] Cheddar: 6\n`,
    ),
    note(
      X('Orders/Bread Thursday order.md'),
      `supplier: "[[Harbour Mill]]"\nstage: Ordered\ncost: 310\ndue: "${plusDays(today, 1)}"`,
      `# Bread Thursday order\n\nOrdered, arrives 6 am. Sourdough 40, rolls 60.\n`,
    ),
    note(
      X('Orders/Dairy Tuesday order.md'),
      `supplier: "[[Valley Dairy]]"\nstage: Received\ncost: 220\ndue: "${plusDays(today, -2)}"`,
      `# Dairy Tuesday order\n\nArrived full and on time. Counted into the fridge.\n`,
    ),
    note(
      X('Shifts/Friday late.md'),
      `date: "${plusDays(today, -1)}"\nstaff: ["Mia"]`,
      `# Friday late shift\n\nQuiet night. Fridge alarm checked, fine. Milk facing done.\n`,
    ),
    // Checklists
    note(
      F('Open and close checklist.md'),
      'repeat: Daily',
      `# Open and close checklist\n\n## To do\n\n- [ ] Fridges at 4 degrees C or below\n- [ ] Till counted in and reconciled to POS at close\n- [ ] Date check the chilled stock\n- [ ] Bins out on collection night\n- [ ] Doors locked and alarm on\n`,
    ),
    note(
      F('Weekly stocktake and BAS prep checklist.md'),
      'repeat: Weekly',
      `# Weekly stocktake and BAS prep checklist\n\nRun every Monday morning. Check GST-free vs taxable item coding and quarterly BAS dates (28 Oct, 28 Feb, 28 Apr, 28 Jul; EOFY stocktake 30 June) with the ATO.\n\n## Checklist\n\n- [ ] Fast-moving lines counted and compared against reorder points\n- [ ] Supplier invoices filed with GST amounts checked\n- [ ] POS sales summary matched to bank settlements\n- [ ] Super guarantee and BAS holding balance checked (check dates with the ATO)\n`,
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
      path: F('Views/Stock.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: productsDir }, 'table'),
        columns: ['sku', 'price', 'stock', 'reorder', 'supplier'],
      }),
    },
    {
      path: F('Views/Suppliers.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: suppliersDir }, 'table'),
        columns: ['contact', 'order days'],
      }),
    },
    {
      path: F('Views/Shop dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'shop',
        title: 'Shop dashboard',
        workFolder: ordersDir,
        workLabel: 'Orders',
        stageProp: 'stage',
        dateProp: 'due',
        moneyProp: 'cost',
        moneyLabel: 'Order value',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Orders board.view.json'),
      }),
    },
  ];
}

export const shopSetup: BizSetup = {
  id: 'shop',
  name: 'Shop',
  category: 'Hospitality and retail',
  words: 'Products with stock and reorder points, suppliers, purchase orders and open and close checklists.',
  highlights: ['Stock & SKUs', 'Suppliers', 'Purchase orders', 'Open & close'],
  folder: 'Shop',
  open: 'Views/Orders board.view.json',
  files,
};
