// Publications: the edition being worked on and what is still missing from it, then every other one. Its pieces, puzzles
// and settings are its other parts; an edition has its own page.

import { useEffect, useState } from 'react';
import type { EditionView } from '../../../../../main/publications';
import { monthName, shortMonth } from '../../../../../shared/pack-dates';
import { minutesToRead, wordsByMonth } from '../../../../../shared/pack-sums';
import { kindInfo, type SearchHit } from '../../../../../shared/publications';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { openModule } from '../../../state/modules';
import { showError, useApp } from '../../../state/store';
import type { SheetProps } from '../../sheet';
import { Bars } from '../../kit/figures';
import { FIND_KEYS, LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, Find, None, Part, Pick, Row, Rows, Wait } from '../../kit/parts';
import { cap } from '../today/Line';
import { type Kind, useNarrow } from './narrow';
import { placeIn, Reading, shortDay } from './ph';
import { EditionPage, EditionSaid } from './publications/Edition';
import { PieceForm, Pieces } from './publications/Pieces';
import { choose, counted, isLate, isOut, openEdition, startEdition, todayIso, useEdition, usePub, workingOn, type Cur } from './publications/pub';
import { PuzzleMaker, Puzzles } from './publications/Puzzles';
import { Settings } from './publications/Settings';
import { ImportSlip, startPublication } from './publications/Start';
import { EditionTable, SectionTable } from './publications/tables';

export function PublicationsPack({ tab }: SheetProps) {
  const { state, failed } = usePub();
  const canEdit = useApp((s) => s.canEdit);
  const [slip, setSlip] = useState<{ what: 'piece' | 'puzzle' | 'import'; path?: string; section?: string } | null>(null);
  const cur = state?.current;
  if (!state) return <PackSheet tab={tab}><Reading error={failed} /></PackSheet>;

  const bring = state.waiting.map((w) => ({ title: `Bring in ${w.title}`, line: 'Written as a note before this pack. Its sections, days and editions come in; the note keeps every word.', run: () => setSlip({ what: 'import', path: w.path }) }));
  const importing = slip?.what === 'import' && <ImportSlip path={slip.path!} onClose={() => setSlip(null)} />;
  if (!cur?.pub.ready)
    return (
      <PackSheet tab={tab} parts={[]}>
        <PackStart id="publications" title="A newsletter or paper, laid out on real pages" line="You choose its sections and where their pieces come from. Each edition is laid out as you fill it, then printed or sent." starters={[...bring, { title: 'Start a publication', line: 'A name, a motto and the days it comes out', run: startPublication }]} />
        {importing}
      </PackSheet>
    );

  const place = placeIn(tab);
  const working = workingOn(cur);
  const asked = place.part === 'edition' ? place.key : place.part === 'studio' ? (working ?? cur.editions[0])?.path : undefined;
  if (asked) {
    const e = cur.editions.find((x) => x.path === asked);
    return e ? <EditionPage key={e.path} tab={tab} state={state} cur={cur} e={e} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'overview' }}>
        <None title="That edition isn’t here any more." act={<Btn onClick={() => openModule('publications')}>Every edition</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  }

  const part = place.part === 'items' || place.part === 'settings' || (place.part === 'puzzles' && state.puzzlesOn) ? place.part : 'overview';
  const menu = (): MenuItem[] => [
    { label: 'Start an edition', icon: 'plus', disabled: !canEdit, run: () => void startEdition(cur) },
    { label: 'Start another publication', icon: 'newspaper', disabled: !canEdit, run: startPublication },
    ...bring.map((b) => ({ label: b.title, icon: 'download' as const, disabled: !canEdit, run: b.run })),
    { separator: true },
    { label: 'Open the publication’s note', icon: 'notes', run: () => A.openPath(cur.pub.path, { where: 'tab' }) },
    { label: 'Show its folder', icon: 'folder', run: () => A.revealInExplorer(cur.pub.folder) },
    { label: 'Who may read it', icon: 'lock', run: () => openModal({ kind: 'settings', section: 'privacy' }) },
  ];
  const acts = {
    overview: working ? <Btn kind="main" onClick={() => openEdition(working.path)}>Continue {working.label}</Btn> : <Btn kind="main" disabled={!canEdit} onClick={() => void startEdition(cur)}>Start an edition</Btn>,
    items: <Btn kind="main" disabled={!canEdit} onClick={() => setSlip({ what: 'piece' })}>Write a piece</Btn>,
    puzzles: <Btn kind="main" disabled={!canEdit} onClick={() => setSlip({ what: 'puzzle' })}>Make a puzzle</Btn>,
    settings: undefined,
  }[part];
  const puzzles = cur.items.filter((i) => kindInfo(i.kind)?.puzzle).length;
  const mine = state.publications.filter((p) => p.ready);
  return (
    <PackSheet
      tab={tab}
      menu={menu}
      here={part}
      parts={[{ id: 'overview', label: 'Editions' }, { id: 'items', label: 'Pieces', count: cur.items.length || undefined }, ...(state.puzzlesOn ? [{ id: 'puzzles', label: 'Puzzles', count: puzzles || undefined }] : []), { id: 'settings', label: 'Settings' }]}
      tools={mine.length > 1 && <Pick name="Which publication" menu={() => mine.map((p) => ({ label: p.title, checked: p.path === cur.pub.path, run: () => choose(p.path) }))}>{cur.pub.title}</Pick>}
      lede={part === 'overview' && <Said cur={cur} working={working} />}
      acts={acts}
      keys={part === 'overview' ? cur.editions.length > 1 && FIND_KEYS : part === 'items' ? cur.items.length > 0 && FIND_KEYS : part === 'puzzles' && puzzles > 0 && LIST_KEYS}
    >
      {part === 'overview' && <Editions cur={cur} working={working} waiting={bring} onWrite={(section) => setSlip({ what: 'piece', section })} />}
      {part === 'items' && <Pieces cur={cur} working={working} />}
      {part === 'puzzles' && <Puzzles cur={cur} />}
      {part === 'settings' && <Settings state={state} cur={cur} />}
      {slip?.what === 'piece' && <PieceForm cur={cur} section={slip.section} into={slip.section ? working : undefined} onClose={() => setSlip(null)} />}
      {slip?.what === 'puzzle' && <PuzzleMaker cur={cur} into={working} onClose={() => setSlip(null)} />}
      {importing}
    </PackSheet>
  );
}

function Said({ cur, working }: { cur: Cur; working?: EditionView }) {
  const { detail } = useEdition(working?.path ?? '');
  const next = cur.next && !cur.next.edition ? ` The next one comes out ${cur.next.words} and isn’t started.` : '';
  if (!working) return <>{cur.pub.masthead}.{next || (cur.editions[0] ? ` ${cur.editions[0].label} was the last one.` : ' Nothing is started yet.')}</>;
  return <>{cur.pub.masthead}, {working.label}. <EditionSaid e={working} detail={detail} today={todayIso()} />{next}</>;
}

const EDITIONS = (today: string, pdfs: boolean): Kind<EditionView>[] => [
  { id: 'out', label: 'sent', is: isOut },
  { id: 'doing', label: 'being worked on', is: (e) => !isOut(e) && !e.preview && !isLate(e, today) },
  { id: 'late', label: 'never went out', tone: 'late', is: (e) => isLate(e, today) },
  // Said only where some are kept.
  { id: 'nopdf', label: 'sent, with no PDF kept', is: (e) => pdfs && isOut(e) && !e.pdf },
];

function Editions({ cur, working, waiting, onWrite }: { cur: Cur; working?: EditionView; waiting: { title: string; line: string; run(): void }[]; onWrite(section: string): void }) {
  const today = todayIso();
  const kinds = EDITIONS(today, cur.editions.some((e) => e.pdf));
  const { numbers, of, on } = useNarrow(kinds, cur.editions, 'How the editions stand');
  const [month, setMonth] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  useEffect(() => {
    if (!q.trim()) return setHits(null);
    const t = setTimeout(() => void window.nv.pub.search(q, cur.pub.path).then(setHits, showError), 260);
    return () => clearTimeout(t);
  }, [q, cur.pub.path]);
  const { detail } = useEdition(working?.path ?? '');
  const months = wordsByMonth(cur.editions.filter(isOut), today);
  const read = months.reduce((n, m) => n + m.words, 0) / Math.max(1, months.reduce((n, m) => n + m.editions, 0));
  const whole = !on && !hits;
  const list = on ? of : month ? cur.editions.filter((e) => isOut(e) && e.date?.startsWith(month)) : cur.editions.filter((e) => e.path !== working?.path);
  const drawn = whole && months.length > 1 && (
    <Part name="Words each month" count={`${minutesToRead(read)} min an edition`}>
      <Bars name="Words that went out each month" of={months.map((m) => ({ id: m.id, label: shortMonth(m.id), n: m.words, part: m.part }))} say={(n) => `${counted(n, 'word')}, about ${plural(minutesToRead(n), 'minute')} to read`} short={(n) => (n ? n.toLocaleString('en-AU') : '')} value={month || undefined} onPick={(id) => setMonth(id === month ? '' : id)} />
    </Part>
  );
  const doing = working && whole && <Part name={working.label} count={working.date && shortDay(working.date, today)}>{detail ? <SectionTable e={working} detail={detail} onWrite={onWrite} /> : <Wait />}</Part>;
  return (
    <div>
      <div className="pk-top">{numbers}</div>
      {waiting.length > 0 && whole && <Part name="Written before this pack"><Rows>{waiting.map((w) => <Row key={w.title} name={w.title} say={w.line} onOpen={w.run} />)}</Rows></Part>}
      {doing && drawn ? <div className="d-spread ps-two" data-lead>{doing}{drawn}</div> : doing || drawn}
      {(list.length > 0 || hits) && (
        <Part name={hits ? 'Found' : on ? cap(kinds.find((k) => k.id === on)!.label) : month ? `Went out in ${monthName(month)}` : working ? 'Other editions' : 'Editions'} count={hits ? hits.length : list.length} acts={<Find value={q} onChange={setQ} placeholder="Search every edition" />}>
          {hits ? <Hits hits={hits} q={q} today={today} /> : <EditionTable of={list} today={today} />}
        </Part>
      )}
      {!cur.editions.length && <None title="No editions yet">Start the first one: pick its pieces and watch the pages fill.</None>}
    </div>
  );
}

function Hits({ hits, q, today }: { hits: SearchHit[]; q: string; today: string }) {
  if (!hits.length) return <None title={`Nothing matches “${q}”`}>Search looks in every piece, every puzzle’s answers and clues, and the words of every PDF.</None>;
  return (
    <Rows name="Found">
      {hits.map((h, i) => (
        <Row
          key={i}
          name={h.headline}
          say={h.snippet}
          facts={<><span>{h.kind === 'edition' ? 'Edition' : kindInfo(h.kind)?.name ?? 'Piece'}</span><span>{h.editionLabel}</span></>}
          aside={shortDay(h.date, today) || undefined}
          onOpen={(e) => (h.item ? A.openPath(h.item, { where: A.whereOf(e) }) : h.edition && openEdition(h.edition))}
        />
      ))}
    </Rows>
  );
}
