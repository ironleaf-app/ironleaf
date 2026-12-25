// What Health keeps: something new, one of the daily questions or not, and put away with its days, or brought back.

import type { Measure } from '../../../../../../shared/health';
import type { HealthProps } from './Sheet';
import { H, type Act } from './useHealth';

/** Adds something to keep, or brings back one of the same name that was put away. */
export async function keep(db: HealthProps['db'], act: Act, name: string, rest: Record<string, unknown>): Promise<boolean> {
  const same = db.measures.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
  if (same) return act(H().put('measures', { ...same, archived: false }), same.archived ? `${same.name} is back, with its days.` : `${same.name} is already kept.`);
  return act(H().put('measures', { name, ...rest }), `${name} is kept from today.`);
}
export const askIn = (db: HealthProps['db'], act: Act, m: Measure, on: boolean) => void act(H().settings({ checkin: { ...db.checkin, measures: on ? [...db.checkin.measures, m.id] : db.checkin.measures.filter((x) => x !== m.id) } }));
export const putAway = (act: Act, m: Measure) => void act(H().put('measures', { ...m, archived: true }), `${m.name} is put away. Its days are kept.`, () => H().put('measures', { ...m, archived: false }));
