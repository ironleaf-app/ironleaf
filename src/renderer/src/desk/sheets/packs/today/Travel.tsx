// Today's line for trips: away now, leaving soon, something booked for today, or a passport that won't do.

import { clockWords } from '../../../../../../shared/clock';
import { openModule, usePartOn } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { Line } from '../../today/Line';
import { listed } from '../ph';
import { openTrip, owing, range, when, type TravelView } from '../travel/trips';

export function TravelLine() {
  const on = usePartOn('travel', 'reminders');
  const { data: m } = useWork<TravelView>('travel', 'model', [], on);
  if (!m || !on) return null;
  const now = m.bookings.filter((b) => b.days === 0 || (b.days === 1 && /^(Flight|Train|Ferry)$/.test(b.kind)));
  const x = m.away[0] ?? m.upcoming.find((t) => t.daysTo !== null && t.daysTo <= m.remindDays);
  if (now.length) return <Line say={`${now[0].what || now[0].kind} ${now[0].days ? 'tomorrow' : 'today'}${now[0].time && ` at ${clockWords(now[0].time)}`}.`} more={now.length > 1 ? `Then ${listed(now.slice(1).map((b) => b.what || b.kind))}.` : now[0].where && `${now[0].where}.`} open={() => openTrip(now[0].trip)} />;
  if (!x) return null;
  const passport = x.passports.find((p) => !p.ok);
  return <Line say={`${x.name}, ${range(x, m.today)}. ${when(x, m.today)}`} more={passport ? passport.words : owing(x)} late={passport ? 'Passport' : undefined} open={() => (x ? openTrip(x.path) : openModule('travel'))} />;
}
