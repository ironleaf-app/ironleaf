// Today's line for patching due this week, and warranties about to end.

import { joinNames } from '../../../../../../shared/words';
import { openModule, useModuleOn, usePartOn } from '../../../../state/modules';
import { useWork } from '../../../../state/workModules';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';
import { openAt, type SitesView } from '../sites/act';

export function SitesLine() {
  const on = useModuleOn('sites');
  const [patch, life] = [usePartOn('sites', 'patch'), usePartOn('sites', 'lifecycle')];
  const { data: m } = useWork<SitesView>('sites', 'model', [], on && (patch || life));
  if (!on || !m) return null;
  const points = patch ? m.toPatch.filter((x) => x.days !== null && x.days <= 7) : [];
  const ending = life ? m.lifecycle.filter((l) => l.days <= Math.min(m.remindDays, 30) && !(l.what === 'warranty' && l.days < -7)) : [];
  const late = Math.max(0, ...points.map((x) => -x.days!));
  const words = ending.slice(0, 3).map((l) => `${l.device.name}: ${l.words.charAt(0).toLowerCase()}${l.words.slice(1)}.`).join(' ');
  if (points.length) return <Line say={`${cap(many(points.length))} ${points.length === 1 ? 'point' : 'points'} to patch at ${joinNames([...new Set(points.map((x) => x.siteName))])}.`} late={late ? `${late} ${late === 1 ? 'day' : 'days'} late` : undefined} more={words || undefined} open={() => (new Set(points.map((x) => x.site)).size === 1 ? openAt('site', points[0].site) : openModule('sites', 'patch'))} />;
  if (ending.length) return <Line say={words} open={() => (ending.length === 1 ? openAt('device', ending[0].device.path) : openModule('sites', 'lifecycle'))} />;
  return null;
}
