// The door to "Make one for a reader", so a menu, a command or the slip before a page goes can open it.

import { useSyncExternalStore } from 'react';
import { isPrivatePath } from '../../../../shared/private';
import { toast } from '../../state/store';

let now: string | null = null;
const heard = new Set<() => void>();
const set = (next: string | null): void => ((now = next), heard.forEach((h) => h()));
export const makeOneFor = (path: string): void => (isPrivatePath(path) ? toast('Private notes stay private, so there can’t be one of this for somebody else.') : set(path));
export const closeOneFor = (): void => set(null);
export const useOneFor = (): string | null => useSyncExternalStore((h) => (heard.add(h), () => void heard.delete(h)), () => now);
