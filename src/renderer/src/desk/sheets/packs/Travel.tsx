// Trips: the next one as a day-by-day page, then what else is coming and where you have been; every booking and what
// travel costs across them.

import { useMemo } from 'react';
import { travelRecords, travelSectionViews, TRAVEL_EDITABLE } from '../../../../../shared/travel';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule, usePartOn } from '../../../state/modules';
import { useApp } from '../../../state/store';
import { useWork } from '../../../state/workModules';
import { LIST_KEYS, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { placeIn, Reading, RecordTables, useAsTable } from './ph';
import { AllCosts } from './travel/Costs';
import { Bookings, Trips, TripTable } from './travel/lists';
import { TripBody, TripPage } from './travel/Trip';
import { newTrip, openTrip, range, travelOptions, when, type TravelView } from './travel/trips';

const PARTS = [{ id: 'overview', label: 'Next trip' }, { id: 'trips', label: 'All trips' }, { id: 'itinerary', label: 'Itinerary' }, { id: 'expenses', label: 'Expenses' }];
/** Parts that share a page now. */
const AT: Record<string, string> = { trips: 'trips', timeline: 'trips', itinerary: 'itinerary', expenses: 'expenses', forecast: 'expenses' };

export function TravelPack({ tab }: SheetProps) {
  const canEdit = useApp((s) => s.canEdit);
  const forecastOn = usePartOn('travel', 'forecast');
  const { data: m, error, reload } = useWork<TravelView>('travel');
  const place = placeIn(tab);
  const part = AT[place.part] ?? 'overview';
  const [asTable, tableTool] = useAsTable(`travel-${part}`);
  const records = useMemo(() => (m && asTable ? travelRecords(m) : []), [m, asTable]);
  if (!m) return <PackSheet tab={tab} parts={PARTS} here={part}><Reading error={error} again={reload} /></PackSheet>;
  if (place.part === 'trip') {
    const x = m.trips.find((t) => t.path === place.key);
    return x ? <TripPage key={x.path} tab={tab} m={m} x={x} /> : (
      <PackSheet tab={tab} record={{ title: 'Not here any more', from: 'trips' }}>
        <None title="That trip isn’t here any more" act={<Btn onClick={() => openModule('travel', 'trips')}>Every trip</Btn>}>It may have been renamed, moved or deleted.</None>
      </PackSheet>
    );
  }
  const next = m.away[0] ?? m.upcoming.find((x) => x.starts) ?? m.upcoming[0];
  const menu = (): MenuItem[] => [
    { label: 'Reminders and currency', icon: 'settings', disabled: !canEdit, run: () => travelOptions(m) },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  const tables = (section: string) => <RecordTables module="travel" part={section} made={travelSectionViews(section)} records={records} editable={TRAVEL_EDITABLE} people={m.people} open={(r) => r.path && openTrip(r.path)} />;
  const lists = asTable && part !== 'overview';
  return (
    <PackSheet
      tab={tab}
      parts={m.trips.length ? PARTS : []}
      here={part}
      menu={menu}
      ways={part !== 'overview' && m.trips.length > 0 && tableTool}
      keys={!!m.trips.length && !lists && part !== 'expenses' && LIST_KEYS}
      acts={m.trips.length > 0 && <>{part === 'overview' && next && <Btn onClick={(e) => openTrip(next.path, A.whereOf(e))}>Open this trip</Btn>}{canEdit && <Btn kind="main" onClick={() => newTrip(m)}>Plan a trip</Btn>}</>}
      lede={!m.trips.length ? undefined : part === 'overview' ? next ? <>{next.name}{next.starts && `, ${range(next, m.today)}`}. {when(next, m.today)}</> : 'Nothing is planned.' : undefined}
    >
      {!m.trips.length ? (
        <PackStart
          id="travel"
          title="Every trip, day by day"
          line="Flights, stays and plans on their days, the papers that go with them, and what it costs against a budget."
          starters={[
            { title: 'Plan a holiday', line: 'Where, when and the budget. The days fill as you book.', run: () => newTrip(m) },
            { title: 'Plan a work trip', line: 'Tied to its project, with its costs kept apart.', run: () => newTrip(m, { purpose: 'Work' }) },
            { title: 'Plan a family trip', line: 'Everyone’s papers and bookings together.', run: () => newTrip(m, { purpose: 'Family' }) },
            { title: 'Keep a trip you have had', line: 'Where you went and what it cost.', run: () => newTrip(m, { status: 'Done' }) },
          ]}
        />
      ) : lists ? (
        part === 'trips' ? <>{tables('trips')}{tables('timeline')}</> : part === 'expenses' ? <>{tables('expenses')}{forecastOn && tables('forecast')}</> : tables(part)
      ) : part === 'trips' ? <Trips m={m} /> : part === 'itinerary' ? <Bookings m={m} /> : part === 'expenses' ? <AllCosts m={m} forecast={forecastOn} /> : (
        <>
          {next ? <TripBody key={next.path} m={m} x={next} /> : <None title="No trips coming up" act={canEdit && <Btn onClick={() => newTrip(m)}>Plan the next one</Btn>} />}
          <div className="tr-others">
            <TripTable m={m} name="Also coming up" of={[...m.away, ...m.upcoming].filter((x) => x !== next)} />
            <TripTable m={m} name="Past trips" of={m.past} first={6} more={() => openModule('travel', 'trips')} />
          </div>
        </>
      )}
    </PackSheet>
  );
}
