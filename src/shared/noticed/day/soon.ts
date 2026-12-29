// Today's meetings still to come, for the door of the focus timer: one about to begin is said, whoever is shut out.

import type { Soon } from '../../door';
import type { All } from '../types';

export function soonToday(all: All): Soon[] {
  const [y, m, d] = all.today.split('-').map(Number);
  const ms = (min: number) => new Date(y, m - 1, d, 0, min).getTime();
  return all.meets
    .filter((x) => x.day === all.today && x.at && x.at.to > (all.minute ?? 0))
    .sort((a, b) => a.at!.from - b.at!.from || a.name.localeCompare(b.name))
    .map((x) => ({ key: x.key, name: x.name, at: ms(x.at!.from), ends: ms(x.at!.to), people: [...x.people], ...(x.path && { path: x.path }) }));
}
