// What the person's team or organisation has fixed (src/main/policy.ts). Nothing at all on a personal install.

import type { ManagedView } from '../../../../../main/managed';
import type { ManagedApi } from '../../../../../preload/managed';
import type { SettingsSectionId } from '../../../lib/settingsSearch';
import { useRead } from './parts';

declare global {
  interface Window {
    nvManaged?: ManagedApi;
  }
}

const AREAS: Partial<Record<SettingsSectionId, string[]>> = { models: ['ai', 'askBeforeChanges', 'mcp', 'audit'], about: ['updates'] };
const read = () => window.nvManaged?.view() ?? Promise.reject(new Error('Not managed'));

/** What the policy lets this window offer: everything, when there is none. */
export const usePolicyAllows = (): ManagedView['policy']['allows'] => useRead(read)[0]?.policy.allows ?? { providers: null, personalKeys: true, mcp: true, mcpWrite: true };

/** Whether they have said the assistant always asks, even when it was told to do it. */
export const useAlwaysAsks = (): boolean => !!useRead(read)[0]?.policy.locks.some((l) => l.area === 'askBeforeChanges');

export function Managed({ section }: { section: SettingsSectionId }) {
  const [view] = useRead(read);
  const locks = view?.policy.locks.filter((l) => AREAS[section]?.includes(l.area)) ?? [];
  if (!locks.length) return null;
  return <p className="d-said set-managed" role="note"><b>{view!.policy.team && !view!.policy.machine ? 'Managed by your team.' : 'Managed by your organisation.'}</b> {locks.map((l) => l.words).join(' ')}</p>;
}
