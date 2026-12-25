// Publications: the edition being worked on and what is still missing from it, then every other one. Its pieces, puzzles
// and settings are its other parts; an edition has its own page.

import { useEffect, useState } from 'react';
import type { EditionView } from '../../../../../main/publications';
import { kindInfo, shortDate, type SearchHit } from '../../../../../shared/publications';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { openModule } from '../../../state/modules';
import { showError, useApp } from '../../../state/store';
import type { SheetProps } from '../../sheet';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, Find, None, Part, Pick, Row, Rows } from '../../kit/parts';
import { day, listed, placeIn, Reading } from './ph';
import { EditionPage, EditionSaid } from './publications/Edition';
import { PieceForm, Pieces } from './publications/Pieces';
import { act, choose, isLate, isOut, openEdition, pagesWords, startEdition, todayIso, useEdition, usePub, workingOn, type Cur } from './publications/pub';
import { PuzzleMaker, Puzzles } from './publications/Puzzles';
import { Settings } from './publications/Settings';
import { ImportSlip, startPublication } from './publications/Start';

export function PublicationsPack({ tab }: SheetProps) {
  const { state, failed } = usePub();
  const canEdit = useApp((s) => s.canEdit);
  const [slip, setSlip] = useState<{ what: 'piece' | 'puzzle' | 'import'; path?: string } | null>(null);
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
    >
      {part === 'overview' && <Editions cur={cur} working={working} waiting={bring} />}
      {part === 'items' && <Pieces cur={cur} />}
      {part === 'puzzles' && <Puzzles cur={cur} />}
      {part === 'settings' && <Settings state={state} cur={cur} />}
      {slip?.what === 'piece' && <PieceForm cur={cur} onClose={() => setSlip(null)} />}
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

function Editions({ cur, working, waiting }: { cur: Cur; working?: EditionView; waiting: { title: string; line: string; run(): void }[] }) {
  const today = todayIso();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!q.trim()) return setHits(null);
    const t = setTimeout(() => void window.nv.pub.search(q, cur.pub.path).then(setHits, showError), 260);
    return () => clearTimeout(t);
  }, [q, cur.pub.path]);
  const { detail } = useEdition(working?.path ?? '');
  const others = cur.editions.filter((e) => e !== working && e.path !== working?.path);
  return (
    <>
      {waiting.length > 0 && <Part name="Written before this pack"><Rows>{waiting.map((w) => <Row key={w.title} name={w.title} say={w.line} onOpen={w.run} />)}</Rows></Part>}
      {working && !hits && (
        <Part name={working.label}>
          <Rows name={`Sections of ${working.label}`}>
            {(detail?.sections ?? []).map((s) => {
              const fit = detail!.estimate.find((x) => x.name === s.name);
              return (
                <Row
                  key={s.name}
                  name={s.name}
                  say={s.items.length ? listed(s.items.map((i) => i.headline)) : s.rules}
                  aside={fit?.over ? 'Runs over' : s.items.length ? pagesWords(s.pages) : 'Nothing yet'}
                  late={fit?.over}
                  onOpen={() => openEdition(working.path)}
                />
              );
            })}
          </Rows>
        </Part>
      )}
      {others.length > 0 && (
        <Part name={hits ? 'Found' : working ? 'Earlier' : 'Editions'} count={hits ? hits.length : others.length} acts={<Find value={q} onChange={setQ} placeholder="Search every edition" />}>
          {hits ? <Hits hits={hits} q={q} /> : (
            <>
              <Rows name="Editions">{(all ? others : others.slice(0, 24)).map((e) => <Edition key={e.path} e={e} today={today} />)}</Rows>
              {!all && others.length > 24 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>Show all {others.length}</Btn>}
            </>
          )}
        </Part>
      )}
      {!cur.editions.length && <None title="No editions yet">Start the first one: pick its pieces and watch the pages fill.</None>}
    </>
  );
}

function Edition({ e, today }: { e: EditionView; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const late = isLate(e, today);
  return (
    <Row
      name={e.label}
      say={e.lead}
      facts={
        <>
          <span>{late ? 'Never went out' : e.delivered || (e.preview ? 'A preview' : e.status === 'Delivered' ? 'Sent' : e.status)}</span>
          {e.pages ? <span>{plural(e.pages, 'page')}</span> : e.pieces > 0 && <span>{plural(e.pieces, 'piece')}</span>}
          {!e.pdf && isOut(e) && <span>No PDF</span>}
        </>
      }
      aside={e.date ? shortDate(e.date) : 'No day'}
      late={late}
      title={day(e.date, today) || undefined}
      onOpen={() => openEdition(e.path)}
      menu={() => [
        { label: 'Open it', icon: 'newspaper', run: () => openEdition(e.path) },
        { label: 'Open the PDF', icon: 'pdf', disabled: !e.pdf, run: () => A.openPath(e.pdf, { where: 'tab' }) },
        { label: 'Open its note', icon: 'notes', run: () => A.openPath(e.path, { where: 'tab' }) },
        { separator: true },
        { label: 'Save a copy of the PDF', icon: 'download', run: () => void window.nv.pub.exportPdf(e.path).then((f) => f && act(async () => f, `Saved to ${f}.`), showError) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(e.path) },
      ]}
    />
  );
}

function Hits({ hits, q }: { hits: SearchHit[]; q: string }) {
  if (!hits.length) return <None title={`Nothing matches “${q}”`}>Search looks in every piece, every puzzle’s answers and clues, and the words of every PDF.</None>;
  return (
    <Rows name="Found">
      {hits.map((h, i) => (
        <Row
          key={i}
          name={h.headline}
          say={h.snippet}
          facts={<><span>{h.kind === 'edition' ? 'Edition' : kindInfo(h.kind)?.name ?? 'Piece'}</span><span>{h.editionLabel}</span></>}
          aside={h.date ? shortDate(h.date) : undefined}
          onOpen={(e) => (h.item ? A.openPath(h.item, { where: A.whereOf(e) }) : h.edition && openEdition(h.edition))}
        />
      ))}
    </Rows>
  );
}

