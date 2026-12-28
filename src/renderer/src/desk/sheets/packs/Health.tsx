// Health: the day's few questions and how the week looks, then training, food, sleep, body, habits and appointments.
// Kept by the PC in its own encrypted file, not in the vault.

import type { SheetProps } from '../../sheet';
import { partOfTab, useModules } from '../../../state/modules';
import { partOn } from '../../../../../shared/life-modules';
import { None, Wait } from '../../kit/parts';
import { PackSheet } from '../../kit/pack';
import { BodyPage } from './health/Body';
import { DayPage } from './health/Day';
import { FoodPage } from './health/Food';
import { HabitsPage } from './health/Habits';
import { KeepsPage } from './health/Keeps';
import { PlanPage } from './health/Plan';
import { SessionPage } from './health/Session';
import { PARTS } from './health/Sheet';
import { SleepPage } from './health/Sleep';
import { TrainingPage } from './health/Training';
import { TrendsPage } from './health/Trends';
import { useHealth } from './health/useHealth';
import { VisitPage, VisitsPage } from './health/Visits';

const PAGES = { overview: DayPage, training: TrainingPage, food: FoodPage, sleep: SleepPage, body: BodyPage, habits: HabitsPage, appointments: VisitsPage, trends: TrendsPage };

export function HealthPack({ tab }: SheetProps) {
  const { db, status, failed, act, change } = useHealth();
  const sw = useModules();
  // Parts from before this page answer to the names they had.
  const part = (partOfTab(tab) ?? 'overview').replace(/^classic:?/, '');
  if (!db) return <PackSheet tab={tab} parts={PARTS.slice(0, 1)} here="overview" lede={failed ? 'The records couldn’t be opened.' : undefined}>{failed ? <None title="Health can’t be read">{failed}</None> : <Wait name="Opening your health records" />}</PackSheet>;
  const p = { tab, db, act, change };
  const [kind = 'overview', id] = part.split(':');
  const session = kind === 'session' && db.sessions.find((x) => x.id === id);
  if (session) return <SessionPage key={id} {...p} s={session} />;
  const plan = kind === 'plan' && db.plans.find((x) => x.id === id);
  if (plan) return <PlanPage key={id} {...p} plan={plan} />;
  const visit = kind === 'visit' && db.appointments.find((x) => x.id === id);
  if (visit) return <VisitPage key={id} {...p} a={visit} />;
  if (kind === 'settings') return <KeepsPage {...p} status={status} />;
  const named = { session: 'training', plan: 'training', visit: 'appointments' }[kind] ?? kind;
  const shown = PARTS.find((x) => x.id === named && (!x.needs || partOn(sw, 'health', x.needs)))?.id ?? 'overview';
  const Page = PAGES[shown as keyof typeof PAGES];
  return <Page {...p} />;
}
