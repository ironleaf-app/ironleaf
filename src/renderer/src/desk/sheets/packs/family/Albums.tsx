// Albums as pictures laid on the sheet: every album, one album's photos, and the photos one person is in. Every photo
// is private to the family, so an assistant needs an OK for each one it uses.

import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { ALBUM_KINDS } from '../../../../../../shared/life-records';
import type { Album, Photo } from '../../../../../../shared/memories';
import { Icon } from '../../../../components/Icon';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { Facts } from '../../../kit/pack';
import { Btn, Find, None, Part, Pick, Wait } from '../../../kit/parts';
import { bared } from '../../../kit/words';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayShort } from '../self/days';
import { useTrip } from '../self/links';
import { Put, PutOne } from '../self/Put';
import { inTurn } from '../self/turns';
import { albumForm, photoForm } from './forms';
import { FamilySheet, type FamilyProps } from './Sheet';
import { did, F, openAlbum, openPhotosOf } from './useFamily';

const call = (name: string, ...args: unknown[]) => inTurn(() => workDid(workCall('memories', name, ...args)));
const short = (iso: string) => dayShort(iso, '');
/** "12 to 15 March 2026", "3 October 2026". */
export const span = (a: Pick<Album, 'date' | 'end'>) => (!a.date ? '' : !a.end || a.end === a.date ? short(a.date) : `${a.date.slice(0, 7) === a.end.slice(0, 7) ? Number(a.date.slice(8)) : short(a.date)} to ${short(a.end)}`);
const counted = (a: Album) => [a.photos.length - a.videos > 0 && `${a.photos.length - a.videos} ${a.photos.length - a.videos === 1 ? 'photo' : 'photos'}`, a.videos > 0 && `${a.videos} ${a.videos === 1 ? 'video' : 'videos'}`].filter(Boolean).join(', ') || 'Empty';

/** Pictures side by side: the arrow keys go along a line and from line to line. */
export function Prints({ size, children }: { size?: 'small' | 'big'; children: ReactNode }) {
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.ps-print > button:first-child')];
    const across = all.filter((b) => b.offsetTop === all[0].offsetTop).length;
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across }[e.key];
    const to = by && all[all.findIndex((b) => b.parentElement!.contains(e.target as Node)) + by];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  return <ul className="ps-prints" data-size={size} onKeyDown={walk}>{children}</ul>;
}

/** A picture on the sheet, with its words under it. */
export function Print({ rel, video, name, children, onOpen, menu }: { rel: string | null; video?: boolean; name: string; children?: ReactNode; onOpen(e: MouseEvent): void; menu?(): MenuItem[] }) {
  const [gone, setGone] = useState(false);
  return (
    <li className="ps-print" onContextMenu={menu && ((e) => (e.preventDefault(), openMenu(e, menu())))}>
      <button type="button" aria-label={`Open ${name}`} onClick={onOpen}>
        {rel && !gone && !video ? <img src={fileUrl(rel)} alt="" loading="lazy" onError={() => setGone(true)} /> : <span><Icon name={video ? 'play' : 'image'} size={22} /></span>}
      </button>
      {bared(children)}
    </li>
  );
}

export const AlbumPrints = ({ of, said }: { of: Album[]; said?(a: Album): string }) => (
  <Prints size="big">
    {of.map((a) => (
      <Print key={a.path} rel={a.cover} name={a.name} onOpen={() => openAlbum(a.path)}>
        <b>{a.name}</b>
        <small>{said?.(a) ?? (span(a) || a.place || a.kind)}</small>
        <small>{counted(a)}</small>
      </Print>
    ))}
  </Prints>
);

const addPhotos = async (a: Album) => {
  const files = await workDid(workCall<string[]>('memories', 'pick-photos', `Photos and videos for ${a.name}`), '');
  if (files?.length) await workDid(workCall('memories', 'keep-photos', a.path, files));
};

function PhotoPrint({ p, people }: { p: Photo; people: string[] }) {
  const canEdit = useApp((s) => s.canEdit);
  const open = (e: MouseEvent) => void A.openPath(p.rel, { where: A.whereOf(e) });
  return (
    <Print
      rel={p.rel}
      video={p.video}
      name={p.caption || p.name}
      onOpen={open}
      menu={() => [
        { label: 'Who is in it, and its caption', icon: 'people', disabled: !canEdit, run: () => photoForm(p, people) },
        { label: 'Make it the album’s cover', icon: 'image', disabled: !canEdit || p.video, run: () => void call('cover', p.album, p.name) },
        { separator: true },
        { label: 'Open beside', icon: 'external', run: () => void A.openPath(p.rel, { where: 'beside' }) },
        { label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(p.rel) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(p.rel) },
      ]}
    >
      <button type="button" className="ps-caption" disabled={!canEdit} data-empty={!p.caption || undefined} onClick={() => photoForm(p, people)}>{p.caption || (canEdit ? 'Add a caption' : p.name)}</button>
      {p.who.length > 0 && <small>{p.who.join(', ')}</small>}
    </Print>
  );
}
const namesIn = (mem: NonNullable<FamilyProps['mem']>) => [...new Set([...mem.peopleNames, ...mem.people.map((p) => p.name)])];

export function AlbumsPage({ tab, state, mem }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const [find, setFind] = useState('');
  const [kind, setKind] = useState('');
  const byPerson = usePartOn('family', 'people');
  if (!mem) return <FamilySheet tab={tab} state={state} here="albums"><Wait name="Reading your albums" /></FamilySheet>;
  const words = find.trim().toLowerCase();
  const shown = mem.albums.filter((a) => (!kind || a.kind === kind) && `${a.name} ${a.place} ${a.people.join(' ')} ${a.photos.map((p) => `${p.caption} ${p.who.join(' ')}`).join(' ')}`.toLowerCase().includes(words));
  const photos = mem.albums.reduce((n, a) => n + a.photos.length, 0);
  const kinds = [...new Set(mem.albums.map((a) => a.kind))];
  const old = state.legacy.length;
  return (
    <FamilySheet tab={tab} state={state} here="albums" lede={mem.albums.length ? `${cap(many(mem.albums.length))} ${mem.albums.length === 1 ? 'album' : 'albums'}, ${photos.toLocaleString('en-AU')} ${photos === 1 ? 'picture' : 'pictures'}. An assistant needs your OK each time it uses one.` : 'The photos and videos of one event, trip, person or year, kept together and private to the family.'} acts={<Btn kind="main" disabled={!canEdit} onClick={() => albumForm(mem)}>New album</Btn>} menu={() => [{ label: 'Show the albums’ folder', icon: 'folder', disabled: !mem.albums.length, run: () => void A.revealInExplorer(mem.folder) }]}>
      {old > 0 && <p className="d-said ps-over">{cap(many(old))} {old === 1 ? 'album is' : 'albums are'} still in Family’s old folders. <button type="button" className="d-link" disabled={!canEdit} onClick={() => void did(F().migrateAlbums())}>Bring {old === 1 ? 'it' : 'them'} in here</button></p>}
      {mem.albums.length > 6 && (
        <div className="d-bar">
          <Find value={find} onChange={setFind} placeholder="A name, a place, a caption" />
          {kinds.length > 1 && <Pick name="Which albums" menu={() => [{ label: 'Every kind', checked: !kind, run: () => setKind('') }, { separator: true }, ...kinds.map((k) => ({ label: k, checked: kind === k, run: () => setKind(k) }))]}>{kind || 'Every kind'}</Pick>}
        </div>
      )}
      {shown.length > 0 ? <AlbumPrints of={shown} /> : <None title={words || kind ? 'None like that' : 'No albums yet'}>{words || kind ? 'Try fewer words, or every kind.' : 'Make one, then add its photos. They are copied beside it.'}</None>}
      {byPerson && mem.people.length > 0 && (
        <Part name="Who is in them" count={mem.people.length}>
          <Prints size="small">
            {mem.people.map((p) => (
              <Print key={p.name} rel={p.photos.find((x) => !x.video)?.rel ?? null} name={`photos of ${p.name}`} onOpen={() => openPhotosOf(p.name)}>
                <b>{p.name}</b>
                <small>{p.photos.length} {p.photos.length === 1 ? 'photo' : 'photos'}</small>
              </Print>
            ))}
          </Prints>
        </Part>
      )}
    </FamilySheet>
  );
}

export function AlbumPage({ tab, state, mem, path }: FamilyProps & { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [find, setFind] = useState('');
  const trip = useTrip(path);
  const a = mem?.albums.find((x) => x.path === path);
  if (!mem || !a) return <FamilySheet tab={tab} state={state} record={{ title: mem ? 'It isn’t here any more' : 'Album', from: 'albums' }}>{mem ? <None title="The album is gone">It may have been moved, or deleted.</None> : <Wait name="Reading the album" />}</FamilySheet>;
  const people = namesIn(mem);
  const inIt = [...new Set(a.photos.flatMap((p) => p.who))];
  const words = find.trim().toLowerCase().split(/\s+/);
  const shown = a.photos.filter((p) => words.every((w) => `${p.name} ${p.caption} ${p.who.join(' ')}`.toLowerCase().includes(w)));
  const set = (field: string) => (value: string) => void call('set-field', { kind: 'album', path, field, value });
  return (
    <FamilySheet
      tab={tab}
      state={state}
      record={{ title: a.name, from: 'albums', path }}
      lede={a.photos.length ? `${counted(a)}${inIt.length ? `, with ${inIt.slice(0, 4).join(', ')}${inIt.length > 4 ? ` and ${many(inIt.length - 4)} more` : ''}` : ''}.` : 'No photos in it yet.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => void addPhotos(a)}>Add photos</Btn>}
      menu={() => [{ label: 'Show in its folder', icon: 'folder', run: () => void A.revealInExplorer(path) }]}
    >
      {a.photos.length > 12 && <div className="d-bar"><Find value={find} onChange={setFind} placeholder="A name or a word in a caption" /></div>}
      {shown.length > 0 ? <Prints>{shown.map((p) => <PhotoPrint key={p.rel} p={p} people={people} />)}</Prints> : <None title={a.photos.length ? 'None like that' : 'Nothing in it yet'}>{a.photos.length ? 'Try fewer words.' : 'Add its photos and videos: they are copied beside the album and stay private to the family.'}</None>}
      {a.missing.length > 0 && <p className="ps-warn">{a.missing.length === 1 ? 'A photo named in the album isn’t beside it any more' : `${cap(many(a.missing.length))} photos named in the album aren’t beside it any more`}: {a.missing.slice(0, 4).join(', ')}.</p>}
      <Part name="About it">
        <Facts
          of={[
            ['Kind', <PutOne name="Kind" value={a.kind} of={ALBUM_KINDS} onSave={set('album_kind')} />],
            ['Day', <Put name="Day" kind="date" value={a.date ?? ''} shown={span(a)} onSave={set('date')} />],
            ['Place', <Put name="Place" value={a.place} onSave={set('place')} />],
            ['Who was there', <Put name="Who was there" value={a.people.join(', ')} onSave={set('people')} />],
            (trip.trip || trip.trips.length > 0) && ['Its trip', <>{trip.trip && <><button type="button" className="d-link" onClick={trip.open}>{trip.trip.title}</button>{'  '}</>}<PutOne name="Its trip" value="" add={trip.trip ? 'Change' : 'Choose'} of={trip.trips.map((t) => ({ id: t.path, label: t.title }))} onSave={trip.choose} /></>],
          ]}
        />
      </Part>
    </FamilySheet>
  );
}

export function PhotosOfPage({ tab, state, mem, name }: FamilyProps & { name: string }) {
  if (!mem) return <FamilySheet tab={tab} state={state} record={{ title: name, from: 'albums' }}><Wait name="Reading your albums" /></FamilySheet>;
  const p = mem.people.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const albums = p?.albums.flatMap((path) => mem.albums.filter((a) => a.path === path)) ?? [];
  return (
    <FamilySheet tab={tab} state={state} record={{ title: `Photos of ${name}`, from: 'albums' }} lede={p?.photos.length ? `${p.photos.length} in ${many(albums.length)} ${albums.length === 1 ? 'album' : 'albums'}.` : undefined}>
      {albums.map((a) => {
        const photos = p!.photos.filter((x) => x.album === a.path);
        return (
          <Part key={a.path} name={a.name} count={photos.length} acts={<Btn kind="quiet" onClick={() => openAlbum(a.path)}>Open the album</Btn>}>
            {photos.length ? <Prints>{photos.map((x) => <PhotoPrint key={x.rel} p={x} people={namesIn(mem)} />)}</Prints> : <p className="d-said">{name} was there. No photo says so yet.</p>}
          </Part>
        );
      })}
      {!albums.length && <None title={`No photos of ${name} yet`}>Say who is in a photo, on its album’s page, and it is kept here too.</None>}
    </FamilySheet>
  );
}
