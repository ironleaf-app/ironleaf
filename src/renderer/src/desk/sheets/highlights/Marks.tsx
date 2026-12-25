// The marks, a line to each in the colour it was marked in, under where they are, what their colour means, or a tag. The
// colour is changed where it stands.

import { COLOUR_MEANING, HL_COLOURS, type HlColour, KIND_WORDS, type LibraryHighlight } from '../../../../../shared/highlights-index';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Cell, type Col, Ledger, Row } from '../../kit/parts';
import { called } from '../places/parts';
import { canTakeOff, coloursFor, copyQuote, openMark, placeOf, spotOf, toCanvas, toCard, toTask } from './use';

export type By = 'place' | 'colour' | 'tag';
const cols = (at: string): Col[] => [
  { id: 'colour', w: '26px' },
  { id: 'words', w: 'minmax(0, 1fr)' },
  { id: 'at', w: at, from: 'm' },
];
/** Under its place's name a mark says only where in it; under a colour or a tag, the place as well. */
const COLS: Record<By, Col[]> = { place: cols('136px'), colour: cols('184px'), tag: cols('184px') };

export interface Hands {
  canEdit: boolean;
  onNear(h: LibraryHighlight): void;
  paint(h: LibraryHighlight, to: HlColour | null): void;
}
export const colourMenu = (h: LibraryHighlight, { canEdit, paint }: Hands): MenuItem[] =>
  coloursFor(h).map((c) => ({ label: COLOUR_MEANING[c], hint: c, hotkey: String(HL_COLOURS.indexOf(c) + 1), checked: h.colour === c, disabled: !canEdit, run: () => paint(h, c) }));

export const markMenu = (h: LibraryHighlight, hands: Hands): MenuItem[] => [
  { label: 'Open it where it is', icon: 'forward', run: () => openMark(h) },
  { separator: true },
  ...(coloursFor(h).length ? [{ label: 'Its colour', icon: 'edit' as const, submenu: colourMenu(h, hands) }] : []),
  ...(canTakeOff(h) ? [{ label: 'Take the mark off', icon: 'close' as const, disabled: !hands.canEdit, run: () => hands.paint(h, null) }] : []),
  { separator: true },
  { label: 'Make a flashcard of it', icon: 'bulb', disabled: !hands.canEdit, run: () => void toCard(h) },
  { label: 'Make a task of it', icon: 'task', disabled: !hands.canEdit, run: () => void toTask(h) },
  { label: 'Put it on a canvas', icon: 'canvas', disabled: !hands.canEdit, run: () => void toCanvas(h) },
  { label: 'Copy as a quote', icon: 'quote', run: () => copyQuote(h) },
];

function Mark({ h, by, hands }: { h: LibraryHighlight; by: By; hands: Hands }) {
  const fixed = !hands.canEdit || !coloursFor(h).length;
  const spot = spotOf(h);
  const place = by !== 'place' && called(h.title);
  return (
    <Row
      data={{ 'data-id': h.key }}
      lead={<button type="button" className="hl-colour" data-colour={h.colour} disabled={fixed} aria-label={`${COLOUR_MEANING[h.colour]}, ${h.colour}`} title={fixed ? COLOUR_MEANING[h.colour] : `${COLOUR_MEANING[h.colour]}. Press to change it`} onClick={(e) => openMenu(e.currentTarget, colourMenu(h, hands))} />}
      name={<mark className="pl-hi" data-colour={h.colour}>{h.text}</mark>}
      say={h.note}
      facts={(place || spot) && <span data-below="m">{[place, spot].filter(Boolean).join(', ')}</span>}
      cells={
        <Cell from="m" stack>
          {place ? <button type="button" className="g-press" title="Open it" onClick={(e) => A.openPath(placeOf(h), { where: A.whereOf(e) })}>{place}</button> : spot}
          {place && spot && <small>{spot}</small>}
        </Cell>
      }
      onOpen={(e) => openMark(h, A.whereOf(e))}
      onNear={() => hands.onNear(h)}
      menu={() => markMenu(h, hands)}
    />
  );
}

/** What a group is called, and what pressing its name does. */
function Name({ id, by, first }: { id: string; by: By; first: LibraryHighlight }) {
  if (by === 'colour') return <><i className="hl-colour" data-colour={id} />{COLOUR_MEANING[id as HlColour]}</>;
  if (by === 'tag') return id ? <button type="button" className="pl-source" title="Open the tag’s page" onClick={(e) => A.openTag(id, A.whereOf(e))}>{id}</button> : <>No tag</>;
  return <button type="button" className="pl-source" title="Open it" onClick={(e) => A.openPath(id, { where: A.whereOf(e) })}>{called(first.title)}</button>;
}

/** `all` is every one that fits, `of` as many as are drawn yet. */
export function Marks({ of, all, by, hands }: { of: readonly LibraryHighlight[]; all: readonly LibraryHighlight[]; by: By; hands: Hands }) {
  const ids = (h: LibraryHighlight): string[] => (by === 'place' ? [placeOf(h)] : by === 'colour' ? [h.colour] : h.tags.length ? h.tags : ['']);
  const size = new Map<string, number>();
  for (const h of all) for (const id of ids(h)) size.set(id, (size.get(id) ?? 0) + 1);
  const groups = new Map<string, LibraryHighlight[]>();
  for (const h of of) for (const id of ids(h)) groups.set(id, [...(groups.get(id) ?? []), h]);
  const order = by === 'colour' ? HL_COLOURS.filter((c) => groups.has(c)) : by === 'tag' ? [...groups.keys()].toSorted((a, b) => Number(!a) - Number(!b) || size.get(b)! - size.get(a)! || a.localeCompare(b)) : [...groups.keys()];
  return (
    <div className="hl-list pl-marks" data-by={by}>
      {order.map((id) => {
        const marks = groups.get(id)!;
        const n = size.get(id)!;
        const whose = marks[0].by || (marks[0].kind !== 'note' && KIND_WORDS[marks[0].kind].replace(/s$/, ''));
        return (
          <section key={id} className="pj-group">
            <h2 className="d-sub">
              <Name id={id} by={by} first={marks[0]} />
              {by === 'place' ? <small>{[whose, n > 1 && `${n} marked`].filter(Boolean).join(', ')}</small> : <span className="d-count">{n}</span>}
            </h2>
            <Ledger name={by === 'colour' ? COLOUR_MEANING[id as HlColour] : by === 'tag' ? id || 'No tag' : called(marks[0].title)} cols={COLS[by]} bare>
              {marks.map((h) => <Mark key={h.key} h={h} by={by} hands={hands} />)}
            </Ledger>
          </section>
        );
      })}
    </div>
  );
}
