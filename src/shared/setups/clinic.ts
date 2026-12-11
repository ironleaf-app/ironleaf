// Health clinic front desk: shift handover, front desk jobs, blank forms register, opening
// and end of day checklists, and a live front desk dashboard. Patient records stay in the
// clinical system, never here: nothing in this setup asks for or holds patient details.
// All example names are made up.

import { defaultView, writeView } from '../views';
import { plusDays } from '../starter-templates';
import type { BizSetup, BizSetupFile, BizSetupOptions } from '../biz-setups';
import { buildSetupDashboard, homeHeading, note, teamSizeNote } from './helpers';

function files(folder: string, today: string, withExamples = false, options?: BizSetupOptions): BizSetupFile[] {
  const F = (rest: string) => `${folder}/${rest}`;
  const X = (rest: string) => `${folder}/Examples/${rest}`;
  const jobsDir = withExamples ? `${folder}/Examples/Jobs` : `${folder}/Jobs`;

  return [
    note(
      F('Start here.md'),
      'tags: [setup]',
      `${homeHeading('# Running the front desk', options)}\n\n${teamSizeNote(options?.teamSize)}\n\nPatient records stay in the clinical system, never here. This setup holds the desk operations themselves: shift handovers, desk jobs, blank forms and daily opening and closing lists, with no patient details in any of them.\n\n## Next steps\n\n- [ ] Open the Jobs board for calls to return, bookings to confirm and room readiness\n- [ ] Copy the Shift handover template in Templates at each change of shift (jobs only, never names)\n- [ ] Run the Opening checklist and End of day checklist every clinic day\n- [ ] Open the Front desk dashboard to see open desk tasks and upcoming due dates${withExamples ? '\n\nThe Examples folder holds a made-up handover and desk jobs so you can see how it works. Change them into your own, or delete the folder.' : ''}\n`,
    ),
    // Templates
    note(
      F('Templates/Shift handover template.md'),
      'shift: Morning\ndate: ""',
      `# Shift handover\n\nRecord operational desk items only. Patient records stay in the clinical system, never here.\n\n## Actions\n\n- [ ] Callbacks pending in the clinical system (count only, no names)\n- [ ] Room or supply restocks needed\n- [ ] Deliveries, maintenance or roster notes\n`,
    ),
    note(
      F('Templates/Desk job template.md'),
      'area: Calls\nstage: "To do"\ndue: ""',
      `# Desk job\n\n## What needs doing\n\nOperational notes only. Never include personal health details here.\n`,
    ),
    // Examples
    note(
      X('Handover today.md'),
      `shift: Morning\ndate: "${today}"`,
      `# Handover today\n\nCopy this note for each shift. Names stay out: jobs only.\n\n## To do\n\n- [ ] Three referrals waiting on callbacks\n- [ ] Cleaner booked for Friday\n- [ ] Script cover for the afternoon\n`,
    ),
    note(
      X('Jobs/Call back referrals.md'),
      `area: Calls\nstage: Doing\ndue: "${plusDays(today, 1)}"`,
      `# Call back referrals\n\nThree waiting. Use the callback script, note the outcome in the clinical system.\n`,
    ),
    note(
      X('Jobs/Confirm Thursday list.md'),
      `area: Bookings\nstage: "To do"\ndue: "${plusDays(today, 2)}"`,
      `# Confirm Thursday list\n\nText confirmations Tuesday afternoon, call the rest Wednesday morning.\n`,
    ),
    note(
      X('Jobs/Chase consent forms.md'),
      `area: Forms\nstage: "To do"\ndue: "${plusDays(today, 3)}"`,
      `# Chase consent forms\n\nFour forms unsigned. Ask at arrival, never by message.\n`,
    ),
    note(
      X('Jobs/Restock waiting room.md'),
      `area: Rooms\nstage: Done\ndue: "${plusDays(today, -1)}"`,
      `# Restock waiting room\n\nDone. Blank forms, tissues, hand sanitiser and seating cleared.\n`,
    ),
    // Reference and checklists
    note(
      F('Forms and letters.md'),
      `updated: "${today}"`,
      `# Forms and letters\n\nWhere each blank form lives and when it is used. Blank forms only, never filled ones.\n\n| Form | Lives | Used when |\n| --- | --- | --- |\n| New intake form | Front drawer | First visit |\n| Consent form | Front drawer | Procedures |\n| Referral pad | Desk | Outgoing referrals |\n| Fee list | On the wall | Asked at payment |\n`,
    ),
    note(
      F('Opening checklist.md'),
      'repeat: Daily',
      `# Opening checklist\n\nComplete 15 minutes before the first appointment.\n\n## Checklist\n\n- [ ] Phones switched off night message and voicemail checked\n- [ ] EFTPOS terminal, printer and label roll tested\n- [ ] Waiting room tidy and blank intake forms stocked\n- [ ] Practitioner room lists checked against today's roster\n`,
    ),
    note(
      F('End of day checklist.md'),
      'repeat: Daily',
      `# End of day checklist\n\nRun it before locking up.\n\n## To do\n\n- [ ] EFTPOS and cash balanced and banked\n- [ ] Tomorrow's room roster confirmed\n- [ ] Phones switched to night message\n- [ ] Desk cleared of all paper and locked\n- [ ] Doors, windows and alarm secured\n- [ ] Shift handover written for morning (no personal details)\n`,
    ),
    // Views
    {
      path: F('Views/Jobs board.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'board'),
        board: { cardFields: ['owner', 'due', 'priority', 'labels', 'tasks', 'comments', 'cover'] },
        groupBy: 'stage',
        groupOrder: ['To do', 'Doing', 'Done'],
        cardProps: ['area', 'due'],
      }),
    },
    {
      path: F('Views/Desk jobs calendar.view.json'),
      text: writeView({
        ...defaultView({ kind: 'folder', value: jobsDir }, 'calendar'),
        dateProp: 'due',
        cardProps: ['stage', 'area'],
      }),
    },
    {
      path: F('Views/Front desk dashboard.canvas'),
      text: buildSetupDashboard({
        id: 'clinic',
        title: 'Front desk dashboard',
        workFolder: jobsDir,
        workLabel: 'Desk jobs',
        stageProp: 'stage',
        dateProp: 'due',
        startHerePath: F('Start here.md'),
        mainBoardPath: F('Views/Jobs board.view.json'),
      }),
    },
  ];
}

export const clinicSetup: BizSetup = {
  id: 'clinic',
  name: 'Clinic front desk',
  category: 'Operations',
  words: 'Shift handover, desk jobs, blank forms and opening and closing lists. No patient records, ever.',
  highlights: ['Handover', 'No patient data', 'Open & close', 'Desk board'],
  folder: 'Front desk',
  open: 'Views/Jobs board.view.json',
  files,
};
