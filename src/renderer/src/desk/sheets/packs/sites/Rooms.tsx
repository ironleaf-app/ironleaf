// A site's rooms as cards, each with the devices in it and how far its patching has come.

import type { Site } from '../../../../../../shared/work-sites';
import { useApp } from '../../../../state/store';
import { Btn } from '../../../kit/parts';
import { RoomCards } from '../rooms';
import { newDevice, openAt, save, type SitesView } from './act';
import { deviceMenu, Patched, standing } from './tables';

export function RoomMap({ s, m }: { s: Site; m: SitesView }) {
  const canEdit = useApp((x) => x.canEdit);
  return (
    <RoomCards
      of={m.devices.filter((d) => d.sitePath === s.path && d.status !== 'Retired')}
      rooms={s.rooms.map((r) => {
        const points = s.patch.filter((x) => r.name && x.room.toLowerCase() === r.name.toLowerCase());
        return { name: r.name, under: r.floor, words: r.purpose, foot: <>{points.length > 0 && <Patched of={points} />}{canEdit && <Btn kind="quiet" onClick={() => newDevice(m, { site: s.name, room: r.name })}>Add a device</Btn>}</> };
      })}
      as={{
        id: (d) => d.path,
        name: (d) => d.name,
        room: (d) => d.room,
        is: (d) => standing(d.status) ?? 'none',
        words: (d) => [d.status !== 'In use' && d.status, d.assigned].filter(Boolean).join(', ') || d.kind,
        open: (d) => openAt('device', d.path),
        menu: (d) => deviceMenu(d, m, canEdit),
        put: (d, room) => void save({ kind: 'device', path: d.path, field: 'room', value: room }),
      }}
    />
  );
}
