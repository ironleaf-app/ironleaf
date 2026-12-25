// The lists of Publications: its editions with how each stands and how much there is to read in it, the sections of the
// one being worked on with how full each is, and its pieces with where each ran.

import type { EditionDetail, EditionView, ItemView } from '../../../../../../main/publications';
import { EDITION_STATUSES } from '../../../../../../shared/publications';
import { minutesToRead } from '../../../../../../shared/pack-sums';
import type { MenuItem } from '../../../../components/Menu';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { Run, Stood } from '../../../kit/figures';
import { type Col, Ledger } from '../ledger';
import { listed, shortDay } from '../ph';
import { Change, State } from '../pw/parts';
import { act, counted, openEdition, roundTenth, STAGE, stands, useStages } from './pub';

export const Filled = ({ fit, name }: { fit: { used: number; budget: number; over: boolean }; name: string }) => (
  <span className="pk-line pb-fill" data-late={fit.over || undefined}>
    <Run part={Math.min(1, fit.used / fit.budget)} tone={fit.over ? 'bad' : 'none'} name={`${name}: ${fit.used} of ${fit.budget} filled`} />
    {fit.over ? `${roundTenth(fit.used - fit.budget)} of a page over` : `${fit.used} of ${fit.budget} filled`}
  </span>
);

const editionMenu = (e: EditionView, canEdit: boolean): MenuItem[] => [
  { label: 'Open it', icon: 'newspaper', run: () => openEdition(e.path) },
  { label: 'Open the PDF', icon: 'pdf', disabled: !e.pdf, run: () => A.openPath(e.pdf, { where: 'tab' }) },
  { label: 'Open its note', icon: 'notes', run: () => A.openPath(e.path, { where: 'tab' }) },
  { separator: true },
  { label: 'Save a copy of the PDF', icon: 'download', run: () => void window.nv.pub.exportPdf(e.path).then((f) => f && act(async () => f, `Saved to ${f}.`), showError) },
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(e.path) },
];

export function EditionTable({ of, today }: { of: readonly EditionView[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const set = (e: EditionView, patch: Parameters<typeof window.nv.pub.setEdition>[1]) => act(() => window.nv.pub.setEdition(e.path, patch).then(() => true)).then((ok) => !!ok);
  const some = (is: (e: EditionView) => unknown) => of.some((e) => !!is(e));
  const cols: Col<EditionView>[] = [
    { name: 'How it stands', w: 'minmax(132px, 1fr)', by: (e) => stands(e, today).words, cell: (e) => <Change name="How it stands" value={e.status} of={EDITION_STATUSES} shown={<State {...stands(e, today)} />} save={(v) => set(e, { status: v })} /> },
    { name: 'Day', w: 'minmax(110px, .8fr)', by: (e) => e.date, cell: (e) => <Change name="Day" kind="date" value={e.date ?? ''} shown={shortDay(e.date, today)} none="No day" save={(v) => set(e, { date: v })} /> },
    ...(some((e) => e.pieces) ? [{ name: 'Pieces', n: true, from: 'l' as const, under: false as const, by: (e: EditionView) => e.pieces || null, cell: (e: EditionView) => e.pieces || '' }] : []),
    ...(some((e) => e.words) ? [
      { name: 'Words', n: true, from: 'm' as const, under: (e: EditionView) => counted(e.words, 'word'), by: (e: EditionView) => e.words || null, cell: (e: EditionView) => (e.words ? e.words.toLocaleString('en-AU') : '') },
      { name: 'To read', n: true, from: 'l' as const, w: 'minmax(80px, max-content)', under: false as const, by: (e: EditionView) => e.words || null, cell: (e: EditionView) => (e.words ? `${minutesToRead(e.words)} min` : '') },
    ] : []),
    ...(some((e) => e.pages) ? [{ name: 'Pages', n: true, from: 'l' as const, under: false as const, by: (e: EditionView) => e.pages, cell: (e: EditionView) => e.pages ?? '' }] : []),
    ...(some((e) => e.pdf) ? [{ name: 'PDF', from: 'm' as const, w: 'minmax(64px, max-content)', under: false as const, by: (e: EditionView) => (e.pdf ? 1 : null), cell: (e: EditionView) => e.pdf && <button type="button" className="d-link" aria-label={`Open the PDF of ${e.label}`} onClick={(ev) => A.openPath(e.pdf, { where: A.whereOf(ev) })}>Open</button> }] : []),
  ];
  return (
    <Ledger
      name="Editions"
      first="Edition"
      of={of}
      id={(e) => e.path}
      title={(e) => e.label}
      by={(e) => e.number ?? e.label}
      say={(e) => e.lead}
      late={(e) => stands(e, today).tone === 'bad'}
      open={(e) => openEdition(e.path)}
      near={(e) => e.path}
      menu={(e) => editionMenu(e, canEdit)}
      cols={cols}
      cap={24}
    />
  );
}

/** The sections of the edition being worked on: what is in each, how far along each piece is, and how full it is. */
export function SectionTable({ e, detail, onWrite }: { e: EditionView; detail: EditionDetail; onWrite(section: string): void }) {
  const canEdit = useApp((s) => s.canEdit);
  const who = useStages(e.path);
  type Section = EditionDetail['sections'][number];
  const some = detail.sections.some((s) => s.items.length);
  const cols: Col<Section>[] = [
    ...(some ? [{ name: 'Its pieces', w: 'max-content', cell: (s: Section) => s.items.length > 0 && <Stood name={`The pieces in ${s.name}`} onPick={(path) => A.openPath(path, { where: 'tab' })} of={s.items.map((i) => ({ id: i.path, is: i.problems.length ? 'bad' as const : STAGE[who[i.path]?.stage ?? 'Draft'], say: `${i.headline}: ${i.problems[0] ?? (who[i.path]?.stage ?? 'Draft').toLowerCase()}` }))} /> }] : []),
    { name: 'How full it is', w: 'minmax(150px, 1fr)', cell: (s) => {
      const fit = detail.estimate.find((x) => x.name === s.name);
      if (fit && s.items.length) return <Filled fit={fit} name={s.name} />;
      return canEdit ? <button type="button" className="d-link" aria-label={`Write a piece for ${s.name}`} onClick={() => onWrite(s.name)}>Write a piece</button> : 'Nothing yet';
    } },
  ];
  return (
    <Ledger
      name={`Sections of ${e.label}`}
      first="Section"
      of={detail.sections}
      id={(s) => s.name}
      title={(s) => s.name}
      by={() => null}
      say={(s) => (s.items.length ? listed(s.items.map((i) => i.headline)) : s.rules)}
      open={() => openEdition(e.path)}
      cols={cols}
    />
  );
}

export function PieceTable({ of, thumbs, today }: { of: readonly ItemView[]; thumbs: boolean; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const some = (is: (i: ItemView) => unknown) => of.some((i) => !!is(i));
  const cols: Col<ItemView>[] = [
    { name: 'Kind', from: 'm', by: (i) => i.kindName, cell: (i) => i.kindName },
    ...(some((i) => i.section) ? [{ name: 'Section', from: 'l' as const, by: (i: ItemView) => i.section, cell: (i: ItemView) => i.section }] : []),
    ...(some((i) => i.source || i.credit) ? [{ name: 'Source', from: 'l' as const, by: (i: ItemView) => i.source || i.credit, cell: (i: ItemView) => i.source || i.credit }] : []),
    { name: 'Where it ran', from: 'm', by: (i) => i.editions[0] ?? null, under: (i) => ran(i), cell: ran },
    { name: 'Words', n: true, from: 'm', under: false, by: (i) => i.words || null, cell: (i) => (i.words && !i.puzzle ? i.words.toLocaleString('en-AU') : '') },
    { name: 'Day', n: true, w: 'minmax(84px, max-content)', by: (i) => i.date, cell: (i) => shortDay(i.date, today) },
  ];
  return (
    <Ledger
      name="Pieces"
      first="Piece"
      of={of}
      id={(i) => i.path}
      title={(i) => i.headline}
      say={(i) => [i.problems[0] && <span key="p" className="d-late">{i.problems[0]}</span>, i.lead && 'A lead story', i.puzzle, i.solves > 0 && counted(i.solves, 'solve')]}
      lead={thumbs ? (i) => i.image && <img className="ph-thumb" src={fileUrl(i.image)} alt="" loading="lazy" /> : undefined}
      open={(i, e) => A.openPath(i.path, { where: A.whereOf(e) })}
      menu={(i) => [
        { label: 'Open it', icon: 'notes', run: () => A.openPath(i.path, { where: 'tab' }) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(i.path) },
      ]}
      cols={cols}
    />
  );
}
const ran = (i: ItemView) => (i.editions.length ? listed(i.editions.length > 3 ? [...i.editions.slice(0, 3), `${i.editions.length - 3} more`] : i.editions) : 'Not run yet');
