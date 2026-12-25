// Files and pictures: everything kept that isn't a note. Pictures hang as a wall of prints, documents and sound stand as
// a list, and the one chosen lies beside them with what is known about it.

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { BRAND_ROLES, filterAssets, sizeWords, type AssetEntry, type AssetKind, type AssetSort } from '../../../../shared/assets';
import { shortWhen } from '../../../../shared/notes-list';
import { choose, prompt } from '../../components/Dialogs';
import { openMenu, type MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { useAreas } from '../../state/areas';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { assetMenu, deleteAsset, openAsset } from '../../views/assets/actions';
import { insertIntoNote } from '../../views/assets/insert';
import { getAssets, reloadAssets, setAssets, useAssets, type Section } from '../../views/assets/store';
import { Btn, Find, None, Part, Pick, PickOne, Row, Rows, SheetPage, Slip, Wait, useMore } from '../kit/parts';
import { Art, bareName, dragAsset, KINDS, measure } from './assets/Art';
import { Brand } from './assets/Brand';
import { Details } from './assets/Details';
import { Beside, idAt, opens } from './places/parts';
import { many } from './today/say';

const SORTS: { id: AssetSort; words: string }[] = [
  { id: 'recent', words: 'Newest first' },
  { id: 'name', words: 'By name' },
  { id: 'size', words: 'Largest first' },
];
/** Hung on the wall; the rest stand in a list. */
const WALL = new Set<AssetKind>(['image', 'logo', 'icon']);
const files = (n: number, start = false) => `${many(n, start)} ${n === 1 ? 'file' : 'files'}`;
const placeOf = (s: Section): string => (s.kind === 'collection' || s.kind === 'area' ? s.name : s.kind === 'tag' ? `Tagged ${s.tag}` : s.kind === 'attachments' ? 'Pasted into notes' : 'Everywhere');
const inside = (s: Section) => (s.kind === 'collection' ? { collection: s.name } : s.kind === 'tag' ? { tag: s.tag } : s.kind === 'area' ? { area: s.id } : s.kind === 'attachments' ? { where: 'attachments' as const } : {});
const show = (section: Section) => setAssets({ section, selected: null });

/** Copied in, each only once: one already here is offered instead of a second copy. */
async function bringIn(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const { section, kind } = getAssets();
  try {
    const checked = await window.nv.assets.check(paths);
    if (!checked.length) return void toast('Only files can be added here, up to 500 MB each. A folder comes in through Import.');
    const twice = checked.filter((c) => c.duplicateOf);
    let duplicates: 'keep' | 'existing' = 'existing';
    if (twice.length) {
      const answer = await choose(
        twice.length === 1 ? `“${twice[0].name}” is already here` : `${twice.length} of these are already here`,
        [{ id: 'keep', label: 'Keep both' }, { id: 'existing', label: twice.length === 1 ? 'Use the one here' : 'Use the ones here', primary: true }],
        'The same file, by what is in it.',
      );
      if (answer === null) return;
      duplicates = answer === 'keep' ? 'keep' : 'existing';
    }
    const { added, reused } = await window.nv.assets.add(paths, { duplicates, ...(section.kind === 'collection' ? { collection: section.name } : section.kind === 'area' ? { area: section.id } : {}), ...(kind !== 'all' ? { kind } : {}) });
    await reloadAssets();
    if (added[0] ?? reused[0]) setAssets({ selected: added[0] ?? reused[0], query: '' });
    toast(added.length ? `${files(added.length, true)} copied in. The ${added.length === 1 ? 'original stays' : 'originals stay'} where ${added.length === 1 ? 'it was' : 'they were'}.` : 'Already here, so nothing was copied.');
  } catch (err) {
    showError(err);
  }
}
const pickFiles = () => void window.nv.assets.pick().then((p) => bringIn(p ?? []), showError);

function collectionMenu(name: string): MenuItem[] {
  const change = (action: Parameters<typeof window.nv.assets.collections>[0], then: Section) => window.nv.assets.collections(action).then(() => (show(then), reloadAssets()), showError);
  return [
    { label: `Rename ${name}`, icon: 'edit', run: () => void prompt('Rename the collection', { value: name, ok: 'Rename' }).then((to) => void (to && to !== name && change({ kind: 'rename', name, to }, { kind: 'collection', name: to }))) },
    { label: `Take ${name} apart`, icon: 'close', hint: 'The files stay', run: () => void change({ kind: 'remove', name }, { kind: 'all' }) },
  ];
}
const newCollection = () =>
  void prompt('What is the collection called?', { ok: 'Make it', message: 'A collection groups files without moving them. A file can be in several.' }).then(async (name) => {
    if (!name?.trim()) return;
    await window.nv.assets.collections({ kind: 'add', name: name.trim() }).catch(showError);
    await reloadAssets();
    show({ kind: 'collection', name: name.trim() });
  });

function Print({ a, on, reach, menu }: { a: AssetEntry; on: boolean; reach: boolean; menu(): MenuItem[] }) {
  const facts = a.role ? BRAND_ROLES.find((r) => r.id === a.role)!.label : a.attachment ? 'Pasted into a note' : measure(a);
  return (
    <button
      type="button"
      className="pl-print"
      data-id={a.path}
      aria-current={on || undefined}
      tabIndex={reach ? 0 : -1}
      title={a.description || a.name}
      draggable
      onDragStart={(e) => dragAsset(e, a)}
      onClick={(e) => opens(e) && openAsset(a)}
      onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu()))}
    >
      <Art a={a} />
      <b>{bareName(a.name)}</b>
      <small>{facts}</small>
    </button>
  );
}

/** Left and Right go along the wall, Up and Down by its rows. */
function walk(e: KeyboardEvent<HTMLElement>): void {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.pl-print')];
  const wide = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length;
  const at = all.indexOf(document.activeElement as HTMLElement);
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: wide, ArrowUp: -wide, Home: -all.length, End: all.length }[e.key];
  if (!step || at < 0) return;
  const next = all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : at + step];
  e.preventDefault();
  next?.focus();
}

export function AssetsSheet({ tab }: { tab: TabState; focused: boolean }) {
  const { listing, error, section, kind, selected, query, sort } = useAssets((s) => s);
  const canEdit = useApp((s) => s.canEdit);
  const stamp = useApp((s) => `${s.filesRevision}:${s.revision}:${s.settings?.prefs.assetsFolder}:${s.settings?.prefs.attachmentsFolder}`);
  const areas = useAreas()?.areas.filter((a) => !a.hidden) ?? [];
  const find = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [slip, setSlip] = useState<string | null>(null);
  const menuOf = (a: AssetEntry): MenuItem[] => [{ label: 'What is known about it', icon: 'info', run: () => setSlip(a.path) }, ...assetMenu(a)];
  useEffect(() => {
    const t = setTimeout(() => void reloadAssets(), getAssets().listing ? 400 : 0);
    return () => clearTimeout(t);
  }, [stamp]);

  const all = listing?.assets ?? [];
  const here = useMemo(() => filterAssets(all, { ...inside(section), query }, sort), [all, section, query, sort]);
  const parts = useMemo(() => KINDS.map((k) => ({ ...k, of: here.filter((a) => a.kind === k.id) })).filter((k) => k.of.length && (kind === 'all' || kind === k.id)), [here, kind]);
  const shown = parts.flatMap((p) => p.of);
  const chosen = shown.find((a) => a.path === selected) ?? shown[0];
  const [drawn, foot] = useMore(kind === 'all' ? 0 : shown.length, `${kind}${query}${placeOf(section)}`);

  if (section.kind === 'brand') return <Brand tab={tab} listing={listing} onLeave={() => show({ kind: 'all' })} />;

  const some = (list: AssetEntry[], k: AssetKind) => list.slice(0, kind !== 'all' ? drawn : query ? 60 : WALL.has(k) ? 10 : 5);
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const at = all.find((a) => a.path === idAt(e));
    if (e.key === '/') find.current?.focus();
    else if (e.key === 'Delete' && at && canEdit) void deleteAsset(at);
    else if (e.key === 'Enter' && at && (e.ctrlKey || e.metaKey)) void insertIntoNote(at);
    else return;
    e.preventDefault();
  };
  const fromOutside = (e: DragEvent) => canEdit && e.dataTransfer.types.includes('Files') && !e.dataTransfer.types.includes('application/x-nv-paths');
  const places = (): MenuItem[] => [
    { label: 'Everywhere', checked: section.kind === 'all', run: () => show({ kind: 'all' }) },
    { label: 'Pasted into notes', checked: section.kind === 'attachments', run: () => show({ kind: 'attachments' }) },
    ...(listing?.collections.length ? [{ heading: 'Collections' } as const, ...listing.collections.map((name) => ({ label: name, checked: section.kind === 'collection' && section.name === name, run: () => show({ kind: 'collection', name }) }))] : []),
    ...(areas.length ? [{ heading: 'Areas' } as const, ...areas.map((a) => ({ label: a.name, checked: section.kind === 'area' && section.id === a.id, run: () => show({ kind: 'area', id: a.id, name: a.name }) }))] : []),
    ...(listing?.tags.length ? [{ heading: 'Tags' } as const, ...listing.tags.slice(0, 12).map((t) => ({ label: t.tag, hint: String(t.count), checked: section.kind === 'tag' && section.tag === t.tag, run: () => show({ kind: 'tag', tag: t.tag }) }))] : []),
  ];
  const pasted = all.filter((a) => a.attachment).length;
  const addBtn = <Btn kind="main" disabled={!canEdit} onClick={pickFiles}>Add files</Btn>;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Files and pictures"
      lede={all.length ? `${files(all.length, true)}, ${sizeWords(all.reduce((n, a) => n + a.size, 0))} in all${pasted ? `. ${many(pasted, true)} came in with a note` : ''}.` : undefined}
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
          <None title="Pictures, logos, price lists, recordings." act={addBtn}>Drop them here or add them. Each is copied into your notes, and the original stays where it was.</None>
        ) : (
          <Beside name="The file chosen" look={chosen && <Details key={chosen.path} a={chosen} />}>
            <div className="d-bar">
              {all.length > 6 && <Find value={query} onChange={(q) => setAssets({ query: q })} placeholder="Find a file" box={find} onDown={() => document.querySelector<HTMLElement>('.pl-list [data-id]')?.focus()} />}
              <Pick name="Where" menu={places}>{placeOf(section)}</Pick>
              <Pick name="Order" menu={() => SORTS.map((s) => ({ label: s.words, checked: s.id === sort, run: () => setAssets({ sort: s.id }) }))}>{SORTS.find((s) => s.id === sort)?.words ?? 'Newest first'}</Pick>
              <PickOne<AssetKind | 'all'> name="Which files" value={kind} onChange={(k) => setAssets({ kind: k, selected: null })} of={[{ id: 'all', label: 'All' }, ...KINDS.map((k) => ({ id: k.id, label: k.many, count: here.filter((a) => a.kind === k.id).length })).filter((k) => k.count || k.id === kind)]} />
            </div>
            {section.kind === 'area' && <p className="d-said pl-note">Files you add here are kept with {section.name} and are as private as it is.</p>}
            <div onFocus={(e) => { const at = idAt(e); if (at) setAssets({ selected: at }); }}>
              {parts.map((k) => {
                const list = some(k.of, k.id);
                return (
                  <Part key={k.id} name={k.many} count={k.of.length} acts={list.length < k.of.length && kind === 'all' && <Btn kind="quiet" onClick={() => setAssets({ kind: k.id })}>All {k.of.length}</Btn>}>
                    {WALL.has(k.id) ? (
                      <div className="pl-wall" data-small={k.id === 'icon' || undefined} role="group" aria-label={k.many} onKeyDown={walk}>
                        {list.map((a, i) => <Print key={a.path} a={a} on={a === chosen} reach={list.includes(chosen!) ? a === chosen : !i} menu={() => menuOf(a)} />)}
                      </div>
                    ) : (
                      <Rows name={k.many} className="pl-files">
                        {list.map((a) => (
                          <Row key={a.path} data={{ 'data-id': a.path }} on={a === chosen} lead={<Art a={a} />} name={bareName(a.name)} title={a.name} facts={<><span>{sizeWords(a.size)}</span>{a.uses > 0 && <span>In {a.uses} {a.uses === 1 ? 'note' : 'notes'}</span>}</>} aside={shortWhen(a.mtime)} drag={(e) => dragAsset(e, a)} onOpen={(e: MouseEvent) => opens(e) && openAsset(a)} menu={() => menuOf(a)} />
                        ))}
                      </Rows>
                    )}
                  </Part>
                );
              })}
            </div>
            {foot}
            {!shown.length && <None title={query ? `Nothing here is called “${query}”.` : 'Nothing here yet.'}>{query ? 'Names, tags and what each file is are all looked at.' : 'Drop files here to add them.'}</None>}
          </Beside>
        )}
        {over && <p className="pl-letgo">Let go to copy into {section.kind === 'all' || section.kind === 'attachments' ? (listing?.folder ?? 'your files') : placeOf(section)}. The originals stay where they are.</p>}
      </div>
      {slip && all.some((a) => a.path === slip) && (
        <Slip name="What is known about it" onClose={() => setSlip(null)}>
          <div className="d-slip-in pl-look"><Details a={all.find((a) => a.path === slip)!} /></div>
        </Slip>
      )}
    </SheetPage>
  );
}
