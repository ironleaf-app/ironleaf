// A pack's sheet: which pack it is, whether it is on, and its page from packs/.

import { lazy, Suspense, type ComponentType } from 'react';
import { moduleInfo, moduleOn } from '../../../../shared/life-modules';
import { openSettings } from '../../state/actions';
import { ModuleFills } from '../../state/moduleFills';
import { moduleOfTab, useModules } from '../../state/modules';
import { RecordFormHost } from '../../views/modules/RecordForm';
import { Btn, None, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { MeetingsSheet } from './Meetings';

const late = <M,>(load: () => Promise<M>, pick: (m: M) => ComponentType<SheetProps>) => lazy(() => load().then((m) => ({ default: pick(m) })));

const PACKS: Record<string, ComponentType<SheetProps>> = {
  meetings: MeetingsSheet,
  health: late(() => import('./packs/Health'), (m) => m.HealthPack),
  family: late(() => import('./packs/Family'), (m) => m.FamilyPack),
  finance: late(() => import('./packs/Finance'), (m) => m.FinancePack),
  documents: late(() => import('./packs/Documents'), (m) => m.DocumentsPack),
  house: late(() => import('./packs/House'), (m) => m.HousePack),
  vehicles: late(() => import('./packs/Vehicles'), (m) => m.VehiclesPack),
  career: late(() => import('./packs/Career'), (m) => m.CareerPack),
  travel: late(() => import('./packs/Travel'), (m) => m.TravelPack),
  weekly: late(() => import('./packs/Weekly'), (m) => m.WeeklyPack),
  sites: late(() => import('./packs/Sites'), (m) => m.SitesPack),
  vendors: late(() => import('./packs/Vendors'), (m) => m.VendorsPack),
  publications: late(() => import('./packs/Publications'), (m) => m.PublicationsPack),
  business: late(() => import('./packs/Business'), (m) => m.BusinessPack),
  systems: late(() => import('./packs/Systems'), (m) => m.SystemsPack),
  goals: late(() => import('./packs/Goals'), (m) => m.GoalsPack),
  lists: late(() => import('./packs/Lists'), (m) => m.ListsPack),
};

export function PackSheet(p: SheetProps) {
  const id = moduleOfTab(p.tab) ?? '';
  const info = moduleInfo(id);
  const on = moduleOn(useModules(), id);
  const Draw = PACKS[id];
  if (!info || !on || !Draw)
    return (
      <SheetPage tab={p.tab} title={info?.name ?? 'Not here'}>
        <None title={info ? `${info.name} is switched off.` : 'This pack isn’t here.'} act={info && <Btn kind="main" onClick={() => openSettings('packs', 'current', info.name)}>Switch it on</Btn>}>{info ? 'Everything it holds is kept, and comes back with it.' : 'It may have been taken out in a later version.'}</None>
      </SheetPage>
    );
  return (
    <ModuleFills.Provider value={{ id, name: info.name, fills: info.fills, example: info.example }}>
      <Suspense fallback={<Wait />}>
        <Draw {...p} />
      </Suspense>
      <RecordFormHost />
    </ModuleFills.Provider>
  );
}
