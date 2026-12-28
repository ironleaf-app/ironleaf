// Sites: each place with its rooms, the devices in them and the points to patch; what needs doing comes first.

import { useMemo } from 'react';
import { siteRecords, siteSectionViews, SITE_EDITABLE, type LifeItem, type PatchPoint } from '../../../../../shared/work-sites';
import { joinNames, plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { type OnLine } from '../../kit/figures';
import { LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { DayLine } from './dayline';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { useNarrow } from './narrow';
import { Gone, place } from './pw/parts';
import { Records, Ways } from './pw/Records';
import { newDevice, newPatch, newSite, openAt, sitesOptions, type SitesView } from './sites/act';
import { DevicePage, SitePage } from './sites/pages';
import { DEVICES, DeviceTable, LifeTable, LIVES, PATCHES, PatchTable, SITES, SiteTable } from './sites/tables';

export function SitesPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<SitesView>('sites');
  const canEdit = useApp((s) => s.canEdit);
  const patch = usePartOn('sites', 'patch');
  const life = usePartOn('sites', 'lifecycle');
  const records = useMemo(() => (m ? siteRecords(m) : []), [m]);
  const narrowSites = useNarrow(m ? SITES(m, patch, life) : [], m?.sites ?? []);
  const narrowDevices = useNarrow(DEVICES, (m?.devices ?? []).toSorted((a, b) => Number(a.status === 'Retired') - Number(b.status === 'Retired')));
  const narrowPatch = useNarrow(PATCHES, m ? [...m.toPatch, ...m.sites.flatMap((s) => s.patch).filter((x) => !x.open)] : []);
  const narrowLives = useNarrow(LIVES, m?.lifecycle ?? []);
  const at = place(tab);
  const parts = [{ id: 'overview', label: 'Sites', count: m?.sites.length || undefined }, { id: 'inventory', label: 'Inventory', count: m?.devices.length || undefined }, patch && { id: 'patch', label: 'Patch schedule', count: m?.toPatch.length || undefined }, life && { id: 'lifecycle', label: 'Warranty and end of life', count: m?.lifecycle.length || undefined }].filter((x) => !!x);
  const here = parts.some((p) => p.id === at.part) ? at.part : 'overview';
  if (!m) return <PackSheet tab={tab} parts={at.kind ? [] : parts} here={here}>{error ? <None title="Your sites couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  const site = at.kind === 'site' && m.sites.find((s) => s.path === at.key);
  if (site) return <SitePage key={site.path} tab={tab} m={m} s={site} />;
  const device = at.kind === 'device' && m.devices.find((d) => d.path === at.key);
  if (device) return <DevicePage key={device.path} tab={tab} m={m} d={device} />;
  if (at.kind) return <Gone tab={tab} opening={refreshing} all="All sites" />;

  const menu = (): MenuItem[] => [
    { label: 'New site', icon: 'pin', disabled: !canEdit, run: () => newSite(m) },
    { label: 'New device', icon: 'computer', disabled: !canEdit, run: () => newDevice(m) },
    ...(patch ? [{ label: 'New patch point', icon: 'branch' as const, disabled: !canEdit, run: () => newPatch(null, m) }] : []),
    { separator: true },
    { label: 'When to remind me', icon: 'settings', disabled: !canEdit, run: () => sitesOptions(m.remindDays) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (here === 'overview' && !m.sites.length && !m.devices.length)
    return (
      <PackSheet tab={tab} parts={parts} menu={menu}>
        <PackStart
          id="sites"
          title="Your sites and what is in them, on one register."
          line="Each site’s rooms, patch points, devices and photos together, and each device’s warranty brought up before it ends."
          starters={[
            { title: 'Add a site', line: 'An office, a store or a client’s premises.', run: () => newSite(m) },
            { title: 'Add a device', line: 'Its serial, where it sits and its warranty.', run: () => newDevice(m) },
          ]}
        />
      </PackSheet>
    );
  const made = siteSectionViews(here === 'overview' ? 'sites' : here);
  const full = (i: number) => <Records key={i} pack="sites" views={[{ key: `${here === 'overview' ? 'sites' : here}:${i}`, first: made[i] }]} records={records} editable={(r) => SITE_EDITABLE[r.kind] ?? []} open={(r) => r.path && openAt(r.kind === 'device' ? 'device' : 'site', r.path)} />;
  const [name, add] = here === 'overview' ? ['New site', () => newSite(m)] : here === 'patch' ? ['New patch point', () => newPatch(null, m)] : ['New device', () => newDevice(m)];
  const soon = life ? m.lifecycle.filter((l) => l.days <= 30) : [];
  const later = m.devices.filter((d) => d.status !== 'Retired' && (d.warranty ?? d.eol) && !m.lifecycle.some((l) => l.device === d) && (d.warrantyDays ?? d.eolDays ?? 0) > 0).sort((a, b) => (a.warranty ?? a.eol)!.localeCompare((b.warranty ?? b.eol)!));
  const days = here === 'patch' ? ahead(narrowPatch.of.filter((x) => x.open), []) : here === 'overview' ? ahead(patch ? m.toPatch : [], life ? m.lifecycle : []) : [];
  return (
    <PackSheet
      tab={tab}
      here={here}
      parts={parts}
      menu={menu}
      lede={<Says m={m} patch={patch} life={life} here={here} />}
      acts={canEdit && <Btn kind="main" onClick={add}>{name}</Btn>}
      keys={LIST_KEYS}
      top={
        <>
          {here === 'overview' ? narrowSites.numbers : here === 'inventory' ? narrowDevices.numbers : here === 'patch' ? narrowPatch.numbers : narrowLives.numbers}
          {days.length > 1 && <DayLine name="What is coming up" today={m.today} of={days} onOpen={(id) => (id.startsWith('site:') ? openAt('site', id.slice(5).split('|')[0]) : openAt('device', id.split('|')[0]))} />}
        </>
      }
    >
      {here === 'overview' ? (
        <div>
          <Ways name="Sites" count={narrowSites.of.length} start={at.part === 'sites' ? 0 : undefined} made={made} full={full}><SiteTable of={narrowSites.of} m={m} patch={patch} /></Ways>
          {patch && m.toPatch.length > 0 && <Part name="To patch" count={m.toPatch.length}><PatchTable of={m.toPatch} m={m} /></Part>}
          {soon.length > 0 && <Part name="Warranties ending" count={soon.length}><LifeTable of={soon} m={m} /></Part>}
        </div>
      ) : here === 'inventory' ? (
        <Ways name="Devices" count={narrowDevices.of.length || undefined} made={made} full={full}>{m.devices.length ? <DeviceTable of={narrowDevices.of} m={m} /> : <p className="d-said">No devices yet. Each keeps its serial, where it is, whose it is and when its warranty ends.</p>}</Ways>
      ) : here === 'patch' ? (
        <Ways name="Patch points" made={made} full={full}>{m.sites.some((s) => s.patch.length) ? <PatchTable of={narrowPatch.of} m={m} /> : <p className="d-said">No patch points yet. Each outlet with its switch port, ready to save as a CSV for the installer.</p>}</Ways>
      ) : (
        <div>
          <Ways name="Warranty and end of life" made={made} full={full}>{m.lifecycle.length ? <LifeTable of={narrowLives.of} m={m} /> : <p className="d-said">Nothing ends in the next {plural(m.remindDays, 'day')}.</p>}</Ways>
          {later.length > 0 && !narrowLives.on && <Part name="Later on" count={later.length}><DeviceTable of={later} m={m} /></Part>}
        </div>
      )}
    </PackSheet>
  );
}

/** The days things fall on: the points of one site to patch on a day as one, and each warranty or life that ends. */
function ahead(points: readonly PatchPoint[], lives: readonly LifeItem[]): OnLine[] {
  const by = new Map<string, PatchPoint[]>();
  for (const x of points) if (x.date) by.set(`site:${x.site}|${x.date}`, [...(by.get(`site:${x.site}|${x.date}`) ?? []), x]);
  return [
    ...[...by].map(([id, of]) => ({ id, iso: of[0].date!, name: `Patch ${of.length > 3 ? plural(of.length, 'point') : joinNames(of.map((x) => x.point))}`, is: of[0].days! < 0 ? 'late' as const : 'next' as const })),
    ...lives.map((l) => ({ id: `${l.device.path}|${l.what}`, iso: l.date, name: `${l.device.name}: ${l.what === 'eol' ? 'replace it' : 'warranty'}`, is: l.days < 0 ? 'late' as const : 'next' as const })),
  ];
}

function Says({ m, patch, life, here }: { m: SitesView; patch: boolean; life: boolean; here: string }) {
  const late = patch ? m.toPatch.filter((x) => x.days !== null && x.days < 0) : [];
  const oldest = Math.max(0, ...late.map((x) => -x.days!));
  const next = life ? m.lifecycle.find((l) => l.days >= 0) : undefined;
  const repair = m.devices.filter((d) => d.status === 'In repair').length;
  const spare = m.devices.filter((d) => d.status === 'Spare').length;
  if (here === 'inventory') return <>{m.devices.length ? [`${cap(many(m.devices.filter((d) => d.status === 'In use').length))} in use`, spare && `${many(spare)} spare`, repair && `${many(repair)} in repair`].filter(Boolean).join(', ') + '.' : 'None are kept yet.'}</>;
  return (
    <>
      {here !== 'lifecycle' && late.length > 0 && <span data-tone="late">{late.length === 1 ? `Patch point ${late[0].point} is ${plural(oldest, 'day')} late.` : `${cap(many(late.length))} patch points are ${plural(oldest, 'day')} late, at ${joinNames([...new Set(late.map((x) => x.siteName))])}.`} </span>}
      {here !== 'lifecycle' && !late.length && patch && (m.toPatch.length ? `${cap(many(m.toPatch.length))} to patch. ` : m.sites.some((s) => s.patch.length) ? 'Every patch point is live. ' : '')}
      {here !== 'patch' && (next ? `${next.device.name}: ${next.words.charAt(0).toLowerCase()}${next.words.slice(1)}. ` : life && m.devices.length ? `No warranty ends in the next ${plural(m.remindDays, 'day')}. ` : '')}
      {here === 'overview' && repair > 0 && `${cap(many(repair))} ${repair === 1 ? 'device is' : 'devices are'} in repair.`}
    </>
  );
}
