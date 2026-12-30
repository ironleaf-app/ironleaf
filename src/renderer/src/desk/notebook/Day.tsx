// Under a page's name: the day it was begun, and the time when that is known.

import { madeDay } from '../../../../shared/hub';
import { useApp } from '../../state/store';

const DAY = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;
/** "Monday 7 December 2026, 9:15 am" */
export function sayMade(day: string, created: unknown): string {
  const [y, m, d] = day.split('-').map(Number);
  const said = new Date(y, m - 1, d).toLocaleDateString('en-AU', DAY).replace(/,/g, '');
  const at = /^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/.exec(String(created ?? ''));
  return at ? `${said}, ${Number(at[1]) % 12 || 12}:${at[2]} ${Number(at[1]) < 12 ? 'am' : 'pm'}` : said;
}

export function Day({ path }: { path: string }) {
  const note = useApp((s) => s.byPath.get(path));
  const day = note && madeDay(note);
  return day ? <p className="nb-day">{sayMade(day, note.props?.created)}</p> : null;
}
