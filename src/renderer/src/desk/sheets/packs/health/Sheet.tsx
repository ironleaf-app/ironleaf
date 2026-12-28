// Every Health page on its sheet: the parts that are switched on in a row, and the same menu on each.

import type { ComponentProps } from 'react';
import type { HealthDb } from '../../../../../../shared/health';
import { partOn } from '../../../../../../shared/life-modules';
import type { MenuItem } from '../../../../components/Menu';
import { openModal } from '../../../../state/modals';
import { moduleChanged, openModule, useModules } from '../../../../state/modules';
import { showError, toast } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { PackSheet } from '../../../kit/pack';
import { H, type Act, type Change } from './useHealth';

export interface HealthProps {
  tab: TabState;
  db: HealthDb;
  act: Act;
  change: Change;
}

export const PARTS: { id: string; label: string; needs?: string }[] = [
  { id: 'overview', label: 'Today' },
  { id: 'training', label: 'Training', needs: 'training' },
  { id: 'food', label: 'Food and water', needs: 'food' },
  { id: 'sleep', label: 'Sleep', needs: 'sleep' },
  { id: 'body', label: 'Body', needs: 'body' },
  { id: 'habits', label: 'Habits', needs: 'habits' },
  { id: 'appointments', label: 'Appointments', needs: 'appointments' },
  { id: 'trends', label: 'Trends' },
];
export const NOT_ADVICE = 'Nothing in Health is medical advice: it shows what you logged. For anything medical, ask your GP.';

const exported = (file: Promise<string | null>) => void file.then((f) => f && toast(`Exported to ${f}. That file isn’t encrypted: keep it somewhere safe.`), showError);
export const exportItems = (): MenuItem[] => [
  { label: 'Export a copy', icon: 'download', run: () => exported(H().exportFile()) },
  { label: 'Export as a table (CSV)', icon: 'table', run: () => exported(H().exportCsv()) },
  { label: 'Bring back an export', icon: 'history', run: () => void H().importFile().then((words) => { if (words) { toast(words); moduleChanged(); } }, showError) },
];

export function HealthSheet({ menu, ...rest }: Omit<ComponentProps<typeof PackSheet>, 'parts'>) {
  const sw = useModules();
  return (
    <PackSheet
      {...rest}
      parts={PARTS.filter((p) => !p.needs || partOn(sw, 'health', p.needs))}
      menu={() => [
        ...(menu?.() ?? []),
        { separator: true },
        { label: 'Settings', icon: 'settings', run: () => openModule('health', 'settings') },
        { label: 'Who may read Health', icon: 'lock', run: () => openModal({ kind: 'settings', section: 'privacy' }) },
        { separator: true },
        ...exportItems(),
      ]}
    />
  );
}
