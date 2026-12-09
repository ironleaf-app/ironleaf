// The week's and the month's notes from Today's strip (3.1, 9 Dec 2026; src/shared/periodic.ts): "Week 50" opens the
// week note of the week shown, and with the month open, "December note" opens the month note. Made the first time.

import { dateOf } from '../../../../shared/hub';
import { weekNumber } from '../../../../shared/periodic';
import { openPeriod } from '../../state/actions';
import { Icon } from '../../components/Icon';

export function PeriodNoteButtons({ selected, month }: { selected: string; month: boolean }) {
  const d = dateOf(selected);
  const monthName = d.toLocaleString('en-AU', { month: 'long' });
  return month ? (
    <button className="th-pill-btn quiet fn-period" onClick={() => void openPeriod('month', selected)} title={`Open the note for ${monthName} ${d.getFullYear()}`}>
      <Icon name="notes" size={12} />
      {monthName} note
    </button>
  ) : (
    <button className="th-pill-btn quiet fn-period" onClick={() => void openPeriod('week', selected)} title={`Open the note for week ${weekNumber(d)}`}>
      <Icon name="notes" size={12} />
      Week {weekNumber(d)}
    </button>
  );
}
