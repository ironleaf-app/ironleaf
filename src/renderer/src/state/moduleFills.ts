// The pack a page belongs to, for what is drawn inside it, and how a pack works, on a slip when somebody asks.

import { createContext } from 'react';
import { openModal } from './modals';

export interface ModuleFillsInfo {
  id: string;
  name: string;
  fills: string;
  example?: { title: string; lines: string[] };
}
export const ModuleFills = createContext<ModuleFillsInfo | null>(null);

export const openTour = (id: string): void => openModal({ kind: 'pack-tour', id });
