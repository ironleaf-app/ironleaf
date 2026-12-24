// Sites: each place with its rooms, the devices in them and the points to patch; what needs doing comes first.

import { useMemo, useState } from 'react';
import { DEVICE_STATUSES } from '../../../../../shared/work-modules';
import { siteRecords, siteSectionViews, SITE_EDITABLE, type LifeItem } from '../../../../../shared/work-sites';
import { joinNames, plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { usePartOn } from '../../../state/modules';
import { openPersonByName } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Pick, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { Gone, Ledger, place } from './pw/parts';
import { Records, Ways } from './pw/Records';
import { newDevice, newPatch, newSite, newWarranty, openAt, sitesOptions, type SitesView } from './sites/act';
import { DevicePage, SitePage } from './sites/pages';
import { deviceMenu, DeviceTable, PatchTable } from './sites/tables';

export function SitesPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useWork<SitesView>('sites');
  const canEdit = useApp((s) => s.canEdit);
  const patch = usePartOn('sites', 'patch');
  const life = usePartOn('sites', 'lifecycle');
  const records = useMemo(() => (m ? siteRecords(m) : []), [m]);
  const [standing, setStanding] = useState('');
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
  const devices = m.devices.filter((d) => !standing || d.status === standing);
  const count = (s: string) => m.devices.filter((d) => d.status === s).length;
  const soon = life ? m.lifecycle.filter((l) => l.days <= 30) : [];
  return (
    <PackSheet tab={tab} here={here} parts={parts} menu={menu} lede={<Says m={m} patch={patch} life={life} here={here} />} acts={canEdit && <Btn kind="main" onClick={add}>{name}</Btn>}>
      {here === 'overview' ? (
        <>
          <Ways name="Sites" count={m.sites.length} start={at.part === 'sites' ? 0 : -1} made={made} full={full}><SiteTable m={m} patch={patch} /></Ways>
          {patch && m.toPatch.length > 0 && <Part name="To patch" count={m.toPatch.length}><PatchTable of={m.toPatch} m={m} /></Part>}
          {soon.length > 0 && <Part name="Warranties ending" count={soon.length}><LifeTable of={soon} m={m} /></Part>}
        </>
      ) : here === 'inventory' ? (
        <Ways name={standing || 'Devices'} count={devices.length} acts={DEVICE_STATUSES.filter(count).length > 1 && <Pick name="Which devices" menu={() => ['', ...DEVICE_STATUSES.filter(count)].map((s) => ({ label: s || 'All of them', hint: String(s ? count(s) : m.devices.length), checked: s === standing, run: () => setStanding(s) }))}>{standing || 'All of them'}</Pick>} made={made} full={full}>{devices.length ? <DeviceTable of={devices} m={m} /> : <p className="d-said">No devices yet. Each keeps its serial, where it is, whose it is and when its warranty ends.</p>}</Ways>
      ) : here === 'patch' ? (
        <Ways name="Patch points" made={made} full={full}>{m.sites.some((s) => s.patch.length) ? <PatchTable of={[...m.toPatch, ...m.sites.flatMap((s) => s.patch).filter((x) => !x.open)]} m={m} /> : <p className="d-said">No patch points yet. Each outlet with its switch port, ready to save as a CSV for the installer.</p>}</Ways>
      ) : (
        <Ways name="Warranty and end of life" made={made} full={full}>{m.lifecycle.length ? <LifeTable of={m.lifecycle} m={m} /> : <p className="d-said">Nothing ends in the next {plural(m.remindDays, 'day')}.</p>}</Ways>
      )}
    </PackSheet>
  );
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

function SiteTable({ m, patch }: { m: SitesView; patch: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Sites"
      first="Site"
      of={m.sites}
      id={(s) => s.path}
      title={(s) => s.name}
      say={(s) => [s.kind, s.code, s.status !== 'Active' && s.status].filter(Boolean).join(', ')}
      done={(s) => s.status === 'Closed'}
      open={(s) => openAt('site', s.path)}
      menu={(s) => [
        { label: 'New device here', icon: 'computer', disabled: !canEdit, run: () => newDevice(m, { site: s.name }) },
        { label: 'Open its note', icon: 'notes', run: () => A.openPath(s.path, { where: 'tab' }) },
        { separator: true },
        { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(s.path) },
      ]}
      cols={[
        { name: 'Where', wide: true, cell: (s) => s.address },
        { name: 'You deal with', wide: true, cell: (s) => s.contact && <button type="button" className="d-who" onClick={(e) => void openPersonByName(s.contact, A.whereOf(e))}>{s.contact}</button> },
        { name: 'Rooms', n: true, cell: (s) => s.rooms.length || '' },
        { name: 'Devices', n: true, cell: (s) => s.devices || '' },
        ...(patch ? [{ name: 'To patch', n: true, cell: (s: (typeof m.sites)[number]) => s.toPatch || '' }] : []),
      ]}
    />
  );
}

function LifeTable({ of, m }: { of: LifeItem[]; m: SitesView }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Warranty and end of life"
      first="Device"
      of={of}
      id={(l) => `${l.device.path}:${l.what}`}
      title={(l) => l.device.name}
      say={(l) => [l.device.kind, l.device.serial && `serial ${l.device.serial}`].filter(Boolean).join(', ')}
      open={(l) => openAt('device', l.device.path)}
      menu={(l) => deviceMenu(l.device, m, canEdit)}
      cols={[
        { name: 'Site', wide: true, cell: (l) => l.device.site },
        { name: 'What', cell: (l) => <span className={l.days < 0 ? 'd-late' : undefined}>{l.words}</span> },
        { name: '', cell: (l) => canEdit && l.what === 'warranty' && <button type="button" className="d-link" onClick={() => newWarranty(l.device)}>New date</button> },
      ]}
    />
  );
}
