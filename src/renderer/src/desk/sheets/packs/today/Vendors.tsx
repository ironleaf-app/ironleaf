// Today's line for a quote about to lapse, or a contract that needs notice or ends.

import { openModule, useModuleOn, usePartOn } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';
import { openOne, type View } from '../suppliers/act';

export function VendorsLine() {
  const on = useModuleOn('vendors');
  const contracts = usePartOn('vendors', 'contracts');
  const { data: m } = useWork<View>('vendors', 'model', [], on);
  const of = m?.attention.filter((a) => a.kind !== 'order' && (a.kind !== 'contract' || contracts)) ?? [];
  if (!on || !of.length) return null;
  if (of.length > 1) return <Line say={`${cap(many(of.length))} quotes and contracts need you.`} more={`${of.slice(0, 3).map((a) => a.words).join('. ')}.`} open={() => openModule('vendors')} />;
  return <Line say={`${of[0].words}.`} more={of[0].sub.replaceAll(' · ', ', ')} open={() => openOne(of[0].kind, of[0].path)} />;
}
