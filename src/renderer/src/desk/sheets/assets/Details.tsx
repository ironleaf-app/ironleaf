// One file beside the list: seen large, what is known about it (each changed where it stands), and where it is used.

import { useEffect, useState } from 'react';
import { BRAND_ROLES, isPicture, isSvg, sizeWords, type AssetDetails, type AssetEntry, type AssetPatch } from '../../../../../shared/assets';
import { whenAgo } from '../../../lib/projectLook';
import { prompt } from '../../../components/Dialogs';
import { readersOf, pickLevel } from '../../../components/LevelPicker';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { fileUrl, isAudio, isPdf, isVideo } from '../../../lib/resolve';
import * as A from '../../../state/actions';
import { levelHere, usePrivacy } from '../../../state/privacy';
import { getState, showError, toast, useApp } from '../../../state/store';
import { levelLabel } from '../../../../../shared/sensitivity';
import { addBrandColour, assetMenu, openAsset } from '../../../views/assets/actions';
import { insertIntoNote, noteTarget } from '../../../views/assets/insert';
import { patchAsset, reloadAssets, setAssets, useAssets } from '../../../views/assets/store';
import { Btn, Pick, PickOne, Tool } from '../../kit/parts';
import { called, Fact, Facts, Labels, Saved } from '../places/parts';
import { Art, bareName, groundOf, KINDS } from './Art';

/** Seen as large as the page allows. A drawing can be laid on paper or on ink. */
function Large({ a }: { a: AssetEntry }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [ground, setGround] = useState(groundOf(a));
  useEffect(() => setGround(groundOf(a)), [a.path, a.role, a.kind]);
  // An SVG is shown made safe (no scripts, nothing fetched), and only ever as a picture.
  useEffect(() => {
    if (!isSvg(a.path)) return;
    let url = '';
    let live = true;
    void window.nv.assets.source(a.path).then((src) => {
      if (live && src && 'svg' in src) setSvg((url = URL.createObjectURL(new Blob([src.svg], { type: 'image/svg+xml' }))));
    }, () => undefined);
    return () => {
      live = false;
      setSvg(null);
      if (url) URL.revokeObjectURL(url);
    };
  }, [a.path, a.mtime]);
  if (isVideo(a.path)) return <video className="pl-large" controls preload="metadata" src={fileUrl(a.path)} />;
  if (isAudio(a.path)) return <audio className="pl-sound" controls preload="metadata" src={fileUrl(a.path)} />;
  if (!isPicture(a.path)) return isPdf(a.path) ? <button type="button" className="pl-firstpage" title="Open it" onClick={() => openAsset(a)}><Art a={a} /></button> : null;
  const src = isSvg(a.path) ? svg : `${fileUrl(a.path)}?v=${Math.round(a.mtime)}`;
  return (
    <figure className="pl-large" data-ground={ground}>
      {src && <img src={src} alt={a.alt ?? ''} onDoubleClick={() => openAsset(a)} />}
      {ground && <PickOne<'ink' | 'paper'> name="Laid on" value={ground} onChange={setGround} of={[{ id: 'paper', label: 'On paper' }, { id: 'ink', label: 'On ink' }]} />}
    </figure>
  );
}

const add = <T,>(list: readonly T[], one: T) => [...list, one];
const without = <T,>(list: readonly T[], one: T) => list.filter((x) => x !== one);

/** `page`: beside the file itself, which already shows it and says its name. */
export function Details({ a: listed, page }: { a: AssetEntry; page?: boolean }) {
  usePrivacy();
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const listing = useAssets((s) => s.listing);
  const [more, setMore] = useState<AssetDetails | null>(null);
  useEffect(() => {
    let live = true;
    void window.nv.assets.details(listed.path).then((d) => live && setMore(d), () => live && setMore(null));
    return () => void (live = false);
  }, [listed, revision]);
  const a: AssetEntry = more?.path === listed.path ? { ...listed, ...more } : listed;

  const save = async (patch: AssetPatch) => {
    try {
      const d = await window.nv.assets.update(a.path, patch);
      setMore(d);
      patchAsset(a.path, { kind: d.kind, description: d.description, alt: d.alt, tags: d.tags, collections: d.collections, role: d.role });
      void reloadAssets();
    } catch (err) {
      showError(err);
    }
  };
  const rename = async (name: string) => {
    const next = name && (await A.renamePath(a.path, `${name}${a.name.slice(bareName(a.name).length)}`));
    if (!next) return;
    setAssets({ selected: next });
    await reloadAssets();
  };
  const labels = (of: 'tags' | 'collections', known: readonly string[]) => (
    <Labels
      of={a[of]}
      empty={of === 'tags' ? 'Add a tag' : 'Put it in one'}
      menu={(l): MenuItem[] => [
        { label: `Everything ${of === 'tags' ? 'tagged' : 'in'} ${l}`, icon: 'search', run: () => setAssets({ kind: 'all', selected: null, section: of === 'tags' ? { kind: 'tag', tag: l } : { kind: 'collection', name: l } }) },
        { label: `Take it ${of === 'tags' ? 'off' : 'out'}`, icon: 'close', disabled: !canEdit, run: () => void save({ [of]: without(a[of], l) }) },
      ]}
      add={canEdit ? () => [
        ...known.filter((l) => !a[of].some((x) => x.toLowerCase() === l.toLowerCase())).slice(0, 14).map((l): MenuItem => ({ label: l, run: () => void save({ [of]: add(a[of], l) }) })),
        { label: of === 'tags' ? 'A new tag' : 'A new collection', icon: 'plus', run: () => void prompt(of === 'tags' ? 'What tag?' : 'What is the collection called?', { ok: 'Add' }).then((l) => void (l?.trim() && save({ [of]: add(a[of], l.trim().replace(/^#+/, '')) }))) },
      ] : undefined}
    />
  );

  const target = noteTarget();
  const level = levelHere(a.path);
  const folder = a.path.slice(0, a.path.lastIndexOf('/'));
  const kind = KINDS.find((k) => k.id === a.kind)!;
  const picture = isPicture(a.path);
  return (
    <>
      {!page && <Large a={a} />}
      {!page && <h2><Saved name="Name" value={bareName(a.name)} disabled={!canEdit} onSave={(v) => void rename(v)} /></h2>}
      <p className="d-facts">
        <span>{(a.name.split('.').pop() ?? '').toLowerCase()}</span>
        <span>{sizeWords(a.size)}</span>
        {!!a.width && !!a.height && <span>{a.width} × {a.height}</span>}
        <span>Changed {whenAgo(a.mtime)}</span>
      </p>
      <div className="pl-acts">
        <Btn disabled={!canEdit} onClick={() => void insertIntoNote(a)}>{target ? `Put in “${called(getState().byPath.get(target.path)?.title ?? A.titleOf(target.path))}”` : 'Put in a note'}</Btn>
        {!page && <Btn kind="quiet" onClick={() => openAsset(a)}>Open</Btn>}
        <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, assetMenu(a))} />
      </div>
      <Facts>
        <Fact name="What it is"><Saved lines name="What it is" value={a.description ?? ''} placeholder={canEdit ? 'And when to use it' : ''} disabled={!canEdit} onSave={(v) => void save({ description: v || null })} /></Fact>
        {picture && <Fact name="What it shows"><Saved name="What it shows, for people who can’t see it" value={a.alt ?? ''} placeholder={canEdit ? 'For people who can’t see it' : ''} disabled={!canEdit} onSave={(v) => void save({ alt: v || null })} /></Fact>}
        <Fact name="Tags">{labels('tags', listing?.tags.map((t) => t.tag) ?? [])}</Fact>
        <Fact name="Collections">{labels('collections', listing?.collections ?? [])}</Fact>
        <Fact name="Kind"><Pick name="Kind" disabled={!canEdit} menu={() => KINDS.map((k) => ({ label: k.one, hint: k.id === a.inferred ? 'By its name' : undefined, checked: k.id === a.kind, run: () => void save({ kind: k.id }) }))}>{kind.one}</Pick></Fact>
        {picture && <Fact name="In the brand kit"><Pick name="In the brand kit" disabled={!canEdit} menu={() => [{ label: 'Not in it', checked: !a.role, run: () => void save({ role: null }) }, ...BRAND_ROLES.map((r) => ({ label: r.label, hint: r.hint, checked: a.role === r.id, run: () => void save({ role: r.id }) }))]}>{BRAND_ROLES.find((r) => r.id === a.role)?.label ?? 'Not in it'}</Pick></Fact>}
        <Fact name="Who may read it">
          <button type="button" className="d-pick" aria-haspopup="menu" disabled={!canEdit} onClick={(e) => pickLevel(e.currentTarget, a.path)}>{levelLabel(level.level)}{level.from === 'folder' && level.folder ? `, as ${level.folder} says` : ''}</button>
          <small>{readersOf(level.level)}{a.protected ? '. You are asked each time it is used' : ''}.</small>
        </Fact>
        {!!a.palette?.length && (
          <Fact name="Colours">
            <span className="pl-inks">
              {a.palette.map((hex) => (
                <button key={hex} type="button" style={{ background: hex }} aria-label={`Colour ${hex}`} title={hex} onClick={(e) => openMenu(e.currentTarget, [
                  { label: `Copy ${hex}`, icon: 'copy', run: () => void navigator.clipboard.writeText(hex).then(() => toast(`${hex} copied.`), showError) },
                  { label: 'Add to the brand kit', icon: 'palette', disabled: !canEdit, run: () => void addBrandColour(hex) },
                ])} />
              ))}
            </span>
          </Fact>
        )}
        <Fact name="Kept in"><button type="button" className="d-link" onClick={() => A.revealInExplorer(a.path)}>{folder.replaceAll('/', ' / ') || 'The top of your notes'}</button></Fact>
        <Fact name="Used in">
          {more?.usedIn.length ? (
            <span className="pl-labels">{more.usedIn.map((u) => <button key={u.path} type="button" className="d-link" onClick={(e) => A.openPath(u.path, { where: A.whereOf(e), reuse: true })}>{called(u.title)}</button>)}</span>
          ) : more ? 'Nothing yet. Drag it into a note to show it there.' : ''}
        </Fact>
      </Facts>
    </>
  );
}
