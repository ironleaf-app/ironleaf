// One edition: its day and how it goes out, its sections with how full each is and how far along its pieces are, and the
// real pages beside them, laid out from the same document the PDF is printed from.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { EditionDetail, EditionView, ItemView, PubState } from '../../../../../../main/publications';
import { productionStages, type Assignment, type ProductionStage } from '../../../../../../shared/dashboard-workflows';
import type { LaidOut } from '../../../../../../shared/edition-doc';
import { minutesToRead } from '../../../../../../shared/pack-sums';
import { daysFrom } from '../../../../../../shared/personal-records';
import { EDITION_STATUSES, ITEM_KINDS, kindInfo, shortDate, TEMPLATES, templateOf } from '../../../../../../shared/publications';
import { solveTimeWords } from '../../../../../../shared/puzzles';
import { plural } from '../../../../../../shared/words';
import { confirm } from '../../../../components/Dialogs';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { openModule } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { Run, Steps } from '../../../kit/figures';
import { Facts, LIST_KEYS, PackSheet } from '../../../kit/pack';
import { Btn, Find, None, Part, Pick, Row, Rows, Slip, Tick, Tool, Wait } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { type Kind, useNarrow } from '../narrow';
import { day, dueIn, InPlace, listed, shortDay } from '../ph';
import { act, askWho, counted, editionPdf, isLate, isOut, pagesWords, placed, roundTenth, saveSections, shapeOf, startEdition, todayIso, useEdition, useStages, without, type Cur } from './pub';
import { PieceForm } from './Pieces';
import { PuzzleMaker } from './Puzzles';
import { Filled } from './tables';

const PAGE_PX = (210 / 25.4) * 96;

/** How an edition leaves the house, in words. */
function goesOut(cur: Cur): string {
  const d = cur.pub.delivery;
  const ways = [d.email.length ? `emailed to ${plural(d.email.length, 'person', 'people')}` : '', d.telegram ? 'sent on Telegram' : '', d.print && d.printer ? `printed on ${d.printer}` : ''].filter(Boolean);
  return listed(ways);
}

/** The pages in a frame, scaled to the room there is, and read back as they lay out. The frame is sandboxed and talks
 *  only by messages: a publication's own layout runs as written, so it can never reach the app. */
function Pages({ rel, version, picked, onReport, onPick }: { rel: string; version: string; picked: string; onReport(r: LaidOut): void; onPick(id: string): void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(true);
  const [tall, setTall] = useState(1200);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [pair, setPair] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let live = true;
    setBusy(true);
    window.nv.pub.preview(rel, picked).then(
      (r) => live && setUrl(r.url),
      (e) => {
        if (live) setBusy(false);
        showError(e);
      },
    );
    return () => void (live = false);
    // The frame shows a newly picked piece without being laid out again (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel, version]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const two = pair && width > 760;
  const wide = Math.ceil((two ? PAGE_PX * 2 + 28 : PAGE_PX) + 64);
  const scale = zoom || Math.min(1, (width - 2) / wide);
  const at = useRef(scale);
  at.current = scale;
  useEffect(() => {
    const on = (ev: MessageEvent) => {
      if (ev.source !== frame.current?.contentWindow) return;
      const d = ev.data ?? {};
      if (d.nvEdition) {
        onReport(d.nvEdition as LaidOut);
        setTall(Number(d.height) || 1200);
        setBusy(false);
      } else if (typeof d.nvEditionPick === 'string') onPick(d.nvEditionPick);
      else if (typeof d.nvEditionAt === 'number') box.current?.scrollTo({ top: Math.max(0, d.nvEditionAt * at.current - 40), behavior: 'smooth' });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [onReport, onPick]);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage({ nvEditionShow: picked }, '*');
  }, [picked]);
  const sizes = (): MenuItem[] => [
    { label: 'The width there is', checked: !zoom, run: () => setZoom(0) },
    { label: 'Three quarters', checked: zoom === 0.75, run: () => setZoom(0.75) },
    { label: 'As printed', checked: zoom === 1, run: () => setZoom(1) },
    { separator: true },
    { label: 'Two pages side by side', checked: two, disabled: width <= 760, run: () => setPair(!pair) },
  ];
  return (
    <section className="ph-pages" aria-label="The pages">
      <header>
        <span role="status">{busy ? 'Laying out the pages' : 'The pages as they print'}</span>
        <Pick name="Size" menu={sizes}>{zoom === 1 ? 'As printed' : zoom ? 'Three quarters' : 'Fit'}</Pick>
      </header>
      <div className="ph-pages-box" ref={box}>
        <div style={{ width: wide * scale, height: tall * scale }}>
          {url && <iframe ref={frame} key={url} title="The edition’s pages" src={url} sandbox="allow-scripts" style={{ width: wide, height: tall, transform: `scale(${scale})` }} />}
        </div>
      </div>
    </section>
  );
}

/** What is wrong with a piece as it stands in the edition, in a sentence. */
const wrongWith = (it: ItemView, report: LaidOut | null): string => (report?.cut.includes(it.path) ? 'Too long for one page.' : report?.sections.some((s) => s.overflow.includes(it.path)) ? 'Doesn’t fit in the section’s pages.' : (it.problems[0] ?? ''));

export function EditionPage({ tab, state, cur, e }: { tab: TabState; state: PubState; cur: Cur; e: EditionView }) {
  const { detail, failed } = useEdition(e.path);
  const canEdit = useApp((s) => s.canEdit);
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState<LaidOut | null>(null);
  useEffect(() => setReport(null), [e.path]);
  const today = todayIso();
  const out = isOut(e);
  const who = useStages(e.path);
  const pieces = detail?.sections.flatMap((s) => s.items) ?? [];
  const at = (stage: ProductionStage) => (i: ItemView) => (who[i.path]?.stage ?? 'Draft') === stage;
  const ready = pieces.filter(at('Ready')).length;
  const kinds: Kind<ItemView>[] = [
    { id: 'ready', label: 'ready', draw: <Run part={ready / Math.max(1, pieces.length)} tone="ok" name={`${ready} of ${plural(pieces.length, 'piece')} ready`} />, is: at('Ready') },
    { id: 'review', label: 'being checked', is: at('Review') },
    { id: 'draft', label: 'still drafts', one: 'still a draft', is: at('Draft') },
    { id: 'late', label: 'late', tone: 'late', is: (i) => !at('Ready')(i) && !!who[i.path]?.deadline && who[i.path].deadline < today },
    { id: 'nobody', label: 'with nobody on them', one: 'with nobody on it', is: (i) => !who[i.path]?.owner && pieces.some((x) => who[x.path]?.owner) },
    { id: 'wrong', label: 'with something wrong', tone: 'late', is: (i) => !!wrongWith(i, report) },
  ];
  const { numbers, of, on } = useNarrow(out ? kinds.slice(-1) : kinds, pieces, 'How its pieces stand');
  const set = (patch: Parameters<typeof window.nv.pub.setEdition>[1]) => act(() => window.nv.pub.setEdition(e.path, patch)).then(() => true);
  const during = async (what: string, job: Promise<unknown>) => {
    setBusy(what);
    await job;
    setBusy('');
  };
  const build = async () => {
    // An imported edition's PDF is the one that went out, so a new one is made only when the person says; the old stays.
    if (e.imported && e.pdf && !(await confirm(`Build a new PDF for ${e.label}?`, { message: `${editionPdf(e)} is the one that went out. A new PDF is made from the pieces here and kept beside it.`, ok: 'Build a new PDF' }))) return;
    await during('build', act(() => window.nv.pub.build(e.path), (r) => r.words));
  };
  const send = (how?: string[]) => void during('send', act(() => window.nv.pub.deliver(e.path, how), (w) => w));
  const d = cur.pub.delivery;
  const ways = goesOut(cur);
  const sendMenu = (): MenuItem[] => [
    { label: 'Every way it is set to', icon: 'send', disabled: !ways, run: () => send() },
    { separator: true },
    { label: d.email.length ? `Email to ${listed(d.email)}` : 'Email it', icon: 'mail', disabled: !state.canSend || !d.email.length, run: () => send(['email']) },
    { label: d.printer ? `Print on ${d.printer}` : 'Print it', icon: 'download', disabled: !d.printer, run: () => send(['print']) },
    { separator: true },
    { label: 'Choose how it goes out', icon: 'settings', run: () => openModule('publications', 'settings') },
  ];
  const menu = (): MenuItem[] => [
    { label: 'Open the PDF', icon: 'pdf', disabled: !e.pdf, run: () => A.openPath(e.pdf, { where: 'tab' }) },
    { label: 'Save a copy of the PDF', icon: 'download', run: () => void window.nv.pub.exportPdf(e.path).then((f) => f && toast(`Saved to ${f}.`), showError) },
    { label: 'Start the next edition from this one', icon: 'copy', disabled: !canEdit, run: () => void startEdition(cur, e.path) },
  ];
  const template = templateOf(e.template || cur.pub.template.id);
  return (
    <PackSheet
      tab={tab}
      room="wide"
      record={{ title: e.label, from: 'overview', path: e.path }}
      lede={<EditionSaid e={e} detail={detail} report={report} today={today} />}
      menu={menu}
      top={numbers}
      keys={pieces.length > 0 && LIST_KEYS}
      acts={
        <>
          <Btn disabled={!canEdit || !!busy} aria-haspopup="menu" kind={e.pdf && !out ? 'main' : undefined} onClick={(ev) => openMenu(ev.currentTarget, sendMenu())}>{busy === 'send' ? 'Sending' : 'Send or print'}</Btn>
          <Btn disabled={!canEdit || !!busy} kind={e.pdf ? undefined : 'main'} onClick={() => void build()}>{busy === 'build' ? 'Building the PDF' : e.pdf ? 'Build the PDF again' : 'Build the PDF'}</Btn>
        </>
      }
    >
      <div className="ph-two">
        <Facts
          of={[
            ['Day', <InPlace key="d" name="Day" as="day" value={e.date ?? ''} shown={day(e.date, today)} save={(v) => set({ date: v })} />],
            ['Up to', <InPlace key="s" name="Up to" value={e.status} of={EDITION_STATUSES} save={(v) => set({ status: v })} />],
            ['Layout', <InPlace key="t" name="Layout" value={template.name} of={TEMPLATES.map((t) => t.name)} save={(v) => set({ template: templateOf(v).id })} />],
          ]}
        />
        <Facts
          of={[
            ['PDF', e.pdf ? <button key="p" type="button" className="d-link" onClick={(ev) => A.openPath(e.pdf, { where: A.whereOf(ev) })}>{e.pages ? plural(e.pages, 'page') : editionPdf(e)}</button> : 'Not built yet'],
            e.words ? ['To read', `${counted(e.words, 'word')}, about ${plural(minutesToRead(e.words), 'minute')}`] : null,
            ['Goes out', <button key="g" type="button" className="d-link" onClick={() => openModule('publications', 'settings')}>{ways ? cap(ways) : 'When you send it'}</button>],
            e.delivered ? ['Went out', e.delivered] : null,
          ]}
        />
      </div>
      {failed ? <None title="This edition couldn’t be read just now.">{failed}</None> : detail ? <Builder state={state} cur={cur} detail={detail} report={report} onReport={setReport} who={who} only={on ? new Set(of.map((i) => i.path)) : undefined} /> : <Wait />}
    </PackSheet>
  );
}

/** What an edition is and what is still missing from it, in a sentence or two. */
export function EditionSaid({ e, detail, report, today }: { e: EditionView; detail: EditionDetail | null; report?: LaidOut | null; today: string }) {
  const empty = detail?.sections.filter((s) => !s.items.length && !s.missing.length).map((s) => s.name) ?? [];
  const fits = report?.sections ?? detail?.estimate ?? [];
  const over = fits.filter((s) => s.over).map((s) => `${s.name} runs ${roundTenth(s.used - s.budget)} of a page over`);
  const rest = isOut(e) ? [] : [...(empty.length ? [`${listed(empty)} ${empty.length === 1 ? 'has' : 'have'} nothing in ${empty.length === 1 ? 'it' : 'them'} yet`] : []), ...over];
  return (
    <>
      {e.date ? `For ${day(e.date, today)}` : 'It has no day yet'}
      {!isOut(e) && e.date && <>, <span className={isLate(e, today) ? 'd-late' : undefined}>{dueIn(daysFrom(today, e.date))}</span></>}.{' '}
      {rest.length ? `${rest.join('. ')}.` : detail && !isOut(e) ? `Every section fits its pages${e.pdf ? ', and the PDF is built' : ''}.` : ''}
    </>
  );
}

/** `only`: the pieces a number at the top is showing. */
function Builder({ state, cur, detail, report, onReport, who, only }: { state: PubState; cur: Cur; detail: EditionDetail; report: LaidOut | null; onReport(r: LaidOut): void; who: Record<string, Assignment>; only?: Set<string> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [picked, setPicked] = useState('');
  const [slip, setSlip] = useState<{ what: 'choose' | 'write' | 'puzzle'; section: string } | null>(null);
  const [drag, setDrag] = useState('');
  const [over, setOver] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const { sections, edition } = detail;
  const rel = edition.path;
  const today = todayIso();
  const out = isOut(edition);
  const version = useMemo(() => JSON.stringify([sections.map((s) => [s.name, s.pages, s.items.map((i) => [i.path, i.headline, i.words, i.section])]), edition.template, edition.date, edition.number, cur.pub.style, cur.pub.masthead, cur.pub.motto]), [sections, edition, cur.pub]);
  const onPick = useCallback((id: string) => {
    setPicked(id);
    list.current?.querySelector(`[data-piece="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const pieces = sections.flatMap((s) => s.items);
  const used = new Set(pieces.map((i) => i.path));
  const lastPuzzle = sections.toReversed().find((s) => s.items.some((i) => kindInfo(i.kind)?.puzzle))?.name ?? sections.at(-1)?.name;
  const save = (next: ReturnType<typeof shapeOf>, said?: string) => act(() => window.nv.pub.setEdition(rel, { sections: next }), said);
  const put = (to: string, paths: string[], before?: string, said?: string) => void save(placed(shapeOf(detail), to, paths, before), said);
  const assign = (piece: string, patch: Partial<Assignment>) => act(() => window.nv.pub.assign({ edition: rel, piece, ...patch }));
  const budget = (name: string, pages: number) => void saveSections(cur, cur.pub.sections.map((s) => (s.name === name ? { ...s, pages } : s)), `${name} has ${pagesWords(pages)}, from now on.`);

  const addMenu = (to: string): MenuItem[] => {
    const own = cur.items.filter((i) => !used.has(i.path) && i.section.toLowerCase() === to.toLowerCase()).slice(0, 8);
    return [
      ...(own.length ? [{ heading: `Written for ${to}` }, ...own.map((i) => ({ label: i.headline, run: () => put(to, [i.path], undefined, `Added “${i.headline}” to ${to}.`) })), { separator: true as const }] : []),
      { label: 'Write a new piece', icon: 'pencil', run: () => setSlip({ what: 'write', section: to }) },
      { label: 'Choose from every piece', icon: 'search', disabled: cur.items.every((i) => used.has(i.path)), run: () => setSlip({ what: 'choose', section: to }) },
      ...(state.puzzlesOn ? [{ label: 'Make a puzzle', icon: 'grid' as const, run: () => setSlip({ what: 'puzzle', section: to }) }] : []),
    ];
  };
  const pieceMenu = (it: ItemView, section: string, i: number, all: ItemView[]) => (): MenuItem[] => [
    { label: 'Open it', icon: 'notes', run: () => A.openPath(it.path, { where: 'tab' }) },
    { label: 'Find it on the pages', icon: 'search', run: () => setPicked(it.path) },
    { separator: true },
    { label: 'Up to', submenu: productionStages.map((stage) => ({ label: stage, checked: (who[it.path]?.stage ?? 'Draft') === stage, disabled: !canEdit, run: () => void assign(it.path, { stage }) })) },
    { label: 'Who has it, and by when', icon: 'person', disabled: !canEdit, run: () => askWho(rel, it.path, it.headline, who[it.path]) },
    { separator: true },
    { label: 'Move up', disabled: !canEdit || i === 0, run: () => put(section, [it.path], all[i - 1]?.path) },
    { label: 'Move down', disabled: !canEdit || i === all.length - 1, run: () => put(section, [it.path], all[i + 2]?.path) },
    { label: 'Move to', disabled: !canEdit || sections.length < 2, submenu: sections.filter((x) => x.name !== section).map((x) => ({ label: x.name, run: () => put(x.name, [it.path]) })) },
    { separator: true },
    { label: 'Take it out of this edition', icon: 'close', disabled: !canEdit, run: () => void save(without(shapeOf(detail), it.path), `Took “${it.headline}” out. It stays in Pieces.`) },
  ];
  const drop = (to: string) => (ev: DragEvent) => {
    ev.preventDefault();
    setOver('');
    const before = (ev.target as HTMLElement).closest<HTMLElement>('[data-piece]')?.dataset.piece;
    if (drag && before !== drag) put(to, [drag], before);
    setDrag('');
  };

  return (
    <div className="ph-build">
      <div ref={list}>
        {sections.filter((s) => !only || s.items.some((i) => only.has(i.path))).map((s) => {
          const fit = report?.sections.find((x) => x.name === s.name) ?? detail.estimate.find((x) => x.name === s.name);
          return (
            <div key={s.name} className="ph-drop" data-over={over === s.name || undefined} onDragOver={(ev) => drag && (ev.preventDefault(), setOver(s.name))} onDragLeave={(ev) => !ev.currentTarget.contains(ev.relatedTarget as Node) && setOver('')} onDrop={drop(s.name)}>
              <Part
                name={s.name}
                count={fit && s.items.length > 0 && <Filled fit={fit} name={s.name} />}
                acts={
                  canEdit && (
                    <>
                      <Pick name={`Pages for ${s.name}`} menu={() => [...new Set([0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, s.pages])].sort((a, b) => a - b).map((n) => ({ label: pagesWords(n), checked: n === s.pages, run: () => budget(s.name, n) }))}>{pagesWords(s.pages)}</Pick>
                      <Btn kind="quiet" aria-haspopup="menu" aria-label={`Add to ${s.name}`} onClick={(ev) => openMenu(ev.currentTarget, addMenu(s.name))}>Add</Btn>
                    </>
                  )
                }
              >
                {(s.sources || s.rules) && <p className="d-said ph-rules">{[s.rules, s.sources && `Sources: ${s.sources}`].filter(Boolean).map((x) => x.replace(/[.\s]*$/, '.')).join(' ')}</p>}
                <Rows name={s.name}>
                  {s.items.map((it, i) => {
                    if (only && !only.has(it.path)) return null;
                    const a = who[it.path];
                    const stage = a?.stage ?? 'Draft';
                    const wrong = wrongWith(it, report);
                    const solved = cur.board.recent.find((r) => r.item === it.path);
                    return (
                      <Row
                        key={it.path}
                        data={{ 'data-piece': it.path }}
                        on={picked === it.path}
                        name={it.headline}
                        say={wrong && <span className="d-late">{wrong}</span>}
                        facts={
                          <>
                            <span>{it.lead ? 'The lead story' : it.puzzle ?? it.kindName}</span>
                            {it.source && <span>{it.source}</span>}
                            {it.words > 20 && !it.puzzle && <span>{counted(it.words, 'word')}</span>}
                            {a?.owner && <span>with {a.owner}</span>}
                            {a?.deadline && <span className={!out && stage !== 'Ready' && a.deadline < today ? 'd-late' : undefined}>needed {shortDay(a.deadline, today)}</span>}
                            {solved ? <span>{solved.who} solved it in {solveTimeWords(solved.seconds)}</span> : it.solves > 0 && <span>{plural(it.solves, 'solve')}</span>}
                          </>
                        }
                        aside={!out && <span className="pb-stage"><Steps of={productionStages} at={productionStages.indexOf(stage)} name={`How far along “${it.headline}” is: ${stage}`} onPick={canEdit ? (n) => void assign(it.path, { stage: productionStages[n] }) : undefined} /><small>{stage}</small></span>}
                        onOpen={(ev) => A.openPath(it.path, { where: A.whereOf(ev) })}
                        menu={pieceMenu(it, s.name, i, s.items)}
                        acts={<Tool icon="search" size={15} name="Find it on the pages" onClick={() => setPicked(it.path)} />}
                        drag={canEdit ? (ev) => {
                          ev.dataTransfer.effectAllowed = 'move';
                          ev.dataTransfer.setData('text/plain', it.headline);
                          setDrag(it.path);
                        } : undefined}
                      />
                    );
                  })}
                  {s.name === lastPuzzle && detail.answers && <Row name={`Answers to ${detail.answers.from}`} facts={<><span>Added by itself</span><span>{plural(detail.answers.count, 'puzzle')}</span></>} />}
                </Rows>
                {!s.items.length && !s.missing.length && !(s.name === lastPuzzle && detail.answers) && <p className="d-said">Nothing here yet, so it is left out of the pages.</p>}
                {s.missing.length > 0 && <p className="d-late">{s.missing.length === 1 ? 'A link here doesn’t lead to a piece' : `${s.missing.length} links here don’t lead to a piece`}: {listed(s.missing)}.</p>}
              </Part>
            </div>
          );
        })}
        {edition.delivery.length > 0 && (
          <Part name="Sent">
            <Rows name="Sent">
              {edition.delivery.map((x, i) => <Row key={i} name={`${x.how}${x.to ? ` to ${x.to}` : ''}`} facts={<span>{x.result}</span>} aside={shortDate(x.when) || x.when} />)}
            </Rows>
          </Part>
        )}
      </div>
      <Pages rel={rel} version={version} picked={picked} onReport={onReport} onPick={onPick} />
      {slip?.what === 'choose' && <Chooser cur={cur} to={slip.section} used={used} onClose={() => setSlip(null)} onAdd={(paths) => { put(slip.section, paths, undefined, `Added ${plural(paths.length, 'piece')} to ${slip.section}.`); setSlip(null); }} />}
      {slip?.what === 'write' && <PieceForm cur={cur} section={slip.section} into={edition} onClose={() => setSlip(null)} />}
      {slip?.what === 'puzzle' && <PuzzleMaker cur={cur} section={slip.section} into={edition} onClose={() => setSlip(null)} />}
    </div>
  );
}

function Chooser({ cur, to, used, onClose, onAdd }: { cur: Cur; to: string; used: Set<string>; onClose(): void; onAdd(paths: string[]): void }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const free = cur.items.filter((i) => !used.has(i.path));
  const found = free.filter((i) => (!kind || i.kind === kind) && `${i.headline} ${i.source} ${i.section} ${i.kindName}`.toLowerCase().includes(q.trim().toLowerCase()));
  const own = (i: ItemView) => i.section.toLowerCase() === to.toLowerCase();
  const flip = (path: string) => setChosen((c) => (c.includes(path) ? c.filter((x) => x !== path) : [...c, path]));
  return (
    <Slip wide name={`Add pieces to ${to}`} onClose={onClose}>
      <div className="d-slip-in">
        <h2>Add pieces to {to}</h2>
        <div className="d-bar">
          <Find value={q} onChange={setQ} placeholder="Find a piece" autoFocus />
          <Pick name="Kind" menu={() => [{ label: 'Every kind', checked: !kind, run: () => setKind('') }, ...ITEM_KINDS.filter((k) => free.some((i) => i.kind === k.id)).map((k) => ({ label: k.name, checked: k.id === kind, run: () => setKind(k.id) }))]}>{kindInfo(kind)?.name ?? 'Every kind'}</Pick>
        </div>
        {found.length ? (
          <Rows name="Pieces" className="ph-choose">
            {[...found.filter(own), ...found.filter((i) => !own(i))].map((i) => (
              <Row key={i.path} name={i.headline} facts={<><span>{i.kindName}</span>{i.section && <span>{i.section}</span>}<span>{i.editions.length ? `Ran in ${listed(i.editions.slice(0, 2))}` : 'Not used yet'}</span></>} tick={<Tick on={chosen.includes(i.path)} name={i.headline} onChange={() => flip(i.path)} />} on={chosen.includes(i.path)} onOpen={() => flip(i.path)} />
            ))}
          </Rows>
        ) : <p className="d-said">No piece matches.</p>}
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Cancel</Btn>
          <Btn kind="main" disabled={!chosen.length} onClick={() => onAdd(chosen)}>Add {chosen.length ? plural(chosen.length, 'piece') : 'them'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
