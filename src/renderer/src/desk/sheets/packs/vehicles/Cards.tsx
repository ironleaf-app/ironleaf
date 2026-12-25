// Every vehicle as a card: what is due on it, how far it is from its next service, what it uses, and its photo.

import type { Vehicle } from '../../../../../../shared/vehicles';
import type { MenuItem } from '../../../../components/Menu';
import { fileUrl } from '../../../../lib/resolve';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Card, Cards } from '../card';
import { State } from '../pw/parts';
import { carMenu, dueOn, duesOf, dueTone, km, openCar, use, type VehiclesView } from './cars';
import { ServiceRun, UseTrail, used } from './parts';

export function CarCards({ m, of, fuel }: { m: VehiclesView; of: readonly Vehicle[]; fuel: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const menu = (v: Vehicle) => (): MenuItem[] => [
    ...(v.status === 'Sold' ? [] : [...carMenu(m, v, fuel, canEdit), { separator: true as const }]),
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(v.path, { where: 'tab' }) },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(v.path) },
  ];
  return (
    <Cards name="Vehicles">
      {of.map((v) => {
        const what = [v.year, v.make, v.model].filter(Boolean).join(' ');
        const dues = v.status === 'Sold' ? [] : duesOf(v);
        return (
          <Card
            key={v.path}
            figure={v.photos[0] && <img className="ph-thumb" src={fileUrl(v.photos[0])} alt="" loading="lazy" />}
            name={v.name}
            stand={<span className="d-count pk-line">{what && what !== v.name && <span>{what}</span>}{v.rego && <span>{v.rego}</span>}{v.status !== 'Active' && <span>{v.status}</span>}</span>}
            near={v.path}
            menu={menu(v)}
            onOpen={(e) => openCar(v.path, A.whereOf(e))}
            foot={(v.odometer !== null || (fuel && v.per100 !== null)) && <>{v.odometer !== null && <span>{km(v.odometer)}</span>}{fuel && v.per100 !== null && <span className="ca-use">{used(v).length > 1 && <UseTrail v={v} />}{use(v)}</span>}</>}
          >
            {dues.length > 0 ? (
              <ul className="ca-dues">
                {dues.map((d) => (
                  <li key={d.what}>
                    <span>{d.label}</span>
                    <State tone={dueTone(d)} words={dueOn(d)} />
                    {d.what === 'service' && <ServiceRun v={v} m={m} said={dueOn(d)} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{v.status === 'Sold' ? 'What it cost and where it went are kept.' : 'Nothing is written down as due on it.'}</p>
            )}
          </Card>
        );
      })}
    </Cards>
  );
}
