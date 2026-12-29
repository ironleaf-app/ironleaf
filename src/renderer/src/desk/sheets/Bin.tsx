// Recently deleted: what was taken out in the last 30 days, by anyone, newest first, and how long each has left. What the
// one in hand says is beside the list, to be read before it comes back; nothing goes for good before its days are up
// unless you say so.

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { BinSaid } from '../../../../main/bin';
import { addDays, isoOf } from '../../../../shared/hub';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import { errorMessage } from '../../lib/errors';
import { saidName } from '../../lib/fileNames';
import { renderMarkdown } from '../../lib/markdownRender';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Begin, Lately } from '../kit/Begin';
import { Life, LifeDays, type Sum, Tally } from '../kit/figures';
import { keysFree } from '../kit/keys';
import { Btn, Cell, type Col, Find, Keys, Ledger, None, type Order, Row, SheetPage, Wait, useMore } from '../kit/parts';
import { withoutProps } from './note/changes';
import { Beside, called, idAt, inWords } from './places/parts';
import { many, some } from './today/say';

interface Gone {
  type: string;
  id: string;
  kind: string;
  kindWords?: string;
  title: string;
  detail?: string;
  /** Where in the notes it was. */
  where?: string;
  by?: string;
  why?: string;
  deletedAt: number;
  daysLeft: number;
}
type Kind = 'notes' | 'files' | 'folders' | 'conversations' | 'automations' | 'agents';
const KINDS: Record<Kind, [string, string]> = { notes: ['note', 'notes'], files: ['picture or file', 'pictures and files'], folders: ['folder', 'folders'], conversations: ['conversation', 'conversations'], automations: ['automation', 'automations'], agents: ['agent or skill', 'agents and skills'] };
const kindOf = (g: Gone): Kind => (g.type === 'conversation' ? 'conversations' : ['automation', 'routine'].includes(g.kind) ? 'automations' : ['agent', 'skill'].includes(g.kind) ? 'agents' : g.kind === 'folder' ? 'folders' : g.kind === 'note' ? 'notes' : 'files');
const keyOf = (g: Gone) => `${g.type}:${g.id}`;
/** A file goes by its own name, as it does among the files. */
const nameOf = (g: Gone) => (g.kind === 'file' ? saidName(g.title) : called(g.title)) || g.kindWords || 'Something with no name';
const call = (g: Gone, action: 'read' | 'restore' | 'purge') => window.nv.bin.call(g.type === 'conversation' ? { action, sessionId: g.id } : { action, id: g.id, type: g.type });
const forGood = (g: Gone) => call(g, 'purge').then((r) => r !== false && (r as { forgotten?: boolean } | null)?.forgotten !== false, () => false);
/** Taken out by an assistant or an app, not by hand. */
const forYou = (g: Gone) => !!g.by && g.by !== 'You';
const folderOf = (g: Gone) => g.where?.split('/').slice(0, -1).join(' / ');
/** What it is and where it was, said once each. */
const facts = (g: Gone) => [g.kind !== 'note' && g.kindWords, g.where ? folderOf(g) && `From ${folderOf(g)}` : g.detail !== g.kindWords && g.detail, forYou(g) && `Taken out by ${g.by!.replace(/^The(?= )/, 'the')}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>);
const leftOf = (g: Gone) => (g.daysLeft <= 1 ? 'Last day' : `${g.daysLeft} days left`);
const KEPT = 30;
const SOON = 7;
const COLS = (heading: Col['label']): readonly Col[] => [
  { id: 'name', label: 'What', w: 'minmax(170px, 1fr)', sort: true },
  { id: 'left', label: 'Left', w: '92px', sort: true },
  { id: 'life', label: heading, w: 'minmax(110px, 200px)', from: 'm' },
  { id: 'back', w: '94px', end: true },
];

/** What the one in hand is, and what it says, before it is put back. */
function Said({ of: g, onBack, onRemove }: { of: Gone; onBack(): void; onRemove(): void }) {
  const [said, setSaid] = useState<{ id: string } & BinSaid>();
  useEffect(() => {
    let live = true;
    if (g.type === 'vault') void call(g, 'read').then((r) => live && setSaid({ id: g.id, ...(r as BinSaid | null) }), () => live && setSaid({ id: g.id }));
    return () => void (live = false);
  }, [g]);
  const now = said?.id === g.id ? said : undefined;
  const html = useMemo(() => (now?.text ? renderMarkdown(withoutProps(now.text), { from: g.where ?? '', interactive: false }) : ''), [now, g.where]);
  const day = new Date(g.deletedAt).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <h2>{nameOf(g)}</h2>
      <p className="d-facts">{facts(g)}<span>{g.by === 'You' ? `You took it out on ${day}` : `Taken out on ${day}`}</span></p>
      {g.why && <p className="pl-about">{inWords(g.why)}</p>}
      <div className="pl-acts">
        <Btn kind="main" onClick={onBack}>Put it back</Btn>
        <Btn kind="quiet" onClick={onRemove}>Delete it for good</Btn>
      </div>
      {now?.picture && <figure className="pl-large"><img src={now.picture} alt={nameOf(g)} /></figure>}
      {now?.holds && (now.holds.length ? <><h3 className="bn-holds">{some(now.holds.length, 'note goes', 'notes go', true)} back with it</h3><ul className="pl-names">{now.holds.slice(0, 12).map((n) => <li key={n}>{called(A.titleOf(n))}</li>)}{now.holds.length > 12 && <li>and {now.holds.length - 12} more</li>}</ul></> : <p className="pl-about">There was nothing in it.</p>)}
      {now?.text !== undefined && (html.trim() ? <div className="markdown pl-leafed" data-named inert dangerouslySetInnerHTML={{ __html: html }} /> : <p className="pl-about">There are no words in it.</p>)}
    </>
  );
}

export function BinSheet({ tab }: { tab: TabState; focused: boolean }) {
  const [all, setAll] = useState<Gone[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [only, setOnly] = useState('');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order>({ by: 'left' });
  const [at, setAt] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const v = (await window.nv.bin.call({ action: 'list' })) as { items?: Omit<Gone, 'type' | 'kind'>[]; others?: Gone[] };
      if (mine !== asked.current) return;
      setAll([...(v.items ?? []).map((c) => ({ ...c, type: 'conversation', kind: 'conversation', kindWords: 'Conversation' })), ...(v.others ?? [])].sort((a, b) => b.deletedAt - a.deletedAt));
      setWrong('');
    } catch (err) {
      if (mine === asked.current) (setAll([]), setWrong(errorMessage(err)));
    }
  }, []);
  useEffect(() => {
    void load();
    return window.nv.on.filesChanged(() => void load());
  }, [load]);

  const sums = useMemo((): Sum<string>[] => {
    const kinds = (Object.keys(KINDS) as Kind[]).map((k) => ({ id: k as string, n: all?.filter((g) => kindOf(g) === k).length ?? 0, of: KINDS[k] })).filter((k) => k.n);
    const theirs = all?.filter(forYou).length ?? 0;
    return [
      ...kinds.map((k) => ({ id: k.id, n: k.n, label: k.of[k.n === 1 ? 0 : 1] })),
      ...(theirs ? [{ id: 'theirs', n: theirs, label: 'not taken out by you' }] : []),
      { id: 'soon', n: all?.filter((g) => g.daysLeft <= SOON).length ?? 0, label: 'gone for good in a week', tone: 'soon' as const },
    ];
  }, [all]);
  const by = sums.some((s) => s.id === only && s.n) ? only : '';
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const of = (all ?? []).filter((g) => (!by || (by === 'soon' ? g.daysLeft <= SOON : by === 'theirs' ? forYou(g) : kindOf(g) === by)) && (!words || `${nameOf(g)} ${g.where ?? ''}`.toLowerCase().includes(words)));
    if (order.by === 'name') of.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en-AU', { numeric: true }));
    return order.up ? of.toReversed() : of;
  }, [all, by, query, order]);
  const [most, foot] = useMore(shown.length, `${by}${query}`);
  const chosen = shown.find((g) => keyOf(g) === at) ?? shown[0];

  // What was in hand has gone, so the one now in its place is.
  const goOn = (from: number) =>
    requestAnimationFrame(() => {
      const rows = [...(list.current?.querySelectorAll<HTMLElement>('.d-row-main') ?? [])];
      if (keysFree(list.current)) rows[Math.min(from, rows.length - 1)]?.focus();
    });
  const back = async (g: Gone) => {
    const from = shown.indexOf(g);
    setAll((l) => l?.filter((x) => x !== g) ?? null);
    goOn(from);
    try {
      const r = (await call(g, 'restore')) as { restored?: string; renamed?: boolean; filesLeftBehind?: string; attachmentsLeftBehind?: string } | null;
      const path = r?.restored;
      toast(
        `${r?.renamed && path ? `It is back as “${A.titleOf(path)}”, beside the one already there.` : `“${nameOf(g)}” is back.`}${r?.filesLeftBehind || r?.attachmentsLeftBehind ? ' Some of its files could not be put back and are still kept here.' : ''}`,
        path ? { label: g.kind === 'folder' ? 'Show it' : 'Open', run: () => (g.kind === 'folder' ? A.revealInExplorer(path) : A.openPath(path, { reuse: true })) } : undefined,
      );
    } catch (err) {
      showError(err);
    }
    void load();
  };
  const remove = async (these: Gone[]) => {
    const one = these.length === 1 ? nameOf(these[0]) : '';
    if (!(await confirm(one ? `Delete “${one}” for good?` : `Delete all ${these.length} for good?`, { message: 'There is no way back from this.', ok: 'Delete for good', danger: true }))) return;
    let gone = 0;
    for (const g of these) if (await forGood(g)) gone++;
    await load();
    toast(gone < these.length ? `${plural(these.length - gone, 'thing')} could not be deleted.` : one ? `“${one}” is gone for good.` : `${plural(gone, 'thing')} gone for good.`);
  };

  const today = isoOf(new Date());
  const over = { lo: addDays(today, -KEPT), hi: addDays(today, KEPT) };
  const near = (e: { target: EventTarget }) => setAt((was) => idAt(e) ?? was);
  const onKeyDown = (e: KeyboardEvent) => {
    const g = shown.find((x) => keyOf(x) === idAt(e));
    if (!g || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === 'p') (e.preventDefault(), void back(g));
    else if (e.key === 'Delete') (e.preventDefault(), void remove([g]));
  };
  const first = Math.min(...(all ?? []).map((g) => g.daysLeft));
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Recently deleted"
      lede={all?.length ? `${some(all.length, 'thing is', 'things are', true)} kept here, each for 30 days. ${first <= 1 ? 'The first goes for good tomorrow.' : first < 30 ? `The first goes for good in ${many(first)} days.` : ''}` : undefined}
      menu={() => [
        { label: 'Earlier versions of notes', icon: 'history', run: () => A.openVersions() },
        { separator: true },
        { label: 'Delete them all for good', icon: 'trash', danger: true, disabled: !all?.length, run: () => void remove(all ?? []) },
      ]}
    >
      {!all ? (
        <Wait name="Looking" />
      ) : wrong ? (
        <None title="What was deleted can’t be shown just now." act={<Btn onClick={() => void load()}>Try again</Btn>}>{wrong}</None>
      ) : !all.length ? (
        <Begin title="Nothing has been deleted lately." act={<Btn onClick={() => A.openVersions()}>Earlier versions</Btn>} say="What you delete waits here for 30 days, so it can come back. Older copies of a note you still have are in Earlier versions.">
          <Lately name="Earlier versions of what you changed last" onOpen={(path, e) => A.openVersions(path, A.whereOf(e))} />
        </Begin>
      ) : (
        <>
          {all.length > 1 && <Tally name="What was deleted" value={by} onChange={(id) => setOnly(by === id ? '' : id)} of={sums} />}
          {all.length > 8 && <div className="d-bar"><Find value={query} onChange={setQuery} placeholder="Find something you deleted" /></div>}
          {!shown.length ? (
            <None title={query.trim() ? `Nothing deleted lately says “${query.trim()}”.` : 'None of those.'} />
          ) : (
            <Beside stay name="What it says" look={chosen && <Said key={keyOf(chosen)} of={chosen} onBack={() => void back(chosen)} onRemove={() => void remove([chosen])} />}>
              <div ref={list} onFocus={near} onKeyDown={onKeyDown}>
                <Ledger name="Recently deleted" cols={COLS(<LifeDays today={today} over={over} />)} order={order} onOrder={setOrder}>
                  {shown.slice(0, most).map((g) => (
                    <Row
                      key={keyOf(g)}
                      data={{ 'data-id': keyOf(g) }}
                      name={nameOf(g)}
                      facts={facts(g)}
                      on={g === chosen}
                      onOpen={() => setAt(keyOf(g))}
                      cells={
                        <>
                          <Cell late={g.daysLeft <= 3}>{leftOf(g)}</Cell>
                          <Cell from="m"><Life from={isoOf(new Date(g.deletedAt))} to={addDays(today, g.daysLeft)} today={today} over={over} tone={g.daysLeft <= 3 ? 'bad' : g.daysLeft <= SOON ? 'warn' : 'none'} name={`${leftOf(g)} of 30`} /></Cell>
                          <Cell end><Btn kind="quiet" onClick={() => void back(g)}>Put back</Btn></Cell>
                        </>
                      }
                      menu={() => [
                        { label: 'Put it back', icon: 'undo', hotkey: 'P', run: () => void back(g) },
                        { label: 'Delete it for good', icon: 'trash', hotkey: 'Delete', danger: true, run: () => void remove([g]) },
                      ]}
                    />
                  ))}
                </Ledger>
                {foot}
                <Keys of={[['↑ ↓', 'read the next'], ['P', 'put it back'], ['Delete', 'delete it for good']]} />
              </div>
            </Beside>
          )}
        </>
      )}
    </SheetPage>
  );
}
