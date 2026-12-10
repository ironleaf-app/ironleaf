// House's 8.7 pages (30 Oct 2026): the overview (house.html: rooms, upkeep due, the seasonal starter pack, the home
// card) and an appliance's page (house-appliance.html: manuals, service history, its jobs, what to do when it breaks).
// Every ability the old overview had lives here: rooms and jobs seen and done where shown, warranties watched, starter
// packs added at once, appliances added and deleted to the Bin. The house's tables, the job's page and the record
// views keep the previous layout. One primary button per screen.

import { useMemo } from 'react';
import { APPLIANCE_KINDS, APPLIANCE_STATUSES, HOUSE } from '../../../../../shared/personal-modules';
import { SEASONAL_PACKS, currentSeasonalPack, jobWords, planSeasonalPack, warrantyChecklist, type Appliance, type Job } from '../../../../../shared/house';
import { partOn } from '../../../../../shared/life-modules';
import { Icon } from '../../../components/Icon';
import { openRoomMenu } from '../../../components/Menu';
import { writeLink } from '../../../lib/links';
import * as A from '../../../state/actions';
import { openTour } from '../../../state/moduleFills';
import { openModule, partOfTab, useModules } from '../../../state/modules';
import { toast } from '../../../state/store';
import { useWork, workDid } from '../../../state/workModules';
import type * as W from '../../../state/workspace';
import { dayText } from '../work/WorkShell';
import { addHistory, houseOptions, jobTone, markDone, newAppliance, newHome, newJob, openAppliance, openJob, save, warrantyTone, type HouseView } from '../personal/HousePage';
import { caller, fileName, Inline, keepFiles, money, plural } from '../personal/PersonalParts';
import { PackReadState, AskFloat, HomeCard, MoreButton, PackHead, PackPage, PageProps, RowsCard, Section, trashRecord, useCanEdit, FULL_DETAILS_LABEL , EDIT_DETAILS_LABEL } from './W3b';
import { RoomTabs } from '../pack87';
import { RoomStart } from '../RoomStart';
import { deleteToBin } from '../../../lib/removeWords';
import { RoomProjects } from '../RoomLinks';

const MOD = 'house';
const call = caller(MOD);
const roomPage = (room: string) => `room:${encodeURIComponent(room)}`;
const roomKey = (room: string) => room.trim().toLowerCase();
const jobTint = (j: Job) => (jobTone(j) === 'bad' ? 'red' : jobTone(j) === 'warn' ? 'amber' : jobTone(j) === 'ok' ? 'green' : 'slate') as 'slate' | 'green' | 'amber' | 'red' | 'blue';
const warrTint = (a: Appliance) => (warrantyTone(a) === 'bad' ? 'red' : warrantyTone(a) === 'warn' ? 'amber' : warrantyTone(a) === 'ok' ? 'green' : 'slate') as 'slate' | 'green' | 'amber' | 'red' | 'blue';
/** A day without its weekday ("4 Feb 2027"): for short pill words. */
const nodow = (iso: string) => dayText(iso).replace(/^\S+ /, '');

function JobRows({ jobs, m, canEdit }: { jobs: Job[]; m: HouseView; canEdit: boolean }) {
  return (
    <>
      {jobs.map((j) => (
        <div key={j.path} className="trow house-job">
          <div className="house-job-copy">
            <button type="button" className="text-button house-job-title" onClick={() => openJob(j.path)}>{j.name}</button>
            <span className="meta">{[j.appliance || j.room, jobWords(j, m.today)].filter(Boolean).join(' · ')}</span>
          </div>
          <div className="house-job-actions">
            <span className={`tag ${jobTint(j)}`}>{j.state === 'Overdue' ? 'Overdue' : j.nextDue ? dayText(j.nextDue) : j.state}</span>
            {j.state !== 'Paused' && j.state !== 'Done' && canEdit && <button type="button" className="btn quiet" onClick={() => markDone(j, m, true)} title="Done today: its next day moves on">Done</button>}
            {canEdit && <button type="button" className="btn quiet" aria-label={`Delete ${j.name} to the Bin`} title="Delete to the Bin" onClick={() => void trashRecord(j.path)}>Delete</button>}
          </div>
        </div>
      ))}
    </>
  );
}

export function HouseOverview({ tab }: { tab: W.TabState }) {
  void tab;
  const canEdit = useCanEdit();
  const modules = useModules();
  const maintOn = partOn(modules, MOD, 'maintenance');
  const warrOn = partOn(modules, MOD, 'warranties');
  const { data: m, error } = useWork<HouseView>(MOD);
  const rooms = useMemo(() => {
    const counts = new Map<string, { name: string; n: number }>();
    for (const home of m?.homes ?? []) {
      for (const { values: { room } } of home.rooms) {
        if (room.trim()) counts.set(roomKey(room), { name: room, n: 0 });
      }
    }
    for (const appliance of m?.appliances ?? []) {
      const key = roomKey(appliance.room);
      const entry = counts.get(key) ?? { name: appliance.room.trim(), n: 0 };
      entry.n++;
      counts.set(key, entry);
    }
    return [...counts.values()];
  }, [m]);
  // First use (3.1 rooms 2): nothing kept yet, so the page opens on its starters instead of empty sections.
  const first = !!m && !m.appliances.length && !rooms.length && !m.jobs.length;
  const manuals = m?.appliances.reduce((n, a) => n + a.manuals.length, 0) ?? 0;
  // The starter card plans first (packs uplift item 8): the current season's pack, with only the jobs not
  // already there. What it lists is what Add all adds; with nothing missing the card goes away.
  const pack = useMemo(() => (m ? currentSeasonalPack(m.today) : SEASONAL_PACKS[0]), [m]);
  const plan = useMemo(() => planSeasonalPack(pack.id, m?.today ?? '2026-11-05', (m?.jobs ?? []).map((j) => j.name)), [m, pack.id]);
  const tints = ['amber', 'slate', 'blue', 'green'] as const;
  const dueJobs = m?.due ?? [];
  const warr = m?.warranties ?? [];
  const soon = warr.filter((a) => a.warrantyState === 'Warranty ends soon');
  // The kept line says only what there is (p15 packs-life, 4 Nov 2026, "empty states that say nothing go"): zero
  // parts drop out, and with nothing kept the fact goes away instead of reading "0 appliances · 0 rooms · 0 manuals".
  const kept = [m?.appliances.length ? plural(m.appliances.length, 'appliance') : '', rooms.length ? plural(rooms.length, 'room') : '', manuals ? plural(manuals, 'manual') : ''].filter((x) => x !== '').join(' · ');
  return (
    <PackPage label="House">
      <PackHead glyph="⌂" tint="slate" title="House" lead="Rooms, appliances, upkeep jobs and warranties for home."
        actions={<>{canEdit && <button type="button" className="btn pri" onClick={() => newAppliance(m)}>+ Add an appliance</button>}<MoreButton label="More for House" onOpen={(el) => openRoomMenu(el, [
          { label: 'New maintenance job…', icon: 'task', disabled: !canEdit, run: () => newJob(m) },
          ...SEASONAL_PACKS.map((p) => ({ label: `Starter pack: ${p.name}`, icon: 'calendar' as const, disabled: !canEdit, run: () => void workDid(call<string>('add-seasonal-pack', p.id)) })),
          { label: m?.homes.length ? 'Add another home' : 'Add your home', icon: 'home', disabled: !canEdit, run: () => newHome() },
          { label: 'The house’s rooms and utilities', icon: 'grid', run: () => openModule(MOD, 'house') },
          { label: 'Every appliance', icon: 'bolt', run: () => openModule(MOD, 'appliances') },
          { label: 'House options…', icon: 'settings', disabled: !canEdit || !m, run: () => m && houseOptions(m.remindDays, m.jobDays) },
          { label: 'Show me around House', icon: 'sparkle', run: () => openTour('house') },
          { separator: true },
          { label: FULL_DETAILS_LABEL, icon: 'history', run: () => openModule(MOD, 'classic') },
        ])} /></>} />
      {/* 3.2: the room's parts as tabs under its header, the same shared strip every room uses. */}
      <RoomTabs module="house" items={HOUSE.sections.map((s) => ({ id: s.id, label: s.label }))} current="overview" />
      {m && <PageProps facts={[...(dueJobs.length || soon.length ? [{ k: 'Upkeep due', v: <>{dueJobs.length ? <span className="pill amber">{plural(dueJobs.length, 'job')}</span> : null}{dueJobs.length && soon.length ? ' ' : null}{soon.length ? <span className="pill red">{plural(soon.length, 'warranty', 'warranties')} ends soon</span> : null}</> }] : []), ...(kept ? [{ k: 'Kept', v: kept }] : [])]} />}
      {first && m && (
        <RoomStart id="house" icon="home" canEdit={canEdit} title="Your home, its appliances and the jobs that come round"
          line="Rooms and utilities, each appliance with its manual and warranty, and upkeep that tells you when it is due."
          starters={[
            { icon: 'home', title: 'Add your home', line: 'Its rooms, utilities and network notes.', run: () => newHome() },
            { icon: 'bolt', title: 'Add an appliance', line: 'Where it is, when you bought it, its warranty.', run: () => newAppliance(m) },
            ...(maintOn ? [{ icon: 'refresh' as const, title: 'Add a job that comes round', line: 'Gutters, smoke alarms, filters: told when due.', run: () => newJob(m) }] : []),
            ...(maintOn && plan.jobs.length ? [{ icon: 'sun' as const, title: `Add the ${pack.name.toLowerCase()} jobs`, line: `${plural(plan.jobs.length, 'job')} in one click: ${plan.jobs.map((j) => j.name).join(', ')}.`, run: () => void workDid(call<string>('add-seasonal-pack', pack.id)) }] : []),
          ]} />
      )}
      {/* The projects that belong to House, both ways (3.1 rooms 2, link audit #35). */}
      {m && !first && <RoomProjects room="house" />}
      {error && <p className="vsub">{error}</p>}
      {!m && !error && <p className="vsub">Reading your home…</p>}
      {m && !first && (
        <Section label="Rooms" action={rooms.length > 0 ? <button type="button" className="btn quiet" onClick={() => openModule(MOD, 'appliances')}>All appliances</button> : undefined}>
          {rooms.length ? (
            <div className="house-rooms">
              {rooms.map((room, i) => (
                <button key={room.name} type="button" className="card house-room" onClick={() => openModule(MOD, roomPage(room.name))}>
                  <span className={`gtile xs ${tints[i % tints.length]}`}><Icon name={room.name ? 'home' : 'bolt'} size={14} /></span>
                  <span className="house-room-label">
                    <strong>{room.name || 'Without a room'}</strong>
                    <span className="meta">{plural(room.n, 'appliance')}</span>
                  </span>
                  <Icon name="chevron" size={14} className="house-room-arrow" />
                </button>
              ))}
            </div>
          ) : (
            <div className="card house-rooms-empty">
              <p className="vsub">Add your home to set up rooms, or enter a room when you add an appliance.</p>
              {canEdit && !m.homes.length && <button type="button" className="btn" onClick={() => newHome()}>Add your home</button>}
              {m.homes.length > 0 && <button type="button" className="btn" onClick={() => openModule(MOD, 'house')}>Open rooms and utilities</button>}
            </div>
          )}
        </Section>
      )}
      {m && maintOn && !first && (
        <Section label="Upkeep due" action={canEdit ? <button type="button" className="btn quiet" onClick={() => newJob(m)}>New job</button> : undefined}>
          {/* Bare when there is nothing but the line (t254); the rows keep their card. */}
          {!dueJobs.length ? (
            <p className="vsub" style={{ padding: '9px 0' }}>Nothing due. Add the jobs that come round to be told when each is due.</p>
          ) : (
          <div className="card" style={{ padding: '6px 20px' }}>
            <JobRows jobs={dueJobs.slice(0, 6)} m={m} canEdit={canEdit} />
          </div>
          )}
        </Section>
      )}
      {m && warrOn && !!warr.length && (
        <Section label="Warranties">
          <div className="card" style={{ padding: '6px 20px' }}>
            {warr.slice(0, 4).map((a) => (
              <div key={a.path} className="trow">
                <button type="button" className="t clip" style={{ background: 'none', border: 0, cursor: 'pointer', font: 'inherit', textAlign: 'left', color: 'var(--text)', fontSize: 15 }} onClick={() => openAppliance(a.path)}>{a.name}</button>
                <span className="meta" style={{ marginLeft: 'auto' }}>{a.warranty ? dayText(a.warranty) : ''}</span>
                <span className={`tag ${warrTint(a)}`}>{a.warrantyState ?? 'No warranty date'}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
      {m && !first && canEdit && plan.jobs.length > 0 && (
        <Section label={`${pack.name} starter pack`}>
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 20px' }}>
            <span className="gtile xs amber">☀</span>
            <div style={{ minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600 }}>{plural(plan.jobs.length, 'job')} ready</div><div className="meta">{plan.jobs.map((j) => j.name).join(', ')}</div></div>
            <button type="button" className="btn" style={{ marginLeft: 'auto', flex: 'none' }} onClick={() => void workDid(call<string>('add-seasonal-pack', pack.id))}>Add all</button>
          </div>
        </Section>
      )}
      {m && !first && <HomeCard pack="House jobs due" glyph="⌂" tint="slate" title={dueJobs.length ? `${plural(dueJobs.length, 'job')} due${warr.length && warr[0].warranty ? ` · ${warr[0].name} warranty ends ${dayText(warr[0].warranty)}` : ''}` : 'Nothing due'} meta={dueJobs.length ? 'click to mark done' : ''} />}
    </PackPage>
  );
}

export function HouseRoom({ room }: { room: string }) {
  const canEdit = useCanEdit();
  const modules = useModules();
  const { data: m, error, reload } = useWork<HouseView>(MOD);
  const title = room || 'Without a room';
  if (!m) return <PackReadState label={title} error={error} reload={reload}>Reading your home…</PackReadState>;
  const key = roomKey(room);
  const appliances = m.appliances.filter((appliance) => roomKey(appliance.room) === key);
  const applianceJobs = new Set(appliances.flatMap((appliance) => appliance.jobs));
  const jobs = room ? m.jobs.filter((job) => roomKey(job.room) === key || applianceJobs.has(job.path)) : [];
  const add = () => newAppliance(m, { room });
  const upkeep = !!room && partOn(modules, MOD, 'maintenance');
  return (
    <PackPage label={title}>
      <PackHead glyph="⌂" tint="slate" title={title} lead={room ? plural(appliances.length, 'appliance') : 'Appliances you haven’t placed in a room yet.'}
        actions={<><button type="button" className="btn" onClick={() => openModule(MOD)}>Back to House</button>{canEdit && <button type="button" className="btn pri" onClick={add}>Add an appliance</button>}</>} />
      <div className={upkeep ? 'house-room-content' : 'house-room-content solo'}>
        <Section label="Appliances">
          <RowsCard empty={!appliances.length} words="No appliances are kept here yet.">
            {appliances.map((appliance) => (
              <button key={appliance.path} type="button" className="trow house-appliance" onClick={() => openAppliance(appliance.path)}>
                <span className="gtile xs slate"><Icon name="bolt" size={14} /></span>
                <span className="house-room-label">
                  <strong>{appliance.name}</strong>
                  <span className="meta">{appliance.kind}</span>
                </span>
                {appliance.warrantyState && partOn(modules, MOD, 'warranties') && <span className={`tag ${warrTint(appliance)}`}>{appliance.warrantyState}</span>}
                <Icon name="chevron" size={14} className="house-room-arrow" />
              </button>
            ))}
          </RowsCard>
        </Section>
        {upkeep && (
          <Section label="Maintenance" action={canEdit ? <button type="button" className="btn quiet" onClick={() => newJob(m, { room })}>New job</button> : undefined}>
            <RowsCard empty={!jobs.length} words="No maintenance jobs for this room."><JobRows jobs={jobs} m={m} canEdit={canEdit} /></RowsCard>
          </Section>
        )}
      </div>
    </PackPage>
  );
}

// ── An appliance's page ──────────────────────────────────────────────────────────────────────────────────────────

export function ApplianceDetail({ path }: { path: string }) {
  const canEdit = useCanEdit();
  const { data: m, error, reload } = useWork<HouseView>(MOD);
  const a = m?.appliances.find((x) => x.path === path);
  if (!m) return <PackReadState label="House" error={error} reload={reload}>Reading your home…</PackReadState>;
  if (!a) return <PackPage label="House"><div className="card" style={{ marginTop: 14 }}><p className="vsub">That appliance isn’t here any more.</p><p style={{ marginTop: 8 }}><button type="button" className="btn" onClick={() => openModule(MOD)}>House</button></p></div></PackPage>;
  const prop = (field: string) => (v: string) => save('appliance', a.path, field, v);
  const jobs = m.jobs.filter((j) => a.jobs.includes(j.path));
  const lastDone = jobs.flatMap((j) => j.done.map((d) => d.date)).filter(Boolean).sort().pop();
  const nextDue = jobs.map((j) => j.nextDue).filter(Boolean).sort()[0];
  const title = [a.make, a.model].filter(Boolean).join(' ');
  const bought = [a.purchased ? dayText(a.purchased) : '', a.supplier ? `from ${a.supplier}` : '', a.price !== null ? money(a.price, m.currency) : ''].filter(Boolean).join(', ');
  const steps = warrantyChecklist(a, m.today);
  const history = [...a.history].sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''));
  const copyLink = () => { void navigator.clipboard.writeText(writeLink(a.path, undefined)).then(() => toast('A link to the appliance is on the clipboard.')); };
  return (
    <PackPage label={a.name}>
      <PackHead glyph="⌂" tint="slate" title={title ? `${a.name}, ${title}` : a.name} lead={[a.room, bought ? `Bought ${bought}` : ''].filter(Boolean).join('. ')} sharePath={a.path}
        actions={<>{canEdit && <button type="button" className="btn" onClick={() => void keepFiles(MOD, a.path, a.name, 'documents')}>Add a manual</button>}</>}
        menu={() => [
          { label: 'Add a service or repair…', icon: 'settings', disabled: !canEdit, run: () => addHistory(a, m.today) },
          { label: 'Add a job for it…', icon: 'task', disabled: !canEdit, run: () => newJob(m, { appliance: a.name, room: a.room }) },
          { label: 'Copy link', icon: 'link', run: copyLink },
          { label: 'Open its note', icon: 'notes', run: () => A.openPath(a.path, { where: 'tab' }) },
          { label: EDIT_DETAILS_LABEL, icon: 'table', run: () => openModule(MOD, `classic:appliance:${encodeURIComponent(a.path)}`) },
          { separator: true },
          { label: deleteToBin('the appliance'), icon: 'trash', danger: true, disabled: !canEdit, run: () => void trashRecord(a.path).then((ok) => ok && openModule(MOD)) },
        ]} />
      <PageProps facts={[
        ...(a.warranty ? [{ k: 'Warranty', v: <span className={`pill ${warrTint(a)}`}>{a.warrantyState === 'Out of warranty' ? `Ended ${nodow(a.warranty)}` : `Until ${nodow(a.warranty)}`}</span> }] : []),
        ...(a.serial ? [{ k: 'Serial', v: a.serial }] : []),
        ...((lastDone || nextDue) ? [{ k: 'Upkeep', v: [lastDone ? `last done ${dayText(lastDone)}` : '', nextDue ? `next due ${dayText(nextDue)}` : ''].filter(Boolean).join(' · ') }] : []),
      ]} />
      <Section label="Manual and receipt" action={canEdit ? <button type="button" className="btn quiet" onClick={() => void keepFiles(MOD, a.path, a.name, 'documents')}>Add</button> : undefined}>
        {/* Bare when there is nothing but the line (t258, the shared RowsCard); the rows keep their card. */}
        <RowsCard empty={!a.files.length} words="Keep its manual, the receipt and the warranty card here, so they are there when it breaks.">
          {a.files.map((f) => (
            <div key={f} className="trow">
              <span className="gtile xs slate">▤</span>
              <button type="button" className="t clip" style={{ background: 'none', border: 0, cursor: 'pointer', font: 'inherit', textAlign: 'left', color: 'var(--text)', fontSize: 15 }} onClick={() => A.openPath(f)}>{fileName(f)}</button>
              <span style={{ marginLeft: 'auto' }}>{canEdit && <button type="button" className="btn quiet" aria-label={`Delete ${fileName(f)} to the Bin`} onClick={() => void trashRecord(f)}>Delete</button>}</span>
            </div>
          ))}
        </RowsCard>
      </Section>
      {!!jobs.length && (
        <Section label="Its jobs" action={canEdit ? <button type="button" className="btn quiet" onClick={() => newJob(m, { appliance: a.name, room: a.room })}>Add a job</button> : undefined}>
          <div className="card" style={{ padding: '6px 20px' }}><JobRows jobs={jobs} m={m} canEdit={canEdit} /></div>
        </Section>
      )}
      {!!history.length && (
        <Section label="Service history" action={canEdit ? <button type="button" className="btn quiet" onClick={() => addHistory(a, m.today)}>Add a service</button> : undefined}>
          <div className="card" style={{ padding: '6px 20px' }}>
            {history.slice(0, 6).map((h) => (
              <div key={h.row} className="trow">
                <span className="t clip">{h.what}</span>
                <span className="meta" style={{ marginLeft: 'auto' }}>{[h.date ? dayText(h.date) : h.dateWords, h.by, h.cost !== null ? money(h.cost, m.currency) : ''].filter(Boolean).join(' · ')}</span>
                {canEdit && <button type="button" className="btn quiet" aria-label={`Take ${h.what} out`} onClick={() => void workDid(call<string>('remove-row', a.path, 'history', h.row, h.what))}>Take out</button>}
              </div>
            ))}
          </div>
        </Section>
      )}
      <Section label="If it breaks down">
        <div className="card">
          <ol style={{ margin: 0, padding: '0 0 0 1.25rem', fontSize: 'var(--fs-body)' }}>
            {(steps.length ? steps : [`Ring ${a.supplier || 'where you bought it'} with the serial above.`, a.warranty ? `Say it is under warranty until ${dayText(a.warranty)}.` : 'Say when you bought it and what is wrong.', 'Keep the job number with this page.']).map((step, i) => (
              <li key={i} style={{ margin: '5px 0' }}>{step}</li>
            ))}
          </ol>
        </div>
      </Section>
      <Section label="Details">
        <div className="card" style={{ padding: '6px 20px' }}>
          <div className="trow"><span className="t">Kind</span><span style={{ marginLeft: 'auto' }}><Inline value={a.kind} label="Kind" kind="choice" options={[...APPLIANCE_KINDS]} canEdit={canEdit} onSave={prop('appliance_kind')} /></span></div>
          <div className="trow"><span className="t">Room</span><span style={{ marginLeft: 'auto' }}><Inline value={a.room} label="Room" canEdit={canEdit} onSave={prop('room')} /></span></div>
          <div className="trow"><span className="t">Make</span><span style={{ marginLeft: 'auto' }}><Inline value={a.make} label="Make" canEdit={canEdit} onSave={prop('make')} /></span></div>
          <div className="trow"><span className="t">Model</span><span style={{ marginLeft: 'auto' }}><Inline value={a.model} label="Model" canEdit={canEdit} onSave={prop('model')} /></span></div>
          <div className="trow"><span className="t">Serial</span><span style={{ marginLeft: 'auto' }}><Inline value={a.serial} label="Serial" canEdit={canEdit} onSave={prop('serial')} /></span></div>
          <div className="trow"><span className="t">Status</span><span style={{ marginLeft: 'auto' }}><Inline value={a.status} label="Status" kind="choice" options={[...APPLIANCE_STATUSES]} canEdit={canEdit} onSave={prop('status')} /></span></div>
          <div className="trow"><span className="t">Warranty ends</span><span style={{ marginLeft: 'auto' }}><Inline value={a.warranty ?? ''} shown={a.warranty ? dayText(a.warranty) : undefined} label="Warranty ends" kind="date" canEdit={canEdit} onSave={prop('warranty')} /></span></div>
        </div>
      </Section>
      <AskFloat scope={a.path} />
    </PackPage>
  );
}

/** House's page switch: the new overview, an appliance's new page, the rest as before. */
export function housePlace(tab: W.TabState): 'overview' | 'appliance' | 'classic' | 'room' | 'rest' {
  const part = partOfTab(tab) ?? 'overview';
  if (part === 'classic' || part.startsWith('classic:')) return 'classic';
  if (part.startsWith('appliance:')) return 'appliance';
  if (part.startsWith('room:')) return 'room';
  if (part === 'overview' || part === '') return 'overview';
  return 'rest';
}
export function roomOfTab(tab: W.TabState): string {
  const value = (partOfTab(tab) ?? '').slice('room:'.length);
  try { return decodeURIComponent(value); } catch { return value; }
}
export const appliancePathOf = (tab: W.TabState): string | null => {
  const part = partOfTab(tab) ?? '';
  if (!part.startsWith('appliance:')) return null;
  // 'appliance:' is 10 long (t258, 13 Nov 2026: slice(11) dropped the path's first letter, so no
  // appliance's page ever opened ("that appliance isn't here any more": found walking the detail).
  try { return decodeURIComponent(part.slice(10)); } catch { return part.slice(10); }
};
export { HOUSE };
