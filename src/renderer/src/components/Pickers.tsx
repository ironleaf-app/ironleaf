// Which folder, which note, which file: the list to choose from (components/Picker.tsx), opened from anywhere, giving
// back what was picked or null.

import { useSyncExternalStore, type ReactNode } from 'react';
import { called } from '../desk/sheets/places/parts';
import { fuzzyFilter } from '../lib/fuzzy';
import { useLeaving } from '../lib/useLeaving';
import { getState, prefs } from '../state/store';
import { Picker, type PickerItem } from './Picker';

interface Pending {
  session: number;
  placeholder: string;
  items(query: string): PickerItem[];
  extraRow?(query: string): { label: string; run(): void } | null;
  footer?: ReactNode;
  resolve(id: string | null): void;
}

let nextSession = 0;
let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function pick(options: Omit<Pending, 'resolve' | 'session'>): Promise<string | null> {
  return new Promise((resolve) => {
    current?.resolve(null);
    current = { ...options, resolve, session: ++nextSession };
    emit();
  });
}

/** A pick left open when the page changes is a pick not made: its caller simply stops. */
export function cancelPick(): void {
  if (!current) return;
  const p = current;
  current = null;
  emit();
  p.resolve(null);
}

function done(id: string | null): void {
  const p = current;
  current = null;
  emit();
  p?.resolve(id);
}

export function PickerHost() {
  const p = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
  const held = useLeaving(p);
  const show = held.value;
  if (!show) return null;
  return (
    <Picker
      key={show.session}
      leaving={held.leaving}
      placeholder={show.placeholder}
      items={show.items}
      extraRow={show.extraRow && ((q) => {
        const row = show.extraRow!(q);
        return row && { label: row.label, run: () => (done(null), row.run()) };
      })}
      footer={show.footer}
      onPick={(item) => done(item.id)}
      onClose={() => done(null)}
    />
  );
}

/** A folder to move something into ('' is the top of the notes); null when cancelled. */
export async function pickFolder(folders: string[], moving?: string): Promise<string | null> {
  const choices = ['', ...folders].filter((f) => !moving || (f !== moving && !f.startsWith(`${moving}/`)));
  const id = await pick({
    placeholder: moving ? 'Move to which folder?' : 'Which folder?',
    items: (q) => fuzzyFilter(choices, q, (f) => f || '/').map((f) => ({ id: `folder:${f}`, label: f ? f.replaceAll('/', ' / ') : 'The top of your notes', icon: 'folder' as const })),
  });
  return id === null ? null : id.slice('folder:'.length);
}

/** One of these, the last written first and the templates last, for links, merges and canvas cards. */
export async function pickFile(placeholder: string, paths: string[], titleOf: (p: string) => string): Promise<string | null> {
  const templates = `${prefs().templatesFolder}/`;
  const written = (p: string) => (p.startsWith(templates) ? -1 : getState().byPath.get(p)?.mtime ?? 0);
  const lately = [...paths].sort((a, b) => written(b) - written(a));
  const id = await pick({
    placeholder,
    items: (q) =>
      fuzzyFilter(lately, q, (p) => `${called(titleOf(p))} ${p}`).map((p) => ({ id: p, label: called(titleOf(p)), detail: p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : undefined })),
  });
  return id;
}
