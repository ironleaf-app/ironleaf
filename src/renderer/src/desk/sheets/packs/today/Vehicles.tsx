// Today's line for cars: rego, insurance or a service that is late or close.

import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { useWork } from '../../../../state/workModules';
import { Btn } from '../../../kit/parts';
import { Line } from '../../today/Line';
import { dueIn, listed, lower } from '../ph';
import { dueOn, openCar, settle, type VehiclesView } from '../vehicles/cars';

export function VehiclesLine() {
  const canEdit = useApp((s) => s.canEdit);
  const on = usePartOn('vehicles', 'reminders');
  const { data: m } = useWork<VehiclesView>('vehicles', 'model', [], on);
  if (!m || !on) return null;
  const [d, ...then] = m.due.filter((x) => x.late || (x.days !== null && x.days <= Math.min(m.remindDays, 14)) || (x.kmLeft !== null && x.kmLeft <= 500));
  if (!d) return null;
  return (
    <Line
      say={`${d.vehicle.name}: ${lower(d.label)}${d.late ? '' : ` due ${dueOn(d)}`}`}
      more={then.length > 0 && `Then ${listed(then.map((x) => `${x.vehicle.name}’s ${lower(x.label)}`))}.`}
      late={d.late ? (d.days !== null && d.days < 0 ? dueIn(d.days) : dueOn(d)) : undefined}
      open={() => openCar(d.vehicle.path)}
      acts={canEdit && <Btn kind="quiet" onClick={() => settle(m, d.vehicle, d.what)}>{d.what === 'service' ? 'Service done' : 'Renewed'}</Btn>}
    />
  );
}
