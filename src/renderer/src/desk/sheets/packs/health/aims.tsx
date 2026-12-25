// A day beside what you are after, as the numbers at the top of a page: what it came to, and how far that is.

import { partOfAim, type Aim } from '../../../../../../shared/health-sums';
import { Run, type Sum } from '../../../kit/figures';

export const figure = (n: number) => n.toLocaleString('en-AU', { maximumFractionDigits: 1 });
export const AIMS: Record<Aim['id'], { name: string; what: string; still: string }> = {
  kcal: { name: 'Energy', what: 'eaten', still: 'to eat' },
  protein: { name: 'Protein', what: 'of protein', still: 'of protein to eat' },
  water: { name: 'Water', what: 'of water', still: 'of water to drink' },
  sleep: { name: 'Sleep', what: 'slept', still: 'to sleep' },
};

/** While nothing is written down it says what there is to do. Reaching it is green, but for energy: more isn't better. */
export function aimSum(a: Aim): Sum<Aim['id']> {
  const { what, still, name } = AIMS[a.id];
  const part = partOfAim(a);
  return {
    id: a.id,
    n: a.n ? figure(a.n) : a.of ? figure(a.of) : 'None yet',
    label: a.n ? `${a.of ? `of ${figure(a.of)} ` : ''}${a.unit} ${what}` : a.of ? `${a.unit} ${still}` : `${name.toLowerCase()} written down`,
    draw: part !== null && <Run part={part} tone={part >= 1 && a.id !== 'kcal' ? 'ok' : 'none'} name={`${name}: ${figure(a.n ?? 0)} of ${figure(a.of!)} ${a.unit}`} />,
  };
}
