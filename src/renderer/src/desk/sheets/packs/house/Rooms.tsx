// The house room by room: the appliances in each, and what is late or coming up there.

import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Btn } from '../../../kit/parts';
import { setField } from '../ph';
import { RoomCards } from '../rooms';
import { applianceMenu, comesRound, isGone, newAppliance, openAppliance, openRoom, roomsOf, warranty, type HouseView } from './house';
import { applianceIs } from './tables';

export function RoomMap({ m, jobs }: { m: HouseView; jobs: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const kept = m.homes.flatMap((h) => h.rooms);
  return (
    <RoomCards
      of={m.appliances.filter((a) => !isGone(a))}
      rooms={roomsOf(m).filter((r) => r.name).map((r) => {
        const key = r.name.toLowerCase();
        const row = kept.find((x) => x.values.room.trim().toLowerCase() === key);
        const due = jobs ? m.jobs.filter((j) => comesRound(j) && (j.room.trim().toLowerCase() === key || r.things.some((a) => a.path === j.appliancePath))) : [];
        const late = due.filter((j) => j.state === 'Overdue').length;
        return {
          name: r.name,
          under: row?.values.floor,
          words: row?.values.notes,
          open: (e) => openRoom(r.name, A.whereOf(e)),
          foot: <>{due.length > 0 && <span className={late ? 'd-late' : undefined}>{late ? `${plural(late, 'job')} late` : plural(due.length, 'job')}</span>}{canEdit && <Btn kind="quiet" onClick={() => newAppliance(m, r.name)}>Add an appliance</Btn>}</>,
        };
      })}
      as={{
        id: (a) => a.path,
        name: (a) => a.name,
        room: (a) => a.room,
        is: applianceIs,
        words: (a) => (a.status !== 'In use' ? a.status : warranty(a, m.today) || a.kind),
        open: (a, e) => openAppliance(a.path, A.whereOf(e)),
        menu: (a) => applianceMenu(a, m, canEdit),
        put: (a, room) => void setField('house', 'appliance', a.path, 'room', room),
      }}
    />
  );
}
