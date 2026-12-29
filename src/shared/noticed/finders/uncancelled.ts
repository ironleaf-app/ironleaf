// What you never cancelled: a free trial about to start costing, or a subscription about to renew, while it can still be
// stopped. It is said in its last week; what is wanted is said to be, once.

import { addDays } from '../../hub';
import type { Letter } from '../../letters';
import { toStop, type Renews } from '../money/renews';
import { fullDay, onDay, upper } from '../say';
import type { Finder } from '../types';

const thing = (r: Renews): string => (r.is === 'trial' ? `free trial of ${r.name}` : /(?:subscription|membership|plan)$/i.test(r.name) ? r.name : `subscription to ${r.name}`);
function cancelLetter(r: Renews, me: string | null, today: string): Letter {
  return {
    who: r.who || r.name,
    subject: `Please cancel my ${thing(r)}`,
    words: `Hello,\n\nPlease cancel my ${thing(r)} before it ${r.is === 'trial' ? 'ends' : 'renews'} on ${fullDay(r.day, today)}, so that nothing is charged from then.\n\nPlease write back to tell me it is done.\n\nThank you${me ? `,\n${me}` : ''}`,
  };
}

export const uncancelled: Finder = {
  id: 'uncancelled',
  name: 'Trials and subscriptions about to be charged',
  find(all) {
    return toStop(all).map((r) => {
      const soon = r.by <= addDays(all.today, 7) && r.by >= all.today;
      const last = r.by < all.today ? `The last day to stop it was ${fullDay(r.by, all.today)}.` : r.by === r.day ? '' : `The last day to stop it is ${onDay(r.by, all.today).replace(/^on /, '')}.`;
      return {
        key: r.key,
        words: r.is === 'trial' ? `The free trial of ${r.name} ends ${onDay(r.day, all.today)}` : `${upper(r.name)} renews ${onDay(r.day, all.today)}`,
        say: [last, r.cost && (r.is === 'trial' ? `After that it is ${r.cost}.` : `It is ${r.cost}.`)].filter(Boolean).join(' ') || undefined,
        rank: r.by <= addDays(all.today, 1) ? 0.85 : 0.6,
        on: soon ? ['today' as const, 'note' as const] : ['note' as const], about: [r.from.path], from: [r.from],
        acts: [
          { is: 'task' as const, label: 'Remind me to stop it', words: `Stop the ${thing(r)}`, due: r.by > all.today ? addDays(r.by, -1) : all.today },
          { is: 'letter' as const, label: 'Write to cancel it', of: cancelLetter(r, all.me, all.today) },
          { is: 'not' as const, label: 'Keep it' },
        ],
      };
    });
  },
};
