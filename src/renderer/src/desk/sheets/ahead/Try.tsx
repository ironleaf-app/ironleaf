// What's new: a made-up fortnight laid into the hours there are. Say you have less time, or more, and it is laid again by
// what the real page uses.

import { useMemo, useState } from 'react';
import { aheadSays, layOut, roomIn, type Work } from '../../../../../shared/ahead';
import { Road, type OnDay, type Tone } from './Road';

/** A Monday. */
const TODAY = '2027-02-01';
const JOBS: readonly Work[] = [
  { key: 'plumber', words: 'Ring the plumber', min: 15, due: '2027-02-01' },
  { key: 'sand', words: 'Sand the floor', min: 150, due: '2027-02-03' },
  { key: 'blinds', words: 'Order the blinds', min: 30, due: '2027-02-03' },
  { key: 'paint', words: 'Paint the front room', min: 240, due: '2027-02-05', after: ['sand'] },
  { key: 'gate', words: 'Fix the gate', min: 60, due: '2027-02-08' },
  { key: 'listing', words: 'Write the listing', min: 120, due: '2027-02-10' },
  { key: 'shelves', words: 'Put up the shelves', min: 150, due: '2027-02-12', after: ['paint'] },
];
const BY = new Map(JOBS.map((j) => [j.key, j]));
const BOOKED = [{ iso: '2027-02-02', at: { from: 600, to: 720 } }];
const ON: ReadonlyMap<string, readonly OnDay[]> = new Map([['2027-02-02', [{ name: 'Council visit', min: 120 }]]]);

export function AheadTry() {
  const [hours, setHours] = useState(2);
  const [day, setDay] = useState('');
  const laid = useMemo(() => layOut(JOBS, roomIn({ today: TODAY, days: 14, ways: { day: hours * 60, works: [1, 2, 3, 4, 5] }, booked: BOOKED, now: 8 * 60 })), [hours]);
  const missed = new Set(laid.misses.map((m) => m.key));
  const toneOf = (key: string, iso: string): Tone => (missed.has(key) ? 'miss' : laid.startBy.get(key) === iso ? 'soon' : 'ok');
  return (
    <div className="ah-try">
      <p role="status">{aheadSays({ laid, by: BY, today: TODAY })}</p>
      <Road of={laid.days} booked={ON} flags={[]} today={TODAY} value={day} wordsOf={(key) => BY.get(key)?.words ?? ''} toneOf={toneOf} onPick={(iso) => setDay(day === iso ? '' : iso)} onOpenFlag={() => undefined} takes={() => false} />
      <label>
        <span>{hours === 1 ? 'An hour a day' : `${hours} hours a day`}</span>
        <input type="range" className="pl-range" min={1} max={6} value={hours} aria-label="Hours a day" onChange={(e) => setHours(Number(e.target.value))} />
      </label>
    </div>
  );
}
