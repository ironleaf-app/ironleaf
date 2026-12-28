// Files and pictures: everything kept that isn't a note. How many there are of each sort and the room they take, then the
// files themselves, hung as a wall that fills the sheet or as a list in order, and beside them what is known about one.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { filterAssets, sizeWords, type AssetEntry, type AssetKind, type AssetSort } from '../../../../shared/assets';
import { byMonth, inKits, isLoose, roomOf, sortOf } from '../../../../shared/file-sums';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { useAreas } from '../../state/areas';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { assetMenu, deleteAsset, openAsset } from '../../views/assets/actions';
import { insertIntoNote } from '../../views/assets/insert';
import { getAssets, reloadAssets, setAssets, useAssets, type Section } from '../../views/assets/store';
import { Begin, Lately } from '../kit/Begin';
import { Ways } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, Slip, Tool, useMore, Wait, Word } from '../kit/parts';
import { KINDS } from './assets/Art';
import { Brand } from './assets/Brand';
import { bringIn, collectionMenu, files, newCollection, pickFiles, show } from './assets/bring';
import { Details } from './assets/Details';
import { inOrder, Kept } from './assets/Kept';
import { type Only, Sums, wordsOf } from './assets/Sums';
import { type FileGroup, type Held, HIGH, hold, Wall } from './assets/Wall';
import { Beside, idAt } from './places/parts';
import { many } from './today/say';
import { keep, kept } from './view/book';

const SORTS: { id: AssetSort; words: string }[] = [
  { id: 'recent', words: 'Newest first' },
  { id: 'name', words: 'By name' },
  { id: 'size', words: 'Largest first' },
];
type Way = 'wall' | 'list';
type By = 'kind' | 'month';
const BYS: Record<By, string> = { kind: 'Kind by kind', month: 'Month by month' };
/** How much of each kind is shown while all of them are: rows of the wall, lines of the list. */
const SOME = { wall: (k: AssetKind) => (k === 'image' ? 3 : 2), list: () => 8 };
const NONE: AssetEntry[] = [];

const placeOf = (s: Section): string => (s.kind === 'collection' || s.kind === 'area' ? s.name : s.kind === 'tag' ? `Tagged ${s.tag}` : s.kind === 'attachments' ? 'Pasted into notes' : 'Everywhere');
const inside = (s: Section) => (s.kind === 'collection' ? { collection: s.name } : s.kind === 'tag' ? { tag: s.tag } : s.kind === 'area' ? { area: s.id } : s.kind === 'attachments' ? { where: 'attachments' as const } : {});

export function AssetsSheet({ tab }: { tab: TabState; focused: boolean }) {
  const { listing, error, section, kind, selected, query, sort } = useAssets((s) => s);
  const canEdit = useApp((s) => s.canEdit);
  const stamp = useApp((s) => `${s.filesRevision}:${s.revision}:${s.settings?.prefs.assetsFolder}:${s.settings?.prefs.attachmentsFolder}`);
  const areas = useAreas()?.areas.filter((a) => !a.hidden) ?? [];
  const page = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const held = useRef<Held | null>(null);
  const [over, setOver] = useState(false);
  const [slip, setSlip] = useState<string | null>(null);
  const [only, setOnly] = useState<Only | null>(null);
  const [way, setWay] = useState<Way>(() => kept('nv-files-way', 'wall'));
  const [by, setBy] = useState<By>(() => kept('nv-files-by', 'kind'));
  const [order, setOrder] = useState<Order | undefined>(() => kept<Order | null>('nv-files-order', null) ?? undefined);
  useEffect(() => {
    const t = setTimeout(() => void reloadAssets(), getAssets().listing ? 400 : 0);
    return () => clearTimeout(t);
  }, [stamp]);
  useEffect(() => setOnly(null), [section]);

  // ── What is shown ──
  const all = listing?.assets ?? NONE;
  const kits = useMemo(() => inKits(listing?.kits ?? []), [listing]);
  const here = useMemo(() => filterAssets(all, inside(section), sort), [all, section, sort]);
  const found = useMemo(() => filterAssets(here, { query, kind }, sort).filter((a) => !only || (only === 'loose' ? isLoose(a, kits) : sortOf(a) === only)), [here, query, kind, sort, only, kits]);
  const inRow = way === 'list' && !!order;
  const some = by === 'kind' && !only && kind === 'all' && !query && !inRow;
  const shown = useMemo(() => (inRow ? inOrder(found, order!) : by === 'month' ? byMonth(found).flatMap((m) => m.of) : KINDS.flatMap((k) => found.filter((a) => a.kind === k.id))), [found, inRow, order, by]);
  const [so, foot] = useMore(some ? 0 : shown.length, `${way}${by}${kind}${only}${query}${placeOf(section)}${order?.by}`);
  const drawn = useMemo(() => (some ? shown : shown.slice(0, Math.max(so, shown.findIndex((a) => a.path === selected) + 1))), [some, shown, so, selected]);
  const groups = useMemo<FileGroup[]>(() => {
    const n = (fits: (a: AssetEntry) => boolean) => found.filter(fits).length;
    if (inRow) return [{ id: 'all', name: 'Files', of: drawn, n: found.length, high: HIGH.image }];
    if (by === 'month') {
      const whole = new Map(byMonth(found).map((m) => [m.id, m.of.length]));
      return byMonth(drawn).map((m) => ({ id: m.id, name: m.label, of: m.of, n: whole.get(m.id)!, high: 190 }));
    }
    return KINDS.map((k) => ({ id: k.id, name: k.many, of: drawn.filter((a) => a.kind === k.id), n: n((a) => a.kind === k.id), high: HIGH[k.id], ...(some ? { most: SOME[way](k.id), all: () => setAssets({ kind: k.id }) } : {}) })).filter((g) => g.of.length);
  }, [drawn, found, inRow, by, some, way]);

  const asked = shown.find((a) => a.path === selected);
  const chosen = way === 'wall' ? asked : (asked ?? shown[0]);
  // One asked for from elsewhere is brought into sight, whatever the page was narrowed to.
  useEffect(() => {
    if (!selected || !listing) return;
    const at = [...(page.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find((x) => x.dataset.id === selected);
    if (at) return void (at.contains(document.activeElement) || at.scrollIntoView({ block: 'nearest' }));
    const it = all.find((a) => a.path === selected);
    if (it) (setOnly(null), setAssets({ kind: it.kind, query: '' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, !!listing]);

  if (section.kind === 'brand') return <Brand tab={tab} listing={listing} onLeave={() => show({ kind: 'all' })} />;

  // ── Choosing one ──
  const roomy = () => !!page.current && getComputedStyle(page.current).getPropertyValue('--look') === '1';
  const choose = (a: AssetEntry) => ((held.current = hold(a.path)), setAssets({ selected: a.path }));
  const putAway = () => ((held.current = hold(selected ?? undefined)), setAssets({ selected: null }));
  const about = (a: AssetEntry) => (roomy() ? choose(a) : setSlip(a.path));
  const menuOf = (a: AssetEntry): MenuItem[] => [{ label: 'What is known about it', icon: 'info', hint: way === 'wall' ? 'Space' : undefined, run: () => about(a) }, ...assetMenu(a)];
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const at = all.find((a) => a.path === idAt(e));
    if (e.key === '/') find.current?.focus();
    else if (e.key === 'Escape' && way === 'wall' && asked) putAway();
    else if (e.key === ' ' && at && (e.target as HTMLElement).matches('.pl-print, .d-row-main')) about(at);
    else if (e.key === 'Delete' && at && canEdit) void deleteAsset(at);
    else if (e.key === 'Enter' && at && (e.ctrlKey || e.metaKey)) void insertIntoNote(at);
    else return;
    e.preventDefault();
  };
  const fromOutside = (e: DragEvent) => canEdit && e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('application/x-nv-paths');

  // ── The page ──
  const spots = (): MenuItem[] => [
    { label: 'Everywhere', checked: section.kind === 'all', run: () => show({ kind: 'all' }) },
    { label: 'Pasted into notes', checked: section.kind === 'attachments', run: () => show({ kind: 'attachments' }) },
    ...(listing?.collections.length ? [{ heading: 'Collections' } as const, ...listing.collections.map((name) => ({ label: name, checked: section.kind === 'collection' && section.name === name, run: () => show({ kind: 'collection', name }) }))] : []),
    ...(areas.length ? [{ heading: 'Areas' } as const, ...areas.map((a) => ({ label: a.name, checked: section.kind === 'area' && section.id === a.id, run: () => show({ kind: 'area', id: a.id, name: a.name }) }))] : []),
    ...(listing?.tags.length ? [{ heading: 'Tags' } as const, ...listing.tags.slice(0, 12).map((t) => ({ label: t.tag, hint: String(t.count), checked: section.kind === 'tag' && section.tag === t.tag, run: () => show({ kind: 'tag', tag: t.tag }) }))] : []),
  ];
  const pickKind = (k: AssetKind | 'all') => (setOnly(null), setAssets({ kind: k, selected: null }));
  const kinds = (): MenuItem[] => [
    { label: 'Every kind', checked: kind === 'all', run: () => pickKind('all') },
    ...KINDS.map((k) => ({ ...k, n: here.filter((a) => a.kind === k.id).length })).filter((k) => k.n || k.id === kind).map((k) => ({ label: k.many, hint: String(k.n), checked: k.id === kind, run: () => pickKind(k.id) })),
  ];
  const group = (next: By) => (setBy(next), setOrder(undefined), keep('nv-files-by', next), keep('nv-files-order', null));
  const everything = () => (setOnly(null), setAssets({ kind: 'all', query: '' }));
  const narrowed = [only && wordsOf(only, found.length), kind !== 'all' && KINDS.find((k) => k.id === kind)!.many.toLowerCase()].filter(Boolean).join(', ');
  const pasted = all.filter((a) => a.attachment).length;
  const addBtn = <Btn kind="main" disabled={!canEdit} onClick={pickFiles}>Add files</Btn>;
  const list = (
    <div onFocus={(e) => { const at = idAt(e); if (at && (way === 'list' || asked)) setAssets({ selected: at }); }}>
      {way === 'wall' ? (
        <Wall groups={groups} chosen={asked} held={held} menu={menuOf} onOpen={openAsset} onChoose={(a) => (roomy() ? choose(a) : openAsset(a))} />
      ) : (
        <Kept groups={groups} chosen={chosen} tags={listing?.tags.map((t) => t.tag) ?? []} order={order} onOrder={(next) => (setOrder(next), keep('nv-files-order', next))} canEdit={canEdit} menu={menuOf} onOpen={openAsset} />
      )}
      {foot}
      {!shown.length && <None title={query ? `Nothing here is called “${query}”.` : narrowed ? 'None of them are all of that.' : 'Nothing here yet.'} act={(query || narrowed) && here.length > 0 && <Btn onClick={everything}>Show them all</Btn>}>{query ? 'Names, tags and what each file is are all looked at.' : !narrowed && 'Drop files here to add them.'}</None>}
    </div>
  );
  return (
    <SheetPage
      tab={tab}
      room="wide"
      className="lb-page"
      title="Files and pictures"
      lede={all.length ? `${files(all.length, true)}, ${sizeWords(roomOf(all))} in all${pasted ? `. ${many(pasted, true)} came in with a note` : ''}.` : undefined}
      acts={<><Btn onClick={() => show({ kind: 'brand' })}>Brand kit</Btn>{all.length > 0 && addBtn}</>}
      menu={() => [
        { label: 'New collection', icon: 'plus', disabled: !canEdit, run: newCollection },
        ...(section.kind === 'collection' && canEdit ? collectionMenu(section.name) : []),
        { separator: true },
        { label: 'Import notes and folders', icon: 'download', run: () => A.openImport() },
        { label: 'Scan a page', icon: 'image', run: () => A.openScanner() },
      ]}
    >
      <div
        ref={page}
        className="pl-drop"
        data-over={over || undefined}
        onKeyDown={onKeyDown}
        onDragOver={(e) => fromOutside(e) && (e.preventDefault(), (e.dataTransfer.dropEffect = 'copy'), setOver(true))}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
        onDrop={(e) => {
          setOver(false);
          if (!fromOutside(e)) return;
          e.preventDefault();
          void bringIn([...e.dataTransfer.files].map((f) => window.nv.files.pathOf(f)).filter(Boolean));
        }}
      >
        {error ? (
          <None title="Your files couldn’t be read." act={<Btn onClick={() => void reloadAssets()}>Try again</Btn>}>{error}</None>
        ) : !listing ? (
          <Wait name="Reading your files" />
        ) : !all.length ? (
          <Begin title="Pictures, logos, price lists, recordings." act={addBtn} say="Drop them here or add them. Each is copied into your notes, and the original stays where it was.">
            <Lately name="Notes you could put one in" />
          </Begin>
        ) : (
          <>
            <Sums of={here} only={only} isLoose={(a) => isLoose(a, kits)} onChange={(next) => (setAssets({ kind: 'all', query: '', selected: null }), setOnly(next))} />
            <div className="d-bar">
              {all.length > 6 && <Find value={query} onChange={(q) => setAssets({ query: q })} placeholder="Find a file" box={find} onDown={() => document.querySelector<HTMLElement>('.pl-list :is(.pl-print, .d-row-main)')?.focus()} />}
              <Pick name="Where" menu={spots}>{placeOf(section)}</Pick>
              <Pick name="Which kind" menu={kinds}>{KINDS.find((k) => k.id === kind)?.many ?? 'Every kind'}</Pick>
              <Pick name="Set out" menu={() => (Object.keys(BYS) as By[]).map((k) => ({ label: BYS[k], checked: by === k && !inRow, run: () => group(k) }))}>{inRow ? 'In one list' : BYS[by]}</Pick>
              {!inRow && <Pick name="Order" menu={() => SORTS.map((s) => ({ label: s.words, checked: s.id === sort, run: () => setAssets({ sort: s.id }) }))}>{SORTS.find((s) => s.id === sort)?.words ?? 'Newest first'}</Pick>}
              <span className="d-gap" />
              <Ways<Way> value={way} onChange={(v) => (setWay(v), keep('nv-files-way', v))} of={[{ id: 'wall', label: 'Pictures', icon: 'grid' }, { id: 'list', label: 'List', icon: 'list' }]} />
            </div>
            {section.kind === 'area' && <p className="d-said pl-note">Files you add here are kept with {section.name} and are as private as it is.</p>}
            {(narrowed || query) && found.length > 0 && <p className="lb-now" role="status">{found.length} of {files(here.length)}{narrowed && `, ${narrowed}`}{query && `, that ${found.length === 1 ? 'says' : 'say'} “${query}”`}. <Word onClick={everything}>Show them all</Word></p>}
            <Beside
              name="The file chosen"
              look={chosen && (
                <>
                  {way === 'wall' && <Tool className="pl-away" icon="close" name="Put it away" onClick={putAway} />}
                  <Details key={chosen.path} a={chosen} />
                </>
              )}
            >
              {list}
            </Beside>
            {shown.length > 0 && <Keys of={[['/', 'find'], [way === 'wall' ? '← → ↑ ↓' : '↑ ↓', 'move'], ['Enter', 'open'], ...(way === 'wall' ? [['Space', 'what is known about it'] as const] : []), ['Ctrl+Enter', 'put it in a note'], ['Delete', 'delete'], ['Right click', 'everything else']]} />}
          </>
        )}
        {over && <p className="pl-letgo">Let go to copy into {section.kind === 'all' || section.kind === 'attachments' ? (listing?.folder ?? 'your files') : placeOf(section)}. The originals stay where they are.</p>}
      </div>
      {slip && all.some((a) => a.path === slip) && (
        <Slip name="What is known about it" onClose={() => setSlip(null)}>
          {/* The keys start on the whole of it, not in its name: one Escape shuts it, and nothing typed renames the file. */}
          <div className="d-slip-in pl-look" tabIndex={-1} ref={(el) => void el?.setAttribute('autofocus', '')}><Details a={all.find((a) => a.path === slip)!} /></div>
        </Slip>
      )}
    </SheetPage>
  );
}
