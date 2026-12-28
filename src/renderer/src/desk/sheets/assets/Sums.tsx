// How many files there are of each sort and the room they take: a number pressed shows just those.

import type { AssetEntry } from '../../../../../shared/assets';
import { sizeWords } from '../../../../../shared/assets';
import { FILE_SORTS, type FileSort, roomOf, sortOf } from '../../../../../shared/file-sums';
import { type Sum, Tally } from '../../kit/figures';

export type Only = FileSort | 'loose';
/** One of them, several of them, and what is counted. */
const WORDS: Record<Only, [string, string, string]> = {
  picture: ['picture', 'pictures', 'Photos, drawings, logos and icons'],
  pdf: ['PDF', 'PDFs', 'Papers kept as PDFs'],
  sound: ['recording', 'recordings', 'Sound and video'],
  rest: ['other file', 'other files', 'Lists, letters and anything else'],
  loose: ['not used anywhere', 'not used anywhere', 'No note, canvas, project or brand kit shows them. Private notes aren’t looked at'],
};
export const wordsOf = (only: Only, n: number): string => WORDS[only][n === 1 ? 0 : 1];

/** The room all of them take, and the part of it that is these. */
const Slice = ({ from, part }: { from: number; part: number }) => (
  <svg className="pl-slice" width="92" height="12" viewBox="0 0 92 12" aria-hidden="true">
    <rect x=".5" y=".5" width="91" height="11" />
    <rect data-in x={1 + from * 90} y="1" width={Math.max(1.5, part * 90)} height="10" />
  </svg>
);

export function Sums({ of, only, isLoose, onChange }: { of: readonly AssetEntry[]; only: Only | null; isLoose(a: AssetEntry): boolean; onChange(next: Only | null): void }) {
  const all = roomOf(of) || 1;
  let from = 0;
  const sum = (id: Only, these: readonly AssetEntry[], at: number): Sum<Only> => {
    const room = roomOf(these);
    return { id, n: these.length, label: <>{wordsOf(id, these.length)}<small>{sizeWords(room)}</small></>, title: `${WORDS[id][2]}: ${sizeWords(room)} of ${sizeWords(all)}`, draw: <Slice from={at} part={room / all} /> };
  };
  const sums = FILE_SORTS.map((id) => {
    const these = of.filter((a) => sortOf(a) === id);
    const s = sum(id, these, from);
    from += roomOf(these) / all;
    return s;
  });
  const shown = [...sums, sum('loose', of.filter(isLoose), 0)].filter((s) => s.n || s.id === only);
  return shown.length > 1 ? <div className="pl-sums"><Tally<Only> name="Your files in numbers" of={shown} value={only ?? ('' as Only)} onChange={(id) => onChange(id === only ? null : id)} /></div> : null;
}
